"""P2 conflict resolver after publishing (docs/product/booking-enhancements.md §P2 and §4.4).

When a timetable run is published (``POST /runs/{id}/activate`` -> event ``run.activate``), :func:`detect` stores
one ``booking_conflicts`` row per active booking or open request of the run's term (from today on) whose slot the
run's classes now hold. The planner then works through the resolver:

* :func:`plan` -- the open conflicts grouped by series (a 14-week series is one row), each with ranked options:
  ``move_room`` (same time, a free room that fits: the booking's headcount or else the old room's capacity, the
  booking's features or else the old room's solver tags, same building first; the T1 finder ranks them),
  ``move_period`` (same room, an adjacent period), ``move_day`` (same room and period, another weekday of that
  week; single bookings), ``cancel`` (with a reason; an open request is declined) and ``override`` (keep the
  booking although the timetable holds the slot; ``planning.admin`` only). With no move option the row says why
  ("Yayınlanan programla çakıştı, uygun derslik bulunamadı").
* :func:`apply` -- a batch of decisions, all or nothing (any invalid item rolls every item back, nothing is
  written), audited (``booking.move`` / ``booking.cancel`` / ``approval.reject`` bulk events and
  ``booking_conflict.resolve``), and **one digest per owner** through :mod:`app.services.notify_dispatch`
  (``booking.conflict_resolved``: "Rezervasyonlarınız yeni programa göre güncellendi: 3 değişiklik"). Applying
  the same payload twice changes nothing the second time and sends nothing twice.
* :func:`auto` -- the top option of every conflict whose score clears :data:`AUTO_SCORE`, as a dry-run payload
  the planner accepts in bulk.
* :func:`mine` / :func:`accept` -- the owner's side (W3E-20): detection tells each owner once (``booking.displaced``),
  :func:`mine` offers the best free room for every displaced booking of the caller and :func:`accept` moves it there
  on one tap. The offer respects the caller's own permissions and policies; a room that needs approval becomes a
  request (approval-first stays). Nothing is moved without that tap.

A plan belongs to its run: once another run of the same term and kind is published its open rows become
``IGNORED`` (``superseded``) and the plan of the old run answers 409 ``plan_stale``.
"""

from __future__ import annotations

import contextlib
import hashlib
import logging
from collections import defaultdict
from datetime import date, timedelta
from typing import Any

from sqlalchemy import and_, delete, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.importers.normalize import PERIODS
from app.models import Booking, BookingSlot, Building, ScheduleRun, Term, User
from app.models.base import utcnow
from app.models.booking import BOOKED, CANCELLED, PENDING, REJECTED
from app.models.catalog import Room
from app.models.conflicts import IGNORED, OPEN, RESOLVED, BookingConflict
from app.services import audit
from app.services import bookings as bsvc
from app.services import notify_dispatch as nd
from app.services.bookable import Bookable
from app.services.booking_policies import DAY_EN, DAY_TR
from app.services.bookings_calendar import CalendarError, applied_schedule, term_info
from app.services.bookings_perms import Access
from app.services.events import DomainEvent, publish_event, subscribe

log = logging.getLogger(__name__)

EVENT = "booking.conflict_resolved"
DISPLACED = "booking.displaced"
#: displaced bookings an owner is offered a room for in one answer (each needs a room search)
MINE_MAX = 20
ACTIONS = ("move_room", "move_period", "move_day", "cancel", "override")
SCOPES = ("one", "future", "all")
#: auto-pick threshold: a room option whose finder score (wasted-seat share + unrequested-tag penalty - building
#: bonus) is at most this, or any same-room period / day move
AUTO_SCORE = 0.5
NO_ROOM_TR = "Yayınlanan programla çakıştı, uygun derslik bulunamadı"
NO_ROOM_EN = "Clashes with the published timetable; no suitable room was found"
SHIFTS = (1, -1, 2, -2)


class ConflictError(Exception):
    def __init__(self, status: int, code: str, message: str, message_tr: str, **data: Any) -> None:
        super().__init__(message)
        self.status, self.code, self.message, self.message_tr, self.data = status, code, message, message_tr, data

    def as_detail(self) -> dict[str, Any]:
        return {
            "code": self.code,
            "message": self.message,
            "message_en": self.message,
            "message_tr": self.message_tr,
            **self.data,
        }


# --------------------------------------------------------------------------------------------------
# Detection
# --------------------------------------------------------------------------------------------------


def _clash_en(n: int) -> str:
    return f"{n} booking clashes" if n == 1 else f"{n} bookings clash"


async def detect(session: AsyncSession, run: ScheduleRun, actor: User | None = None) -> dict[str, int]:
    """Store the clashes of ``run`` (published) with the term's bookings and requests from today on; close the open
    rows of runs it replaced. Idempotent: an existing (run, booking) row is kept as it is."""
    today = await bsvc.today(session)
    superseded = list(
        (
            await session.execute(
                select(BookingConflict)
                .join(ScheduleRun, ScheduleRun.id == BookingConflict.run_id)
                .where(
                    BookingConflict.status == OPEN,
                    BookingConflict.run_id != run.id,
                    ScheduleRun.term_id == run.term_id,
                    ScheduleRun.kind == run.kind,
                )
            )
        ).scalars()
    )
    now = utcnow()
    for c in superseded:
        c.status, c.resolved_at = IGNORED, now
        c.resolution = {"action": "superseded", "by_run_id": run.id, "at": now.isoformat()}
    rows = list(
        (
            await session.execute(
                select(Booking).where(
                    Booking.term_id == run.term_id,
                    Booking.status.in_((BOOKED, PENDING)),
                    Booking.date >= today,
                )
            )
        ).scalars()
    )
    existing = {
        c.booking_id: c
        for c in (await session.execute(select(BookingConflict).where(BookingConflict.run_id == run.id))).scalars()
    }
    found: dict[int, bsvc.Held] = {}
    if rows:
        occ = await bsvc.timetable_occupancy(
            session, {b.room_id for b in rows}, min(b.date for b in rows), max(b.date for b in rows)
        )
        for b in rows:
            held = next(
                (
                    h
                    for h in occ.get((b.room_id, b.date), [])
                    if h.kind == "timetable" and h.run_id == run.id and h.overlaps(b.start_period, b.end_period)
                ),
                None,
            )
            if held is not None:
                found[b.id] = held
    new = 0
    displaced: list[tuple[BookingConflict, Booking]] = []
    for b in rows:
        held = found.get(b.id)
        if held is None or b.id in existing:
            continue
        displaced.append(
            (
                BookingConflict(
                    run_id=run.id,
                    term_id=run.term_id,
                    booking_id=b.id,
                    series_id=b.series_id,
                    room_id=b.room_id,
                    date=b.date,
                    start_period=b.start_period,
                    end_period=b.end_period,
                    held={
                        "assignment_id": held.ref_id,
                        "label": held.label,
                        "start_period": held.start,
                        "end_period": held.end,
                    },
                    detected_at=now,
                    status=OPEN,
                ),
                b,
            )
        )
        session.add(displaced[-1][0])
        new += 1
    cleared = 0
    for bid, c in existing.items():
        if c.status == OPEN and bid not in found:
            c.status, c.resolved_at = IGNORED, now
            c.resolution = {"action": "cleared", "at": now.isoformat()}
            cleared += 1
    await session.flush()
    await _tell_owners(session, run, displaced)
    out = {
        "new": new,
        "open": new + sum(1 for c in existing.values() if c.status == OPEN),
        "cleared": cleared,
        "superseded": len(superseded),
    }
    if new or cleared or superseded:
        await audit.record(
            session, "booking_conflict.detect", "run", run.id, after=out, actor=actor, term_id=run.term_id
        )
    return out


async def _tell_owners(session: AsyncSession, run: ScheduleRun, found: list[tuple[BookingConflict, Booking]]) -> None:
    """One ``booking.displaced`` notice per owner of a clashing booking (requests are left to the resolver). It names
    the bookings only: the free rooms are looked up when the owner opens it, so an old notice never offers a room
    that is taken by then. A booking without an owner is told to its department's secretary (:func:`_readers`)."""
    from app.services.bookings_notify import _language

    per: dict[tuple[int, bool], list[tuple[BookingConflict, Booking]]] = defaultdict(list)
    users: dict[int, User] = {}
    known: _Secretaries = {}
    for c, b in found:
        for reader, own in await _readers(session, b, known) if b.status == BOOKED else []:
            users[reader.id] = reader
            per[(reader.id, own)].append((c, b))
    for (uid, own), pairs in sorted(per.items(), key=lambda x: x[0]):
        tr = (await _language(session, users[uid])) == "tr"
        pairs.sort(key=lambda x: (x[1].date, x[1].start_period, x[1].id))
        lines = []
        for _, b in pairs[:10]:
            room = await session.get(Room, b.room_id)
            where = room.display_name if room else ""
            lines.append(f"{b.date:%d.%m.%Y} {_period_text(b.start_period, b.end_period)} {where}")
        if len(pairs) > 10:
            lines.append(f"+{len(pairs) - 10}")
        n_b = len(pairs)
        ids = sorted(c.id for c, _ in pairs)
        digest = hashlib.sha256(",".join(map(str, ids)).encode()).hexdigest()[:16]
        ask = (
            "Boş bir derslik önerisi varsa Rezervasyonlarım'da tek dokunuşla kabul edebilirsiniz."
            if tr
            else "If a free room is suggested, you can accept it with one tap in My bookings."
        )
        title = (
            f"Yayımlanan programla çakışan rezervasyonunuz var: {n_b}"
            if tr
            else f"Your bookings that clash with the published timetable: {n_b}"
        )
        if not own:
            title = (
                f"Bölümünüzün sahipsiz {n_b} rezervasyonu yayımlanan programla çakışıyor"
                if tr
                else f"Your department's bookings without an owner that clash with the published timetable: {n_b}"
            )
            ask = (
                "Rezervasyonu yapanın hesabı artık etkin değil. Derslik değişikliğini planlama birimi yapar."
                if tr
                else "The account that made the booking is no longer active. The planning office changes the room."
            )
        await nd.dispatch(
            session,
            users[uid],
            nd.Notice(
                event=DISPLACED,
                key=f"displaced:{run.id}:{uid}:{digest}",
                title=title,
                body="\n".join([*lines, ask]),
                link="/my-bookings" if own else "/bookings",
                booking_id=pairs[0][1].id,
                data={"run_id": run.id, "conflict_ids": ids, "booking_ids": [b.id for _, b in pairs]},
            ),
        )


async def on_run_activated(session: AsyncSession, ev: DomainEvent) -> None:
    """``run.activate`` subscriber: detection inside the publish transaction, in a SAVEPOINT so that a failure here
    can never undo the publish."""
    run = await session.get(ScheduleRun, int(ev.entity_id))
    if run is None:
        return
    actor = await session.get(User, ev.actor_id) if ev.actor_id else None
    sp = await session.begin_nested()
    try:
        await detect(session, run, actor)
    except Exception:  # noqa: BLE001 - the publish stands; the planner can re-scan (POST .../detect)
        await sp.rollback()
        log.exception("conflict detection for run %s failed", run.id)
        return
    await sp.commit()


subscribe("run.activate", on_run_activated)


# --------------------------------------------------------------------------------------------------
# Plan
# --------------------------------------------------------------------------------------------------


async def active_run(session: AsyncSession, run_id: int) -> ScheduleRun:
    run = await session.get(ScheduleRun, run_id)
    if run is None:
        raise ConflictError(404, "run_not_found", "run not found", "program bulunamadı")
    if not run.is_active:
        raise ConflictError(
            409,
            "plan_stale",
            f"run {run_id} is not the published timetable any more; open the resolver of the published run",
            f"{run_id} numaralı program artık yayında değil; yayındaki programın çakışmalarını açın",
        )
    return run


def _group_key(c: BookingConflict, b: Booking | None = None, together: list[Booking] | None = None) -> str:
    """A series is one row; so is a submission of several periods (T-R1-13, A-12: one multi-booking, one date, one
    room), so its options keep the periods together. T-R2-13 (R1-M-26): the periods a person requested one by one
    for the same room and day, back to back (``together`` from ``_submission``), are one row too; anything else is
    one row per booking."""
    if c.series_id:
        return f"series:{c.series_id}"
    if b is not None and b.multi_booking_id:
        return f"multi:{b.multi_booking_id}:{b.date.isoformat()}:{b.room_id}"
    if together and len(together) > 1:
        return f"adjacent:{together[0].id}"
    return f"booking:{c.booking_id}"


async def _submission(session: AsyncSession, b: Booking) -> list[Booking]:
    """The periods booked or requested together with ``b`` (same multi-booking, date and room), in period order;
    ``[b]`` for a series instance. A lone single booking or request joins the ones its owner made for the same
    room and day in the periods right next to it (T-R2-13: the staff's "P7-P8 request" sent as two POSTs reads as
    one request, as it does in Taleplerim), so the resolver's options keep them together."""
    if b.series_id:
        return [b]
    if b.multi_booking_id:
        q = select(Booking).where(
            Booking.multi_booking_id == b.multi_booking_id,
            Booking.date == b.date,
            Booking.room_id == b.room_id,
            Booking.status.in_((BOOKED, PENDING)),
        )
        rows = list((await session.execute(q.order_by(Booking.start_period, Booking.id))).scalars())
        return rows or [b]
    q = select(Booking).where(
        Booking.user_id == b.user_id,
        Booking.date == b.date,
        Booking.room_id == b.room_id,
        Booking.status == b.status,
        Booking.series_id.is_(None),
        Booking.multi_booking_id.is_(None),
    )
    rows = list((await session.execute(q.order_by(Booking.start_period, Booking.id))).scalars())
    run: list[Booking] = []
    for x in rows:
        if run and x.start_period != run[-1].end_period + 1:
            if any(y.id == b.id for y in run):
                break
            run = []
        run.append(x)
    return run if any(y.id == b.id for y in run) else [b]


def _period_text(s: int, e: int) -> str:
    from app.importers import normalize as n

    return f"{n.PERIODS[s - 1].start:%H:%M}-{n.PERIODS[e - 1].end:%H:%M}"


async def _building_code(session: AsyncSession, room: Room) -> str | None:
    if room.building_id:
        b = await session.get(Building, room.building_id)
        if b is not None:
            return b.code
    return room.code[:1] or None


async def _span_period(session: AsyncSession, info: Any, room: Room, d: date, s: int, e: int) -> int | None:
    from app.services.approvals import _period_for_span

    try:
        return await _period_for_span(session, info, room, d, s, e)
    except CalendarError:
        return None


async def _owner(session: AsyncSession, b: Booking) -> User | None:
    for uid in (b.user_id, b.created_by):
        if uid:
            u = await session.get(User, uid)
            if u is not None and u.is_active:
                return u
    return None


_Secretaries = dict[int | None, list[User]]


async def _readers(session: AsyncSession, b: Booking, known: _Secretaries) -> list[tuple[User, bool]]:
    """Who hears about a change of ``b``: ``(its owner, True)``; without an active owner every secretary of its
    department as ``(secretary, False)`` (``planning.department``); empty when there is none either. ``known``
    keeps the secretaries read so far."""
    from app.services import department_scope

    owner = await _owner(session, b)
    if owner is not None:
        return [(owner, True)]
    if b.department_id not in known:
        known[b.department_id] = await department_scope.secretaries(session, b.department_id)
    return [(u, False) for u in known[b.department_id]]


async def _options(
    session: AsyncSession,
    access: Access,
    run: ScheduleRun,
    room: Room,
    first: Booking,
    clash: list[BookingConflict],
    exclude: set[int],
    parts: list[tuple[int, int]] | None = None,
    *,
    rooms_only: bool = False,
) -> tuple[list[dict[str, Any]], str | None]:
    """``parts``: the (start, end) periods of a submission booked together (T-R1-13); every option moves all of them,
    so the span is their whole range and a period move shifts each part."""
    from app.services import find_room as fr

    term = await session.get(Term, run.term_id)
    info = await term_info(session, term) if term else None
    dates = sorted({c.date for c in clash})
    parts = parts or [(first.start_period, first.end_period)]
    s, e = min(p[0] for p in parts), max(p[1] for p in parts)
    # T-R1-13 (R1-M-26): with no headcount on the booking the room's seats only rank the rooms; no sentence claims a
    # headcount nobody gave ("Kapasite 45: 45 kişi için %0 boş koltuk")
    known_headcount = bool(first.headcount)
    headcount = first.headcount or room.capacity or 0
    opts: list[dict[str, Any]] = []
    reason_detail: str | None = None
    if info is not None:
        q = fr.FindQuery(
            term_id=run.term_id,
            dates=dates,
            start=s,
            end=e,
            headcount=headcount,
            tags=[str(t) for t in (room.tags or [])],
            preferred_building=await _building_code(session, room),
            include_busy=False,
            flex_periods=0,
            limit=8,
        )
        try:
            res = await fr.find_rooms(session, access, q)
        except fr.FindError as exc:
            res = {"results": []}
            reason_detail = exc.message_tr
        for x in res["results"]:
            if x["room_id"] == room.id or x["status"] not in ("free", "requestable"):
                continue
            if x["start_period"] != s or x["end_period"] != e:
                continue
            opts.append(
                {
                    "id": f"room:{x['room_id']}",
                    "kind": "move_room",
                    "room_id": x["room_id"],
                    "room": x["name"],
                    "capacity": x["capacity"],
                    "building": x["building"],
                    "start_period": s,
                    "end_period": e,
                    "dates": [d.isoformat() for d in dates],
                    "score": x["fit"]["score"],
                    # what the caller may do there: ``book`` or ``request`` (the room needs approval)
                    "mode": x["action"],
                    "reason": {
                        "tr": f"{x['name']} aynı saatte boş ({x['reason']['tr']})",
                        "en": f"{x['name']} is free at the same time ({x['reason']['en']})",
                    }
                    if known_headcount
                    else {
                        "tr": f"{x['name']} aynı saatte boş ({x['capacity']} kişilik)",
                        "en": f"{x['name']} is free at the same time ({x['capacity']} seats)",
                    },
                }
            )
            if len([o for o in opts if o["kind"] == "move_room"]) >= 5:
                break
        if rooms_only:
            return sorted(opts, key=lambda o: (o["score"], o["id"])), reason_detail
        # same room, an adjacent period on every clashing date
        for shift in SHIFTS:
            ns, ne = s + shift, e + shift
            if ns < 1 or ne > 18:
                continue
            ok = True
            for d in dates:
                # every part of the submission needs its own period after the shift
                shifted = [await _span_period(session, info, room, d, ps + shift, pe + shift) for ps, pe in parts]
                if any(pid is None for pid in shifted):
                    ok = False
                    break
                if await bsvc.find_conflict(session, room.id, d, ns, ne, exclude=exclude) is not None:
                    ok = False
                    break
            if ok:
                opts.append(
                    {
                        "id": f"period:{ns}-{ne}",
                        "kind": "move_period",
                        "room_id": room.id,
                        "room": room.display_name,
                        "start_period": ns,
                        "end_period": ne,
                        "dates": [d.isoformat() for d in dates],
                        "score": 0.1 * abs(shift),
                        "reason": {
                            "tr": f"{room.display_name} {_period_text(ns, ne)} boş ({fr.shift_words(shift, 'tr')})",
                            "en": f"{room.display_name} free {_period_text(ns, ne)} ({fr.shift_words(shift, 'en')})",
                        },
                    }
                )
        # same room and period, another weekday of the same week (single bookings)
        if len(dates) == 1:
            d0 = dates[0]
            today = await bsvc.today(session)
            monday = d0 - timedelta(days=d0.isoweekday() - 1)
            others = [monday + timedelta(days=i) for i in range(5) if monday + timedelta(days=i) != d0]
            others = [d for d in others if d >= today]
            # the same "is this day open" as the screens (#276): a blackout is no suggestion, nor hours a rule closes
            may = await Bookable.load(session, access, info, today, [room])
            t0, t1 = PERIODS[s - 1].start, PERIODS[e - 1].end
            for d in others:
                if await may.day(d, [room]) is not None or await may.refused(room, d, t0, t1) is not None:
                    continue
                same = [await _span_period(session, info, room, d, ps, pe) for ps, pe in parts]
                if any(pid is None for pid in same):
                    continue
                if await bsvc.find_conflict(session, room.id, d, s, e, exclude=exclude) is None:
                    opts.append(
                        {
                            "id": f"day:{d.isoformat()}",
                            "kind": "move_day",
                            "room_id": room.id,
                            "room": room.display_name,
                            "start_period": s,
                            "end_period": e,
                            "dates": [d.isoformat()],
                            "score": 0.3 + 0.01 * abs((d - d0).days),
                            "reason": {
                                "tr": f"{room.display_name} {DAY_TR[d.isoweekday()]} {d:%d.%m} aynı saatte boş",
                                "en": f"{room.display_name} free on {DAY_EN[d.isoweekday()]} {d:%d/%m} at the "
                                "same time",
                            },
                        }
                    )
    opts.sort(key=lambda o: (o["score"], ACTIONS.index(o["kind"]), o["id"]))
    no_room = None
    if not opts:
        need = f"{headcount} kişilik" + (
            f", {', '.join(str(t) for t in room.tags or [])} özellikli" if room.tags else ""
        )
        no_room = reason_detail or f"{need} boş derslik yok ({', '.join(f'{d:%d.%m.%Y}' for d in dates)})"
    opts.append(
        {
            "id": "cancel",
            "kind": "cancel",
            "default_reason": NO_ROOM_TR if no_room else "Yayınlanan programla çakıştı",
            "reason": {"tr": "Rezervasyonu gerekçesiyle iptal et", "en": "Cancel the booking with a reason"},
        }
    )
    if access.can("planning.admin"):
        opts.append(
            {
                "id": "override",
                "kind": "override",
                "admin_only": True,
                "link": f"/calendar?run={run.id}",
                "reason": {
                    "tr": "Rezervasyonu koru (yönetici kararı; programın düzeltilmesi gerekir)",
                    "en": "Keep the booking (administrator decision; the timetable needs adjusting)",
                },
            }
        )
    return opts, no_room


async def _booking_line(session: AsyncSession, b: Booking, room: Room | None) -> dict[str, Any]:
    owner = await session.get(User, b.user_id) if b.user_id else None
    return {
        "booking_id": b.id,
        "status": b.status,
        "date": b.date.isoformat(),
        "start_period": b.start_period,
        "end_period": b.end_period,
        "time": _period_text(b.start_period, b.end_period),
        "room_id": b.room_id,
        "room": room.display_name if room else None,
        "user_id": b.user_id,
        "user": audit.user_label(owner),
        "notes": b.notes,
        "headcount": b.headcount,
    }


async def plan(session: AsyncSession, access: Access, run_id: int) -> dict[str, Any]:
    run = await active_run(session, run_id)
    rows = list(
        (
            await session.execute(
                select(BookingConflict)
                .where(BookingConflict.run_id == run.id, BookingConflict.status == OPEN)
                .order_by(BookingConflict.date, BookingConflict.start_period, BookingConflict.id)
            )
        ).scalars()
    )
    groups: dict[str, list[tuple[BookingConflict, Booking | None]]] = defaultdict(list)
    for c in rows:
        b = await session.get(Booking, c.booking_id)
        groups[_group_key(c, b, await _submission(session, b) if b is not None else None)].append((c, b))
    out_groups: list[dict[str, Any]] = []
    for key, pairs in groups.items():
        live = [(c, b) for c, b in pairs if b is not None]
        if not live:
            continue
        first = live[0][1]
        room = await session.get(Room, first.room_id)
        if room is None:
            continue
        together = await _submission(session, first)
        ids = {b.id for _, b in live} | {b.id for b in together}
        if first.series_id:
            ids |= set(
                (
                    await session.execute(
                        select(Booking.id).where(Booking.series_id == first.series_id, Booking.status == BOOKED)
                    )
                ).scalars()
            )
        parts = [(b.start_period, b.end_period) for b in together]
        options, no_room = await _options(session, access, run, room, first, [c for c, _ in live], ids, parts)
        out_groups.append(
            {
                "key": key,
                "series_id": first.series_id,
                "kind": "series" if first.series_id else ("submission" if len(together) > 1 else "booking"),
                "requested": first.status == PENDING,
                "room_id": room.id,
                "room": room.display_name,
                "default_scope": "one",
                "conflicts": [
                    {"conflict_id": c.id, **await _booking_line(session, b, room), "held": c.held} for c, b in live
                ],
                "options": options,
                "no_room_reason": {"tr": f"{NO_ROOM_TR}: {no_room}", "en": NO_ROOM_EN} if no_room else None,
            }
        )
    series = sum(1 for g in out_groups if g["series_id"])
    n_conf = sum(len(g["conflicts"]) for g in out_groups)
    return {
        "run_id": run.id,
        "term_id": run.term_id,
        "open": n_conf,
        "groups": out_groups,
        "banner": {
            "tr": f"Yayınlanan programla çakışan {n_conf} rezervasyon ({series} seri) · Çöz",
            "en": f"{_clash_en(n_conf)} with the published timetable ({series} series) · Resolve",
        }
        if n_conf
        else None,
    }


async def summary(session: AsyncSession) -> dict[str, Any]:
    """Open conflicts of every published run (the planner's banner)."""
    q = (
        select(BookingConflict, ScheduleRun)
        .join(ScheduleRun, ScheduleRun.id == BookingConflict.run_id)
        .where(BookingConflict.status == OPEN, ScheduleRun.is_active.is_(True))
    )
    per: dict[int, dict[str, Any]] = {}
    for c, run in (await session.execute(q)).all():
        item = per.setdefault(
            run.id,
            {
                "run_id": run.id,
                "term_id": run.term_id,
                "kind": run.kind,
                "label": run.label,
                "open": 0,
                "_series": set(),
            },
        )
        item["open"] += 1
        if c.series_id:
            item["_series"].add(c.series_id)
    runs = []
    for item in per.values():
        series = len(item.pop("_series"))
        item["series"] = series
        item["message_tr"] = f"Yayınlanan programla çakışan {item['open']} rezervasyon ({series} seri) · Çöz"
        item["message_en"] = f"{_clash_en(item['open'])} with the published timetable ({series} series)"
        runs.append(item)
    return {"runs": sorted(runs, key=lambda x: x["run_id"])}


async def auto(session: AsyncSession, access: Access, run_id: int) -> dict[str, Any]:
    """Dry run only: the payload of ``apply`` with, for every conflict, the best option that clears the threshold
    and that no earlier suggestion of the batch took already (two clashes at 09:20 never get the same free room)."""
    p = await plan(session, access, run_id)
    items: list[dict[str, Any]] = []
    left: list[dict[str, Any]] = []
    claimed: set[tuple[int, str, int]] = set()
    for g in p["groups"]:
        moves = [
            o
            for o in g["options"]
            if o["kind"] in ("move_room", "move_period", "move_day")
            and (o["kind"] != "move_room" or o["score"] <= AUTO_SCORE)
        ]
        for c in g["conflicts"]:
            pick = None
            for o in moves:
                day = o["dates"][0] if o["kind"] == "move_day" else c["date"]
                slots = {(o["room_id"], day, q) for q in range(o["start_period"], o["end_period"] + 1)}
                if not slots & claimed:
                    pick, claimed = o, claimed | slots
                    break
            if pick is not None:
                items.append(
                    {"conflict_id": c["conflict_id"], "action": pick["kind"], "option_id": pick["id"], "scope": "one"}
                )
            else:
                left.append(
                    {
                        "conflict_id": c["conflict_id"],
                        "group": g["key"],
                        "reason": g["no_room_reason"]
                        or {"tr": "Eşiği geçen boş seçenek kalmadı", "en": "No free option above the threshold left"},
                    }
                )
    return {"run_id": p["run_id"], "dry_run": True, "items": items, "unresolved": left}


# --------------------------------------------------------------------------------------------------
# Apply
# --------------------------------------------------------------------------------------------------


def _problem(conflict_id: int | None, code: str, tr: str, en: str) -> dict[str, Any]:
    return {"conflict_id": conflict_id, "code": code, "message_tr": tr, "message_en": en}


async def _targets(session: AsyncSession, c: BookingConflict, b: Booking, scope: str) -> list[Booking]:
    if not b.series_id:
        return await _submission(session, b)  # a submission's periods move (or are cancelled) together
    if scope == "one":
        return [b]
    today = await bsvc.today(session)
    q = select(Booking).where(
        Booking.series_id == b.series_id, Booking.status.in_((BOOKED, PENDING)), Booking.date >= today
    )
    if scope == "future":
        q = q.where(Booking.date >= b.date)
    return list((await session.execute(q.order_by(Booking.date))).scalars())


def _same(res: dict[str, Any] | None, item: dict[str, Any]) -> bool:
    return bool(res) and all(res.get(k) == item.get(k) for k in ("action", "option_id", "scope"))  # type: ignore[union-attr]


class _Batch:
    """What a batch of decisions reads again and again, read once: its conflicts, bookings, their owners and rooms
    (kept alive here, so ``session.get`` finds them), the terms, and the timetable of the rooms it moves to."""

    def __init__(self) -> None:
        self._kept: list[Any] = []
        self._terms: dict[int, Any] = {}
        self._rooms: set[int] = set()
        self._first: date | None = None
        self._last: date | None = None
        self._timetable: bsvc.Occ | None = None

    async def load(self, session: AsyncSession, items: list[dict[str, Any]]) -> None:
        ids = {int(i["conflict_id"]) for i in items if i.get("conflict_id") is not None}
        conflicts = list((await session.execute(select(BookingConflict).where(BookingConflict.id.in_(ids)))).scalars())
        wanted = {c.booking_id for c in conflicts}
        bookings = list((await session.execute(select(Booking).where(Booking.id.in_(wanted)))).scalars())
        dates = {b.date for b in bookings}
        self._rooms = {b.room_id for b in bookings}
        for i in items:
            kind, _, val = str(i.get("option_id") or "").partition(":")
            with contextlib.suppress(ValueError):  # an invalid option is reported by the caller
                if kind == "room":
                    self._rooms.add(int(val))
                elif kind == "day":
                    dates.add(date.fromisoformat(val))
        if dates:
            self._first, self._last = min(dates), max(dates)
        owners = {u for b in bookings for u in (b.user_id, b.created_by) if u}
        rooms = (await session.execute(select(Room).where(Room.id.in_(self._rooms)))).scalars()
        users = (await session.execute(select(User).where(User.id.in_(owners)))).scalars()
        self._kept = [*conflicts, *bookings, *rooms, *users]

    async def term(self, session: AsyncSession, term_id: int) -> Any:
        if term_id not in self._terms:
            term = await session.get(Term, term_id)
            self._terms[term_id] = await term_info(session, term) if term else None
        return self._terms[term_id]

    async def keep(self, session: AsyncSession, info: Any, room: Room) -> None:
        """The room's booking schedule with its periods stays loaded for the next decision."""
        self._kept.append(await applied_schedule(session, info, room))

    async def taken(self, session: AsyncSession, room_id: int, d: date, s: int, e: int, exclude: set[int]) -> bool:
        """:func:`bookings.find_conflict` with the timetable read once for the whole batch."""
        first, last = self._first, self._last
        if first is None or last is None or room_id not in self._rooms or not first <= d <= last:
            return await bsvc.find_conflict(session, room_id, d, s, e, exclude=exclude) is not None
        if self._timetable is None:
            self._timetable = await bsvc.timetable_occupancy(session, self._rooms, first, last, day_by_day=True)
        booked = await bsvc.booking_occupancy(session, {room_id}, d, d, exclude)
        held = [*booked.get((room_id, d), []), *self._timetable.get((room_id, d), [])]
        return any(h.overlaps(s, e) for h in held)


async def apply(
    session: AsyncSession,
    access: Access,
    run_id: int,
    items: list[dict[str, Any]],
    *,
    dry_run: bool = False,
    by_owner: bool = False,
) -> dict[str, Any]:
    """``by_owner``: :func:`accept` moves the caller's own booking: no digest, and the caller commits."""
    run = await active_run(session, run_id)
    if not items:
        raise ConflictError(422, "no_items", "nothing to apply", "uygulanacak karar yok")
    problems: list[dict[str, Any]] = []
    already: list[int] = []
    planned: list[dict[str, Any]] = []
    claimed: set[tuple[int, date, int]] = set()
    touched: set[int] = set()
    batch = _Batch()
    await batch.load(session, items)
    for item in items:
        cid = item.get("conflict_id")
        action = item.get("action")
        scope = item.get("scope") or "one"
        reason = (item.get("reason") or "").strip() or None
        c = await session.get(BookingConflict, int(cid)) if cid is not None else None
        if c is None or c.run_id != run.id:
            problems.append(_problem(cid, "not_found", "çakışma bulunamadı", "conflict not found"))
            continue
        if c.status != OPEN:
            if _same(c.resolution, {"action": action, "option_id": item.get("option_id"), "scope": scope}):
                already.append(c.id)  # idempotent repeat of the same decision
            else:
                problems.append(
                    _problem(c.id, "not_open", f"çakışma zaten kapandı ({c.status})", f"conflict is {c.status}")
                )
            continue
        if action not in ACTIONS:
            problems.append(_problem(c.id, "action", "geçersiz işlem", f"action: one of {', '.join(ACTIONS)}"))
            continue
        if scope not in SCOPES:
            problems.append(_problem(c.id, "scope", "kapsam: one, future, all", "scope: one, future or all"))
            continue
        b = await session.get(Booking, c.booking_id)
        if b is None or b.status not in (BOOKED, PENDING):
            problems.append(_problem(c.id, "booking_gone", "rezervasyon artık etkin değil", "the booking is gone"))
            continue
        if action == "override" and not access.can("planning.admin"):
            problems.append(
                _problem(
                    c.id,
                    "override_forbidden",
                    "koruma kararını yalnızca yönetici verir",
                    "only an administrator may keep a clashing booking",
                )
            )
            continue
        if action == "override" and not reason:
            problems.append(_problem(c.id, "reason", "koruma için gerekçe yazın", "an override needs a reason"))
            continue
        if action == "move_day" and (b.series_id and scope != "one"):
            problems.append(
                _problem(c.id, "scope", "gün değişikliği tek rezervasyon içindir", "a day move applies to one booking")
            )
            continue
        targets = await _targets(session, c, b, scope)
        targets = [t for t in targets if t.id not in touched]
        touched |= {t.id for t in targets}
        moves: list[tuple[Booking, int, date, int, int, int]] = []
        if action.startswith("move_"):
            opt = str(item.get("option_id") or "")
            kind, _, val = opt.partition(":")
            if f"move_{kind}" != action or not val:
                problems.append(_problem(c.id, "option", "seçenek işlemle uyuşmuyor", "option does not fit action"))
                continue
            info = await batch.term(session, b.term_id)
            bad = False
            for t in targets:
                new_room_id, new_date, s, e = t.room_id, t.date, t.start_period, t.end_period
                try:
                    if kind == "room":
                        new_room_id = int(val)
                    elif kind == "period":
                        # the option names the new span of the whole submission: each part shifts by the same amount
                        a_, _, z_ = val.partition("-")
                        new_start, _new_end = int(a_), int(z_)
                        shift = new_start - min(x.start_period for x in targets)
                        s, e = t.start_period + shift, t.end_period + shift
                    else:
                        new_date = date.fromisoformat(val)
                except ValueError:
                    bad = True
                    problems.append(_problem(c.id, "option", "geçersiz seçenek", "invalid option"))
                    break
                room = await session.get(Room, new_room_id)
                if room is None or not room.is_bookable:
                    bad = True
                    problems.append(_problem(c.id, "room", "derslik rezerve edilemez", "room cannot be booked"))
                    break
                if info:
                    await batch.keep(session, info, room)
                pid = await _span_period(session, info, room, new_date, s, e) if info else None
                if pid is None:
                    bad = True
                    problems.append(
                        _problem(
                            c.id,
                            "period",
                            f"{room.display_name} için bu ders saati yok",
                            f"no such period for {room.display_name}",
                        )
                    )
                    break
                held = await batch.taken(session, room.id, new_date, s, e, {x.id for x in targets})
                if held or any((room.id, new_date, p) in claimed for p in range(s, e + 1)):
                    bad = True
                    problems.append(
                        _problem(
                            c.id,
                            "slot_taken",
                            f"{room.display_name} {new_date:%d.%m.%Y} {_period_text(s, e)} dolu",
                            f"{room.display_name} on {new_date:%d/%m/%Y} {_period_text(s, e)} is taken",
                        )
                    )
                    break
                claimed |= {(room.id, new_date, p) for p in range(s, e + 1)}
                moves.append((t, room.id, new_date, pid, s, e))
            if bad:
                continue
        planned.append(
            {
                "conflict": c,
                "booking": b,
                "action": action,
                "scope": scope,
                "reason": reason,
                "option_id": item.get("option_id"),
                "targets": targets,
                "moves": moves,
            }
        )
    if problems:
        await session.rollback()
        raise ConflictError(
            409,
            "invalid_items",
            f"{len(problems)} decision(s) cannot be applied; nothing was changed",
            f"{len(problems)} karar uygulanamadı; hiçbir değişiklik yapılmadı",
            problems=problems,
        )
    result = await _execute(session, access, run, planned, digest=not by_owner)
    result["already"] = already
    if by_owner:
        return result
    if dry_run:
        await session.rollback()
        result["dry_run"] = True
        result["notified"] = 0
        return result
    await session.commit()
    result["dry_run"] = False
    return result


async def _execute(
    session: AsyncSession, access: Access, run: ScheduleRun, planned: list[dict[str, Any]], *, digest: bool = True
) -> dict[str, Any]:
    from app.services import approvals

    now = utcnow()
    moved_items: list[tuple[Any, dict[str, Any] | None, dict[str, Any] | None]] = []
    cancelled_items: list[tuple[Any, dict[str, Any] | None, dict[str, Any] | None]] = []
    resolved_items: list[tuple[Any, dict[str, Any] | None, dict[str, Any] | None]] = []
    per_owner: dict[tuple[int, bool], list[dict[str, Any]]] = defaultdict(list)
    secretaries: _Secretaries = {}
    unnotified = 0
    rooms: dict[int, Room] = {}

    async def room_name(rid: int) -> str:
        if rid not in rooms:
            r = await session.get(Room, rid)
            if r is not None:
                rooms[rid] = r
        return rooms[rid].display_name if rid in rooms else str(rid)

    target_ids: set[int] = set()
    for p in planned:
        c: BookingConflict = p["conflict"]
        action, reason = p["action"], p["reason"]
        changes: list[dict[str, Any]] = []
        if action.startswith("move_"):
            for t, rid, d, pid, s, e in p["moves"]:
                before = bsvc.snap(t)
                old = {
                    "room": await room_name(t.room_id),
                    "date": t.date.isoformat(),
                    "time": _period_text(t.start_period, t.end_period),
                }
                await session.execute(delete(BookingSlot).where(BookingSlot.booking_id == t.id))
                t.room_id, t.date, t.period_id, t.start_period, t.end_period = rid, d, pid, s, e
                t.updated_at, t.updated_by = now, access.user_id
                await session.flush()
                if t.status == BOOKED or t.held_until is not None:
                    for slot in bsvc.slot_rows(t):
                        session.add(slot)
                moved_items.append((t.id, before, bsvc.snap(t)))
                changes.append(
                    {
                        "booking": t,
                        "from": old,
                        "to": {"room": await room_name(rid), "date": d.isoformat(), "time": _period_text(s, e)},
                    }
                )
        elif action == "cancel":
            text = reason or NO_ROOM_TR
            for t in p["targets"]:
                before = bsvc.snap(t)
                old = {
                    "room": await room_name(t.room_id),
                    "date": t.date.isoformat(),
                    "time": _period_text(t.start_period, t.end_period),
                }
                if t.status == PENDING:
                    req = await approvals.request_for_booking(session, t)
                    if req is not None and req.status == PENDING:
                        await approvals._close(
                            session, req, await approvals.bookings_of(session, req), REJECTED, text, access.user
                        )
                        req.reason_code, req.note = "slot_taken", text
                        await publish_event(
                            session,
                            "approval.reject",
                            "approval_request",
                            req.id,
                            after={"status": REJECTED, "reason_code": "slot_taken", "note": text},
                            actor=access.user,
                            reason=text,
                            term_id=t.term_id,
                        )
                    elif t.status == PENDING:
                        t.status, t.cancel_reason, t.cancelled_at = REJECTED, text, now
                else:
                    await session.execute(delete(BookingSlot).where(BookingSlot.booking_id == t.id))
                    t.status, t.cancelled_at, t.cancelled_by, t.cancel_reason = CANCELLED, now, access.user_id, text
                    cancelled_items.append((t.id, before, bsvc.snap(t)))
                changes.append({"booking": t, "from": old, "to": None, "reason": text})
        target_ids |= {t.id for t in p["targets"]}
        res = {
            "action": action,
            "option_id": p["option_id"],
            "scope": p["scope"],
            "reason": reason or (NO_ROOM_TR if action == "cancel" else None),
            "booking_ids": [t.id for t in p["targets"]],
            "by": access.user_id,
            "at": now.isoformat(),
        }
        before_c = {"status": c.status}
        c.status = IGNORED if action == "override" else RESOLVED
        c.resolution, c.resolved_at, c.resolved_by = res, now, access.user_id
        resolved_items.append((c.id, before_c, {"status": c.status, **res}))
        for ch in changes:
            readers = await _readers(session, ch["booking"], secretaries)
            if not readers:
                unnotified += 1
            for reader, own in readers:
                per_owner[(reader.id, own)].append({**ch, "conflict_id": c.id})
    try:
        await session.flush()
    except IntegrityError as exc:
        await session.rollback()
        raise ConflictError(
            409,
            "slot_taken",
            "a slot was booked by someone else meanwhile; nothing was changed",
            "bir saat bu sırada başkası tarafından alındı; hiçbir değişiklik yapılmadı",
        ) from exc
    # other open conflicts of the same run whose bookings this batch moved or cancelled are resolved with them
    if target_ids:
        for other in (
            await session.execute(
                select(BookingConflict).where(
                    BookingConflict.run_id == run.id,
                    BookingConflict.status == OPEN,
                    BookingConflict.booking_id.in_(sorted(target_ids)),
                )
            )
        ).scalars():
            other.status, other.resolved_at, other.resolved_by = RESOLVED, now, access.user_id
            other.resolution = {"action": "with_series", "at": now.isoformat(), "by": access.user_id}
            resolved_items.append((other.id, {"status": OPEN}, {"status": RESOLVED, "action": "with_series"}))
    why = f"P2: yayınlanan programla çakışma (program #{run.id})"
    if moved_items:
        await publish_event(
            session,
            "booking.move",
            "booking",
            moved_items[0][0],
            items=moved_items,
            actor=access.user,
            reason=why,
            term_id=run.term_id,
            payload={"booking_ids": [i[0] for i in moved_items], "actor_id": access.user_id},
        )
    if cancelled_items:
        await publish_event(
            session,
            "booking.cancel",
            "booking",
            cancelled_items[0][0],
            items=cancelled_items,
            actor=access.user,
            reason=why,
            term_id=run.term_id,
            payload={"booking_ids": [i[0] for i in cancelled_items], "actor_id": access.user_id},
        )
    await audit.record_many(
        session,
        "booking_conflict.resolve",
        "booking_conflict",
        resolved_items,
        parent_entity_id=run.id,
        parent_entity_type="run",
        actor=access.user,
        term_id=run.term_id,
    )
    notified = 0
    for (uid, own), changes in sorted(per_owner.items(), key=lambda x: x[0]) if digest else []:
        user = await session.get(User, uid)
        if user is None:
            continue
        if await _digest(session, user, run, changes, own=own):
            notified += 1
    return {
        "run_id": run.id,
        "resolved": [p["conflict"].id for p in planned],
        "moved": [i[0] for i in moved_items],
        "cancelled": [i[0] for i in cancelled_items],
        "kept": [p["conflict"].id for p in planned if p["action"] == "override"],
        "notified": notified,
        "unnotified": unnotified,
    }


async def _digest(
    session: AsyncSession, user: User, run: ScheduleRun, changes: list[dict[str, Any]], *, own: bool = True
) -> bool:
    """One notice for the owner, whatever the number of changed bookings (one series = 14 lines, one message).
    ``own=False``: the reader is the department's secretary, the bookings have no owner."""
    from app.services.bookings_notify import _language

    lang = "tr" if (await _language(session, user)) == "tr" else "en"
    n_ch = len(changes)
    if not own:
        title = (
            f"Bölümünüzün sahipsiz rezervasyonları yeni programa göre güncellendi: {n_ch} değişiklik"
            if lang == "tr"
            else f"Your department's bookings without an owner were updated to fit the new timetable: {n_ch} change(s)"
        )
    elif lang == "tr":
        title = f"Rezervasyonlarınız yeni programa göre güncellendi: {n_ch} değişiklik"
    else:
        title = f"Your bookings were updated to fit the new timetable: {n_ch} change(s)"
    lines = []
    for ch in sorted(changes, key=lambda x: (x["from"]["date"], x["from"]["time"])):
        f = ch["from"]
        d = date.fromisoformat(f["date"])
        head = f"{d:%d.%m.%Y} {f['time']} {f['room']}"
        if ch["to"] is None:
            tail = ("iptal edildi: " if lang == "tr" else "cancelled: ") + str(ch.get("reason") or "")
        else:
            t = ch["to"]
            td = date.fromisoformat(t["date"])
            tail = f"→ {td:%d.%m.%Y} {t['time']} {t['room']}"
        lines.append(f"{head} {tail}")
    ids = sorted(int(ch["conflict_id"]) for ch in changes)
    digest = hashlib.sha256(",".join(map(str, ids)).encode()).hexdigest()[:16]
    key = f"conflicts:{run.id}:{user.id}:{digest}"
    res = await nd.dispatch(
        session,
        user,
        nd.Notice(
            event=EVENT,
            key=key,
            title=title,
            body="\n".join(lines),
            link="/my-bookings" if own else "/bookings",
            data={
                "run_id": run.id,
                "changes": [
                    {"booking_id": ch["booking"].id, "from": ch["from"], "to": ch["to"], "reason": ch.get("reason")}
                    for ch in changes
                ],
            },
        ),
    )
    return any(d.status in ("sent", "skipped") for d in res)


# --------------------------------------------------------------------------------------------------
# The owner's side (W3E-20)
# --------------------------------------------------------------------------------------------------

_Pairs = list[tuple[BookingConflict, Booking]]


async def _my_groups(session: AsyncSession, user_id: int) -> list[tuple[ScheduleRun, _Pairs]]:
    """The caller's displaced bookings in the published timetables, grouped like the resolver's rows."""
    q = (
        select(BookingConflict, Booking, ScheduleRun)
        .join(Booking, Booking.id == BookingConflict.booking_id)
        .join(ScheduleRun, ScheduleRun.id == BookingConflict.run_id)
        .where(
            BookingConflict.status == OPEN,
            ScheduleRun.is_active.is_(True),
            Booking.status == BOOKED,
            Booking.date >= await bsvc.today(session),
            or_(Booking.user_id == user_id, and_(Booking.user_id.is_(None), Booking.created_by == user_id)),
        )
        .order_by(Booking.date, Booking.start_period, Booking.id)
    )
    groups: dict[tuple[int, str], tuple[ScheduleRun, _Pairs]] = {}
    for c, b, run in (await session.execute(q)).all():
        key = (run.id, _group_key(c, b, await _submission(session, b)))
        groups.setdefault(key, (run, []))[1].append((c, b))
    return list(groups.values())


async def _my_rooms(session: AsyncSession, access: Access, run: ScheduleRun, pairs: _Pairs) -> list[dict[str, Any]]:
    """The free rooms the caller may take for this group on every clashing date, best first."""
    first = pairs[0][1]
    room = await session.get(Room, first.room_id)
    if room is None:
        return []
    together = await _submission(session, first)
    ids = {b.id for _, b in pairs} | {b.id for b in together}
    parts = [(b.start_period, b.end_period) for b in together]
    opts, _ = await _options(session, access, run, room, first, [c for c, _ in pairs], ids, parts, rooms_only=True)
    # an approval request covers a whole series: single dates of one cannot ask for another room on their own
    modes = ("book",) if first.series_id else ("book", "request")
    return [o for o in opts if o["mode"] in modes]


async def mine(session: AsyncSession, access: Access) -> dict[str, Any]:
    """``GET /bookings/conflicts/mine``: the caller's displaced bookings, each with the best room or ``None``."""
    groups = await _my_groups(session, access.user_id) if access.user_id else []
    items = []
    for run, pairs in groups[:MINE_MAX]:
        first = pairs[0][1]
        together = await _submission(session, first)
        room = await session.get(Room, first.room_id)
        best = next(iter(await _my_rooms(session, access, run, pairs)), None)
        items.append(
            {
                "conflict_id": pairs[0][0].id,
                "conflict_ids": [c.id for c, _ in pairs],
                "booking_ids": sorted({b.id for _, b in pairs} | {b.id for b in together}),
                "room": room.display_name if room else None,
                "dates": sorted({b.date.isoformat() for _, b in pairs}),
                "start_period": min(b.start_period for b in together),
                "end_period": max(b.end_period for b in together),
                "held": (pairs[0][0].held or {}).get("label"),
                "suggestion": {k: best[k] for k in ("room_id", "room", "capacity", "building", "mode", "reason")}
                if best
                else None,
            }
        )
    return {"items": items, "more": max(0, len(groups) - MINE_MAX)}


async def accept(session: AsyncSession, access: Access, conflict_id: int, room_id: int) -> dict[str, Any]:
    """Move the caller's displaced booking (every clashing date of it) into ``room_id``, which has to be one of the
    rooms offered now. In a room that needs approval the booking becomes a request for it."""
    from app.services import approvals

    groups = await _my_groups(session, access.user_id) if access.user_id else []
    hit = next(((r, p) for r, p in groups if any(c.id == conflict_id for c, _ in p)), None)
    if hit is None:
        raise ConflictError(
            404,
            "not_found",
            "this booking no longer needs another room",
            "Bu rezervasyon için artık derslik değişikliği gerekmiyor.",
        )
    run, pairs = hit
    pick = next((o for o in await _my_rooms(session, access, run, pairs) if o["room_id"] == room_id), None)
    if pick is None:
        raise ConflictError(
            409,
            "slot_taken",
            "the suggested room was taken meanwhile; nothing was changed",
            "Önerilen derslik bu sırada doldu; hiçbir şey değişmedi.",
        )
    items: list[dict[str, Any]] = []
    seen: set[int] = set()
    for c, b in pairs:
        if b.id in seen:
            continue
        seen |= {x.id for x in await _submission(session, b)}
        items.append({"conflict_id": c.id, "action": "move_room", "option_id": pick["id"], "scope": "one"})
    out = await apply(session, access, run.id, items, by_owner=True)
    asked = pick["mode"] == "request"
    if asked:
        room = await session.get(Room, room_id)
        assert room is not None
        for bid in out["moved"]:
            b2 = await session.get(Booking, bid)
            assert b2 is not None
            need = await approvals.need_for(session, access, room, "book_single", b2.term_id)
            if need is None:  # a booking policy asks for approval although the room has no rule
                need = approvals.Need(None, approvals.rule_snapshot(None))
            await approvals.check_lead_time(session, need, b2.term_id, b2.date)
            b2.status, b2.held_until = PENDING, await approvals.hold_until(session, need, b2)
            if b2.held_until is None:  # a request without a hold holds nothing
                await session.execute(delete(BookingSlot).where(BookingSlot.booking_id == b2.id))
            await session.flush()
            await approvals.open_request(session, access, need, room, [b2])
    await session.commit()
    return {
        "status": PENDING if asked else BOOKED,
        "booking_ids": out["moved"],
        "room_id": room_id,
        "room": pick["room"],
    }
