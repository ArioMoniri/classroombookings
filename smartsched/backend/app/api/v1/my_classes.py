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
from app.models import Assignment
from app.services import bookings as booking_svc
from app.services import calendar_classes as cc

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
    }
    ids = await cc.linked_instructor_ids(db, access.user_id)
    if not ids:
        return out
    out["linked"] = True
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


async def link_kinds(db: Any, assignment_ids: set[int]) -> dict[int, str]:
    """``assignment id -> "request" | "course_code"``: how the teacher was found for each class (#26)."""
    if not assignment_ids:
        return {}
    q = select(Assignment.id, Assignment.meeting_request_id).where(Assignment.id.in_(sorted(assignment_ids)))
    return {int(aid): "request" if mr is not None else "course_code" for aid, mr in (await db.execute(q)).all()}
