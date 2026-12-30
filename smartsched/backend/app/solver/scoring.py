"""``evaluate(inp, assignments)``: run every constraint kind's ``score`` on a finished timetable."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import replace
from typing import Any

from app.solver.constraints import HANDLERS, effective_constraints, waived_rules
from app.solver.domains import normalize_input
from app.solver.evaluate import Evaluation, index_assignments
from app.solver.model import Assignment, SolverInput
from app.solver.weights import DEFAULT_WEIGHTS, base_weight


def evaluate(inp: SolverInput, assignments: list[Assignment] | tuple[Assignment, ...]) -> Evaluation:
    inp = normalize_input(inp)
    constraints, _warnings, soft = effective_constraints(inp)
    rooms_by_id = {r.id: r for r in inp.rooms}
    events_by_id = {e.id: e for e in inp.events}
    ev = Evaluation(
        inp,
        index_assignments(assignments),
        rooms_by_id,
        events_by_id,
        soft_structural=soft,
        waived=tuple(waived_rules(constraints)),
    )
    seen: set[int] = set()
    for a in assignments:
        if a.event_id in seen:
            ev.hard("unassigned", [a.event_id], f"event #{a.event_id} has more than one assignment")
        seen.add(a.event_id)
        if a.event_id not in events_by_id:
            ev.hard("unassigned", [a.event_id], f"assignment refers to unknown event #{a.event_id}")
            continue
        event = events_by_id[a.event_id]
        for r in a.room_ids:
            if r not in rooms_by_id:
                ev.hard("unassigned", [a.event_id], f"{event.label} refers to unknown room #{r}", [r])
        if event.needs_room and not a.room_ids:
            ev.hard("unassigned", [a.event_id], f"{event.label} has no room")
        if not event.needs_room and a.room_ids:
            ev.hard(
                "unassigned",
                [a.event_id],
                f"{event.label} does not need a room but occupies {list(a.room_ids)}",
                list(a.room_ids),
            )
    for e in inp.events:
        if e.id not in ev.by_event:
            ev.hard("unassigned", [e.id], f"{e.label} is not scheduled")
    for c in constraints:
        HANDLERS[c.kind].score(ev, c)
    return ev


#: distance to the previous timetable, not quality: only a re-solve has these terms, so scores leave them out
NOT_QUALITY = ("stability", "stability_room", "stability_time")


def soft_terms(ev: Evaluation) -> dict[str, Any]:
    """``{"terms": {weight name: [penalty, worst case]}, "weights": {weight name: weight}}`` of an evaluated
    timetable, the terms counted at weight 1.  Every soft penalty and its worst case are proportional to the weight of
    its name, so :func:`rescore` gives the exact soft score under any other weights without the input."""
    terms: dict[str, list[int]] = {}
    names = [n for n in DEFAULT_WEIGHTS if n not in NOT_QUALITY]
    for name in names:
        inp = replace(ev.inp, weights={**dict.fromkeys(DEFAULT_WEIGHTS, 0), name: 1})
        one = Evaluation(inp, ev.by_event, ev.rooms_by_id, ev.events_by_id, soft_structural=ev.soft_structural)
        kind = name.removeprefix("learned_")
        for c in effective_constraints(inp)[0]:
            if c.kind == kind and not c.hard:
                HANDLERS[kind].score(one, c)
        penalty, bound = sum(one.penalties.values()), sum(one.bounds.values())
        if penalty or bound:
            terms[name] = [penalty, bound]
    return {"terms": terms, "weights": {n: base_weight(ev.inp.weights, n) for n in names}}


def rescore(terms: Mapping[str, Any] | None, weights: Mapping[str, int] | None) -> tuple[int, dict[str, int]] | None:
    """``(soft score, penalty per rule kind)`` of a stored :func:`soft_terms` under ``weights``; ``None`` without
    stored terms (a run solved before they were kept, an imported timetable)."""
    if not terms or not isinstance(terms.get("terms"), Mapping) or weights is None:
        return None
    total = bound = 0
    kinds: dict[str, int] = {}
    for name, (penalty, worst) in terms["terms"].items():
        w = base_weight(weights, name)
        total += int(penalty) * w
        bound += int(worst) * w
        if penalty and w:
            kind = str(name).removeprefix("learned_")
            kinds[kind] = kinds.get(kind, 0) + int(penalty) * w
    score = 100 if bound <= 0 else max(0, min(100, round(100 * (1 - total / bound))))
    return score, dict(sorted(kinds.items()))


__all__ = ["evaluate", "rescore", "soft_terms"]
