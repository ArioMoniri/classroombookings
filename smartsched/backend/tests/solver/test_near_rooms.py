"""The relaxation's first stage offers each class only the rooms near its size; the full model starts from its result."""

from __future__ import annotations

from app.solver.build import prepare
from app.solver.cpsat import solve
from app.solver.domains import near_domains
from app.solver.model import Assignment, SolverInput
from tests.solver.conftest import event, make_input, room

ROOMS = tuple(room(i, f"{'AB'[i % 2]}{i}", 20 + 5 * i, building="AB"[i % 2]) for i in range(1, 31))  # 25 .. 170 seats


def test_a_class_keeps_the_rooms_near_its_size_and_the_ones_it_asked_for() -> None:
    lock = Assignment(3, 1, 1, 2, (30,), frozenset(range(1, 15)))
    inp = make_input(
        ROOMS,
        (
            event(1, size=60, day=1, start=1, preferred_room_ids=(29,), preferred_building="B"),
            event(2, size=60, day=1, start=5),
            event(3, size=60, day=1, start=1, locked=lock),
        ),
    )
    doms = prepare(inp).doms
    near = near_domains(doms, {2: (30,)}, k=4)
    assert near is not None
    assert near.domain(2).rooms == [8, 9, 10, 11, 30]  # 60 .. 75 seats and the warm start's room
    assert {29, 8, 9, 10, 11} < set(near.domain(1).rooms)
    assert sum(r % 2 for r in near.domain(1).rooms) >= 4  # the four nearest rooms of building B too
    assert near.domain(3).rooms == doms.domain(3).rooms and len(doms.domain(2).rooms) == 23  # the input is untouched
    assert near_domains(doms, {}, k=30) is None  # nothing to gain: no second model


def _crowded() -> SolverInput:
    """31 classes at one time in 30 rooms: one cannot be placed, whatever the rooms."""
    events = tuple(event(i, size=20 + 4 * i % 100, day=1, start=1, label=f"DRS {i}") for i in range(1, 32))
    return make_input(ROOMS, events, best_effort=True, workers=1, time_limit_s=6.0)


def test_the_full_model_places_what_twelve_rooms_each_cannot() -> None:
    inp = _crowded()
    res = solve(inp)
    assert res.hard_score == 100 and res.stats["relax_near_placed"] <= res.stats["placed"] == 30
    assert res.stats["relax_optimal"] is True  # only the full model may prove a class impossible
    again = solve(inp)
    assert [(a.event_id, a.room_ids) for a in again.assignments] == [(a.event_id, a.room_ids) for a in res.assignments]
