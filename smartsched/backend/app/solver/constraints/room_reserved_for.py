"""``room_reserved_for``: the listed rooms are only for the selected classes ("A 201 and A 203 only for Medicine").

Params: a selector (``program`` / ``cohorts`` / ``event_ids`` / ``instructors`` / ``match``: who may use the rooms),
``room_ids`` and optional ``kinds`` (the rule then concerns only courses or only exams).  Hard = every other class
loses these rooms; soft = penalty 1 per reserved room used by another class.  Without a selector the rule names
nobody and has no effect.  The selected classes stay free to use other rooms (that is a ``room_pin``).
"""

from __future__ import annotations

from app.solver.constraints._common import int_list, is_targeted, select_events, str_list
from app.solver.context import ModelContext
from app.solver.domains import Domains
from app.solver.evaluate import Evaluation
from app.solver.model import Constraint, Event, SolverInput
from app.solver.weights import constraint_weight

KIND = "room_reserved_for"


def outsiders(inp: SolverInput, c: Constraint) -> list[Event]:
    """The events that may not use the reserved rooms."""
    if not is_targeted(c) or not int_list(c.params, "room_ids"):
        return []
    inside = {e.id for e in select_events(inp, c.params)}
    kinds = set(str_list(c.params, "kinds") + str_list(c.params, "kind"))
    return [e for e in inp.events if e.needs_room and e.id not in inside and (not kinds or e.kind in kinds)]


def prune(doms: Domains, c: Constraint) -> None:
    if not c.hard:
        return
    for event in outsiders(doms.inp, c):
        for rid in int_list(c.params, "room_ids"):
            doms.domain(event.id).remove_room(rid, f"room is reserved for other classes ({KIND} #{c.id})")


def apply(ctx: ModelContext, c: Constraint) -> None:
    if c.hard:
        return
    w = constraint_weight(ctx.inp.weights, KIND, c.weight)
    for event in outsiders(ctx.inp, c):
        for rid in dict.fromkeys(int_list(c.params, "room_ids")):
            lit = ctx.room_use(event.id, rid)
            if lit is not None:
                ctx.add_penalty(KIND, lit, 1, w)


def score(ev: Evaluation, c: Constraint) -> None:
    w = constraint_weight(ev.inp.weights, KIND, c.weight)
    reserved = frozenset(int_list(c.params, "room_ids"))
    for event in outsiders(ev.inp, c):
        if not c.hard:
            ev.add_bound(KIND, min(len(reserved), max(1, event.max_rooms)) * w)
        for room in ev.rooms_of(event.id):
            if room.id not in reserved:
                continue
            msg = f"{event.label} uses {room.code}, which is reserved for other classes"
            if c.hard:
                ev.hard(KIND, [event.id], msg, [room.id])
            else:
                ev.soft(KIND, [event.id], msg, w, [room.id])


__all__ = ["KIND", "apply", "outsiders", "prune", "score"]
