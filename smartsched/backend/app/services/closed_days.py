"""One answer to "does the published timetable meet on this date" (round 15: ACA-001, ADM-001, ADM-002).

A date is closed when a ``holidays`` row covers it or its week is marked HOLIDAY (:func:`closed_dates`, the calendar
the booking pages already use). Every surface asks here:

* ``bookings.timetable_occupancy`` leaves a class out on a closed date, so "Derslerim", the feeds and files, the room
  pages, find-room and the public pages all lose it at once; exams stay (they never move by themselves);
* a move is checked with :func:`move_issue`: a class whose every moved week is closed on the new weekday cannot go
  there, a class that only loses some of its weeks may, with a note;
* an administrator may still put a class on a holiday with a written reason; those placements are recorded on the run
  (``publish_guard``) and :func:`forced_slots` keeps them meeting;
* :func:`bookings_on` lists the bookings a holiday covers. Nothing here cancels or moves a booking."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from datetime import date, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Booking, BookingPeriod, Holiday, Room, ScheduleRun, Term, User, Week
from app.models.booking import BOOKED, PENDING
from app.schemas.calendar import Issue, Text2
from app.services.calendar import date_for, week_index_for_date

#: the name of a closed day nobody named (a holiday week without a label): a word of the interface, not stored data,
#: so every sentence says "Tatil" / "Holiday" by itself instead of repeating it (ADM-004)
GENERIC_NAME = "Tatil"

#: the conflict code of a move onto a closed day
HOLIDAY_CODE = "holiday"

#: (term week, weekday) -> (date, name)
ClosedSlots = Mapping[tuple[int, int], tuple[date, str]]


def is_generic(name: str | None) -> bool:
    return not name or name.strip().replace("İ", "i").casefold() in ("", GENERIC_NAME.casefold())


def named(name: str | None, *, en: bool = False) -> str:
    """ "tatil (23 Nisan)" / "a holiday (23 Nisan)"; without the brackets when the day has no name of its own."""
    word = "a holiday" if en else "tatil"
    return word if is_generic(name) else f"{word} ({name})"


async def closed_dates(session: AsyncSession, term: Term, weeks: Sequence[Week]) -> dict[date, str]:
    """Every closed date of ``term`` with its name: the ``holidays`` rows, then the days of the HOLIDAY weeks."""
    out: dict[date, str] = {}
    for h in (await session.execute(select(Holiday).where(Holiday.term_id == term.id))).scalars():
        d = h.date_start
        while d <= (h.date_end or h.date_start):
            out[d] = h.name
            d += timedelta(days=1)
    taken = {w.start_date for w in weeks if w.start_date}
    for w in weeks:
        if (w.kind or "").upper() != "HOLIDAY":
            continue
        start = w.start_date
        if start is None:  # a week added by hand without a date: the term's own arithmetic, never another week's days
            start = date_for(term, int(w.index), 1, list(weeks))
            if start is None or start in taken:
                continue
        for i in range(7):
            out.setdefault(start + timedelta(days=i), w.label or GENERIC_NAME)
    return out


async def closed_slots(session: AsyncSession, term: Term, weeks: Sequence[Week]) -> dict[tuple[int, int], Any]:
    """The closed dates by (term week, weekday), as placements are stored."""
    out: dict[tuple[int, int], tuple[date, str]] = {}
    rows = list(weeks)
    for d, name in sorted((await closed_dates(session, term, rows)).items()):
        wk = week_index_for_date(term, d, rows)
        if wk is not None:
            out[(wk, d.isoweekday())] = (d, name)
    return out


def forced_slots(run: ScheduleRun) -> set[tuple[int, int, int]]:
    """(assignment, week, weekday) an administrator put on a holiday on purpose: these classes do meet."""
    from app.services import publish_guard

    return {
        (int(p["id"]), int(w), int(p["day"]))
        for o in publish_guard.active_overrides(run)
        if HOLIDAY_CODE in (o.get("rules") or [])
        for p in o.get("placements") or []
        for w in p.get("weeks") or []
    }


def _dates_text(hits: Sequence[tuple[date, str]], *, en: bool) -> str:
    text = ", ".join(f"{d:%d.%m.%Y}{'' if is_generic(name) else f' ({name})'}" for d, name in hits[:3])
    return text if len(hits) <= 3 else f"{text} +{len(hits) - 3}"


def move_issue(closed: ClosedSlots, weeks: Iterable[int], day: int) -> Issue | None:
    """What a move of ``weeks`` onto ``day`` meets: a hard issue when every moved week is closed that day; a note
    when some are (a whole-term move is not refused for one holiday: the class only skips that date)."""
    asked = sorted({int(w) for w in weeks})
    hit = [w for w in asked if (w, day) in closed]
    if not hit:
        return None
    hits = [closed[(w, day)] for w in hit]
    tr, en = _dates_text(hits, en=False), _dates_text(hits, en=True)
    if len(hit) == len(asked):
        return Issue(
            code=HOLIDAY_CODE,
            severity="hard",
            weeks=hit,
            text=Text2(
                tr=f"{tr} tatil: tatil gününe taşınamaz",
                en=f"{en} {'is a holiday' if len(hits) == 1 else 'are holidays'}: nothing can be moved onto a holiday",
            ),
        )
    return Issue(
        code=HOLIDAY_CODE,
        severity="soft",
        weeks=hit,
        text=Text2(
            tr=f"{tr} tatil: bu tarihte ders yapılmaz, öteki haftalar taşınır",
            en=f"{en} {'is a holiday' if len(hits) == 1 else 'are holidays'}: no class then, the other weeks move",
        ),
    )


# --------------------------------------------------------------------------------------------------
# Bookings on a closed day
# --------------------------------------------------------------------------------------------------


async def term_closed_dates(session: AsyncSession, term_ids: Iterable[int]) -> dict[int, dict[date, str]]:
    out: dict[int, dict[date, str]] = {}
    for tid in sorted(set(term_ids)):
        term = await session.get(Term, tid)
        if term is None:
            continue
        weeks = list((await session.execute(select(Week).where(Week.term_id == tid).order_by(Week.index))).scalars())
        out[tid] = await closed_dates(session, term, weeks)
    return out


async def _upcoming(session: AsyncSession, *where: Any) -> list[Booking]:
    from app.services.bookings import today

    q = select(Booking).where(Booking.status.in_((BOOKED, PENDING)), Booking.date >= await today(session), *where)
    return list((await session.execute(q.order_by(Booking.date, Booking.start_period, Booking.id))).scalars())


async def _lines(session: AsyncSession, access: Any, rows: Sequence[Booking]) -> list[dict[str, Any]]:
    from app.services.bookings import can_view_user

    async def load(model: Any, ids: set[int]) -> dict[int, Any]:
        if not ids:
            return {}
        return {x.id: x for x in (await session.execute(select(model).where(model.id.in_(sorted(ids))))).scalars()}

    rooms = await load(Room, {b.room_id for b in rows})
    periods = await load(BookingPeriod, {b.period_id for b in rows if b.period_id})
    users = await load(User, {b.user_id for b in rows if b.user_id})
    out = []
    for b in rows:
        room, period, user = rooms.get(b.room_id), periods.get(b.period_id), users.get(b.user_id or 0)
        shown = user if user and room and can_view_user(access, b, room) else None
        out.append(
            {
                "id": b.id,
                "date": b.date.isoformat(),
                "time_start": f"{period.time_start:%H:%M}" if period else None,
                "time_end": f"{period.time_end:%H:%M}" if period else None,
                "room_id": b.room_id,
                "room": room.display_name if room else f"#{b.room_id}",
                "user_name": (shown.full_name or shown.username) if shown else None,
                "series_id": b.series_id,
                "requested": b.status == PENDING,
            }
        )
    return out


#: bookings listed in one answer; ``count`` always says how many there are
LIST_MAX = 200


async def bookings_on(session: AsyncSession, access: Any, term_id: int, first: date, last: date) -> dict[str, Any]:
    """The bookings and open requests of the term between two dates, today on: what a holiday there would cover."""
    rows = await _upcoming(session, Booking.term_id == term_id, Booking.date.between(first, last))
    return {"count": len(rows), "bookings": await _lines(session, access, rows[:LIST_MAX])}


async def closed_bookings(session: AsyncSession, access: Any) -> dict[str, Any]:
    """Every coming booking that falls on a closed day of its term, by day (the planner's conflict page)."""
    from app.services.bookings import today

    first = await today(session)
    q = select(Booking.term_id).where(Booking.status.in_((BOOKED, PENDING)), Booking.date >= first).distinct()
    closed = await term_closed_dates(session, [int(t) for t in (await session.execute(q)).scalars() if t])
    dates = {d for days in closed.values() for d in days if d >= first}
    if not dates:
        return {"count": 0, "days": []}
    rows = [
        b
        for b in await _upcoming(session, Booking.date.between(min(dates), max(dates)))
        if b.date in closed.get(b.term_id, {})
    ]
    by_day: dict[tuple[date, int], list[dict[str, Any]]] = defaultdict(list)
    for b, line in zip(rows, await _lines(session, access, rows[:LIST_MAX]), strict=False):
        by_day[(b.date, b.term_id)].append(line)
    days = [
        {"date": d.isoformat(), "term_id": tid, "name": closed[tid][d], "bookings": lines}
        for (d, tid), lines in sorted(by_day.items())
    ]
    return {"count": len(rows), "days": days}


async def mark(session: AsyncSession, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """``closed`` on each booking (``bookings.booking_out``): why its day is closed, else ``None``. A booking made
    before the holiday was saved stands; its owner sees that nobody opens the building for it (ADM-001)."""
    from app.services.bookable import calendar_label

    live = [r for r in rows if r["status"] in (BOOKED, PENDING)]
    closed = await term_closed_dates(session, {int(r["term_id"]) for r in live if r["term_id"]})
    for r in rows:
        r["closed"] = None
    for r in live:
        d = date.fromisoformat(r["date"])
        name = closed.get(int(r["term_id"] or 0), {}).get(d)
        if name is not None:
            r["closed"] = {"reason": HOLIDAY_CODE, **calendar_label(d, HOLIDAY_CODE, name)}
    return rows


async def changed(session: AsyncSession) -> None:
    """A holiday or a closed week was saved: the class calendars people connected are brought up to date (the
    subscribed links read the plan at the next visit anyway). Runs in the caller's transaction."""
    from app.services import calendar_connectors

    await calendar_connectors.queue_classes(session)
