"""The one "current term" rule (usability: the app opened on the last *imported* term, 2026-FINAL).

Order: the term an admin marked active; else the term whose dates contain today (its ``end_date`` or
``start_date + week_count`` weeks; the latest-starting one when terms overlap); else the next term to
start; else the most recently started one; else the newest row.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import ScheduleRun, StudioDraft, Term

TZ = ZoneInfo("Europe/Istanbul")


def today() -> date:
    return datetime.now(TZ).date()


def term_end(t: Term) -> date | None:
    if t.end_date:
        return t.end_date
    if t.start_date:
        return t.start_date + timedelta(weeks=int(t.week_count or 14), days=-1)
    return None


def current_term(terms: Sequence[Term], on: date | None = None) -> Term | None:
    if not terms:
        return None
    on = on or today()
    active = [t for t in terms if t.is_active]
    if active:
        return max(active, key=lambda t: t.id)
    dated = [t for t in terms if t.start_date]
    containing = [t for t in dated if t.start_date <= on <= (term_end(t) or t.start_date)]  # type: ignore[operator]
    if containing:
        return max(containing, key=lambda t: (t.start_date, t.id))
    upcoming = [t for t in dated if t.start_date > on]  # type: ignore[operator]
    if upcoming:
        return min(upcoming, key=lambda t: (t.start_date, t.id))
    if dated:
        return max(dated, key=lambda t: (t.start_date, t.id))
    return max(terms, key=lambda t: t.id)


async def load_current_term(session: AsyncSession, on: date | None = None) -> Term | None:
    return current_term(list((await session.execute(select(Term))).scalars()), on)


async def last_worked_term_id(session: AsyncSession, user_id: int) -> int | None:
    """The term ``user_id`` last planned: their newest edited Studio draft or their newest run. Opening the Studio
    creates an untouched draft (version 1), which is not work."""
    draft = (
        await session.execute(
            select(StudioDraft.updated_at, StudioDraft.term_id)
            .where(StudioDraft.user_id == user_id, StudioDraft.version > 1)
            .order_by(StudioDraft.updated_at.desc())
            .limit(1)
        )
    ).first()
    run = (
        await session.execute(
            select(ScheduleRun.created_at, ScheduleRun.term_id)
            .where(ScheduleRun.created_by == user_id)
            .order_by(ScheduleRun.created_at.desc())
            .limit(1)
        )
    ).first()
    done = [(at, term_id) for at, term_id in (x for x in (draft, run) if x is not None)]
    return max(done)[1] if done else None
