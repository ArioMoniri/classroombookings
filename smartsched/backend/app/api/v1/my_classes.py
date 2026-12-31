"""PER-F09 (fix-h-2026-10-18): "Derslerim", an academician's own classes in one week, read-only.

``GET /me/classes/week?date=YYYY-MM-DD`` lists the published classes of the instructor record(s) linked to the
account (P19-L1 ``Instructor.user_id``) from Monday to Sunday of that date's week (today's week without one), from
the same occurrences the "Derslerim" calendar feed serves (``calendar_classes.live_occurrences``). Without a linked
record it answers ``linked: false`` with an empty list, never a 403, so the page can say what to do.

FLT R1 (#26): a board cell without a meeting-request link (a grid imported before its planning list) is still
listed, resolved by course code -> the course's sections -> their teachers (``calendar_classes.term_occurrences``);
each class says how it was resolved: ``linked_by`` is ``"request"`` or ``"course_code"``.
"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any

from fastapi import APIRouter, Query
from sqlalchemy import select

from app.api.deps import DB, CurrentAccess
from app.models import Assignment, ScheduleRun, Term
from app.services import bookings as booking_svc
from app.services import calendar_classes as cc
from app.services import closed_days
from app.services.bookings_calendar import TermInfo, term_info
from app.services.term_weeks import EXAM_TERM_KINDS

router = APIRouter(prefix="/me", tags=["my-classes"])


@router.get("/classes/week")
async def my_classes_week(
    db: DB, access: CurrentAccess, day: date | None = Query(None, alias="date")
) -> dict[str, Any]:
    today = await booking_svc.today(db)
    anchor = day or today
    monday = anchor - timedelta(days=anchor.weekday())
    sunday = monday + timedelta(days=6)
    out: dict[str, Any] = {
        "week_start": monday.isoformat(),
        "week_end": sunday.isoformat(),
        "prev": (monday - timedelta(days=7)).isoformat(),
        "next": (monday + timedelta(days=7)).isoformat(),
        "today": today.isoformat(),
        "linked": False,
        "term_id": None,
        "classes": [],
        # the days of this week nothing is taught on, with the name (ACA-001)
        "holidays": [],
        # ACA-002: the first and the last Monday worth opening, and why this week is empty when it lies outside a term
        "min_week": None,
        "max_week": None,
        "outside": None,
    }
    ids = await cc.linked_instructor_ids(db, access.user_id)
    if not ids:
        return out
    out["linked"] = True
    out.update(await _term_frame(db, monday))
    # every page of an academician asks this (the sidebar's "Derslerim"): only the week is read, not the term's feed
    live = await cc.live_occurrences(db, cc.ScopeFilter(instructor_ids=frozenset(ids)), monday, sunday)
    rows = sorted(live, key=lambda o: (o.start, o.codes))
    linked_by = await link_kinds(db, {o.assignment_id for o in rows})
    out["classes"] = [
        {
            "uid": o.uid,
            "date": o.start.date().isoformat(),
            "start": o.start.strftime("%H:%M"),
            "end": o.end.strftime("%H:%M"),
            "codes": list(o.codes),
            "section": o.section,
            "title": o.title,
            "rooms": list(o.rooms),
            "week": o.week,
            "linked_by": linked_by.get(o.assignment_id, "course_code"),
        }
        for o in rows
    ]
    out["term_id"] = rows[0].term_id if rows else None
    return out


async def _term_frame(db: Any, monday: date) -> dict[str, Any]:
    """What the terms with a published timetable say about the week of ``monday``: its closed days, the span of weeks
    worth paging through (one week past either end says that the term is over or has not begun) and, for a week no
    published term covers, which term ended last or starts next. A term that exists without a published timetable
    names itself (R18 ACA-005), and one after the published terms can be paged to."""
    week = timedelta(days=7)
    q = select(ScheduleRun.term_id).where(ScheduleRun.is_active.is_(True), ScheduleRun.kind != "EXAM").distinct()
    published = set((await db.execute(q)).scalars())
    infos: list[TermInfo] = []
    waiting: list[TermInfo] = []
    for term in (await db.execute(select(Term).order_by(Term.id))).scalars().all():
        if term.id not in published and (term.kind or "").upper() in EXAM_TERM_KINDS:
            continue
        info = await term_info(db, term)
        if info is not None:
            (infos if term.id in published else waiting).append(info)
    if not infos:
        return {}
    first, last = min(i.start for i in infos), max(i.end for i in infos)
    ahead = max((i.end for i in waiting), default=last)
    out: dict[str, Any] = {
        "min_week": (first - timedelta(days=first.weekday()) - week).isoformat(),
        "max_week": max(
            last - timedelta(days=last.weekday()) + week, ahead - timedelta(days=ahead.weekday())
        ).isoformat(),
    }
    sunday = monday + timedelta(days=6)
    here = [i for i in infos if i.start <= sunday and i.end >= monday]
    days: dict[date, str] = {}
    for i in here:
        for d, name in (await closed_days.closed_dates(db, i.term, i.weeks)).items():
            if monday <= d <= sunday:
                days.setdefault(d, "" if closed_days.is_generic(name) else name)
    out["holidays"] = [{"date": d.isoformat(), "name": name} for d, name in sorted(days.items())]
    if not here:
        blank = next((i for i in waiting if i.start <= sunday and i.end >= monday), None)
        ended = max((i for i in infos if i.end < monday), key=lambda i: i.end, default=None)
        if blank is not None:
            out["outside"] = {"state": "unpublished", "term": blank.term.name, "date": blank.start.isoformat()}
        elif ended is not None:
            out["outside"] = {"state": "ended", "term": ended.term.name, "date": ended.end.isoformat()}
        else:
            nxt = min(infos, key=lambda i: i.start)
            out["outside"] = {"state": "not_started", "term": nxt.term.name, "date": nxt.start.isoformat()}
    return out


async def link_kinds(db: Any, assignment_ids: set[int]) -> dict[int, str]:
    """``assignment id -> "request" | "course_code"``: how the teacher was found for each class (#26)."""
    if not assignment_ids:
        return {}
    q = select(Assignment.id, Assignment.meeting_request_id).where(Assignment.id.in_(sorted(assignment_ids)))
    return {int(aid): "request" if mr is not None else "course_code" for aid, mr in (await db.execute(q)).all()}
