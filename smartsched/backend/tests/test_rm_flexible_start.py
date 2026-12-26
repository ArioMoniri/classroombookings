"""Requests with a length and no start (roadmap line 763): the solver places them in a free slot of the programme's
teaching day, never on a clash; what does not fit is explained; the planner's checks count them."""

from __future__ import annotations

from datetime import date

from app.core.db import get_session_factory
from app.models import (
    Assignment,
    Course,
    Instructor,
    MeetingRequest,
    Program,
    Room,
    ScheduleRun,
    Section,
    SectionInstructor,
    Term,
    User,
    Week,
)
from app.services.planner_check import check_run
from app.services.solver_bridge import flexible_window, run_schedule
from app.services.studio import class_totals, get_draft
from app.services.studio_classes import bulk_edit
from sqlalchemy import select

MON = date(2026, 2, 9)


async def _term(session, *, rooms: int = 1) -> dict[str, int]:
    term = Term(code="T-FLEX", name="t", week_count=2, start_date=MON)
    session.add(term)
    session.add_all(Room(code=f"A10{i}", display_name=f"A10{i}", capacity=60, exam_capacity=30) for i in range(rooms))
    for name in ("odyoloji", "ergoterapi"):
        session.add(Program(name=name.title(), canonical_name=name))
    session.add(Instructor(full_name="Öğr. Gör. A. B.", canonical_name="a b"))
    await session.flush()
    session.add_all(Week(term_id=term.id, index=i, start_date=date(2026, 2, 2 + 7 * i)) for i in (1, 2))
    await session.commit()
    return {"term": term.id}


async def _class(session, term: int, code: str, prog: str, *, year: int = 1, teacher: bool = False, **mr) -> int:
    course = (await session.execute(select(Course).where(Course.code == code))).scalar_one_or_none()
    if course is None:
        course = Course(code=code, display_code=code)
        session.add(course)
    program = (await session.execute(select(Program).where(Program.canonical_name == prog))).scalar_one()
    await session.flush()
    sec = Section(
        term_id=term,
        course_id=course.id,
        program_id=program.id,
        class_year=year,
        class_years=[year],
        enrolment=30,
        source_key=f"{code}-{prog}-{year}-{sorted(mr.items())}",
    )
    session.add(sec)
    await session.flush()
    if teacher:
        who = (await session.execute(select(Instructor))).scalars().first()
        session.add(SectionInstructor(section_id=sec.id, instructor_id=who.id))
    req = MeetingRequest(section_id=sec.id, **mr)
    session.add(req)
    await session.commit()
    return req.id


async def _run(session, term_id: int, **params) -> tuple[ScheduleRun, dict[int, Assignment]]:
    run = ScheduleRun(
        term_id=term_id, kind="COURSE", horizon="TERM", params={"time_limit_s": 5, "workers": 1, **params}
    )
    session.add(run)
    await session.commit()
    rid = run.id
    await run_schedule(get_session_factory(), rid)
    run = await session.get(ScheduleRun, rid, populate_existing=True)
    rows = (await session.execute(select(Assignment).where(Assignment.run_id == rid))).scalars()
    return run, {a.meeting_request_id: a for a in rows}


def test_the_window_is_the_programmes_teaching_day():
    assert flexible_window(False, 2) == (1, 11) or flexible_window(False, 2)[0] == 1
    lo, hi = flexible_window(True, 3)
    assert lo > flexible_window(False, 2)[0] and hi == 18
    assert flexible_window(False, 18) == (1, 18)  # longer than the day: anywhere


async def test_a_duration_only_class_gets_a_free_slot(session):
    ids = await _term(session)
    t = ids["term"]
    # the only room is taken on Monday P1-P9; the class may sit on Monday only and its cohort is busy P10
    busy = await _class(session, t, "DOLU 1", "ergoterapi", day=1, days=[1], start_period=1, end_period=9)
    free = await _class(session, t, "SERBEST 1", "odyoloji", day=1, days=[1], duration_periods=2)
    any_day = await _class(session, t, "SERBEST 2", "odyoloji", duration_periods=3)
    run, at = await _run(session, t)
    assert run.status in ("OPTIMAL", "FEASIBLE") and run.hard_score == 100, run.diagnosis
    assert at[busy].start_period == 1
    a, b = at[free], at[any_day]
    assert a.day == 1 and a.start_period > 9 and a.end_period == a.start_period + 1 and a.weeks == [1, 2]
    assert b.end_period == b.start_period + 2
    assert not (a.day == b.day and a.start_period <= b.end_period and b.start_period <= a.end_period)
    note = next(d for d in run.diagnosis if d["code"] == "flexible_start")
    assert note["severity"] == "info" and set(note["event_ids"]) == {free, any_day}
    assert "SERBEST 1" in note["text"]["tr"] and "solver chooses" in note["text"]["en"]
    check = await check_run(session, run)
    assert [f.message for f in check.findings] == [] and check.requests_placed == check.requests_total == 3
    # same input, one worker: the same timetable
    _again, second = await _run(session, t)
    assert {k: (x.day, x.start_period) for k, x in second.items()} == {
        k: (x.day, x.start_period) for k, x in at.items()
    }


async def test_a_class_without_a_free_slot_is_named(session):
    ids = await _term(session)
    t = ids["term"]
    await _class(session, t, "DOLU 1", "ergoterapi", day=1, days=[1], start_period=1, end_period=18)
    lost = await _class(session, t, "SERBEST 1", "odyoloji", day=1, days=[1], duration_periods=2)
    run, at = await _run(session, t)
    assert run.status == "FEASIBLE_PARTIAL" and lost not in at
    assert any(lost in d["event_ids"] and d["severity"] == "error" for d in run.diagnosis), run.diagnosis


async def test_one_lecture_listed_per_programme_is_taught_once(session):
    ids = await _term(session)
    t = ids["term"]
    one = await _class(session, t, "ORTAK 1", "odyoloji", teacher=True, duration_periods=2)
    two = await _class(session, t, "ORTAK 1", "ergoterapi", teacher=True, duration_periods=2)
    run, at = await _run(session, t)
    assert run.status in ("OPTIMAL", "FEASIBLE"), run.diagnosis
    a, b = at[one], at[two]
    assert (a.day, a.start_period, a.end_period, a.room_ids) == (b.day, b.start_period, b.end_period, b.room_ids)
    assert run.stats["event_members"] == {str(one): [one, two]}


async def test_the_studio_edits_a_length_and_goes_back_to_a_time(session):
    from types import SimpleNamespace

    from app.schemas.studio import MeetingPatch

    ids = await _term(session)
    rid = await _class(session, ids["term"], "DERS 1", "odyoloji", day=1, days=[1], start_period=3, end_period=4)
    user = User(email="p@example.com", full_name="P", role="PLANNER", is_active=True)
    session.add(user)
    await session.commit()
    draft = await get_draft(session, ids["term"], user.id, "COURSE")

    async def edit(**patch) -> dict:
        body = SimpleNamespace(ids=[rid], patch=MeetingPatch(**patch), items=[], dry_run=False)
        return await bulk_edit(session, body, user)

    out = await edit(duration_periods=3)
    assert out["failed"] == 0, out
    row = out["rows"][0]
    assert (row["start_period"], row["end_period"], row["duration_periods"], row["schedulable"]) == (
        None,
        None,
        3,
        True,
    )
    assert (await class_totals(session, draft))["no_time"] == 0
    row = (await edit(start_period=5, end_period=6))["rows"][0]
    assert (row["start_period"], row["end_period"], row["duration_periods"]) == (5, 6, None)
