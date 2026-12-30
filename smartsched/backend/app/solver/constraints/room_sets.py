"""``room_sets``: the class should sit in one of two room sets ("A 101 + A 106, or B 202 + B 203"); always soft.

Params: a selector, ``room_ids`` (the first set) and ``other_room_ids`` (the second set).  Penalty 1 per used room
outside the set that fits best, so a class split over rooms of both sets pays, and a class that needs only some rooms
of a set does not.  Which of the two sets is used costs nothing (an order is a ``room_preference``).
"""

from __future__ import annotations

from collections.abc import Iterable

from app.solver.constraints._common import int_list, is_targeted, select_events
from app.solver.context import HintView, ModelContext
from app.solver.evaluate import Evaluation
from app.solver.model import Constraint, Event, SolverInput
from app.solver.weights import constraint_weight

KIND = "room_sets"


def sets_of(c: Constraint) -> list[frozenset[int]]:
    found = [frozenset(int_list(c.params, k)) for k in ("room_ids", "other_room_ids")]
    return [s for s in found if s]


def units(sets: list[frozenset[int]], used: Iterable[int]) -> int:
    rooms = set(used)
    return min(len(rooms - s) for s in sets)


def _events(inp: SolverInput, c: Constraint) -> list[Event]:
    return [e for e in select_events(inp, c.params) if e.needs_room] if is_targeted(c) and sets_of(c) else []


def apply(ctx: ModelContext, c: Constraint) -> None:
    w = constraint_weight(ctx.inp.weights, KIND, c.weight)
    sets = sets_of(c)
    for event in _events(ctx.inp, c):
        eid = event.id
        uses = {r: z for r in ctx.domain(eid).rooms if (z := ctx.room_use(eid, r)) is not None}
        either = frozenset().union(*sets)
        if len(sets) == 1 or event.max_rooms <= 1:
            for r, z in uses.items():
                if r not in either:
                    ctx.add_penalty(KIND, z, 1, w)
            continue
        first, second = sets
        pick = ctx.new_bool(f"set_{c.id}_{eid}")  # 1 = the second set is the one that counts

        def second_fits(h: HintView, eid: int = eid, a: frozenset[int] = first, b: frozenset[int] = second) -> int:
            used = h.rooms(eid)
            return int(len(used - b) < len(used - a))

        ctx.derive(pick, second_fits)
        for r, z in uses.items():
            if r not in either:
                ctx.add_penalty(KIND, z, 1, w)
            elif r not in second:
                ctx.add_penalty(KIND, ctx.and_lit(z, pick), 1, w)
            elif r not in first:
                ctx.add_penalty(KIND, ctx.and_lit(z, pick.Not()), 1, w)


def score(ev: Evaluation, c: Constraint) -> None:
    w = constraint_weight(ev.inp.weights, KIND, c.weight)
    sets = sets_of(c)
    for event in _events(ev.inp, c):
        ev.add_bound(KIND, max(1, event.max_rooms) * w)
        used = ev.rooms_of(event.id)
        n = units(sets, (r.id for r in used)) if used else 0
        if n:
            names = " or ".join(
                " + ".join(ev.rooms_by_id[r].code for r in sorted(s) if r in ev.rooms_by_id) for s in sets
            )
            where = " + ".join(r.code for r in used)
            ev.soft(KIND, [event.id], f"{event.label} is in {where}; wanted {names}", n * w, [r.id for r in used])


__all__ = ["KIND", "apply", "score", "sets_of", "units"]
