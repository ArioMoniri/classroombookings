"""Dated holidays inside a lecture week (roadmap line 88): a class on that weekday loses the date, its room is free
then, the run names the class, and nothing counts the date as a missing placement."""

from __future__ import annotations

from datetime import date, timedelta

import pytest
from app.core.db import get_session_factory
from app.models import (
    Assignment,
    Course,
    Holiday,
    MeetingRequest,
    Program,
    Room,
    ScheduleRun,
    Section,
    Term,
    Week,
)
from app.services.data_issues import REVIEW_GROUPS, build_data_issues
from app.services.planner_check import check_run
from app.services.solver_bridge import build_solver_input, run_schedule
from app.services.studio import get_draft, summary
from sqlalchemy import select

from tests.conftest import BAHAR_GRID, BAHAR_LIST, FIXTURES

MON = date(2026, 2, 9)
HOLIDAY = MON + timedelta(weeks=1)  # Monday of week 2


async def _seed(session, *, weeks: int = 3) -> dict[str, int]:
    term = Term(code="T-HOL", name="t", week_count=weeks, start_date=MON)
    prog = Program(name="Odyoloji", canonical_name="odyoloji")
    room = Room(code="A101", display_name="A101", capacity=60, exam_capacity=30)
    session.add_all([term, prog, room])
    await session.flush()
    for i in range(weeks):
        session.add(Week(term_id=term.id, index=i + 1, start_date=MON + timedelta(weeks=i)))
    ids = {"term": term.id, "room": room.id}
    # MON 1 every week; ONCE only in week 2 (its only date is the holiday); TUE 1 another day; FREE: Mon or Tue
    spec = {
        "MON 1": ([1], 3, 4, []),
        "ONCE 1": ([1], 6, 6, [2]),
        "TUE 1": ([2], 3, 4, []),
        "FREE 1": ([1, 2], 8, 9, []),
    }
    for y, (code, (days, a, b, wks)) in enumerate(spec.items(), start=1):
        course = Course(code=code.replace(" ", ""), display_code=code)
        session.add(course)
        await session.flush()
        sec = Section(
            term_id=term.id,
            course_id=course.id,
            program_id=prog.id,
            class_year=y,
            class_years=[y],
            enrolment=30,
            source_key=code,
        )
        session.add(sec)
        await session.flush()
        mr = MeetingRequest(
            section_id=sec.id,
            day=days[0] if len(days) == 1 else None,
            days=days,
            start_period=a,
            end_period=b,
            weeks=wks,
        )
        session.add(mr)
        await session.flush()
        ids[code] = mr.id
    session.add(Holiday(term_id=term.id, name="Resmi tatil", date_start=HOLIDAY, date_end=HOLIDAY))
    await session.commit()
    return ids


async def _run(term_id: int, **kw) -> int:
    factory = get_session_factory()
    async with factory() as s:
        run = ScheduleRun(
            term_id=term_id,
            kind="COURSE",
            horizon="TERM",
            params={"time_limit_s": 5, "workers": 1, "solver": "cpsat", **kw},
        )
        s.add(run)
        await s.commit()
        rid = run.id
    await run_schedule(factory, rid)
    return rid


async def test_a_class_on_a_holiday_loses_that_date_and_is_named(session):
    ids = await _seed(session)
    # the class whose day the solver chooses can only sit on the Monday: Tuesday is taken in the only room
    rid = await _run(ids["term"])
    run = await session.get(ScheduleRun, rid)
    assert run.status in ("OPTIMAL", "FEASIBLE") and run.hard_score == 100, run.diagnosis
    rows = list((await session.execute(select(Assignment).where(Assignment.run_id == rid))).scalars())
    weeks = {a.meeting_request_id: (a.day, sorted(a.weeks)) for a in rows}
    assert weeks[ids["MON 1"]] == (1, [1, 3])
    assert weeks[ids["TUE 1"]] == (2, [1, 2, 3])
    assert ids["ONCE 1"] not in weeks  # no date left
    day, wks = weeks[ids["FREE 1"]]
    assert wks == ([1, 3] if day == 1 else [1, 2, 3])

    note = next(d for d in run.diagnosis if d["code"] == "holiday_dates")
    want = {ids["MON 1"], ids["ONCE 1"]} | ({ids["FREE 1"]} if day == 1 else set())
    assert set(note["event_ids"]) == want and note["severity"] == "info"
    assert note["text"]["tr"].startswith("16.02.2026 Pazartesi tatil (Resmi tatil): ")
    assert "MON 1" in note["text"]["tr"] and "ONCE 1" in note["text"]["en"]
    assert run.stats["holiday_dates"] == [[2, 1, "2026-02-16", "Resmi tatil"]]

    check = await check_run(session, run)
    assert [f.message for f in check.findings] == [] and check.requests_placed == check.requests_total == 3
    report = await build_data_issues(session, run)
    group = next(g for g in report["groups"] if g["code"] == "holiday_dates")
    assert group["count"] == 1 and set(group["items"][0]["request_ids"]) == want
    counts, totals = report["totals"]["by_group"], report["totals"]
    assert totals["issues"] == sum(n for c, n in counts.items() if c not in REVIEW_GROUPS)
    assert "holiday_dates" in REVIEW_GROUPS  # a note, not a data error


async def test_the_room_is_free_on_the_holiday(session):
    """Two classes hold one room at the same time on Mondays; they can share it only because one of them needs it on
    the holiday alone and so loses its only date. Without the holiday the run explains the clash."""
    ids = await _seed(session)
    once = await session.get(MeetingRequest, ids["ONCE 1"])
    once.start_period, once.end_period = 3, 4
    await session.commit()
    rid = await _run(ids["term"])
    run = await session.get(ScheduleRun, rid)
    assert run.status in ("OPTIMAL", "FEASIBLE"), run.diagnosis
    for h in (await session.execute(select(Holiday))).scalars():
        await session.delete(h)
    await session.commit()
    rid = await _run(ids["term"])
    run = await session.get(ScheduleRun, rid)
    assert run.status == "FEASIBLE_PARTIAL" and "holiday_dates" not in run.stats
    assert any(d["severity"] == "error" for d in run.diagnosis)


async def test_a_day_chosen_by_the_solver_loses_the_holiday_too(session):
    ids = await _seed(session)
    free = await session.get(MeetingRequest, ids["FREE 1"])
    free.start_period, free.end_period = 3, 4  # Monday P3-4 is MON 1's, Tuesday P3-4 is TUE 1's
    mon = await session.get(MeetingRequest, ids["MON 1"])
    mon.archived = True
    await session.commit()
    rid = await _run(ids["term"])
    run = await session.get(ScheduleRun, rid)
    row = (
        await session.execute(
            select(Assignment).where(Assignment.run_id == rid, Assignment.meeting_request_id == ids["FREE 1"])
        )
    ).scalar_one()
    assert (row.day, sorted(row.weeks)) == (1, [1, 3])
    note = next(d for d in run.diagnosis if d["code"] == "holiday_dates")
    assert set(note["event_ids"]) == {ids["ONCE 1"], ids["FREE 1"]}
    assert (await check_run(session, run)).findings == []


async def test_the_studio_says_it_before_the_run(session):
    from app.models import User

    ids = await _seed(session)
    user = User(email="p@example.com", password_hash="x", role="PLANNER")
    session.add(user)
    await session.flush()
    draft = await get_draft(session, ids["term"], user.id)
    out = await summary(session, draft)
    warn = next(w for w in out["warnings"] if w["code"] == "holiday_dates")
    assert warn["count"] == 2 and "tatil" in warn["message"]["tr"] and "holiday" in warn["message"]["en"]


async def test_bahar_thursday_holiday_takes_week_12_from_thursday_classes_only(session):
    from app.importers.planning_list import import_planning_list
    from app.importers.room_master import import_room_master
    from app.importers.weekly_grid import import_weekly_grid

    await import_weekly_grid(session, BAHAR_GRID, "2026-BAHAR", year=2026)
    await import_planning_list(session, BAHAR_LIST, "2026-BAHAR")
    await import_room_master(session, FIXTURES / "room_master.csv")
    tid = (await session.execute(select(Term.id).where(Term.code == "2026-BAHAR"))).scalar_one()

    async def weeks_of() -> dict[int, tuple[int | None, frozenset[int]]]:
        run = ScheduleRun(term_id=tid, kind="COURSE", horizon="TERM", params={})
        inp, _m = await build_solver_input(session, run)
        return {e.id: (e.fixed_day, e.weeks) for e in inp.events}

    before = await weeks_of()
    session.add(Holiday(term_id=tid, name="Ulusal Egemenlik", date_start=date(2026, 4, 23), date_end=date(2026, 4, 23)))
    await session.flush()
    after = await weeks_of()
    changed = {i for i in before if i not in after or after[i][1] != before[i][1]}
    assert changed and changed == {i for i, (d, w) in before.items() if d == 4 and 12 in w}
    assert all(after[i][1] == before[i][1] - {12} for i in changed if i in after)


pytestmark = pytest.mark.usefixtures("engine")
