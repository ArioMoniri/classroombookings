"""Counting an AI call waits only a moment for a busy SQLite file, and gives its connection back as it was: with the
short wait left on a pooled connection, the next request that met a writer answered 500 "database is locked" at once
(pod CI run #274: a sign-in; the personal data download)."""

from __future__ import annotations

import asyncio
import sqlite3
from collections.abc import AsyncIterator
from pathlib import Path

import pytest
import pytest_asyncio
from app.core import db as core_db
from app.core.config import get_settings
from app.models import AIUsage, Base
from app.services import ai_usage
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

ROW = {"provider": "stub", "model": "stub", "feature": "chat", "outcome": "ok"}


@pytest_asyncio.fixture
async def engine(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[AsyncEngine]:
    eng = core_db._make_engine(f"sqlite+aiosqlite:///{tmp_path / 'usage.db'}")
    async with eng.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    monkeypatch.setattr(ai_usage, "get_session_factory", lambda: async_sessionmaker(eng, expire_on_commit=False))
    yield eng
    await eng.dispose()


async def _waits(engine: AsyncEngine, n: int = 3) -> set[int]:
    """The busy timeouts of ``n`` pooled connections, all checked out at once."""
    conns = [await engine.connect() for _ in range(n)]
    try:
        return {(await c.exec_driver_sql("PRAGMA busy_timeout")).scalar_one() for c in conns}
    finally:
        for c in conns:
            await c.close()


async def test_a_counted_call_leaves_every_connection_with_the_normal_wait(engine: AsyncEngine) -> None:
    normal = {int(get_settings().sqlite_busy_timeout_ms)}
    assert await _waits(engine) == normal  # three connections in the pool: the next one is not the one just used
    await ai_usage._write([dict(ROW)])
    assert await _waits(engine) == normal
    async with engine.connect() as conn:
        assert (await conn.execute(select(func.count()).select_from(AIUsage))).scalar_one() == 1


async def test_a_call_that_could_not_be_counted_does_too(engine: AsyncEngine, tmp_path: Path) -> None:
    normal = {int(get_settings().sqlite_busy_timeout_ms)}
    assert await _waits(engine) == normal
    writer = sqlite3.connect(tmp_path / "usage.db", isolation_level=None)
    writer.execute("BEGIN IMMEDIATE")
    try:
        t0 = asyncio.get_running_loop().time()
        with pytest.raises(Exception, match="locked"):
            await ai_usage._write([dict(ROW)])
        assert asyncio.get_running_loop().time() - t0 < 5  # the short wait is still the point
    finally:
        writer.execute("ROLLBACK")
        writer.close()
    assert await _waits(engine) == normal
