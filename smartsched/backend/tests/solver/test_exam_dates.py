"""Exam dates inside a window (roadmap AS-19): the calendar axis, hard rules first, then spread and seat peak."""

from __future__ import annotations

from dataclasses import replace
from datetime import date, timedelta
from itertools import combinations

from app.solver.constraints.exam_spread import units
from app.solver.constraints.seat_peak import target
from app.solver.cpsat import solve
from app.solver.datewindow import has_windows, settle, solve_dates, to_calendar
from app.solver.model import Assignment, Block, Constraint, Event, SolverInput
from app.solver.scoring import evaluate
from tests.solver.conftest import make_input, room

MON = date(2026, 6, 1)
WEIGHTS = {"exam_spread": 10, "seat_peak": 2}
ROOMS = tuple(room(i, f"A10{i}", 120, exam_capacity=60) for i in (1, 2))


def _dates(*weeks: int, days: int = 5) -> tuple[tuple[int, date], ...]:
    return tuple((w, MON + timedelta(days=7 * (w - 1) + d)) for w in weeks for d in range(days))


def _exam(id: int, cohort: str = "PROG:A:Y1", size: int = 30, dates=None, **kw) -> Event:  # type: ignore[no-untyped-def]
    dates = _dates(1, 2) if dates is None else dates
    base = {
        "kind": "exam",
        "label": f"SINAV {id}",
        "size": size,
        "duration": 2,
        "weeks": frozenset({dates[0][0]}),
        "fixed_day": None,
        "fixed_start": None,
        "allowed_days": frozenset(d.isoweekday() for w, d in dates if w == dates[0][0]),
        "allowed_dates": dates,
        "latest_end": 10,
        "cohort_keys": frozenset({cohort}),
        "share_room": True,
    }
    return Event(id=id, **{**base, **kw})


def _dated(id: int, day: date, start: int, week: int = 1, **kw) -> Event:  # type: ignore[no-untyped-def]
    return _exam(
        id,
        dates=((week, day),),
        **{
            "fixed_day": day.isoweekday(),
            "fixed_start": start,
            "fixed_date": day,
            "allowed_dates": (),
            **kw,
        },
    )


def _inp(events: list[Event], *constraints: Constraint, **kw) -> SolverInput:  # type: ignore[no-untyped-def]
    return replace(
        make_input(ROOMS, tuple(events), workers=1), constraints=constraints, weeks=(1, 2), weights=WEIGHTS, **kw
    )


def _at(res) -> dict[int, Assignment]:  # type: ignore[no-untyped-def]
    return {a.event_id: a for a in res.assignments}


def test_a_cohorts_exams_spread_over_the_window() -> None:
    inp = _inp([_exam(i) for i in range(1, 11)])
    assert has_windows(inp)
    res = solve_dates(inp, solve)
    assert res.status in ("OPTIMAL", "FEASIBLE") and res.hard_score == 100
    at = _at(res)
    assert len({a.date for a in at.values()}) == 10  # ten exams, ten days: one a day, both weeks used
    for a in at.values():
        assert a.date is not None and a.date.isoweekday() == a.day
        assert a.weeks == frozenset({1 + (a.date - MON).days // 7})
    assert res.objective_breakdown.get("exam_spread", 0) == res.objective_breakdown.get("seat_peak", 0) == 0
    assert [(a.event_id, a.date, a.start, a.room_ids) for a in solve_dates(inp, solve).assignments] == [
        (a.event_id, a.date, a.start, a.room_ids) for a in res.assignments
    ]


def test_the_seat_peak_moves_other_cohorts_off_the_busy_day() -> None:
    dates = _dates(1, days=2)
    events = [_exam(i, f"PROG:P{i}:Y1", size=40, dates=dates) for i in range(1, 5)]
    res = solve_dates(_inp([*events, _dated(9, MON, 1, size=80, cohort="PROG:Q:Y1", max_rooms=2)]), solve)
    per_day = {d: sum(1 for a in res.assignments if a.date == d) for _w, d in dates}
    assert per_day == {MON: 2, MON + timedelta(days=1): 3}  # 80 + 40 against 3 x 40
    assert res.objective_breakdown.get("seat_peak", 0) == 0


def test_dated_exams_blocks_and_closed_rooms_hold_on_their_date_only() -> None:
    dates = _dates(1, 2, days=1)  # the Mondays of two weeks
    closed = Constraint("room_closed", {"room_id": 2, "day": 1, "weeks": [2]}, True, id=5)
    inp = _inp(
        [_dated(1, MON, 1), _exam(2, dates=dates, fixed_start=1)],
        closed,
        blocks=(Block(1, 2, 1, 1, 3),),
    )
    # week 1 clashes with the cohort's dated exam at P1; week 2 has room 1 blocked and room 2 closed
    res = solve_dates(inp, solve)
    assert res.status == "INFEASIBLE" and any(2 in d.event_ids for d in res.diagnoses)
    assert not any("day 8" in d.message for d in res.diagnoses)  # weekdays in the texts, no calendar index
    res = solve_dates(replace(inp, constraints=()), solve)
    a = _at(res)[2]
    assert (a.date, a.weeks, a.day, a.room_ids) == (MON + timedelta(days=7), frozenset({2}), 1, (2,))
    assert _at(res)[1].date == MON


def test_hard_exam_rules_come_before_the_soft_goals() -> None:
    dates = _dates(1, days=2)
    limit = Constraint("max_exams_per_day", {"n": 2}, True, id=1)
    gap = Constraint("exam_gap", {"min_periods": 2}, True, id=2)
    res = solve_dates(_inp([_exam(i, dates=dates) for i in range(1, 5)], limit, gap), solve)
    assert res.hard_score == 100 and res.status in ("OPTIMAL", "FEASIBLE")
    for a, b in combinations(res.assignments, 2):
        if a.date == b.date:
            assert max(b.start - a.end, a.start - b.end) - 1 >= 2
    # a fifth exam cannot fit under the limit: the run says so instead of breaking it
    res = solve_dates(_inp([_exam(i, dates=dates) for i in range(1, 6)], limit, gap), solve)
    assert res.status == "INFEASIBLE"
    assert any("max_exams_per_day" in d.constraint_kinds for d in res.diagnoses), res.diagnoses


def test_the_soft_weights_decide_between_spread_and_nothing() -> None:
    dates = _dates(1, days=2)
    events = [_exam(i, dates=dates) for i in range(1, 4)]
    placed = [Assignment(i, 1, 2 * i - 1, 2 * i, (1,), frozenset({1}), MON) for i in range(1, 4)]
    cal, _axis = to_calendar(_inp(events))
    assert evaluate(cal, placed).penalties["exam_spread"] == units(3) * 10 == 30
    off = replace(cal, weights={})
    assert "exam_spread" not in evaluate(off, placed).penalties and "seat_peak" not in evaluate(off, placed).penalties
    assert [units(n) for n in range(5)] == [0, 0, 1, 3, 5]


def test_target_is_what_no_plan_can_beat() -> None:
    cal, _axis = to_calendar(_inp([_exam(1, size=50), _exam(2, size=10), _dated(3, MON, 1, size=70)]))
    assert target(cal) == 70


def test_a_settled_exam_keeps_its_date() -> None:
    inp = _inp([_exam(1), _exam(2)])
    first = _at(solve_dates(inp, solve))[1]
    one, two = settle(inp.events, [first])
    assert (one.fixed_date, one.fixed_start, one.weeks, one.allowed_dates) == (
        first.date,
        first.start,
        first.weeks,
        (),
    )
    assert two.allowed_dates  # no placement: still open
