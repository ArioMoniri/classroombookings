"""``day_preference``: the selected classes should be on one of the listed weekdays ("prefer Monday or Tuesday",
"rather not on Friday"); always soft.

Params: a selector and ``days`` (weekdays 1..7).  Penalty 1 when the class is on another weekday.  Only classes whose
day the solver may choose count: a class with a fixed day (or a planner's lock) cannot follow the wish, so it neither
costs nor lowers the score.  An accepted learned suggestion (``learned``) uses its own lower weight.
"""

from __future__ import annotations

from collections.abc import Iterable

from app.solver.constraints._common import int_list, is_targeted, select_events
from app.solver.context import ModelContext
from app.solver.domains import weekday
from app.solver.evaluate import Evaluation
from app.solver.model import Constraint, Event, SolverInput
from app.solver.weights import constraint_weight, preference_name

KIND = "day_preference"


def _events(inp: SolverInput, c: Constraint, soft: Iterable[str]) -> list[Event]:
    if not is_targeted(c) or not int_list(c.params, "days"):
        return []
    hard_times = "fixed_time" not in set(soft)

    def one_day(e: Event) -> bool:
        return e.locked is not None or len(e.allowed_days) == 1 or (hard_times and e.fixed_day is not None)

    return [e for e in select_events(inp, c.params) if not one_day(e)]


def apply(ctx: ModelContext, c: Constraint) -> None:
    w = constraint_weight(ctx.inp.weights, KIND, c.weight, preference_name(KIND, c.params))
    days = set(int_list(c.params, "days"))
    for event in _events(ctx.inp, c, ctx.doms.soft):
        for ti, t in enumerate(ctx.domain(event.id).times):
            if weekday(t.day) not in days:
                ctx.add_penalty(KIND, ctx.time_lit(event.id, ti), 1, w)


def score(ev: Evaluation, c: Constraint) -> None:
    w = constraint_weight(ev.inp.weights, KIND, c.weight, preference_name(KIND, c.params))
    days = set(int_list(c.params, "days"))
    for event in _events(ev.inp, c, ev.soft_structural):
        ev.add_bound(KIND, w)
        t = ev.time_of(event.id)
        if t is not None and weekday(t.day) not in days:
            msg = f"{event.label} is on weekday {weekday(t.day)}; preferred {sorted(days)}"
            ev.soft(KIND, [event.id], msg, w)


__all__ = ["KIND", "apply", "score"]
