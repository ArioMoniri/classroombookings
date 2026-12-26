"""Exam date choice behind its switch (roadmap AS-19) through the bridge: window from the list or the draft's exam
period, dated exams never move, a run without the switch is unchanged, a child run keeps the chosen dates."""

from __future__ import annotations

from datetime import date, time, timedelta

import pytest
from app.core.db import get_session_factory
from app.models import Assignment, ExamRequest, Holiday, Program, Room, ScheduleRun, Term, Week
from app.services.exam_windows import window_dates
from app.services.planner_check import check_run
from app.services.run_params import ParamError, clean_client_params
from app.services.solver_bridge import build_solver_input, run_schedule
from sqlalchemy import select

MON = date(2026, 6, 1)
PERIOD = {"schedule_exam_dates": True, "exam_window_start": "2026-06-01", "exam_window_end": "2026-06-12"}


async def _seed(session) -> dict[str, int]:
    term = Term(code="T-EX", name="t", kind="FINAL", week_count=2, start_date=MON)
    prog = Program(name="Odyoloji", canonical_name="odyoloji")
    session.add_all([term, prog, Room(code="A101", display_name="A101", capacity=120, exam_capacity=100)])
    await session.flush()
    session.add_all(Week(term_id=term.id, index=i + 1, start_date=MON + timedelta(weeks=i)) for i in range(2))
    tuesday = MON + timedelta(days=1)
    session.add(Holiday(term_id=term.id, name="Tatil", date_start=tuesday, date_end=tuesday))
    ids = {"term": term.id}
    spec: dict[str, dict] = {
        "TARIHLI 1": {"date": MON, "start_period": 3, "end_period": 4},
        "ARALIK 1": {"date": MON, "date_end": MON + timedelta(days=2), "start_period": 3, "end_period": 4},
        "SAATSIZ 1": {"date": MON},
        "BOS 1": {},
        "BOS 2": {},
    }
    for code, times in spec.items():
        ex = ExamRequest(
            term_id=term.id,
            course_code=code,
            program_id=prog.id,
            class_year=1,
            class_years=[1],
            enrolment=40,
            source_key=code,
            **times,
        )
        if times.get("start_period"):
            ex.start_time, ex.end_time = time(9, 50), time(11, 10)
        session.add(ex)
        await session.flush()
        ids[code] = ex.id
    await session.commit()
    return ids


async def _run(session, term_id: int, params: dict, **kw) -> tuple[ScheduleRun, dict[int, Assignment]]:
    run = ScheduleRun(
        term_id=term_id, kind="EXAM", horizon="TERM", params={"time_limit_s": 5, "workers": 1, **params}, **kw
    )
    session.add(run)
    await session.commit()
    rid = run.id
    await run_schedule(get_session_factory(), rid)
    run = await session.get(ScheduleRun, rid, populate_existing=True)
    rows = (await session.execute(select(Assignment).where(Assignment.run_id == rid))).scalars()
    return run, {a.exam_request_id: a for a in rows}


def test_window_days_and_params():
    sat = MON + timedelta(days=5)
    assert window_dates(MON, MON + timedelta(days=7), {MON}) == [MON + timedelta(days=i) for i in (1, 2, 3, 4, 7)]
    assert window_dates(sat, sat + timedelta(days=1)) == [sat, sat + timedelta(days=1)]
    assert clean_client_params(PERIOD) == PERIOD
    for bad in ({"exam_window_start": "June"}, {**PERIOD, "exam_window_end": "2026-05-01"}, {"schedule_exam_dates": 1}):
        with pytest.raises(ParamError):
            clean_client_params(bad)


async def test_off_by_default_only_dated_exams_are_planned(session):
    ids = await _seed(session)
    run, at = await _run(session, ids["term"], {})
    # the range counts as its first day, as before: it clashes with the dated exam of the same cohort (a warning)
    assert set(at) == {ids["TARIHLI 1"], ids["ARALIK 1"]} and {a.date for a in at.values()} == {MON}
    assert "exam_windows" not in run.stats


async def test_the_solver_chooses_dates_inside_the_windows(session):
    ids = await _seed(session)
    run, at = await _run(session, ids["term"], PERIOD)
    assert run.status in ("OPTIMAL", "FEASIBLE") and run.hard_score == 100, run.diagnosis
    assert len(at) == 5
    fixed = at[ids["TARIHLI 1"]]
    assert (fixed.date, fixed.start_period) == (MON, 3)  # a dated exam never moves
    ranged = at[ids["ARALIK 1"]]
    assert (ranged.date, ranged.start_period, ranged.end_period) == (MON + timedelta(days=2), 3, 4)  # Tuesday: holiday
    assert at[ids["SAATSIZ 1"]].date == MON and at[ids["SAATSIZ 1"]].end_period - at[ids["SAATSIZ 1"]].start_period == 1
    assert len({a.date for a in at.values()}) == 4  # the cohort's open exams go to days of their own
    for a in at.values():
        assert a.date.isoweekday() == a.day <= 5 and a.weeks == [1 + (a.date - MON).days // 7]
        assert a.date != MON + timedelta(days=1)
    note = next(d for d in run.diagnosis if d["code"] == "exam_dates")
    assert note["severity"] == "info" and "4 sınavın" in note["text"]["tr"]
    check = await check_run(session, run)
    assert [f.message for f in check.findings] == [] and check.requests_placed == 5

    # reading the finished run gives the dates it chose, and a fix of it keeps them
    again, _members = await build_solver_input(session, run)
    assert all(e.fixed_date == at[e.id].date and not e.allowed_dates for e in again.events)
    before = {k: (a.date, a.start_period) for k, a in at.items()}
    _child, moved = await _run(session, ids["term"], PERIOD, parent_run_id=run.id, stats={"fix": {}})
    assert {k: (a.date, a.start_period) for k, a in moved.items()} == before


async def test_exams_without_a_window_are_named(session):
    ids = await _seed(session)
    run, at = await _run(session, ids["term"], {"schedule_exam_dates": True})
    lost = {ids["BOS 1"], ids["BOS 2"]}
    assert set(at) == {v for k, v in ids.items() if k != "term"} - lost
    note = next(d for d in run.diagnosis if d["code"] == "exam_no_window")
    assert set(note["event_ids"]) == lost and "BOS 1" in note["text"]["tr"] and note["severity"] == "warning"
