"""Exams that have a window instead of a date (docs/ROADMAP.md AS-19), for the solver bridge.

Only with the run switch ``schedule_exam_dates`` (off by default).  An exam is *open* when it has no date, a date range
or no start time; a LOCKED row keeps what it says and an exam with a date and a time is never touched.  Its window is
the date (range) of the planning list, else the run's exam period (``exam_window_start`` / ``exam_window_end``).  A
written start time is kept; an exam without times takes the term's usual exam length.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Callable, Collection, Iterable, Mapping
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Any

from app.models import ExamRequest
from app.services.run_params import EXAM_PERIOD_KEYS

#: ``run.stats`` key: exam request id -> what the solver could choose (``app/services/planner_check.py`` reads it)
STATS_KEY = "exam_windows"
#: the soft goals of the date choice; a season profile, the term settings or the run may set other weights
WEIGHTS = {"exam_spread": 10, "seat_peak": 2}


@dataclass(frozen=True)
class ExamWindow:
    """The dates and periods the solver may choose for one exam group."""

    dates: tuple[tuple[int, date], ...]  # (week, date)
    start: int | None  # a written start is kept
    duration: int
    earliest: int
    latest: int

    def event_fields(self) -> dict[str, Any]:
        """The time fields of the group's solver event."""
        week, first = self.dates[0]
        one = len(self.dates) == 1  # a date without a start: only the slot is open
        return {
            "fixed_day": first.isoweekday() if one else None,
            "fixed_start": self.start,
            "allowed_days": frozenset(d.isoweekday() for w, d in self.dates if w == week),
            "fixed_date": first if one else None,
            "allowed_dates": () if one else self.dates,
            "earliest_start": self.earliest,
            "latest_end": self.latest,
        }

    def to_json(self) -> dict[str, Any]:
        return {
            "dates": [[w, d.isoformat()] for w, d in self.dates],
            "start": self.start,
            "duration": self.duration,
            "earliest": self.earliest,
            "latest": self.latest,
        }


@dataclass
class OpenExams:
    windows: dict[int, ExamWindow] = field(default_factory=dict)  # head request id -> window
    groups: dict[int, list[ExamRequest]] = field(default_factory=dict)  # head request id -> its rows
    without: list[int] = field(default_factory=list)  # request ids with no window or no free day in it
    usual: int = 2  # periods of an exam without times

    def request_ids(self) -> list[int]:
        return sorted(r.id for rows in self.groups.values() for r in rows)

    def stats(self) -> dict[str, Any]:
        return {str(r.id): self.windows[h].to_json() for h, rows in sorted(self.groups.items()) for r in rows}


def iso_date(value: Any) -> date | None:
    try:
        return date.fromisoformat(str(value)) if value else None
    except ValueError:
        return None


def is_open(ex: ExamRequest) -> bool:
    if ex.start_period is None or ex.end_period is None or ex.date is None:
        return True
    return ex.status != "LOCKED" and ex.date_end is not None and ex.date_end > ex.date


def window_dates(first: date, last: date, closed: Collection[date] = ()) -> list[date]:
    """The exam days of a window: weekdays without a holiday; a window that holds no weekday uses its weekend."""
    every = [first + timedelta(days=i) for i in range(max(0, (last - first).days) + 1)]
    weekdays = [d for d in every if d.isoweekday() <= 5] or every
    return [d for d in weekdays if d not in closed]


def usual_length(rows: Iterable[ExamRequest]) -> int:
    """The most common length (periods) of the term's timed exams, 2 without any."""
    lengths = Counter(r.end_period - r.start_period + 1 for r in rows if r.start_period and r.end_period)
    return min(lengths, key=lambda n: (-lengths[n], n)) if lengths else 2


def plan(
    rows: list[ExamRequest],
    params: Mapping[str, Any],
    holidays: Collection[date],
    week_of: Callable[[date], int | None],
    weeks: Collection[int] | None,
    slot_window: Callable[[bool, int], tuple[int, int]],
) -> OpenExams:
    """The open exams among ``rows`` with their windows.  ``weeks``: the only weeks this run plans (``None`` = the
    whole term); an exam whose window has no date in them is left to another run."""
    out = OpenExams(usual=usual_length(rows))
    by_key: dict[str, list[ExamRequest]] = defaultdict(list)
    for ex in rows:
        if is_open(ex):
            by_key[ex.merge_key or f"single:{ex.id}"].append(ex)
    period = [iso_date(params.get(k)) for k in EXAM_PERIOD_KEYS]
    for group in by_key.values():
        group.sort(key=lambda r: r.id)
        dated = next((r for r in group if r.date), None)
        first, last = (dated.date, dated.date_end or dated.date) if dated is not None else period
        dates = window_dates(first, last, holidays) if first is not None and last is not None else []
        pairs = tuple((w, d) for d in dates if (w := week_of(d)) is not None)
        if not pairs:
            out.without += [r.id for r in group]
            continue
        if weeks is not None and not (pairs := tuple((w, d) for w, d in pairs if w in weeks)):
            continue
        times = [(r.start_period, r.end_period) for r in group if r.start_period and r.end_period]
        if times:
            start = min(s for s, _e in times)
            length = max(e for _s, e in times) - start + 1
            window = ExamWindow(pairs, start, length, 1, 18)
        else:
            evening = all(bool(r.program and r.program.is_evening) for r in group)
            window = ExamWindow(pairs, None, out.usual, *slot_window(evening, out.usual))
        out.windows[group[0].id] = window
        out.groups[group[0].id] = group
    out.without.sort()
    return out


__all__ = ["STATS_KEY", "WEIGHTS", "ExamWindow", "OpenExams", "is_open", "iso_date", "plan", "window_dates"]
