"""``invigilator_peak``: not more invigilators needed at one time than there are (docs/ROADMAP.md L73).

Invigilators are assigned after the exam run (``app/solver/invigilation.py``), where a shortage is reported, never
refused.  So this is a soft goal here too: one unit per period and per invigilator needed beyond ``limit``.  The need
is counted as the invigilator plan counts it at the least (``students_per_invigilator``, ``min_per_room``, the number
an exam asks for), and exams that may share a room are counted by their students together.  The rooms an exam uses
beyond its first ones count when its time is given; for an exam whose time the solver chooses, the least number does.

Params (written by the bridge from the term's last invigilator plan; without one the rule does not exist, a limit is
never guessed): ``limit``, ``students_per_invigilator``, ``min_per_room``, ``requested`` ([[event id, number], ...]).
Weight 0 = off.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from typing import Any

from app.solver.context import HintView, ModelContext
from app.solver.domains import is_input_fixed
from app.solver.evaluate import Evaluation
from app.solver.model import Constraint, Event, SolverInput
from app.solver.weights import constraint_weight

KIND = "invigilator_peak"


@dataclass(frozen=True)
class Staffing:
    limit: int
    students: int  # per invigilator
    per_room: int
    requested: dict[int, int]

    def least(self, e: Event) -> int:
        """Invigilators of an exam that shares no room, in the fewest rooms it may use."""
        rooms = len(e.locked.room_ids) if e.locked is not None else max(1, e.min_rooms)
        return max(self.by_rooms(rooms), -(-e.size // self.students), self.requested.get(e.id, 0))

    def by_rooms(self, rooms: int) -> int:
        return self.per_room * rooms


def staffing(c: Constraint) -> Staffing | None:
    limit, students = (int(c.params.get(k) or 0) for k in ("limit", "students_per_invigilator"))
    if limit < 1 or students < 1:
        return None
    pairs = {int(i): int(n) for i, n in c.params.get("requested") or ()}
    return Staffing(limit, students, max(0, int(c.params.get("min_per_room") or 0)), pairs)


def _exams(inp: SolverInput) -> list[Event]:
    return [e for e in inp.events if e.kind == "exam" and e.needs_room]


def _over(whole: int, shared_students: int, s: Staffing) -> int:
    return max(0, whole + -(-shared_students // s.students) - s.limit)


def apply(ctx: ModelContext, c: Constraint) -> None:
    w = constraint_weight(ctx.inp.weights, KIND, c.weight)
    s = staffing(c)
    if w <= 0 or s is None:
        return
    inp = ctx.inp
    #: per slot: (variable, units each, its largest value); a unit is 1 / students_per_invigilator of a person
    slots: dict[tuple[int, int, int], list[tuple[Any, int, int]]] = defaultdict(list)
    for e in _exams(inp):
        units = e.size if e.share_room else s.least(e) * s.students
        extra = None if e.share_room or e.locked is not None or not is_input_fixed(e) else _extra_rooms(ctx, e, s)
        for day in inp.days:
            for p in range(1, inp.periods_per_day + 1):
                on = ctx.occupies(e.id, day, p)
                if on is None:
                    continue
                for wk in e.weeks:
                    slots[(wk, day, p)].append((on, units, 1))
                    if extra is not None:
                        slots[(wk, day, p)].append((extra[0], s.students, extra[1]))
    same: dict[tuple[tuple[int, int], ...], int] = defaultdict(int)  # equal periods are one variable
    kept: dict[tuple[tuple[int, int], ...], tuple[list[tuple[Any, int]], int]] = {}
    for parts in slots.values():
        most = sum(n * top for _x, n, top in parts)
        if most <= s.limit * s.students:
            continue
        key = tuple(sorted((-1 if x is True else x.Index(), n) for x, n, _top in parts))
        same[key] += 1
        kept[key] = [(x, n) for x, n, _top in parts], most
    for key, periods in same.items():
        items, most = kept[key]
        over = ctx.new_int("invigilators", 0, -(-(most - s.limit * s.students) // s.students))
        load = sum(n if x is True else n * x for x, n in items)
        ctx.model.Add(s.students * over >= load - s.limit * s.students)
        ctx.derive(over, _value(ctx, items, s))
        ctx.add_penalty(KIND, over, periods, w)


def _value(ctx: ModelContext, items: list[tuple[Any, int]], s: Staffing) -> Any:
    def fn(h: HintView) -> int:
        load = sum(n * ctx.lit_value(x, h) for x, n in items)
        return max(0, -(-(load - s.limit * s.students) // s.students))

    return fn


def _extra_rooms(ctx: ModelContext, e: Event, s: Staffing) -> tuple[Any, int] | None:
    """Invigilators beyond :meth:`Staffing.least` that the exam's further rooms need, and how many at most."""
    least, most = s.least(e), s.by_rooms(e.max_rooms)
    if most <= least:
        return None
    uses = [z for r in ctx.inp.rooms if (z := ctx.room_use(e.id, r.id)) is not None]
    extra = ctx.new_int(f"invigilators_{e.id}", 0, most - least)
    ctx.model.Add(extra >= s.per_room * sum(1 if z is True else z for z in uses) - least)
    ctx.derive(extra, lambda h: max(0, s.by_rooms(len(h.rooms(e.id))) - least))
    return extra, most - least


def needed(ev: Evaluation, s: Staffing) -> dict[tuple[int, int, int], tuple[int, int, list[int]]]:
    """(week, day, period) -> (invigilators of the exams on their own, students of the sharing ones, the exams)."""
    out: dict[tuple[int, int, int], tuple[int, int, list[int]]] = {}
    for e in _exams(ev.inp):
        t = ev.time_of(e.id)
        if t is None:
            continue
        own = s.least(e)
        if e.locked is None and is_input_fixed(e):
            own = max(own, s.by_rooms(len(ev.rooms_of(e.id))))
        for wk in e.weeks:
            for p in range(t.start, t.start + t.duration):
                a, b, ids = out.get((wk, t.day, p), (0, 0, []))
                key = (wk, t.day, p)
                out[key] = (a, b + e.size, [*ids, e.id]) if e.share_room else (a + own, b, [*ids, e.id])
    return out


def score(ev: Evaluation, c: Constraint) -> None:
    w = constraint_weight(ev.inp.weights, KIND, c.weight)
    s = staffing(c)
    if w <= 0 or s is None:
        return
    days: dict[tuple[int, int], list[tuple[int, int, list[int]]]] = defaultdict(list)
    for (wk, day, p), (own, shared, ids) in sorted(needed(ev, s).items()):
        ev.add_bound(KIND, (own + -(-shared // s.students)) * w)
        if n := _over(own, shared, s):
            days[(wk, day)].append((n, p, ids))
    for (wk, day), rows in days.items():
        n, p, ids = max(rows, key=lambda x: (x[0], -x[1]))
        msg = f"week {wk} day {day} period {p}: at least {s.limit + n} invigilators needed at once, {s.limit} known"
        ev.soft(KIND, sorted(ids), msg, sum(x[0] for x in rows) * w)


__all__ = ["KIND", "Staffing", "apply", "needed", "score", "staffing"]
