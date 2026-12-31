"""``invigilator_peak`` (L73): exams leave a crowded time when there are not enough invigilators; soft, reported, and
absent without a known number."""

from __future__ import annotations

from dataclasses import replace

from app.solver.cpsat import solve
from app.solver.model import Assignment, Constraint, SolverInput
from app.solver.repair import evaluate
from tests.solver.conftest import assigned, event, make_input, room

ROOMS = tuple(room(i, f"A{i}", 60, exam_capacity=40) for i in range(1, 7))


def _rule(limit: int = 2, **params: object) -> Constraint:
    base = {"limit": limit, "students_per_invigilator": 40, "min_per_room": 1, "requested": []}
    return Constraint("invigilator_peak", {**base, **params}, False)


def _exams(n: int = 4, *rules: Constraint, **kw: object) -> SolverInput:
    """``n`` exams of 40 students that may sit in the first or the second two periods of a Monday."""
    evs = [event(i, size=40, kind="exam", weeks=(1,), day=1, earliest=1, latest=4, **kw) for i in range(1, n + 1)]
    return make_input(ROOMS, tuple(evs), constraints=rules, weeks=(1,), workers=1)


def _most_at_once(inp: SolverInput) -> int:
    res = solve(inp)
    assert res.hard_score == 100 and len(res.assignments) == len(inp.events)
    ev = evaluate(inp, res.assignments)
    assert ev.penalties.get("invigilator_peak", 0) == res.objective_breakdown.get("invigilator_peak", 0)
    load = {p: sum(a.start <= p <= a.end for a in res.assignments) for p in range(1, 5)}
    return max(load.values())


def test_exams_spread_over_the_times_when_invigilators_are_few() -> None:
    assert _most_at_once(_exams(4, _rule(2))) == 2
    assert _most_at_once(replace(_exams(4, _rule(2)), weights={"invigilator_peak": 0})) >= 2  # off
    assert "invigilator_peak" not in solve(_exams(4)).objective_breakdown  # no number, no rule


def test_a_shortage_that_no_choice_avoids_is_reported_not_refused() -> None:
    inp = _exams(6, _rule(2))
    res = solve(inp)
    assert res.hard_score == 100 and len(res.assignments) == 6
    assert res.objective_breakdown["invigilator_peak"] == 40  # 2 too many over 2 x 2 periods, or as bad
    ev = evaluate(inp, res.assignments)
    texts = [v.message for v in ev.violations if v.kind == "invigilator_peak"]
    assert texts and "invigilators needed at once, 2 known" in texts[0]


def test_the_need_follows_the_students_the_request_and_the_rooms() -> None:
    def cost(e_kw: dict, rooms: tuple[int, ...], limit: int, **params: object) -> int:
        e = event(1, kind="exam", weeks=(1,), day=1, start=1, duration=1, **e_kw)
        inp = make_input(ROOMS, (e,), constraints=(_rule(limit, **params),), weeks=(1,))
        a = Assignment(1, 1, 1, 1, rooms, frozenset({1}))
        return evaluate(inp, [a]).penalties.get("invigilator_peak", 0)

    assert cost({"size": 80, "max_rooms": 3}, (1, 2), 1) == 10  # 80 students: two
    assert cost({"size": 80, "max_rooms": 3}, (1, 2, 3), 1) == 20  # three rooms: three
    assert cost({"size": 30}, (1,), 1) == 0
    assert cost({"size": 30}, (1,), 1, requested=[[1, 4]]) == 30


def test_a_split_exam_takes_fewer_rooms_when_each_needs_somebody() -> None:
    rooms = (*(room(i, f"A{i}", 60, exam_capacity=30) for i in range(1, 4)), room(9, "A9", 200, exam_capacity=100))
    e = event(1, size=90, kind="exam", weeks=(1,), day=1, start=1, max_rooms=3)
    few = {"limit": 1, "students_per_invigilator": 90}
    inp = make_input(rooms, (e,), constraints=(_rule(**few),), weeks=(1,), workers=1)
    inp = replace(inp, weights={"min_capacity_waste": 1})
    free = solve(replace(inp, constraints=()))
    assert len(assigned(free.assignments, 1).room_ids) == 3  # no empty seat
    res = solve(inp)
    assert assigned(res.assignments, 1).room_ids == (9,) and "invigilator_peak" not in res.objective_breakdown


def test_exams_that_share_a_room_are_counted_together() -> None:
    evs = tuple(event(i, size=20, kind="exam", weeks=(1,), day=1, start=1, share_room=True) for i in (1, 2, 3, 4))
    inp = make_input(ROOMS, evs, constraints=(_rule(2),), weeks=(1,), workers=1)
    res = solve(inp)
    assert "invigilator_peak" not in res.objective_breakdown  # 80 students: two invigilators
    ev = evaluate(replace(inp, constraints=(_rule(1),)), res.assignments)
    assert ev.penalties["invigilator_peak"] == 20
