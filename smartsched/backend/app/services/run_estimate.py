"""How long will this plan take: read from the earlier finished runs of this installation (L104).

A run counts when the solver made it from start to end (not a copy, a chat edit, a what-if or a "smallest change"
re-solve), it is of the same kind and horizon, with about as many classes or exams (:data:`SIZE`) and about the same
time limit (:data:`LIMIT`). With fewer than :data:`MIN_RUNS` of them the answer is "not enough history", never a
formula: a figure measured on another machine says nothing about this one."""

from __future__ import annotations

from collections.abc import Iterable
from datetime import datetime
from typing import Any, NamedTuple

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import ScheduleRun

#: a run is "of this size" from 2/3 to 3/2 of the number of classes or exams
SIZE = 1.5
#: and "of this time limit" from half to twice the limit
LIMIT = 2.0
MIN_RUNS = 3
#: the newest runs like this one that are read, and how many finished runs are looked through for them
NEWEST, LOOK = 10, 200
STATUSES = ("OPTIMAL", "FEASIBLE", "FEASIBLE_PARTIAL", "INFEASIBLE")


class PastRun(NamedTuple):
    events: int
    limit_s: float
    seconds: float


def near(a: float, b: float, factor: float) -> bool:
    return a > 0 and b > 0 and max(a, b) <= factor * min(a, b)


def from_history(past: Iterable[PastRun], n_events: int, limit_s: float) -> dict[str, Any]:
    """``past`` newest first. ``low`` / ``high`` are the shortest and longest of the newest runs like this one; both
    are ``None`` when there are too few."""
    like = [p.seconds for p in past if near(p.events, n_events, SIZE) and near(p.limit_s, limit_s, LIMIT)][:NEWEST]
    if len(like) < MIN_RUNS:
        words = {"tr": "bu boyutta yeterli geçmiş çalıştırma yok", "en": "not enough earlier runs of this size"}
        return {"low": None, "high": None, "runs": len(like), "words": words}
    low, high = (max(1, round(x)) for x in (min(like), max(like)))
    return {"low": low, "high": high, "runs": len(like), "words": estimate_words(low, high)}


def estimate_words(low: int, high: int) -> dict[str, str]:
    mid = (low + high) / 2
    if high < 60:
        return {"tr": "bir dakikadan az", "en": "under a minute"}
    minutes = max(1, int(round(mid / 60)))
    hi_m = max(minutes, int(round(high / 60)))
    tail_tr = f" (en fazla {hi_m})" if hi_m > minutes else ""
    tail_en = f" (at most {hi_m})" if hi_m > minutes else ""
    if minutes == 1:
        return {"tr": "yaklaşık 1 dakika" + tail_tr, "en": "about a minute" + tail_en}
    return {"tr": f"yaklaşık {minutes} dakika" + tail_tr, "en": f"about {minutes} minutes" + tail_en}


async def past_runs(session: AsyncSession, kind: str, horizon: str) -> list[PastRun]:
    rows = await session.execute(
        select(ScheduleRun.stats, ScheduleRun.params, ScheduleRun.started_at, ScheduleRun.finished_at)
        .where(
            ScheduleRun.kind == kind,
            ScheduleRun.horizon == horizon,
            ScheduleRun.status.in_(STATUSES),
            ScheduleRun.started_at.is_not(None),
            ScheduleRun.finished_at.is_not(None),
        )
        .order_by(ScheduleRun.id.desc())
        .limit(LOOK)
    )
    out: list[PastRun] = []
    seen: set[tuple[datetime, datetime]] = set()  # a copy of a run has the times of the original
    for stats, params, start, end in rows:
        stats, params = stats or {}, params or {}
        partial = "moderation" in stats or "edited_from" in stats or params.get("scenario")
        if partial or not str(stats.get("solver", "")).endswith("cpsat") or (start, end) in seen:
            continue
        seen.add((start, end))
        limit = float(params.get("time_limit_s") or 60)
        out.append(PastRun(int(stats.get("events") or 0), limit, (end - start).total_seconds()))
    return out


async def run_estimate(
    session: AsyncSession, *, kind: str, horizon: str, n_events: int, limit_s: float
) -> dict[str, Any]:
    return from_history(await past_runs(session, kind, horizon), n_events, limit_s)
