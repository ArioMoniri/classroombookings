"""``split_rooms_near``: the rooms of a split exam sit in one building or in neighbouring ones.

On by default (weight 5) for every exam whose rooms the solver chooses and that may use several.  Penalty 1 for each
pair of the exam's buildings that are not neighbours.  The database knows no distances, so neighbours are what the
planner says: every rule of this kind may name ``buildings`` that stand next to each other, and each pair of one rule's
list is near (A + B in one rule and B + C in another leave A and C apart).  A rule that names exams counts for them on
top of the default.  Always soft; weight 0 = off.
"""

from __future__ import annotations

from itertools import combinations

from app.solver.constraints._common import select_events, str_list
from app.solver.context import HintView, ModelContext
from app.solver.evaluate import Evaluation
from app.solver.model import Constraint, Event, SolverInput
from app.solver.weights import constraint_weight

KIND = "split_rooms_near"


def near_pairs(inp: SolverInput) -> set[tuple[str, str]]:
    """Neighbouring buildings, each pair in sorted order."""
    rules = [sorted(set(str_list(c.params, "buildings"))) for c in inp.constraints if c.kind == KIND]
    return {p for names in rules for p in combinations(names, 2)}


def far_pairs(buildings: set[str], near: set[tuple[str, str]]) -> list[tuple[str, str]]:
    return [p for p in combinations(sorted(buildings), 2) if p not in near]


def _events(inp: SolverInput, c: Constraint) -> list[Event]:
    return [
        e
        for e in select_events(inp, c.params)
        if e.kind == "exam" and e.needs_room and e.max_rooms > 1 and e.locked is None
    ]


def apply(ctx: ModelContext, c: Constraint) -> None:
    w = constraint_weight(ctx.inp.weights, KIND, c.weight)
    if w <= 0:
        return
    near = near_pairs(ctx.inp)
    building = {r.id: r.building for r in ctx.inp.rooms}
    for event in _events(ctx.inp, c):
        uses: dict[str, list[tuple[int, object]]] = {}
        for rid in ctx.domain(event.id).rooms:
            if (z := ctx.room_use(event.id, rid)) is not None:
                uses.setdefault(building[rid], []).append((rid, z))
        far = far_pairs(set(uses), near)
        inside = {}
        for name in sorted({b for p in far for b in p}):
            used = ctx.new_bool(f"in_{c.id}_{event.id}_{name}")
            ctx.model.AddMaxEquality(used, [1 if z is True else z for _rid, z in uses[name]])
            ids = frozenset(rid for rid, _z in uses[name])

            def in_building(h: HintView, eid: int = event.id, ids: frozenset[int] = ids) -> int:
                return int(bool(h.rooms(eid) & ids))

            ctx.derive(used, in_building)
            inside[name] = used
        for a, b in far:
            ctx.add_penalty(KIND, ctx.and_lit(inside[a], inside[b]), 1, w)


def score(ev: Evaluation, c: Constraint) -> None:
    w = constraint_weight(ev.inp.weights, KIND, c.weight)
    if w <= 0:
        return
    near = near_pairs(ev.inp)
    n = len({r.building for r in ev.inp.rooms})
    for event in _events(ev.inp, c):
        most = min(event.max_rooms, n)
        ev.add_bound(KIND, most * (most - 1) // 2 * w)
        rooms = ev.rooms_of(event.id)
        far = far_pairs({r.building for r in rooms}, near)
        if far:
            where = " and ".join(sorted({b for p in far for b in p}))
            msg = f"{event.label} is split over the buildings {where}, which are not neighbours"
            ev.soft(KIND, [event.id], msg, len(far) * w, [r.id for r in rooms])


__all__ = ["KIND", "apply", "far_pairs", "near_pairs", "score"]
