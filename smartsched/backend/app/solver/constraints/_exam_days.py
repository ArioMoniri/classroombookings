"""Shared by ``exam_spread`` and ``seat_peak``: exams whose day the solver chooses, and the greedy warm start that
follows both rules (docs/ROADMAP.md AS-19)."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable

from app.solver.domains import TimeOption, is_input_fixed
from app.solver.model import Event, SolverInput
from app.solver.weights import base_weight


def free_day(e: Event, soft: Iterable[str] = ()) -> bool:
    """An exam whose day is the solver's choice (dated and locked exams never are)."""
    return e.kind == "exam" and e.fixed_day is None and not is_input_fixed(e, soft)


def exams(inp: SolverInput) -> list[Event]:
    return [e for e in inp.events if e.kind == "exam"]


class GreedyExamDays:
    """Day costs for the greedy hint: exams the cohort already sits that day first, then the day's students."""

    def __init__(self, inp: SolverInput) -> None:
        self.on = base_weight(inp.weights, "exam_spread") + base_weight(inp.weights, "seat_peak") > 0
        self.cohort: dict[tuple[str, int], int] = defaultdict(int)
        self.seats: dict[int, int] = defaultdict(int)

    def flexible(self, e: Event) -> bool:
        return self.on and free_day(e)

    def cost(self, e: Event, t: TimeOption) -> tuple[int, int]:
        return max((self.cohort[(k, t.day)] for k in e.cohort_keys), default=0), self.seats[t.day]

    def take(self, e: Event, day: int) -> None:
        if not self.on or e.kind != "exam":
            return
        for k in e.cohort_keys:
            self.cohort[(k, day)] += 1
        self.seats[day] += e.size


__all__ = ["GreedyExamDays", "exams", "free_day"]
