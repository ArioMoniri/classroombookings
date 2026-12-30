"""``exam_spread``: spread a cohort's exams over the days (docs/ROADMAP.md AS-19).

Counts only cohorts with at least one exam whose day the solver chooses.  For every cohort and day (per week) one unit
for each exam above the first and one more for each above the second: two exams on a day cost 1, three 3, four 5, so
``2 + 2`` always beats ``3 + 1``.

Always soft; the base weight defaults to **0 = off** (``Handler.off_at_zero_weight``: the rule is then not in the
model).  The bridge turns it on together with exam date choice (``schedule_exam_dates``).  Params: ``cohort`` /
``cohorts`` (default: every cohort key).  The hard limits stay with ``exam_gap`` and ``max_exams_per_day``.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Callable
from typing import Any

from app.solver.constraints._common import str_list, week_classes
from app.solver.constraints._exam_days import exams, free_day
from app.solver.context import HintView, ModelContext
from app.solver.evaluate import Evaluation
from app.solver.model import Constraint, Event, SolverInput
from app.solver.weights import constraint_weight

KIND = "exam_spread"
#: exams a day that cost nothing / the level from which each exam costs double
LEVELS = (1, 2)


def _cohorts(inp: SolverInput, c: Constraint) -> dict[str, list[Event]]:
    wanted = set(str_list(c.params, "cohort") + str_list(c.params, "cohorts"))
    groups: dict[str, list[Event]] = defaultdict(list)
    for e in exams(inp):
        for k in e.cohort_keys:
            if not wanted or k in wanted:
                groups[k].append(e)
    return {k: v for k, v in sorted(groups.items()) if len(v) > 1 and any(free_day(e) for e in v)}


def units(n: int) -> int:
    return sum(max(0, n - level) for level in LEVELS)


def _eval(ctx: ModelContext, group: list[Any], level: int) -> Callable[[HintView], int]:
    return lambda h: max(0, sum(ctx.lit_value(x, h) for x in group) - level)


def apply(ctx: ModelContext, c: Constraint) -> None:
    w = constraint_weight(ctx.inp.weights, KIND, c.weight)
    if w <= 0:
        return
    for key, events in _cohorts(ctx.inp, c).items():
        for day in ctx.inp.days:
            items = [(lit, e.weeks) for e in events if (lit := ctx.on_day(e.id, day)) is not None]
            for group in week_classes(items):
                const = sum(1 for x in group if x is True)
                vars_ = [x for x in group if x is not True]
                if not vars_:
                    ctx.add_penalty(KIND, True, units(const), w)
                    continue
                for level in LEVELS:
                    if len(group) <= level:
                        continue
                    ex = ctx.new_int(f"spread_{key}_{day}_{level}_{len(ctx.terms)}", 0, len(group) - level)
                    ctx.model.Add(ex >= sum(vars_) + const - level)
                    ctx.derive(ex, _eval(ctx, list(group), level))
                    ctx.add_penalty(KIND, ex, 1, w)


def score(ev: Evaluation, c: Constraint) -> None:
    w = constraint_weight(ev.inp.weights, KIND, c.weight)
    if w <= 0:
        return
    for key, events in _cohorts(ev.inp, c).items():
        ev.add_bound(KIND, units(len(events)) * w)
        per: dict[tuple[int, int], list[int]] = defaultdict(list)
        for e in events:
            a = ev.assignment(e.id)
            for wk in e.weeks if a is not None else ():
                per[(wk, a.day)].append(e.id)  # type: ignore[union-attr]
        reported: set[tuple[int, ...]] = set()
        for (_wk, day), ids in sorted(per.items()):
            sig = tuple(sorted(ids))
            if len(ids) < 2 or sig in reported:
                continue
            reported.add(sig)
            labels = ", ".join(ev.events_by_id[i].label for i in sig)
            ev.soft(KIND, list(sig), f"cohort '{key}' has {len(ids)} exams on day {day}: {labels}", units(len(ids)) * w)


__all__ = ["KIND", "apply", "score", "units"]
