"""``scoring.soft_terms`` / ``rescore``: a stored timetable is scored again under other weights without its input."""

from __future__ import annotations

from dataclasses import replace

from app.services.soft_compare import comparable_soft
from app.solver.cpsat import solve
from app.solver.model import Constraint
from app.solver.scoring import evaluate, rescore, soft_terms
from app.solver.weights import DEFAULT_WEIGHTS
from tests.solver.conftest import event, make_input, room

QUALITY = {k: v for k, v in DEFAULT_WEIGHTS.items() if not k.startswith("stability")}


def _instance(**weights: int):  # type: ignore[no-untyped-def]
    rooms = (room(1, "A101", 120), room(2, "B102", 60), room(3, "C103", 40, tags=("PC",)))
    events = (
        event(1, size=30, day=1, start=1, preferred_room_ids=(2,), preferred_building="C"),
        event(2, size=35, day=1, start=1, preferred_room_ids=(2,), preferred_building="B"),
        event(3, size=20, day=1, start=2, preferred_room_ids=(3,)),
        event(4, size=40, allowed_days=(1, 2)),
        event(5, size=20, day=3, start=4, kind="exam", cohort_keys=("PROG:X:Y1",)),
        event(6, size=20, day=3, start=6, kind="exam", cohort_keys=("PROG:X:Y1",)),
    )
    rules = (
        Constraint("day_window", {"event_ids": [4], "latest": 1}, False, 3),
        Constraint("room_preference", {"event_ids": [4], "room_ids": [3], "learned": True}, False, 2),
        Constraint("room_forbid", {"event_ids": [2], "room_ids": [1, 2, 3]}, False, 1),
        Constraint("exam_gap", {"min_periods": 3, "kinds": ["exam"]}, False, 2),
        Constraint("max_exams_per_day", {"n": 1, "kinds": ["exam"]}, False, 2),
        Constraint("evening_programs_in_buildings", {"buildings": ["B"]}, False, 1),
        Constraint("same_room_group", {"event_ids": [1, 3]}, False, 1),
    )
    return make_input(rooms, events, constraints=rules, weights=weights)


def test_rescore_equals_a_fresh_evaluation_under_any_weights() -> None:
    inp = _instance()
    res = solve(inp)
    assert res.assignments and res.soft_score < 100
    terms = res.stats["soft_terms"]
    assert len(terms["terms"]) >= 6, terms
    # the run's own weights give the run's own score and breakdown
    assert rescore(terms, terms["weights"]) == (res.soft_score, res.objective_breakdown)
    for change in ({"room_forbid": 0}, {"building_preference": 90}, {"min_capacity_waste": 30, "day_window": 0}):
        ev = evaluate(replace(inp, weights={**QUALITY, **change}), res.assignments)
        assert rescore(terms, change) == (ev.soft_score(), dict(sorted(ev.penalties.items())))


def test_stability_is_not_part_of_the_comparable_score() -> None:
    inp = _instance()
    first = solve(inp)
    moved = replace(first.assignments[0], room_ids=(1,) if first.assignments[0].room_ids != (1,) else (2,))
    again = replace(
        inp,
        previous=(moved, *first.assignments[1:]),
        weights={"stability": 10},
        constraints=(*inp.constraints, Constraint("stability", {}, False, 1)),
    )
    ev = evaluate(again, first.assignments)
    assert ev.penalties["stability_room"] > 0 and ev.soft_score() != first.soft_score
    assert rescore(soft_terms(ev), first.stats["soft_terms"]["weights"])[0] == first.soft_score  # type: ignore[index]


def test_runs_without_stored_terms_keep_their_own_scores() -> None:
    class Run:
        def __init__(self, soft: int, stats: dict) -> None:  # type: ignore[type-arg]
            self.soft_score, self.stats = soft, stats

    res = solve(_instance())
    heavy = solve(_instance(building_preference=60))
    a, b = Run(res.soft_score, res.stats), Run(heavy.soft_score, heavy.stats)
    out = comparable_soft(a, b)  # type: ignore[arg-type]
    assert out["rescored"] and out["before"] == res.soft_score and out["own_after"] == heavy.soft_score
    old = comparable_soft(Run(82, {}), b)  # type: ignore[arg-type]
    assert old == {"before": 82, "after": heavy.soft_score, "rescored": False, "own_after": heavy.soft_score}
    assert rescore(None, {}) is None
