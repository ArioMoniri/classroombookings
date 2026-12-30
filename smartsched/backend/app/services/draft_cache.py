"""The studio's cached solver input: exact by read-set validation, never by a list of "things to invalidate".

Building the term-wide ``SolverInput`` (:func:`app.services.solver_bridge.build_solver_input`) reads some 20
queries through the ORM and is asked for by every studio read (class list, rules, summary, pre-check).  The bridge
is a deterministic function of its run parameters and of the rows it reads, so this cache keeps with each result

* the statements the build sent (its **read set**, recorded on the connection), and
* a digest of the raw rows they returned (the **data version**).

A later call replays exactly these statements without the ORM and compares the digest.  Equal rows mean an equal
result (the next statement of a build depends on the earlier rows only), whatever screen, importer, worker or other
process changed the data; any other digest builds again.  No writer has to remember to invalidate anything.

An entry is stored only when the database did not change between the start of the build and the end of its replay
(:func:`_db_stamp`), when the build only read, and when it stayed on one connection.  In doubt nothing is cached:
a stale answer is worse than a slow one.

The build runs in a session of its own on the caller's connection: same transaction and row-level-security context,
but an empty identity map, so an object the caller loaded earlier cannot hand old values to the build.

:func:`reread` offers the same check to any other read-only result (the data-issues report of a run).

The digest doubles as the data version of a stored pre-check (``studio_drafts.last_precheck["data"]``): readiness
and fixes computed on other data are not used any more (ROADMAP MINOR 9).
"""

from __future__ import annotations

import asyncio
import copy
import hashlib
import json
from collections import OrderedDict
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import event, text
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncSession

from app.models import ScheduleRun
from app.services import solver_bridge
from app.solver import model as sm

#: bridge inputs kept per process (one per term, kind, scope and run parameters; about 2 MB for the Bahar term)
MAX_ENTRIES = 8
#: results derived from one input that are kept with it (one per draft snapshot)
MAX_DERIVED = 16
#: other read-only results kept per process (:func:`reread`)
MAX_RESULTS = 8

_Stmt = tuple[str, Any]


@dataclass
class BridgeInput:
    inp: sm.SolverInput
    members: dict[int, list[int]]
    stats: dict[str, Any]
    #: digest of every row the input was built from; changes with any change of them.  "" = the database changed
    #: while the input was built, so the digest may belong to newer rows than the input
    data_version: str
    #: read-only results computed from this input and the key alone (:func:`remember`); dropped with the input
    memo: OrderedDict[str, Any] = field(default_factory=OrderedDict)


@dataclass
class _Entry[T]:
    reads: list[_Stmt]
    value: T
    #: digest of the rows the value was read from; "" = it must not be cached
    version: str


@dataclass
class _Slot[T]:
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    entry: _Entry[T] | None = None


_slots: OrderedDict[tuple[Any, ...], _Slot[Any]] = OrderedDict()
_results: OrderedDict[tuple[Any, ...], _Slot[Any]] = OrderedDict()
#: how often an input was served from the cache / built (tests, the timing in the PR)
counters = {"hit": 0, "build": 0}


def clear() -> None:
    _slots.clear()
    _results.clear()
    counters.update(hit=0, build=0)


def _slot(slots: OrderedDict[tuple[Any, ...], _Slot[Any]], key: tuple[Any, ...], limit: int) -> _Slot[Any]:
    slot = slots.get(key)
    if slot is None:
        slot = slots[key] = _Slot()
    slots.move_to_end(key)
    while len(slots) > limit:
        slots.popitem(last=False)
    return slot


def _key(run: ScheduleRun) -> tuple[Any, ...]:
    return (
        id(asyncio.get_running_loop()),
        run.id,
        run.term_id,
        run.kind,
        run.horizon,
        run.parent_run_id,
        json.dumps([run.horizon_params or {}, run.params or {}], sort_keys=True, default=str),
    )


async def _digest(conn: AsyncConnection, reads: list[_Stmt]) -> str:
    h = hashlib.sha256()
    for statement, params in reads:
        rows = (await conn.exec_driver_sql(statement, params)).all()
        h.update(repr((statement, params, len(rows))).encode())
        for row in rows:
            h.update(repr(tuple(row)).encode())
    return h.hexdigest()[:32]


async def _db_stamp(conn: AsyncConnection) -> str | None:
    """A value that changes whenever anything is written to the database; ``None`` = this database has none."""
    if conn.dialect.name == "sqlite":  # other connections' commits, and the writes of this one
        version = (await conn.execute(text("PRAGMA data_version"))).scalar_one()
        return f"{version}:{(await conn.execute(text('SELECT total_changes()'))).scalar_one()}"
    if conn.dialect.name == "postgresql":  # every writing transaction takes an id at or above the snapshot's xmax
        return str((await conn.execute(text("SELECT pg_current_snapshot()::text"))).scalar_one())
    return None


def _reads_only(statement: str) -> bool:
    return statement.lstrip().upper().startswith("SELECT")


async def _begin_snapshot(conn: AsyncConnection) -> bool:
    """SQLite: one read transaction for all that follows, so writes of other requests cannot mix into it. ``False`` =
    not available (another database, or the caller's own transaction is open). The caller ends it with COMMIT."""
    if conn.dialect.name != "sqlite":
        return False
    driver = (await conn.get_raw_connection()).driver_connection
    if driver is None or driver.in_transaction:
        return False
    await conn.exec_driver_sql("BEGIN")
    return True


async def _read[T](
    session: AsyncSession, make: Callable[[AsyncSession], Awaitable[T]], *, snapshot: bool = False
) -> _Entry[T]:
    """``make`` on a session of its own, with the statements it sent; ``version`` is "" when it must not be cached:
    something was written meanwhile. With ``snapshot`` the read and its check see one state of the database, so only a
    database without snapshots has to give up then."""
    conn = await session.connection()
    fixed = snapshot and await _begin_snapshot(conn)
    try:
        return await _read_on(conn, session, make, fixed)
    finally:
        if fixed:  # a later write of the caller must not start from this old state
            await conn.exec_driver_sql("COMMIT")


async def _read_on[T](
    conn: AsyncConnection, session: AsyncSession, make: Callable[[AsyncSession], Awaitable[T]], fixed: bool
) -> _Entry[T]:
    before = await _db_stamp(conn)
    reads: list[_Stmt] = []

    def record(_c: Any, _cur: Any, statement: str, params: Any, _ctx: Any, many: bool) -> None:
        reads.append((statement, None if many else params))

    async with AsyncSession(bind=conn, expire_on_commit=False, info=dict(session.info)) as own:
        own_conn = (await own.connection()).sync_connection
        assert own_conn is not None
        event.listen(own_conn, "before_cursor_execute", record)
        try:
            value = await make(own)
            one_connection = (await own.connection()).sync_connection is own_conn
        finally:
            event.remove(own_conn, "before_cursor_execute", record)
    clean = one_connection and all(_reads_only(s) and p is not None for s, p in reads)
    # a statement sent twice read the same rows twice (else ``version`` ends up ""): one check of them is enough
    reads = list({repr(r): r for r in reads}.values())
    version = await _digest(conn, reads) if clean else ""
    if not fixed and (before is None or before != await _db_stamp(conn)):
        version = ""
    return _Entry(reads, value, version)


async def _build(session: AsyncSession, run: ScheduleRun) -> _Entry[BridgeInput]:
    async def make(own: AsyncSession) -> BridgeInput:
        inp, members = await solver_bridge.build_solver_input(own, run)
        return BridgeInput(inp, members, dict(run.stats or {}), "")

    entry = await _read(session, make)
    entry.value.data_version = entry.version
    counters["build"] += 1
    return entry


async def reread[T](session: AsyncSession, key: tuple[Any, ...], make: Callable[[AsyncSession], Awaitable[T]]) -> T:
    """``make(session)``, or its last result while every row it read is unchanged. ``make`` depends on ``key`` and the
    database alone; two requests that ask at once share one computation. The result is shared: nobody may change it."""
    slot: _Slot[T] = _slot(_results, (id(asyncio.get_running_loop()), *key), MAX_RESULTS)
    async with slot.lock:
        entry = slot.entry
        if entry is None or await _digest(await session.connection(), entry.reads) != entry.version:
            entry = await _read(session, make, snapshot=True)  # any sign-in would void a report of seconds
            slot.entry = entry if entry.version else None
    return entry.value


async def bridge_input(session: AsyncSession, run: ScheduleRun) -> BridgeInput:
    """``build_solver_input(session, run)`` for a **transient** run (nothing is persisted), from the cache when every
    row it was built from is unchanged.  ``run.stats`` is filled as by the bridge.  The result is shared between
    callers: ``inp`` is frozen, ``members`` / ``stats`` are copies."""
    slot: _Slot[BridgeInput] = _slot(_slots, _key(run), MAX_ENTRIES)
    async with slot.lock:  # the studio asks for classes, rules, summary and pre-check at once: one of them builds
        entry = slot.entry
        if entry is not None and await _digest(await session.connection(), entry.reads) == entry.value.data_version:
            counters["hit"] += 1
        else:
            entry = await _build(session, run)
            slot.entry = entry if entry.value.data_version else None
    v = entry.value
    out = BridgeInput(v.inp, {k: list(ids) for k, ids in v.members.items()}, copy.deepcopy(v.stats), v.data_version)
    out.memo = v.memo
    run.stats = out.stats
    return out


def remember(memo: OrderedDict[str, Any], key: str, make: Callable[[], Any]) -> Any:
    """``make()`` once per key and input.  The key names everything ``make`` uses besides the input; the result is
    shared, so nobody may change it."""
    if key not in memo:
        memo[key] = make()
    memo.move_to_end(key)
    while len(memo) > MAX_DERIVED:
        memo.popitem(last=False)
    return memo[key]


__all__ = ["BridgeInput", "bridge_input", "clear", "counters", "remember", "reread"]
