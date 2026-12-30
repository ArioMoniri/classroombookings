"""``room_reserved_for``, ``room_sets``, ``day_preference`` and ``split_rooms_near``: feasible, infeasible with the rule named, soft weight,
and the solver's own penalty equal to the scorer's."""

from __future__ import annotations

from dataclasses import replace

import pytest
from app.ai.catalog import validate_params
from app.solver.constraints.room_sets import units
from app.solver.cpsat import solve
from app.solver.model import Assignment, Constraint
from app.solver.repair import validate
from app.solver.scoring import evaluate
from tests.solver.conftest import assigned, event, make_input, room

MED = ("PROG:tıp:Y1",)


def _agree(res) -> None:  # type: ignore[no-untyped-def]
    """The model's objective is the scorer's penalty (proven optimum)."""
    assert res.status == "OPTIMAL" and res.stats["objective_value"] == res.stats["evaluated_penalty"]


# --------------------------------------------------------------------------- room_reserved_for


def _reserve(hard: bool = True, weight: int = 1, rooms: tuple[int, ...] = (1,)) -> Constraint:
    return Constraint("room_reserved_for", {"cohorts": list(MED), "room_ids": list(rooms)}, hard, weight, id=4)


def _two(**other):  # type: ignore[no-untyped-def]
    """A medicine class and another class at different times; A101 fits both best."""
    return (
        event(1, size=30, day=1, start=1, cohort_keys=MED, label="TIP 101"),
        event(2, size=30, day=1, start=5, label="HUK 101", **other),
    )


def test_reserved_rooms_keep_other_classes_out() -> None:
    rooms = (room(1, "A101", 30), room(2, "A102", 90))
    free = solve(make_input(rooms, _two()))
    assert assigned(free.assignments, 2).room_ids == (1,)
    res = solve(make_input(rooms, _two(), constraints=(_reserve(),)))
    assert res.hard_score == 100 and assigned(res.assignments, 1).room_ids == (1,)
    assert assigned(res.assignments, 2).room_ids == (2,)
    bad = validate(make_input(rooms, _two(), constraints=(_reserve(),)), free.assignments)
    assert [(v.kind, v.event_ids) for v in bad if v.hard] == [("room_reserved_for", [2])]


@pytest.mark.parametrize("locked", [False, True])
def test_a_class_that_only_fits_a_reserved_room_is_left_out_by_name(locked: bool) -> None:
    rooms = (room(1, "A101", 60), room(2, "A102", 20))
    lock = {"locked": Assignment(2, 1, 5, 6, (1,), frozenset(range(1, 15)))} if locked else {}
    res = solve(make_input(rooms, _two(**lock), constraints=(_reserve(),), best_effort=True))
    assert res.hard_score == 100 and res.stats["unplaced_ids"] == [2]
    why = next(d for d in res.diagnoses if d.event_ids == [2] and d.severity == "error")
    assert "room_reserved_for" in why.constraint_kinds and why.params["excluded"].get("reserved") == 1


def test_soft_reservation_follows_its_weight() -> None:
    rooms = (room(1, "A101", 30), room(2, "A102", 90))  # A102 wastes 6 units of ten seats
    waste = Constraint("min_capacity_waste", {"unit": 10}, False, 1)
    for weight, want in ((1, 2), (0, 1)):
        res = solve(make_input(rooms, _two(), constraints=(_reserve(False, weight), waste)))
        assert assigned(res.assignments, 2).room_ids == (want,)
        _agree(res)
    # nowhere else to go: used, counted and explained
    only = solve(make_input(rooms[:1], _two(), constraints=(_reserve(False),)))
    assert only.objective_breakdown["room_reserved_for"] == 20 and only.hard_score == 100


# --------------------------------------------------------------------------- room_sets


def _exam_sets(weight: int = 1, **kw):  # type: ignore[no-untyped-def]
    """An exam of 50 over two rooms: {A1, A2} or {B1, B2}; the cheapest mix would be A1 + B1."""
    rooms = (
        room(1, "A1", 60, exam_capacity=25),
        room(2, "A2", 60, exam_capacity=45),
        room(3, "B1", 60, exam_capacity=25),
        room(4, "B2", 60, exam_capacity=45),
    )
    exam = event(1, size=50, kind="exam", day=1, start=1, max_rooms=2, share_room=True, label="MBG 224")
    rule = Constraint("room_sets", {"event_ids": [1], "room_ids": [1, 2], "other_room_ids": [3, 4]}, False, weight, 9)
    alone = {"split_rooms_near": 0}  # the default about buildings would decide the same choice
    return make_input(rooms, (exam,), constraints=(rule,), weights=alone, **kw)


def test_units_count_rooms_outside_the_better_set() -> None:
    sets = [frozenset({1, 2}), frozenset({3, 4})]
    assert [units(sets, r) for r in ((1, 2), (3,), (1, 3), (1, 2, 3), (1, 9), (8, 9))] == [0, 0, 1, 1, 1, 2]


def test_a_split_exam_stays_in_one_of_the_two_sets() -> None:
    inp = _exam_sets()
    mix = [Assignment(1, 1, 1, 2, (1, 3), frozenset(range(1, 15)))]
    ev = evaluate(inp, mix)
    assert ev.penalties["room_sets"] == 10 and ev.hard_score() == 100
    assert "A1 + A2 or B1 + B2" in next(v.message for v in ev.violations if v.kind == "room_sets")
    res = solve(inp)
    assert set(assigned(res.assignments, 1).room_ids) in ({1, 2}, {3, 4})
    _agree(res)


def test_room_sets_weight_against_empty_seats_and_a_blocked_set() -> None:
    from app.solver.model import Block

    strong, off = _exam_sets(1), _exam_sets(0)
    assert set(assigned(solve(off).assignments, 1).room_ids) == {1, 3}  # no rule: fewest empty seats
    # one room of each set is closed: the wish cannot be met, the exam is still placed and the cost is one room
    blocks = tuple(Block(r, None, 1, 1, 2) for r in (2, 4))
    res = solve(replace(strong, blocks=blocks))
    assert set(assigned(res.assignments, 1).room_ids) == {1, 3} and res.objective_breakdown["room_sets"] == 10
    _agree(res)


def test_a_hard_request_for_soft_kinds_stays_soft_and_is_reported() -> None:
    inp = _exam_sets()
    hard = replace(inp, constraints=tuple(replace(c, hard=True) for c in inp.constraints))
    res = solve(hard)
    assert res.hard_score == 100 and any("cannot be hard" in w for w in res.stats["warnings"])


# --------------------------------------------------------------------------- day_preference


def _day(days: tuple[int, ...], weight: int = 1, **params) -> Constraint:  # type: ignore[no-untyped-def]
    return Constraint("day_preference", {"event_ids": [1], "days": list(days), **params}, False, weight, 3)


def test_a_free_day_follows_the_preferred_weekday() -> None:
    rooms = (room(1, "A101", 60),)
    base = make_input(rooms, (event(1, allowed_days=(1, 2, 3, 4, 5)),))
    for days in ((4,), (2, 3)):
        res = solve(replace(base, constraints=(_day(days),)))
        assert assigned(res.assignments, 1).day in days and "day_preference" not in res.objective_breakdown
        _agree(res)


def test_a_fixed_day_neither_costs_nor_moves() -> None:
    rooms = (room(1, "A101", 60),)
    lock = Assignment(1, 5, 1, 2, (1,), frozenset(range(1, 15)))
    for e in (event(1, day=5, start=1), event(1, day=5, start=1, locked=lock), event(1, start=1, allowed_days=(5,))):
        res = solve(make_input(rooms, (e,), constraints=(_day((1,)),)))
        assert assigned(res.assignments, 1).day == 5 and "day_preference" not in res.objective_breakdown


def test_day_preference_weight_against_another_wish_and_the_learned_weight() -> None:
    """Monday is full; Friday is preferred by the rule, Tuesday by a stronger or weaker day window."""
    rooms = (room(1, "A101", 60),)
    e = event(1, allowed_days=(2, 5), earliest=1, latest=2)
    window = Constraint("day_window", {"event_ids": [1], "earliest": 3, "days": [5]}, False, 1, 8)  # Friday costs 10
    for weight, want in ((3, 5), (1, 2)):
        res = solve(make_input(rooms, (e,), constraints=(_day((5,), weight), window)))
        assert assigned(res.assignments, 1).day == want
        _agree(res)
    learned = evaluate(
        make_input(rooms, (e,), constraints=(_day((5,), 1, learned=True),)),
        [Assignment(1, 2, 1, 2, (1,), frozenset(range(1, 15)))],
    )
    assert learned.penalties["day_preference"] == 2  # below an explicit wish (5)


def test_catalogue_refuses_rules_that_mean_nothing() -> None:
    assert validate_params("room_reserved_for", {"program": "Tıp", "room_ids": [1]}, "hard") == []
    assert validate_params("room_sets", {"event_ids": [1], "room_ids": [1], "other_room_ids": [2]}, "soft") == []
    assert validate_params("day_preference", {"match": "MAT", "days": [1]}, "soft") == []
    for kind, params, hardness in (
        ("room_reserved_for", {"room_ids": [1]}, "hard"),  # nobody named: would close the room to everyone
        ("room_sets", {"event_ids": [1], "room_ids": [1]}, "soft"),
        ("day_preference", {"event_ids": [1]}, "soft"),
        ("day_preference", {"event_ids": [1], "days": [1]}, "hard"),
        ("room_sets", {"event_ids": [1], "room_ids": [1], "other_room_ids": [2]}, "hard"),
    ):
        assert validate_params(kind, params, hardness), (kind, params)


# --------------------------------------------------------------------------- split_rooms_near


def _split_exam(*rules: Constraint, **kw):  # type: ignore[no-untyped-def]
    """An exam of 50 over two rooms.  Fewest empty seats: A1 + D1 (50); inside one building: A1 + A2 (70); B1 is
    between the two (60)."""
    rooms = (
        room(1, "A1", 25, exam_capacity=25),
        room(2, "A2", 45, exam_capacity=45),
        room(3, "D1", 25, exam_capacity=25),
        room(4, "B1", 35, exam_capacity=35),
    )
    exam = event(1, size=50, kind="exam", day=1, start=1, max_rooms=2, share_room=True, label="MBG 224", **kw)
    return make_input(rooms, (exam,), constraints=rules)


def _near(*buildings: str, weight: int = 1) -> Constraint:
    return Constraint("split_rooms_near", {"buildings": list(buildings)}, False, weight, 5)


def test_a_split_exam_stays_in_one_building_or_in_neighbouring_ones() -> None:
    off = solve(replace(_split_exam(), weights={"split_rooms_near": 0}))
    assert set(assigned(off.assignments, 1).room_ids) == {1, 3} and "split_rooms_near" not in off.objective_breakdown
    for inp, want in (
        (_split_exam(), {1, 2}),  # on by default
        (_split_exam(_near("A", "B")), {1, 4}),
        (_split_exam(_near("A", "D"), _near("A", "B")), {1, 3}),  # two neighbour rules add up
    ):
        res = solve(inp)
        assert set(assigned(res.assignments, 1).room_ids) == want and res.hard_score == 100
        assert "split_rooms_near" not in res.objective_breakdown and not res.stats.get("warnings")
        _agree(res)


def test_a_far_split_costs_its_pair_and_is_explained() -> None:
    inp = _split_exam()
    ev = evaluate(inp, [Assignment(1, 1, 1, 2, (1, 3), frozenset(range(1, 15)))])
    assert ev.penalties["split_rooms_near"] == 5 and ev.hard_score() == 100
    assert "buildings A and D" in next(v.message for v in ev.violations if v.kind == "split_rooms_near")
    # no other choice: placed all the same, never a reason to leave the exam out
    res = solve(replace(inp, rooms=(inp.rooms[0], inp.rooms[2])))
    assert set(assigned(res.assignments, 1).room_ids) == {1, 3} and res.objective_breakdown["split_rooms_near"] == 5
    _agree(res)


def test_locked_exams_and_classes_are_left_alone() -> None:
    lock = Assignment(1, 1, 1, 2, (1, 3), frozenset(range(1, 15)))
    res = solve(_split_exam(locked=lock))
    assert assigned(res.assignments, 1).room_ids == (1, 3) and "split_rooms_near" not in res.objective_breakdown
