"""The solver input cache and migration 0054 on PostgreSQL (the pilot's database; the other tests run on SQLite).

Skipped without a PostgreSQL (tests/pg_support.py). Rows are the Bahar fixture's: PHAR 240 on Monday, A206 and A103.
"""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from datetime import date

import pytest
from alembic import command
from app.core import db as dbmod
from app.models import Building, Course, MeetingRequest, Room, ScheduleRun, Section, Term
from app.services import draft_cache
from sqlalchemy import create_engine, text

from tests.pg_support import pg_server, pg_url  # noqa: F401
from tests.test_crbs_migration import _run


@pytest.fixture
async def pg(pg_url) -> AsyncIterator[str]:  # noqa: F811
    draft_cache.clear()
    dbmod.configure_engine(pg_url)
    yield pg_url
    await dbmod.dispose_engine()
    draft_cache.clear()


async def _seed() -> tuple[int, int, int]:
    async with dbmod.get_session_factory()() as s:
        term = Term(
            code="2026-BAHAR", name="Bahar", kind="REGULAR", start_date=date(2026, 2, 2), end_date=date(2026, 5, 22)
        )
        building = Building(code="A", name="A Blok")
        course = Course(code="PHAR240", display_code="PHAR 240", name="Farmakoloji")
        s.add_all([term, building, course])
        await s.flush()
        room = Room(building_id=building.id, code="A206", display_name="A 206", capacity=60, exam_capacity=30, tags=[])
        section = Section(course_id=course.id, term_id=term.id, label="A", enrolment=40, source_key="PHAR 240/A")
        s.add_all([room, section])
        await s.flush()
        meeting = MeetingRequest(section_id=section.id, day=1, start_period=1, end_period=2, needs_room=True)
        s.add(meeting)
        await s.commit()
        return term.id, room.id, meeting.id


async def _read(term_id: int) -> draft_cache.BridgeInput:
    run = ScheduleRun(id=-1, term_id=term_id, kind="COURSE", horizon="TERM", horizon_params={}, params={}, stats={})
    async with dbmod.get_session_factory()() as s:
        return await draft_cache.bridge_input(s, run)


async def test_the_cache_serves_unchanged_data_and_sees_every_other_connections_edit(pg):
    term_id, room_id, meeting_id = await _seed()
    first = await _read(term_id)
    assert first.data_version and (await _read(term_id)).inp is first.inp
    assert draft_cache.counters == {"hit": 1, "build": 1}

    other = create_engine(pg)
    try:
        with other.begin() as c:  # an edit of another process, as raw SQL
            c.execute(text("update rooms set capacity = 61 where id = :i"), {"i": room_id})
        second = await _read(term_id)
        assert [r.capacity for r in second.inp.rooms if r.id == room_id] == [61]
        assert second.data_version != first.data_version

        with other.connect() as c:  # not committed yet: not visible, and not served later as if it had been
            c.execute(text("update meeting_requests set start_period = 3 where id = :i"), {"i": meeting_id})
            assert (await _read(term_id)).data_version == second.data_version
            c.commit()
        third = await _read(term_id)
        assert third.data_version not in ("", second.data_version)
        assert draft_cache.counters["build"] == 3
    finally:
        other.dispose()


async def test_an_edit_committed_while_the_input_is_built_is_not_cached_as_old_data(pg, monkeypatch):
    term_id, room_id, _ = await _seed()
    build = draft_cache.solver_bridge.build_solver_input
    other = create_engine(pg)

    async def raced(session, run):
        out = await build(session, run)
        with other.begin() as c:
            c.execute(text("update rooms set capacity = 62 where id = :i"), {"i": room_id})
        return out

    monkeypatch.setattr(draft_cache.solver_bridge, "build_solver_input", raced)
    try:
        assert (await _read(term_id)).data_version == ""
        monkeypatch.setattr(draft_cache.solver_bridge, "build_solver_input", build)
        after = await _read(term_id)
    finally:
        other.dispose()
    assert [r.capacity for r in after.inp.rooms if r.id == room_id] == [62]


def test_migration_0054_writes_the_option_tags(pg_url):  # noqa: F811
    _run(pg_url, command.downgrade, "0053_user_departments")
    eng = create_engine(pg_url)
    try:
        with eng.begin() as c:
            c.execute(
                text(
                    "insert into rooms (id, code, display_name, capacity, exam_capacity, tags, is_bookable, "
                    "custom_fields, pos, created_at, updated_at) values "
                    "(3, 'A103', 'A 103', 47, 33, '[\"PC\"]', true, '{}', 0, '2026-10-01', '2026-10-01')"
                )
            )
            c.execute(
                text(
                    "insert into room_custom_fields (id, name, type, pos, solver_tag) "
                    "values (90, 'Yazılım', 'MULTISELECT', 1, 'SOFTWARE')"
                )
            )
            c.execute(
                text(
                    "insert into room_custom_field_options (id, field_id, value, pos) "
                    "values (1, 90, 'JASP', 0), (2, 90, 'Çizim programı', 1)"
                )
            )
            c.execute(
                text(
                    "insert into room_custom_field_values (room_id, field_id, value, value_json) "
                    "values (3, 90, null, '[1, 2]')"
                )
            )

        def tags() -> list[str]:
            with eng.connect() as c:
                got = c.execute(text("select tags from rooms where id = 3")).scalar_one()
            return json.loads(got) if isinstance(got, str) else got

        _run(pg_url, command.upgrade, "head")
        assert tags() == ["PC", "SOFTWARE:JASP", "SOFTWARE:ÇIZIM_PROGRAMI"]
        _run(pg_url, command.downgrade, "0053_user_departments")
        assert tags() == ["PC"]
    finally:
        eng.dispose()
