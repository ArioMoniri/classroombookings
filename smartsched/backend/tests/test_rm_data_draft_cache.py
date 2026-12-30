"""ROADMAP MINOR 11: the studio's solver input comes from a cache that can never answer with old data.

Every edit below is written by a plain ``sqlite3`` connection, as another process would: nothing in the application
gets a chance to "remember" to invalidate. After each edit the studio's input must equal an uncached build.
"""

from __future__ import annotations

import json
import sqlite3
from dataclasses import replace
from datetime import timedelta

import pytest
from app.core.db import get_engine, get_session_factory
from app.models import ScheduleRun, StudioDraft, Term
from app.services import draft_cache, solver_bridge
from app.services import studio as st
from sqlalchemy import event, select

from tests import studio_support
from tests.studio_support import meeting_id

bahar = studio_support.bahar


@pytest.fixture(autouse=True)
def _empty_cache():
    draft_cache.clear()
    yield
    draft_cache.clear()


def _write(sql: str, *params) -> int:
    con = sqlite3.connect(get_engine().url.database, timeout=30)
    try:
        cur = con.execute(sql, params)
        con.commit()
        return cur.rowcount
    finally:
        con.close()


def _one(sql: str, *params):
    con = sqlite3.connect(get_engine().url.database, timeout=30)
    try:
        return con.execute(sql, params).fetchone()
    finally:
        con.close()


async def _draft(b, kind="COURSE") -> int:
    r = await b.client.get(f"/api/v1/terms/{b.term_id}/studio", params={"kind": kind}, headers=b.planner)
    assert r.status_code == 200
    return r.json()["draft_id"]


async def _cached(draft_id: int) -> st.DraftInput:
    async with get_session_factory()() as s:
        return await st.build_draft_input(s, await s.get(StudioDraft, draft_id))


async def _uncached(draft_id: int) -> st.DraftInput:
    async with get_session_factory()() as s:
        draft = await s.get(StudioDraft, draft_id)
        snap = st.draft_snapshot(draft, await st.disabled_builtins(s, draft))
        return await st._build_for(s, st._transient_run(draft), snap)


def _same(a: st.DraftInput, b: st.DraftInput) -> bool:
    return (a.inp, a.members, a.excluded, a.dropped_event_ids, a.stats) == (
        b.inp,
        b.members,
        b.excluded,
        b.dropped_event_ids,
        b.stats,
    )


async def test_every_kind_of_edit_reaches_the_studio(bahar):
    draft = await _draft(bahar)
    term = bahar.term_id
    phar = await meeting_id("PHAR 240", day=1, start=1)
    section = _one("select section_id from meeting_requests where id=?", phar)[0]
    room_id = _one("select id from rooms where code='A206'")[0]
    program = _one("select program_id from sections where id=?", section)[0]
    ins = _one("select instructor_id from section_instructors where section_id=?", section)[0]
    start = _one("select start_date from terms where id=?", term)[0]
    now = "2026-01-01 00:00:00.000000"
    rule = "insert into constraints (term_id, kind, params, hardness, weight, source, enabled, created_at, updated_at)"
    edits: list[tuple[str, str, tuple]] = [
        ("request: time", "update meeting_requests set start_period=2, end_period=4 where id=?", (phar,)),
        ("request: weeks", "update meeting_requests set weeks='[1,2]' where id=?", (phar,)),
        ("request: lock", "update meeting_requests set status='PARSED' where id=?", (phar,)),
        ("request: wish", "update meeting_requests set requested_building='B' where id=?", (phar,)),
        ("section: students", "update sections set enrolment=7 where id=?", (section,)),
        ("section: instructor", "delete from section_instructors where section_id=? and instructor_id=?", (section, ins)),
        ("programme", "update programs set canonical_name='BASKA PROGRAM' where id=?", (program,)),
        ("request: archived", "update meeting_requests set archived=1 where id=?", (phar,)),
        ("room: capacity", "update rooms set capacity=capacity+1 where id=?", (room_id,)),
        ("room: tags", "update rooms set tags='[\"LAB\"]' where id=?", (room_id,)),
        ("room: out of use", "update rooms set is_bookable=0 where id=?", (room_id,)),
        ("block removed", "delete from blocks where id=(select max(id) from blocks where term_id=?)", (term,)),
        ("rule added", f"{rule} values (?,'day_window',?,'soft',5,'ADMIN',1,?,?)",
         (term, json.dumps({"periods": [1, 10]}), now, now)),
        ("rule changed", "update constraints set params=? where kind='day_window' and term_id=?",
         (json.dumps({"periods": [1, 9]}), term)),
        ("rule hard", "update constraints set hardness='hard' where kind='day_window' and term_id=?", (term,)),
        ("rule off", "update constraints set enabled=0 where kind='day_window' and term_id=?", (term,)),
        ("priority", "insert into priority_overrides (term_id, subject_type, subject_id, priority, updated_at)"
         " values (?, 'program', ?, 50, ?)", (term, program + 1, now)),
        ("holiday", "insert into holidays (term_id, name, date_start, date_end)"
         " values (?, 'Tatil', ?, ?)", (term, start, start)),
        ("holiday removed", "delete from holidays where term_id=?", (term,)),
        ("week kind", "update weeks set kind='HOLIDAY' where term_id=? and \"index\"=5", (term,)),
        ("setting: seed", "insert or replace into settings (key, value, is_secret, updated_at)"
         " values ('solver_default_seed', '11', 0, ?)", (now,)),
        ("term length", "update terms set week_count=week_count-1 where id=?", (term,)),
    ]  # fmt: skip
    before = await _cached(draft)
    assert _same(before, await _uncached(draft))
    for name, sql, params in edits:
        assert _write(sql, *params) >= 1, name
        builds = draft_cache.counters["build"]
        after = await _cached(draft)
        assert draft_cache.counters["build"] == builds + 1, f"{name}: answered from the cache"
        assert not _same(before, after), f"{name}: the edit does not reach the input (a useless test row)"
        assert _same(after, await _uncached(draft)), name
        assert after.data_version not in ("", before.data_version), name
        again = await _cached(draft)
        assert draft_cache.counters["build"] == builds + 1 and _same(again, after), f"{name}: not cached"
        before = after


async def test_the_draft_itself_is_never_taken_from_the_cache(bahar):
    draft = await _draft(bahar)
    base = await _cached(draft)
    ev = next(e for e in base.inp.events if e.locked is None and base.members[e.id] == [e.id])
    rule_id = next(c.id for c in base.inp.constraints if c.id is not None)
    url = f"/api/v1/terms/{bahar.term_id}/studio"
    version = 1
    for patch in (
        {"pins": [{"event_id": ev.id, "day": 2, "start_period": 3}]},
        {"excluded_event_ids": [ev.id]},
        {"disabled_rule_ids": [rule_id]},
        {"horizon": "WEEK", "horizon_params": {"weeks": [3]}},
        {"params": {"definitive_rooms": "prefer"}},
    ):
        r = await bahar.client.put(url, json={"version": version, **patch}, headers=bahar.planner)
        assert r.status_code == 200, r.text
        version = r.json()["version"]
        after = await _cached(draft)
        assert not _same(base, after) and _same(after, await _uncached(draft)), patch
        base = after


async def test_the_class_list_shows_a_new_rule_and_a_moved_class_at_once(bahar):
    url = f"/api/v1/terms/{bahar.term_id}/studio/classes"
    phar = await meeting_id("PHAR 240", day=1, start=1)

    async def row():
        r = await bahar.client.get(url, params={"ids": str(phar)}, headers=bahar.planner)
        return r.json()["items"][0]

    first = await row()
    assert await row() == first and draft_cache.counters == {"hit": 1, "build": 1}
    r = await bahar.client.post(
        "/api/v1/constraints",
        json={
            "term_id": bahar.term_id,
            "kind": "day_window",
            "params": {"event_ids": [phar], "periods": [1, 10]},
            "hardness": "soft",
            "weight": 5,
        },
        headers=bahar.planner,
    )
    assert r.status_code in (200, 201), r.text
    rule = r.json()["id"]
    assert (await row())["rule_ids"] == sorted([*first["rule_ids"], rule])
    _write("delete from constraints where id=?", rule)
    assert (await row())["rule_ids"] == first["rule_ids"]
    # a rule that names a building / programme follows the class when its programme changes
    _write("update sections set program_id=null where id=(select section_id from meeting_requests where id=?)", phar)
    async with get_session_factory()() as s:
        d = await s.get(StudioDraft, await _draft(bahar))
        from app.services.studio_classes import rule_matches

        cached = await rule_matches(s, d)
        draft_cache.clear()
        assert cached == await rule_matches(s, d)


async def test_exam_drafts_too(bahar):
    draft = await _draft(bahar, "EXAM")
    now = "2026-01-01 00:00:00.000000"
    async with get_session_factory()() as s:
        day = (await s.get(Term, bahar.term_id)).start_date + timedelta(days=16)
    _write(
        "insert into exam_requests (term_id, course_code, date, start_period, end_period, enrolment, class_years,"
        " requested_room_ids, requested_tags, definitive_room_ids, parse_warnings, status, on_campus_written, no_exam,"
        " needs_room, archived, created_at, updated_at)"
        " values (?, 'PHAR240', ?, 3, 4, 40, '[]', '[]', '[]', '[]', '[]', 'PARSED', 1, 0, 1, 0, ?, ?)",
        bahar.term_id, day.isoformat(), now, now,
    )  # fmt: skip
    a = await _cached(draft)
    assert len(a.inp.events) == 1 and a.inp.events[0].size == 40
    _write("update exam_requests set enrolment=55, start_period=2")
    b = await _cached(draft)
    assert b.inp.events[0].size == 55 and b.inp.events[0].fixed_start == 2 and _same(b, await _uncached(draft))


async def test_all_statements_of_a_build_are_recorded(bahar):
    """The read set is complete: what the engine sends during a build is what the cache replays."""
    draft = await _draft(bahar)
    sent: list[str] = []
    async with get_session_factory()() as s:
        run = st._transient_run(await s.get(StudioDraft, draft))
        await s.connection()
        event.listen(get_engine().sync_engine, "before_cursor_execute", lambda *a: sent.append(a[2]))
        entry = await draft_cache._build(s, run)
    assert entry.value.data_version
    reads = [x for x, _ in entry.reads]
    # sent = stamp (2) + build + replay + stamp (2)
    assert sent[2 : 2 + len(reads)] == reads and sent[2 + len(reads) : -2] == reads and len(sent) == 2 * len(reads) + 4
    for table in ("meeting_requests", "sections", "rooms", "constraints", "holidays", "weeks", "blocks", "bookings"):
        assert any(f"FROM {table}" in " ".join(x.split()) for x in reads), table


async def test_a_change_during_the_build_is_not_cached(bahar, monkeypatch):
    draft = await _draft(bahar)
    real = solver_bridge.build_solver_input

    async def slow(session, run: ScheduleRun):
        out = await real(session, run)
        _write("update rooms set capacity=capacity+1 where code='A206'")  # after the rooms were read
        return out

    monkeypatch.setattr(solver_bridge, "build_solver_input", slow)
    old = await _cached(draft)
    assert old.data_version == ""
    monkeypatch.setattr(solver_bridge, "build_solver_input", real)
    new = await _cached(draft)
    assert draft_cache.counters == {"hit": 0, "build": 2} and _same(new, await _uncached(draft))


async def test_objects_the_caller_loaded_before_do_not_reach_the_cache(bahar):
    """The caller's session keeps the values it loaded; the build must not read them from its identity map."""
    from app.models import Room

    draft_id = await _draft(bahar)
    async with get_session_factory()() as s:
        draft = await s.get(StudioDraft, draft_id)
        held = (await s.execute(select(Room).where(Room.code == "A206"))).scalar_one()
        await s.commit()
        _write("update rooms set capacity=capacity+5 where code='A206'")
        din = await st.build_draft_input(s, draft)
        assert next(r.capacity for r in din.inp.rooms if r.code == "A206") == held.capacity + 5
    assert _same(await _cached(draft_id), await _uncached(draft_id))


async def test_a_caller_cannot_change_the_cached_result(bahar):
    draft = await _draft(bahar)
    a = await _cached(draft)
    a.members.clear()
    a.stats["bridge_diagnoses"].clear()
    b = await _cached(draft)
    assert draft_cache.counters["hit"] == 1 and _same(b, await _uncached(draft))
    with pytest.raises(AttributeError):
        b.inp.seed = 3  # frozen
    assert replace(b.inp, seed=3).seed == 3
