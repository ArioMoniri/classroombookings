"""``seat_peak``: keep the busiest exam day low (docs/ROADMAP.md AS-19).

The load of a day is the number of students who sit an exam on it.  One unit per started block of ``SEAT_UNIT``
students by which the busiest day exceeds the target; the target is what no choice can beat: the largest of the busiest
day's *dated* exams, the largest exam and the average over the days in use.

Counts only when the solver chooses the day of at least one exam.  Always soft; the base weight defaults to
**0 = off** (``Handler.off_at_zero_weight``), the bridge turns it on together with exam date choice
(``schedule_exam_dates``).  No params.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Callable
from typing import Any

from app.solver.constraints._exam_days import exams, free_day
from app.solver.context import HintView, ModelContext
from app.solver.evaluate import Evaluation
from app.solver.model import Constraint, SolverInput
from app.solver.weights import constraint_weight

KIND = "seat_peak"
#: students per penalty unit (a small lecture room)
SEAT_UNIT = 25

type Slot = tuple[int, int]  # (week, day)


def _slots(inp: SolverInput) -> list[Slot]:
    """The (week, day) pairs an exam may use."""
    out: set[Slot] = set()
    for e in exams(inp):
        fixed = e.locked.day if e.locked is not None else e.fixed_day
        days = [fixed] if fixed is not None else [d for d in inp.days if d in e.allowed_days]
        out |= {(w, d) for w in e.weeks for d in days}
    return sorted(out)


def target(inp: SolverInput) -> int:
    """Students on the busiest day that no choice of days can undercut."""
    dated: dict[Slot, int] = defaultdict(int)
    total = largest = 0
    for e in exams(inp):
        total += e.size * len(e.weeks)
        largest = max(largest, e.size)
        if not free_day(e):
            day = e.locked.day if e.locked is not None else e.fixed_day
            for w in e.weeks if day is not None else ():
                dated[(w, int(day))] += e.size  # type: ignore[arg-type]
    n = max(1, len(_slots(inp)))
    return max(max(dated.values(), default=0), largest, -(-total // n))


def _over(load: int, goal: int) -> int:
    return max(0, -(-(load - goal) // SEAT_UNIT))


def _eval(ctx: ModelContext, loads: list[tuple[int, list[tuple[Any, int]]]], goal: int) -> Callable[[HintView], int]:
    def fn(h: HintView) -> int:
        busiest = max(const + sum(ctx.lit_value(x, h) * n for x, n in items) for const, items in loads)
        return _over(busiest, goal)

    return fn


def apply(ctx: ModelContext, c: Constraint) -> None:
    inp = ctx.inp
    w = constraint_weight(inp.weights, KIND, c.weight)
    if w <= 0 or not any(free_day(e) for e in exams(inp)):
        return
    goal = target(inp)
    loads: list[tuple[int, list[tuple[Any, int]]]] = []
    top = 0
    for week, day in _slots(inp):
        lits = [(ctx.on_day(e.id, day), e.size) for e in exams(inp) if week in e.weeks and e.size > 0]
        const = sum(n for x, n in lits if x is True)
        items = [(x, n) for x, n in lits if x is not None and x is not True]
        highest = const + sum(n for _x, n in items)
        if highest > goal:
            loads.append((const, items))
            top = max(top, highest)
    if not loads:
        return
    over = ctx.new_int("seat_peak", 0, _over(top, goal))
    for const, items in loads:
        ctx.model.Add(SEAT_UNIT * over >= sum(x * n for x, n in items) + const - goal)
    ctx.derive(over, _eval(ctx, loads, goal))
    ctx.add_penalty(KIND, over, 1, w)


def score(ev: Evaluation, c: Constraint) -> None:
    inp = ev.inp
    w = constraint_weight(inp.weights, KIND, c.weight)
    if w <= 0 or not any(free_day(e) for e in exams(inp)):
        return
    goal = target(inp)
    load: dict[Slot, int] = defaultdict(int)
    ids: dict[Slot, list[int]] = defaultdict(list)
    for e in exams(inp):
        a = ev.assignment(e.id)
        for wk in e.weeks if a is not None else ():
            load[(wk, a.day)] += e.size  # type: ignore[union-attr]
            ids[(wk, a.day)].append(e.id)  # type: ignore[union-attr]
    ev.add_bound(KIND, _over(sum(e.size for e in exams(inp)), goal) * w)
    if not load:
        return
    slot, busiest = min(load.items(), key=lambda kv: (-kv[1], kv[0]))
    if units := _over(busiest, goal):
        msg = f"day {slot[1]} is the busiest exam day: {busiest} students (an even plan has {goal})"
        ev.soft(KIND, sorted(ids[slot]), msg, units * w)


__all__ = ["KIND", "SEAT_UNIT", "apply", "score", "target"]
