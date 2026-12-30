"""Large exam periods (app/solver/datesearch.py): small neighbourhoods, one budget, reproducible, honest reasons."""

from __future__ import annotations

from dataclasses import asdict, replace
from datetime import date, timedelta

import pytest
from app.services.data_issues import TextContext, planner_text
from app.solver import cpsat, datesearch
from app.solver.build import Clock, make_solver, prepare, second
from app.solver.cpsat import solve
from app.solver.datewindow import solve_dates, to_calendar
from app.solver.model import Assignment, Block, Constraint, Event, SolverInput
from app.solver.scoring import evaluate
from tests.solver.conftest import make_input, room

MON = date(2026, 6, 1)
DATES = tuple((1, MON + timedelta(days=d)) for d in range(5))
ROOMS = (
    room(1, "A101", 120, exam_capacity=60),
    room(2, "A102", 90, exam_capacity=45),
    room(3, "A103", 60, exam_capacity=30),
)


def _exam(id: int, size: int = 30, cohort: str | None = None, dates=DATES, **kw) -> Event:  # type: ignore[no-untyped-def]
    base = {
        "kind": "exam",
        "label": f"SINAV {id}",
        "size": size,
        "duration": 2,
        "weeks": frozenset({1}),
        "fixed_day": None,
        "fixed_start": 1 + 2 * (id % 3),
        "allowed_days": frozenset(d.isoweekday() for _w, d in dates),
        "allowed_dates": dates,
        "cohort_keys": frozenset({cohort or f"PROG:P{id % 7}:Y1"}),
        "share_room": True,
        "max_rooms": 2,
    }
    return Event(id=id, **{**base, **kw})


def _inp(events: list[Event], *constraints: Constraint, rooms=ROOMS, limit: float = 8.0, **kw) -> SolverInput:  # type: ignore[no-untyped-def]
    base = make_input(rooms, tuple(events), workers=1)
    weights = {"exam_spread": 10, "seat_peak": 2}
    return replace(
        base, constraints=constraints, weeks=(1,), weights=weights, time_limit_s=limit, best_effort=True, **kw
    )


@pytest.fixture(autouse=True)
def _always_large(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(cpsat, "LARGE_OPTIONS", 1)


def _key(res) -> list[tuple]:  # type: ignore[no-untyped-def, type-arg]
    return [(a.event_id, a.date, a.start, a.room_ids) for a in res.assignments]


def test_a_period_is_searched_in_one_budget_and_repeats_itself() -> None:
    inp = _inp([_exam(i, size=12 + 5 * (i % 6)) for i in range(1, 36)])
    res = solve_dates(inp, solve)
    assert res.stats["solver_status"] == "DATE_SEARCH" and res.status == "FEASIBLE"
    assert len(res.assignments) == 35 and res.hard_score == 100
    assert res.stats["date_penalty"] == sum(res.objective_breakdown.values()) <= res.stats["date_plan_penalty"]
    # every phase is charged to the one clock: at most the last step runs over
    assert res.stats["clock_s"] <= inp.time_limit_s + 1.0
    assert "wall_stops" not in res.stats
    again = solve_dates(inp, solve)
    assert _key(again) == _key(res) and again.stats["clock_s"] == res.stats["clock_s"]


def test_one_worker_counts_wall_seconds_for_classes_and_calendars() -> None:
    plain = _inp([_exam(1)])
    cal, _axis = to_calendar(plain)
    assert cal.calendar and not plain.calendar
    classes = replace(plain, events=tuple(replace(e, kind="course", share_room=False) for e in plain.events))
    for inp, factor, lp in ((classes, 10.0, 1), (plain, 5.0, 0), (cal, 4.0, 0)):
        params = make_solver(inp, 8.0).parameters
        assert second(inp) == factor
        assert (params.max_deterministic_time, params.linearization_level) == (8.0 / factor, lp)
    # several workers use the wall clock and CP-SAT's own mix of LP and no LP
    many = make_solver(replace(plain, workers=8), 8.0).parameters
    assert (many.max_time_in_seconds, many.linearization_level) == (8.0, 1)

    class Done:
        deterministic_time = 1.5
        parameters = make_solver(cal, 8.0).parameters

        def WallTime(self) -> float:  # noqa: N802 - CP-SAT's name
            return 0.1

    for inp, spent in ((classes, 15.0), (plain, 7.5), (cal, 6.0)):
        clock = Clock(inp)
        clock.charge(Done())
        assert (clock.elapsed(), clock.wall_stops) == (spent, 0)


def test_an_exam_the_plan_left_out_gets_a_day_where_others_change_rooms() -> None:
    """The big exam needs both large rooms; on each day a small exam sits in one of them although room 3 is free."""
    small = [_exam(i, size=20, fixed_start=1, dates=DATES[i - 1 : i], max_rooms=1) for i in (1, 2)]
    big = _exam(9, size=100, fixed_start=1, dates=DATES[:2])
    cal, _axis = to_calendar(_inp([*small, big]))
    prep = prepare(cal)
    s = datesearch._Search(cal, prep, Clock(cal), 8.0)
    assert s.start([Assignment(i, i, 1, 2, (1,), frozenset({1})) for i in (1, 2)])
    s.place([big], 8.0)
    assert set(s.at) == {1, 2, 9} and set(s.at[9].room_ids) == {1, 2}
    assert not evaluate(cal, [s.at[i] for i in (1, 2, 9)]).hard_violations()


def test_a_lower_priority_gives_way_and_not_the_other_way_round() -> None:
    one_day, one_room = DATES[:1], ROOMS[:1]
    kw = {"size": 60, "fixed_start": 1, "dates": one_day, "max_rooms": 1}
    for low_first in (True, False):
        low, high = _exam(1, **kw), _exam(2, priority=5, **kw)
        cal, _axis = to_calendar(_inp([low, high], rooms=one_room))
        s = datesearch._Search(cal, prepare(cal), Clock(cal), 8.0)
        sitting, waiting = (low, high) if low_first else (high, low)
        assert s.start([Assignment(sitting.id, 1, 1, 2, (1,), frozenset({1}))])
        s.place([waiting], 8.0)
        assert set(s.at) == {2}


def test_a_cohorts_exams_leave_the_full_day() -> None:
    events = [_exam(i, size=20, cohort="PROG:A:Y1", fixed_start=1 + 2 * i) for i in range(4)]
    cal, _axis = to_calendar(_inp(events))
    s = datesearch._Search(cal, prepare(cal), Clock(cal), 8.0)
    assert s.start([Assignment(e.id, 1, e.fixed_start or 1, (e.fixed_start or 1) + 1, (1,), e.weeks) for e in events])
    s.spread(8.0)
    assert len({a.day for a in s.at.values()}) == 4


def test_every_exam_without_a_place_has_its_reason() -> None:
    huge = _exam(50, size=500)  # two rooms seat 105 at most
    shut = _exam(
        51,
        size=20,
        fixed_day=1,
        fixed_start=1,
        fixed_date=MON,
        allowed_dates=(),
        locked=Assignment(51, 1, 1, 2, (3,), frozenset({1})),
    )
    # four exams of 60 seats for one room, one slot and three days: one finds no place, and nobody proved it
    rivals = [_exam(i, size=60, fixed_start=9, dates=DATES[:3], max_rooms=1) for i in (60, 61, 62, 63)]
    inp = _inp([_exam(1), huge, shut, *rivals], blocks=(Block(3, 1, 1, 1, 4),))
    res = solve_dates(inp, solve)
    left = {e.id for e in inp.events} - {a.event_id for a in res.assignments}
    assert {50, 51} < left and len(left) == 3 and res.status == "INFEASIBLE" and res.hard_score == 100
    why = {d.event_ids[0]: d for d in res.diagnoses if d.code in ("no_room", "unplaced")}
    assert set(why) == left
    assert (why[50].params["split_seats"], why[50].params["max_rooms"]) == (105, 2)
    assert why[50].params["rooms_needed"] is None  # all three rooms seat 135
    assert "seat 105 together" in why[50].message
    assert why[51].params["locked_blocked"] == ["A103"] and "blocked at its time" in why[51].message
    rival = why[next(iter(left - {50, 51}))]
    assert rival.params["proven"] is False and "cannot be placed" not in rival.message
    summary = next(d for d in res.diagnoses if d.code == "unplaced_summary")
    assert "found no place in the time given" in summary.message
    texts = {i: planner_text(asdict(d), TextContext()) for i, d in why.items()}
    assert "en çok 105 kişi" in texts[50]["tr"] and "seat 105 at most" in texts[50]["en"]
    assert "A103" in texts[51]["tr"] and "blocked at its time" in texts[51]["en"]
    assert "kanıtlanmadı" in texts[rival.event_ids[0]]["tr"]


def test_strict_runs_store_nothing_and_say_why() -> None:
    rivals = [_exam(i, size=60, fixed_start=9, dates=DATES[:1], max_rooms=1) for i in (1, 2)]
    res = solve_dates(replace(_inp(rivals), best_effort=False), solve)
    assert not res.assignments and res.status in ("INFEASIBLE", "TIMEOUT")
    assert any(d.severity == "error" for d in res.diagnoses)


def test_exams_leave_an_hour_that_lacks_invigilators() -> None:
    """L73: 10 exams of 20 students, five days, any hour of the morning, one invigilator."""
    rooms = tuple(room(i, f"B{i}", 60, exam_capacity=30) for i in range(1, 9))
    staff = {"limit": 1, "students_per_invigilator": 20, "min_per_room": 1, "requested": []}
    exams = [_exam(i, 20, f"PROG:P{i}:Y1", fixed_start=None, share_room=False, max_rooms=1) for i in range(1, 11)]
    exams = [replace(e, earliest_start=1, latest_end=6) for e in exams]

    def crowd(*rules: Constraint, **weights: int) -> int:
        inp = _inp(exams, *rules, rooms=rooms, limit=6.0)
        res = solve_dates(replace(inp, weights={"exam_spread": 10, **weights}), solve)
        assert len(res.assignments) == 10 and res.hard_score == 100
        assert "invigilator_peak" not in res.objective_breakdown
        busy = [(a.date, p) for a in res.assignments for p in range(a.start, a.end + 1)]
        return max(busy.count(x) for x in busy)

    rule = Constraint("invigilator_peak", staff, False)
    assert crowd() > 1 and crowd(rule, invigilator_peak=0) > 1
    assert crowd(rule) == 1
