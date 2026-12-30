"""Async SQLAlchemy engine/session factory. SQLite (aiosqlite) in dev/tests, Postgres (psycopg) in prod."""

from __future__ import annotations

import logging
import time
from collections import Counter
from collections.abc import AsyncIterator, MutableMapping
from contextvars import ContextVar
from typing import Any

from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine

from app.core import rls
from app.core.config import get_settings

# PostgreSQL row-level security: per-transaction ``app.*`` settings from the session's context (app/core/rls.py;
# a no-op on SQLite)
rls.install()

log = logging.getLogger("smartsched.db")

#: the ASGI scope of the request being answered (set by the observability middleware; tasks a request starts keep it),
#: so a connection knows who borrowed it
request_scope: ContextVar[MutableMapping[str, Any] | None] = ContextVar("smartsched_request_scope", default=None)
_borrowed: dict[int, tuple[float, MutableMapping[str, Any] | None]] = {}

_engine: AsyncEngine | None = None
_session_factory: async_sessionmaker[AsyncSession] | None = None


def _make_engine(url: str) -> AsyncEngine:
    kwargs: dict[str, object] = {"future": True}
    busy_ms = int(get_settings().sqlite_busy_timeout_ms)
    if url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False, "timeout": busy_ms / 1000}
    file_db = not url.startswith("sqlite") or (":memory:" not in url and "mode=memory" not in url)
    if file_db:  # an in-memory database has one connection by nature
        kwargs["pool_size"] = get_settings().db_pool_size
        kwargs["max_overflow"] = get_settings().db_max_overflow
    engine = create_async_engine(url, **kwargs)
    _track_borrowers(engine)
    if url.startswith("sqlite"):

        @event.listens_for(engine.sync_engine, "connect")
        def _fk_on(dbapi_conn, _record):  # type: ignore[no-untyped-def]
            cur = dbapi_conn.cursor()
            cur.execute("PRAGMA foreign_keys=ON")
            # review M7: readers never block writers (WAL) and a writer waits instead of failing at once
            cur.execute(f"PRAGMA busy_timeout={busy_ms}")
            if file_db:
                cur.execute("PRAGMA journal_mode=WAL")
                cur.execute("PRAGMA synchronous=NORMAL")
            cur.close()

    return engine


def _track_borrowers(engine: AsyncEngine) -> None:
    """Remember since when and for which request each pooled connection is out (:func:`pool_holders`)."""

    @event.listens_for(engine.sync_engine, "checkout")
    def _out(_dbapi_conn, record, _proxy):  # type: ignore[no-untyped-def]
        _borrowed[id(record)] = (time.monotonic(), request_scope.get())

    @event.listens_for(engine.sync_engine, "checkin")
    def _back(_dbapi_conn, record):  # type: ignore[no-untyped-def]
        _borrowed.pop(id(record), None)


def pool_holders() -> str:
    """Who holds the connections right now, longest first: ``GET /api/v1/runs/{run_id}/events x12 (longest 340 s)``.
    Route templates only, no ids and no names. ``background`` = a worker, not a request."""
    from app.core.observability import route_template

    now = time.monotonic()
    count: Counter[str] = Counter()
    longest: dict[str, float] = {}
    for since, scope in list(_borrowed.values()):
        who = f"{scope.get('method', 'GET')} {route_template(scope)}" if scope is not None else "background"
        count[who] += 1
        longest[who] = max(longest.get(who, 0.0), now - since)
    order = sorted(count, key=lambda w: -longest[w])
    return ", ".join(f"{w} x{count[w]} (longest {longest[w]:.0f} s)" for w in order) or "nobody"


async def release(session: AsyncSession) -> None:
    """Give the request's connection back before a long wait (a stream, an outside service). FastAPI closes
    ``Depends(get_db)`` only after the last byte of the answer, so a stream kept its connection for a whole solve and
    15 open pages locked everybody out (pod run 265). Read what you need from the session's objects first."""
    await session.close()


async def pause(session: AsyncSession) -> None:
    """Give the connection back during a wait in the middle of the work (a model call): ends the read transaction and
    keeps the loaded objects (``expire_on_commit`` is off); the next query borrows a connection again. A session with
    unwritten changes keeps its transaction, so nothing is stored earlier than the caller meant. What was already sent
    with ``flush()`` cannot be seen here and would be stored: do not call this between a flush and its commit."""
    if session.new or session.dirty or session.deleted:
        return
    await session.commit()


def get_engine() -> AsyncEngine:
    global _engine
    if _engine is None:
        _engine = _make_engine(get_settings().database_url)
    return _engine


def get_session_factory() -> async_sessionmaker[AsyncSession]:
    global _session_factory
    if _session_factory is None:
        _session_factory = async_sessionmaker(get_engine(), expire_on_commit=False)
    return _session_factory


def configure_engine(url: str) -> AsyncEngine:
    """Re-point the global engine (used by tests and the CLI)."""
    global _engine, _session_factory
    _engine = _make_engine(url)
    _session_factory = async_sessionmaker(_engine, expire_on_commit=False)
    return _engine


async def dispose_engine() -> None:
    global _engine, _session_factory
    if _engine is not None:
        await _engine.dispose()
    _borrowed.clear()
    _engine = None
    _session_factory = None


async def get_db() -> AsyncIterator[AsyncSession]:
    async with get_session_factory()() as session:
        yield session


async def create_all() -> None:
    from app.models.base import Base

    async with get_engine().begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
