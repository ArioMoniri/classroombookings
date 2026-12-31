"""Exam dates inside a window (docs/ROADMAP.md AS-19).

The model places an event on a *weekday* of its weeks; an exam window ("between 1 and 12 June") spans weeks.  An event
with ``allowed_dates`` therefore moves the whole instance to a **calendar axis** before the solve: day
``7 * k + weekday`` stands for that weekday of the ``k``-th week in use, every event has one nominal week, and blocks,
locks, previous placements and closed-room rules follow.  Every constraint works unchanged on that axis (the kinds
with a weekday parameter compare :func:`app.solver.domains.weekday`).  The result is translated back to weekday + week
+ date.

:func:`settle` is the counterpart for everything that reads a finished run: the chosen date and slot become fixed.

Pure, deterministic; an input without ``allowed_dates`` never gets here.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass, replace
from datetime import date
from typing import Any

from app.solver.constraints._common import int_list
from app.solver.domains import weekday
from app.solver.model import Assignment, Block, Constraint, Diagnosis, Event, SolverInput, SolverResult


def has_windows(inp: SolverInput) -> bool:
    return any(e.allowed_dates and e.locked is None for e in inp.events)


@dataclass(frozen=True)
class Calendar:
    """The calendar axis of one instance."""

    weeks: tuple[int, ...]
    dates: Mapping[tuple[int, int], date]  # (week, weekday) -> date, where known

    @property
    def nominal(self) -> int:
        return self.weeks[0]

    def day(self, week: int, day: int) -> int:
        return 7 * self.weeks.index(week) + day

    def back(self, day: int) -> tuple[int, int]:
        """(week, weekday) of a calendar day."""
        return self.weeks[(day - 1) // 7], weekday(day)


def _assignment(cal: Calendar, a: Assignment) -> Assignment | None:
    week = next(iter(sorted(a.weeks)), None)
    if week not in cal.weeks:
        return None
    return replace(a, day=cal.day(week, a.day), weeks=frozenset({cal.nominal}))


def to_calendar(inp: SolverInput) -> tuple[SolverInput, Calendar]:
    dates: dict[tuple[int, int], date] = {}
    weeks: set[int] = set()
    for e in inp.events:
        if e.allowed_dates and e.locked is None:
            weeks |= {w for w, _ in e.allowed_dates}
            dates.update({(w, d.isoweekday()): d for w, d in e.allowed_dates})
        else:
            if len(e.weeks) != 1:
                raise ValueError(f"{e.label}: date windows need events of one week, got weeks {sorted(e.weeks)}")
            weeks |= e.weeks
            if e.fixed_date is not None:
                dates[(next(iter(e.weeks)), e.fixed_date.isoweekday())] = e.fixed_date
    cal = Calendar(tuple(sorted(weeks)), dates)
    nominal = frozenset({cal.nominal})
    used: set[int] = set()
    events: list[Event] = []
    for e in inp.events:
        if e.allowed_dates and e.locked is None:
            days = frozenset(cal.day(w, d.isoweekday()) for w, d in e.allowed_dates)
            events.append(replace(e, weeks=nominal, allowed_days=days, fixed_day=None))
        else:
            week = next(iter(e.weeks))
            days = frozenset(cal.day(week, d) for d in (e.allowed_days or inp.days))
            events.append(
                replace(
                    e,
                    weeks=nominal,
                    allowed_days=days,
                    fixed_day=cal.day(week, e.fixed_day) if e.fixed_day is not None else None,
                    locked=_assignment(cal, e.locked) if e.locked is not None else None,
                )
            )
            if e.locked is not None or e.fixed_day is not None:
                days = frozenset({cal.day(week, e.locked.day if e.locked is not None else e.fixed_day or 1)})
        used |= days
    days_used = tuple(sorted(used))
    blocks = {
        Block(b.room_id, None, cal.day(w, b.day), b.start, b.end)
        for b in inp.blocks
        for w in (cal.weeks if b.week is None else (b.week,))
        if w in cal.weeks
    }
    out = replace(
        inp,
        events=tuple(events),
        days=days_used,
        weeks=(cal.nominal,),
        blocks=tuple(sorted((b for b in blocks if b.day in used), key=lambda b: (b.room_id, b.day, b.start, b.end))),
        constraints=tuple(_constraint(cal, inp, c, days_used) for c in inp.constraints),
        previous=tuple(p for a in inp.previous if (p := _assignment(cal, a)) is not None),
        calendar=True,
    )
    return out, cal


def _constraint(cal: Calendar, inp: SolverInput, c: Constraint, used: tuple[int, ...]) -> Constraint:
    """``room_closed`` names weekdays and weeks: the calendar days they mean."""
    if c.kind != "room_closed":
        return c
    days = int_list(c.params, "day") or int_list(c.params, "days") or list(inp.days)
    weeks = int_list(c.params, "weeks") or list(cal.weeks)
    mine = {cal.day(w, d) for w in weeks if w in cal.weeks for d in days}
    params = {k: v for k, v in c.params.items() if k not in ("day", "days", "weeks")}
    # no calendar day of the instance: a day outside the grid closes nothing (an empty list would mean every day)
    return replace(c, params={**params, "days": [d for d in used if d in mine] or [0]})


#: "on day 23 of week 1" / "day 23" in messages, reasons and suggestions
_DAY_OF_WEEK = re.compile(r"\bday (\d+) of week \d+")
_DAY = re.compile(r"\bday (\d+)\b")


def _text(cal: Calendar, text: str) -> str:
    def both(m: re.Match[str]) -> str:
        week, day = cal.back(int(m.group(1)))
        return f"day {day} of week {week}"

    parts: list[str] = []
    at = 0
    for m in _DAY_OF_WEEK.finditer(text):
        parts += [_DAY.sub(lambda x: f"day {weekday(int(x.group(1)))}", text[at : m.start()]), both(m)]
        at = m.end()
    parts.append(_DAY.sub(lambda x: f"day {weekday(int(x.group(1)))}", text[at:]))
    return "".join(parts)


def _params(cal: Calendar, value: Any) -> Any:
    if isinstance(value, str):
        return _text(cal, value)
    if isinstance(value, list):
        return [_params(cal, v) for v in value]
    if not isinstance(value, dict):
        return value
    out = {k: _params(cal, v) for k, v in value.items()}
    day = value.get("day")
    if isinstance(day, int) and not isinstance(day, bool) and day >= 1:
        week, out["day"] = cal.back(day)
        if (when := cal.dates.get((week, out["day"]))) is not None:
            out["date"] = when.isoformat()
        if "week" in value:
            out["week"] = week
        if "weeks" in value:
            out["weeks"] = [week]
    return out


def placed(cal: Calendar, a: Assignment) -> Assignment:
    week, day = cal.back(a.day)
    return replace(a, day=day, weeks=frozenset({week}), date=cal.dates.get((week, day), a.date))


def diagnosis_back(cal: Calendar, d: Diagnosis) -> Diagnosis:
    return replace(
        d,
        message=_text(cal, d.message),
        suggestions=[_text(cal, s) for s in d.suggestions],
        params=_params(cal, d.params),
    )


def solve_dates(inp: SolverInput, solve: Callable[[SolverInput], SolverResult]) -> SolverResult:
    """``solve`` on the calendar axis, the result on the caller's weeks and weekdays."""
    cal_inp, cal = to_calendar(inp)
    res = solve(cal_inp)
    res.assignments = [placed(cal, a) for a in res.assignments]
    res.diagnoses = [diagnosis_back(cal, d) for d in res.diagnoses]
    res.stats = {**res.stats, "exam_dates_chosen": sum(1 for e in inp.events if e.allowed_dates and e.locked is None)}
    return res


def settle(events: Iterable[Event], placements: Iterable[Assignment]) -> list[Event]:
    """Exams whose date or slot the solver chose keep it (exams never move once a run gave them a date); one without a
    placement stays open."""
    at = {a.event_id: a for a in placements if a.weeks}
    out: list[Event] = []
    for e in events:
        a = at.get(e.id)
        if a is None or e.kind != "exam" or not (e.allowed_dates or e.fixed_start is None):
            out.append(e)
            continue
        out.append(
            replace(
                e,
                weeks=frozenset({min(a.weeks)}),
                fixed_day=a.day,
                fixed_start=a.start,
                fixed_date=a.date,
                allowed_days=frozenset({a.day}),
                allowed_dates=(),
            )
        )
    return out


__all__ = ["Calendar", "diagnosis_back", "has_windows", "placed", "settle", "solve_dates", "to_calendar"]
