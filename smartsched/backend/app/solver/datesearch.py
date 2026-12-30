"""Exam dates on a large instance: a plan first, then small neighbourhoods (docs/ROADMAP.md AS-19).

An exam period of ten days multiplies every exam's options by ten.  One model over all of it (Final 2026: 30 000
optional seat intervals) does not get past its warm start: the slack relaxation spent 180 s of wall time on 274
conflicts and returned the greedy plan.  So the options are cut *before* a model is built:

1. the greedy plan (every hard rule checked);
2. an exam it left out is tried on one day at a time (``_Search.insert``): only the exams that overlap it there may
   change their rooms, then also their day;
3. still left out: exams of a lower priority may give way (``SolverInput.relaxation_policy``);
4. the same step moves an exam off a day on which its cohort sits several, when another day is better;
5. where more invigilators are needed at once than there are (``invigilator_peak``), an exam moves to another time;
6. each day's rooms are solved on their own until the budget is used.

A step counts only if the whole timetable still keeps every hard rule and its total penalty drops (or an exam more is
placed), checked by :func:`app.solver.scoring.evaluate`; never assumed.

**One budget.**  Every phase is charged to one :class:`app.solver.build.Clock`.  With one worker the clock counts
deterministic time, turned into seconds with fixed factors measured on these models (``build.second`` and
``STEP_*`` for the Python work), so the run ends in about ``time_limit_s`` of wall time and stays reproducible.
"""

from __future__ import annotations

import time
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import replace
from typing import Any

from ortools.sat.python import cp_model  # type: ignore[import-untyped]

from app.solver import policy
from app.solver.build import Clock, Prepared, build_model, make_solver, prepare
from app.solver.constraints._exam_days import free_day
from app.solver.constraints.exam_spread import units
from app.solver.constraints.invigilator_peak import KIND as STAFF
from app.solver.constraints.invigilator_peak import Staffing, staffing
from app.solver.greedy import greedy_assignments
from app.solver.model import Assignment, Event, SolverInput
from app.solver.scoring import evaluate

#: options (time x room, all events) from which an instance is searched in neighbourhoods
LARGE_OPTIONS = 20_000
#: seconds charged for the Python work of one step: per event and per (time, room) option of its model
STEP_EVENT_S = 0.0006
STEP_OPTION_S = 0.00006
#: seconds charged for the setup: domains, greedy plan, diagnosis, per option
SETUP_OPTION_S = 0.00001
#: seconds a step that only needs a first answer may search / a day's rooms at least get
INSERT_S = 2.0
DAY_S = 1.5
#: share of the budget for placing exams the plan left out
PLACE_SHARE = 0.4
#: share of the rest for moving exams off full days
SPREAD_SHARE = 0.25
#: share of what is then left for moving exams off hours with too few invigilators
STAFF_SHARE = 0.25
#: days tried per exam that is moved, and days paired with another one for an exam that found no place
DAYS_TRIED = 4


class _Search:
    def __init__(self, inp: SolverInput, prep: Prepared, clock: Clock, budget_s: float) -> None:
        self.inp, self.prep, self.clock, self.budget_s = inp, prep, clock, budget_s
        self.events: dict[int, Event] = {e.id: e for e in inp.events}
        self.at: dict[int, Assignment] = {}
        self.cost = 0
        self.stats: dict[str, Any] = {"date_steps": 0, "date_steps_kept": 0}

    # ------------------------------------------------------------------ state
    def left(self) -> float:
        return self.budget_s - self.clock.elapsed()

    def penalty(self, at: dict[int, Assignment]) -> int | None:
        """Total penalty of a plan, ``None`` when it breaks a hard rule."""
        sub = replace(self.inp, events=tuple(e for e in self.inp.events if e.id in at), best_effort=False)
        ev = evaluate(sub, [at[e.id] for e in sub.events])
        return None if ev.hard_violations() else ev.total_penalty()

    def start(self, plan: Iterable[Assignment]) -> bool:
        self.at = {a.event_id: a for a in plan}
        cost = self.penalty(self.at)
        self.cost = cost or 0
        return cost is not None

    def take(self, new: dict[int, Assignment]) -> bool:
        """Keep a step's answer when it places more, or as much for a lower penalty."""
        if not new:
            return False
        at = {**self.at, **new}
        cost = self.penalty(at)
        if cost is None or (len(at) == len(self.at) and cost >= self.cost):
            return False
        self.at, self.cost = at, cost
        self.stats["date_steps_kept"] += 1
        return True

    # ------------------------------------------------------------------ one step
    def step(
        self,
        days: frozenset[int],
        free: dict[int, frozenset[int]],
        limit_s: float,
        *,
        give_way: bool = False,
        moving: int | None = None,
    ) -> dict[int, Assignment]:
        """Solve the events of ``days`` with only ``free`` (event -> days it may take) open; ``{}`` = no answer.
        ``give_way``: free events may be left out, ranked by the relaxation policy. ``moving``: this event's hour is
        open also on the day it has."""
        events: list[Event] = []
        hints: list[Assignment] = []
        for e in self.inp.events:
            a = self.at.get(e.id)
            if e.id in free:
                may = free[e.id]
                if (
                    len(may) == 1 and a is not None and a.day in may and e.id != moving
                ):  # stays where it is: only its rooms are open
                    day = next(iter(may))
                    e = replace(e, fixed_day=day, fixed_start=a.start, allowed_days=may)
                else:
                    e = replace(e, allowed_days=may, fixed_day=None)
                if a is not None and a.day in may:
                    hints.append(a)
            elif a is None or a.day not in days:
                continue
            else:
                e = e if e.locked is not None else replace(e, locked=a)
                hints.append(e.locked or a)
            events.append(e)
        sub = replace(self.inp, events=tuple(events), previous=(), best_effort=False)
        prep = prepare(sub)
        self.stats["date_steps"] += 1
        options = sum(prep.doms.domain(i).option_count() for i in free)
        self.clock.charge_s(len(events) * STEP_EVENT_S + options * STEP_OPTION_S)
        if any(not prep.doms.domain(i).times for i in free) or prep.doms.static_conflicts:
            return {}
        ctx = build_model(prep, "relax" if give_way else "solve")
        ctx.add_hints(hints, unplaced_rest=give_way)
        if ctx.seats:
            ctx.repair_derived_hints(1.0, self.clock)
        solver = make_solver(prep.inp, max(0.3, min(limit_s, self.left())))
        status = solver.Solve(ctx.model)
        self.clock.charge(solver)
        if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            return {}
        return {a.event_id: a for a in ctx.extract(solver) if a.event_id in free}

    def _on(self, day: int, near: Iterable[tuple[int, int]] | None = None) -> list[Event]:
        """Unlocked events of a day that need a room (overlapping one of the period ranges ``near``)."""
        spans = None if near is None else list(near)
        out = []
        for e in self.inp.events:
            a = self.at.get(e.id)
            if a is None or a.day != day or e.locked is not None or not e.needs_room:
                continue
            if spans is None or any(a.start <= hi and lo <= a.end for lo, hi in spans):
                out.append(e)
        return out

    def insert(self, e: Event, day: int, limit_s: float, other: int | None = None) -> bool:
        """Put ``e`` on ``day``; the exams that overlap it there may change rooms, with ``other`` also the day."""
        spans = [(t.start, t.end) for t in self.prep.doms.domain(e.id).times if t.day == day]
        if not spans:
            return False
        free = self._rooms_only(day, spans, e)
        days = {day}
        if other is not None:
            days.add(other)
            free.update(self._rooms_only(other, spans, e))
            both = frozenset({day, other})
            free = {i: both if free_day(self.events[i]) and both <= self._days(i) else d for i, d in free.items()}
        free[e.id] = frozenset({day})
        new = self.step(frozenset(days), free, limit_s, moving=e.id)
        return self.take(new)

    def _rooms_only(self, day: int, spans: list[tuple[int, int]], e: Event) -> dict[int, frozenset[int]]:
        return {x.id: frozenset({day}) for x in self._on(day, spans) if x.id != e.id}

    def replace_lower(self, e: Event, day: int) -> list[Event]:
        """Put ``e`` on ``day`` in place of exams the policy ranks lower; the exams that lost their place."""
        spans = [(t.start, t.end) for t in self.prep.doms.domain(e.id).times if t.day == day]
        free = self._rooms_only(day, spans, e)
        if not any(self.events[i].priority < e.priority for i in free):
            return []
        free[e.id] = frozenset({day})
        new = self.step(frozenset({day}), free, INSERT_S, give_way=True)
        at = {**{i: a for i, a in self.at.items() if i not in free}, **new}
        cost = self.penalty(at) if e.id in new else None
        if cost is None or not policy.better(self.inp, at, self.at):
            return []
        lost = [self.events[i] for i in sorted(set(self.at) - set(at))]
        self.at, self.cost = at, cost
        self.stats["date_steps_kept"] += 1
        return lost

    def _days(self, event_id: int) -> set[int]:
        return {t.day for t in self.prep.doms.domain(event_id).times}

    # ------------------------------------------------------------------ phases
    def _day_order(self, e: Event) -> list[int]:
        """Days an exam may use: the fewest exams of its cohorts first, then the fewest students at its hours."""
        spans = [(t.start, t.end) for t in self.prep.doms.domain(e.id).times]
        cohort: dict[int, int] = defaultdict(int)
        seats: dict[int, int] = defaultdict(int)
        for x in self.inp.events:
            a = self.at.get(x.id)
            if a is None or x.id == e.id:
                continue
            cohort[a.day] += bool(x.cohort_keys & e.cohort_keys)
            if any(a.start <= hi and lo <= a.end for lo, hi in spans):
                seats[a.day] += x.size
        return sorted(self._days(e.id), key=lambda d: (cohort[d], seats[d], d))

    def place(self, todo: list[Event], until: float) -> None:
        self._place(todo, until, wide=False)
        lost: list[Event] = []
        for e in todo:
            for day in self._day_order(e) if e.id not in self.at else ():
                if self.clock.elapsed() > until:
                    return
                lost += self.replace_lower(e, day)
                if e.id in self.at:
                    break
        self._place(todo + lost, until, wide=True)

    def _place(self, todo: list[Event], until: float, *, wide: bool) -> None:
        for e in todo:
            if e.id in self.at:
                continue
            days = self._day_order(e)
            tries: list[tuple[int, int | None]] = [(d, None) for d in days]
            if wide:
                tries = [(d, o) for d in days[:DAYS_TRIED] for o in days if o != d]
            for day, other in tries:
                if self.clock.elapsed() > until:
                    return
                if self.insert(e, day, INSERT_S * (2 if wide else 1), other):
                    break

    def spread(self, until: float) -> None:
        """Exams of a cohort that share a day: move one to a day where the cohort is better off."""
        tried: set[tuple[int, int]] = set()
        while self.clock.elapsed() < until and (move := self._next_move(tried)) is not None:
            tried.add(move)
            self.insert(self.events[move[0]], move[1], INSERT_S)

    def _next_move(self, tried: set[tuple[int, int]]) -> tuple[int, int] | None:
        per: dict[tuple[str, int], int] = defaultdict(int)
        for e in self.inp.events:
            a = self.at.get(e.id)
            for k in e.cohort_keys if a is not None and e.kind == "exam" else ():
                per[(k, a.day)] += 1  # type: ignore[union-attr]
        for e in self.inp.events:
            a = self.at.get(e.id)
            if a is None or not free_day(e) or all(per[(k, a.day)] < 2 for k in e.cohort_keys):
                continue
            for d in self._day_order(e)[:DAYS_TRIED]:
                # units of ``exam_spread``: leaving a day of n exams saves, joining one of m costs
                gain = sum(
                    units(per[(k, a.day)]) - units(per[(k, a.day)] - 1) - units(per[(k, d)] + 1) + units(per[(k, d)])
                    for k in e.cohort_keys
                )
                if d != a.day and gain > 0 and (e.id, d) not in tried:
                    return e.id, d
        return None

    def staff(self, until: float) -> None:
        """Hours that need more invigilators than there are: move one exam to an hour that has some left."""
        rule = next((s for c in self.prep.constraints if c.kind == STAFF and (s := staffing(c))), None)
        if rule is None or not self.inp.weights.get(STAFF, 1):
            return
        tried: set[tuple[int, int]] = set()
        while self.clock.elapsed() < until and (move := self._next_relief(rule, tried)) is not None:
            tried.add(move)
            i, only = move[0], frozenset({move[1]})
            self.take(self.step(only, {i: only}, INSERT_S, moving=i))  # the others keep their rooms: a small model

    def _next_relief(self, rule: Staffing, tried: set[tuple[int, int]]) -> tuple[int, int] | None:
        """The (exam, day) whose move takes the most invigilators off the hours that lack some."""

        def over(units: int) -> int:
            return max(0, -(-(units - rule.limit * rule.students) // rule.students))

        load: dict[tuple[int, int], int] = defaultdict(int)
        need = {
            e.id: e.size if e.share_room else rule.least(e) * rule.students
            for e in self.inp.events
            if e.kind == "exam" and e.needs_room and e.id in self.at
        }
        for i, n in need.items():
            a = self.at[i]
            for p in range(a.start, a.end + 1):
                load[(a.day, p)] += n
        best: tuple[int, int, int] | None = None
        for i, n in need.items():
            a = self.at[i]
            here = {(a.day, p) for p in range(a.start, a.end + 1)}
            saved = sum(over(load[s]) - over(load[s] - n) for s in here)
            if not saved or self.events[i].locked is not None:
                continue
            for t in self.prep.doms.domain(i).times:
                if (i, t.day) in tried or (t.day, t.start) == (a.day, a.start):
                    continue
                there = {(t.day, p) for p in t.periods}
                gain = sum(over(load[s]) - over(load[s] - n) for s in here - there)
                gain -= sum(over(load[s] + n) - over(load[s]) for s in there - here)
                if gain > 0 and (best is None or (-gain, i, t.day) < best):
                    best = (-gain, i, t.day)
        return None if best is None else best[1:]

    def rooms(self) -> None:
        """The rooms of each day at its current times, a larger day longer; again while that helps and time is left."""
        rounds = 0
        while self.left() > DAY_S:
            days = {d: free for d in sorted({a.day for a in self.at.values()}) if (free := self._on(d))}
            todo = sum(len(v) for v in days.values())
            before = self.cost
            for day, free in days.items():
                if self.left() < DAY_S * 0.5:
                    break
                share = self.left() * len(free) / max(1, todo) - len(free) * STEP_EVENT_S
                todo -= len(free)
                self.take(self.step(frozenset({day}), {e.id: frozenset({day}) for e in free}, max(DAY_S, share)))
            rounds += 1
            if self.cost == before:
                break
        self.stats["date_rounds"] = rounds


def search_dates(
    inp: SolverInput, prep: Prepared, clock: Clock, *, impossible: Iterable[int] = ()
) -> tuple[list[Assignment], dict[str, Any]] | None:
    """The plan (some exams may be missing) and its stats; ``None`` when the greedy plan breaks a hard rule (the
    caller then solves one model).  ``impossible``: events the static checks proved to have no place."""
    t0 = time.perf_counter()
    clock.charge_s(prep.stats["candidate_options"] * SETUP_OPTION_S)
    s = _Search(inp, prep, clock, inp.time_limit_s)
    if not s.start(greedy_assignments(prep)):
        return None
    s.stats.update(date_plan_placed=len(s.at), date_plan_penalty=s.cost)
    skip = set(impossible)
    todo = [e for e in inp.events if e.id not in s.at and e.id not in skip]
    todo.sort(key=lambda e: (-e.priority, -e.size, e.id))
    s.place(todo, clock.elapsed() + s.left() * PLACE_SHARE)
    s.stats["date_place_clock_s"] = round(clock.elapsed(), 3)
    s.spread(clock.elapsed() + s.left() * SPREAD_SHARE)
    s.stats["date_spread_clock_s"] = round(clock.elapsed(), 3)
    s.staff(clock.elapsed() + s.left() * STAFF_SHARE)
    s.rooms()
    s.stats.update(date_penalty=s.cost, date_search_s=round(time.perf_counter() - t0, 3))
    return [s.at[e.id] for e in inp.events if e.id in s.at], s.stats


__all__ = ["LARGE_OPTIONS", "search_dates"]
