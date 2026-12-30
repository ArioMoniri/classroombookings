"""What follows a decision on a room request (FLT round 13): other rooms for the whole submission, the approver's
suggestion in words, and the requester's one button that asks for exactly the suggested room.

* :func:`free_for`: the rooms that are free for *every* period and date of a request or submission, whatever their
  number (#311). :func:`rooms_for` answers it to the approver, :func:`suggest` names the first few automatically.
* :func:`suggestion_text`: "Onaylayıcının önerisi: A 206, 08.02.2027 3.-4. ders 10:10-11:40." (#316).
* :func:`request_suggestion`: a normal request (or booking) for the suggested room (#312); every booking rule is
  checked again by :mod:`app.services.bookings`, nothing is taken over from the approver's look at the room.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from typing import TYPE_CHECKING, Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.importers import normalize as n
from app.models import ApprovalRequest, Booking, BookingPeriod, MultiBooking, Term, User
from app.models.booking import BOOKED, PENDING, REJECTED
from app.models.catalog import Room
from app.services import bookings as bsvc
from app.services import slot_labels
from app.services.bookings_calendar import TermInfo, applied_schedule, date_infos, term_info
from app.services.bookings_perms import Access, load_access
from app.services.channels import text as ctext

if TYPE_CHECKING:
    from app.services.approvals import Alternative

SUGGESTED = 3  # how many rooms the automatic suggestion names


@dataclass(frozen=True)
class Slot:
    """One wanted period on one date."""

    date: date
    start: int
    end: int


def slot_of(b: Booking) -> Slot:
    return Slot(b.date, b.start_period, b.end_period)


# --------------------------------------------------------------------------------------------------
# Free rooms
# --------------------------------------------------------------------------------------------------


class _Periods:
    """The bookable period of a room for a slot, from the room's applied schedule (one per room group)."""

    def __init__(self, session: AsyncSession, info: TermInfo) -> None:
        self.session, self.info = session, info
        self._rows: dict[int | None, list[BookingPeriod]] = {}

    async def find(self, room: Room, slot: Slot) -> BookingPeriod | None:
        if room.room_group_id not in self._rows:
            schedule = await applied_schedule(self.session, self.info, room)
            self._rows[room.room_group_id] = list(schedule.periods) if schedule is not None else []
        for p in self._rows[room.room_group_id]:
            same = p.start_period == slot.start and p.end_period == slot.end
            if same and p.bookable and slot.date.isoweekday() in (p.days or []):
                return p
        return None


async def _term(session: AsyncSession, term_id: int | None) -> TermInfo | None:
    term = await session.get(Term, term_id) if term_id else None
    return await term_info(session, term) if term is not None else None


def _runs(slots: Sequence[Slot]) -> dict[tuple[int, int], list[date]]:
    """``{(first period, last period): dates}``: periods in a row on one date are one search."""
    by_date: dict[date, list[Slot]] = defaultdict(list)
    for s in slots:
        by_date[s.date].append(s)
    out: dict[tuple[int, int], list[date]] = defaultdict(list)
    for d, items in sorted(by_date.items()):
        run: list[int] = []
        for s in sorted(items, key=lambda x: x.start):
            if run and s.start == run[1] + 1:
                run[1] = s.end
                continue
            if run:
                out[(run[0], run[1])].append(d)
            run = [s.start, s.end]
        if run:
            out[(run[0], run[1])].append(d)
    return out


async def free_for(
    session: AsyncSession,
    access: Access,
    slots: Sequence[Slot],
    term_id: int | None,
    *,
    headcount: int = 0,
    tags: Sequence[str] = (),
) -> list[dict[str, Any]]:
    """The finder's results that are free (or requestable) for ``access`` on every slot, best fit first."""
    from app.services.find_room import FindError, FindQuery, find_rooms

    info = await _term(session, term_id)
    if not slots or info is None:
        return []
    found: list[dict[str, Any]] | None = None
    for (start, end), dates in _runs(slots).items():
        q = FindQuery(
            term_id=term_id,
            dates=dates,
            start=start,
            end=end,
            headcount=headcount,
            tags=list(tags),
            include_busy=False,
            flex_periods=0,
            limit=10_000,
        )
        try:
            res = await find_rooms(session, access, q)
        except FindError:
            return []
        # a closed date among the slots leaves no room free for all of them
        if len(res["slots"]) < len(dates):
            return []
        ok = {x["room_id"]: x for x in res["results"] if x["status"] in ("free", "requestable")}
        found = list(ok.values()) if found is None else [x for x in found if x["room_id"] in ok]
    periods = _Periods(session, info)
    out = []
    for x in found or []:
        room = await session.get(Room, x["room_id"])
        if room is not None and all([await periods.find(room, s) for s in slots]):
            out.append(x)
    return out


async def rooms_for(session: AsyncSession, access: Access, req: ApprovalRequest, *, whole: bool) -> dict[str, Any]:
    """#311: every room that is free for all open periods of the submission (``whole``) or of this request, for its
    approver: big enough and of the same kind first, the closest in size first. ``requestable`` says whether the
    requester may ask for the room (another faculty's room can be given, not suggested)."""
    from app.services import approvals

    reqs = await _open_of_submission(session, access, req) if whole else [req]
    rows = [b for r in reqs for b in await approvals.bookings_of(session, r) if b.status == PENDING]
    asked = await session.get(Room, req.room_id)
    slots = [slot_of(b) for b in rows]
    need = max((b.headcount or 0 for b in rows), default=0) or (asked.capacity if asked else 0) or 0
    kind = {str(t) for t in (asked.tags if asked else None) or []}
    free = await free_for(session, access, slots, req.term_id)
    requester = await session.get(User, req.requested_by) if req.requested_by else None
    allowed: set[int] | None = None
    if requester is not None:
        racc = await load_access(session, requester)
        allowed = {x["room_id"] for x in await free_for(session, racc, slots, req.term_id)}

    def order(item: tuple[int, dict[str, Any]]) -> tuple[Any, ...]:
        index, x = item
        tags = {str(t) for t in x["tags"]}
        return (x["capacity"] < need, len(kind - tags), len(tags - kind), abs(x["capacity"] - need), index)

    rooms = [
        {
            **{k: x[k] for k in ("room_id", "code", "name", "building", "capacity")},
            "fits": x["capacity"] >= need,
            "requestable": allowed is None or x["room_id"] in allowed,
        }
        for _i, x in sorted(enumerate(free), key=order)
        if x["room_id"] != req.room_id
    ]
    return {"request_ids": [r.id for r in reqs], "headcount": need, "rooms": rooms}


async def _open_of_submission(session: AsyncSession, access: Access, req: ApprovalRequest) -> list[ApprovalRequest]:
    from app.services import approvals

    first = await approvals._first_booking(session, req)
    gid = approvals._group_of(req, first) if first is not None else None
    if gid is None:
        return [req]
    q = (
        select(ApprovalRequest)
        .join(Booking, Booking.id == ApprovalRequest.booking_id)
        .where(ApprovalRequest.status == PENDING, Booking.multi_booking_id == gid)
        .order_by(Booking.date, Booking.start_period, ApprovalRequest.id)
    )
    out = []
    for r in (await session.execute(q)).scalars():
        room = await session.get(Room, r.room_id)
        steps = r.rule_snapshot or {}
        if room is not None and access.user in await approvals.step_approvers(session, room, steps, r.step):
            out.append(r)
    return out or [req]


async def suggest(
    session: AsyncSession, requester: User | None, room: Room, rows: Sequence[Booking]
) -> list[dict[str, Any]]:
    """The automatic suggestion of a rejection: up to three rooms of the same kind that are free for every period and
    date of ``rows`` and that the requester may ask for."""
    if requester is None or not rows:
        return []
    need = next((b.headcount for b in rows if b.headcount is not None), None)
    found = await free_for(
        session,
        await load_access(session, requester),
        [slot_of(b) for b in rows],
        rows[0].term_id,
        headcount=need if need is not None else (room.capacity or 0),
        tags=[str(t) for t in (room.tags or [])],
    )
    keys = ("room_id", "code", "name", "capacity", "status", "reason")
    return [
        {
            **{k: x[k] for k in keys},
            "start_period": min(b.start_period for b in rows),
            "end_period": max(b.end_period for b in rows),
        }
        for x in found
        if x["room_id"] != room.id
    ][:SUGGESTED]


# --------------------------------------------------------------------------------------------------
# One decision for a whole submission
# --------------------------------------------------------------------------------------------------


def _refuse(status: int, code: str, message: str, message_tr: str, **data: Any) -> Exception:
    from app.services.approvals import _err

    return _err(status, code, message, message_tr, **data)


async def check_group(
    session: AsyncSession, reqs: Sequence[ApprovalRequest], alternative: Alternative, *, approve: bool
) -> None:
    """Before any request of the submission is decided: the alternative names a room (and may name a day), and an
    approval finds that room free for every period, else nothing is decided at all."""
    from app.services import approvals

    if alternative.period_id or alternative.start_period or alternative.end_period:
        raise _refuse(
            422,
            "alternative",
            "a submission keeps its periods: suggest a room, or decide the periods one by one",
            "Birden çok ders saati olan talepte saatler değişmez: yalnız derslik önerin ya da saatleri tek tek "
            "karara bağlayın.",
        )
    rows = [b for r in reqs for b in await approvals.bookings_of(session, r) if b.status == PENDING]
    if not rows:
        return
    await approvals._alternative_out(session, alternative, rows[0])  # 422 for an unknown room
    if not approve:
        return
    room = await session.get(Room, alternative.room_id or rows[0].room_id)
    info = await _term(session, rows[0].term_id)
    assert room is not None
    wanted = [Slot(alternative.date or b.date, b.start_period, b.end_period) for b in rows]
    if info is not None:
        periods = _Periods(session, info)
        days = await date_infos(session, info, sorted({s.date for s in wanted}))
        if not all([days[s.date].open and await periods.find(room, s) for s in wanted]):
            raise _refuse(
                422,
                "alternative",
                f"{room.display_name} is not offered at these hours",
                f"{room.display_name} bu ders saatlerinde rezervasyona açık değil.",
            )
    own = {b.id for b in rows}
    for s in wanted:
        if await bsvc.find_conflict(session, room.id, s.date, s.start, s.end, exclude=own) is not None:
            raise _refuse(
                409,
                "conflict",
                f"{room.display_name} is no longer free for every period; nothing was decided",
                f"{room.display_name} artık bu saatlerin hepsinde boş değil. Hiçbir saat karara bağlanmadı.",
            )


async def suggestion_text(session: AsyncSession, reqs: Sequence[ApprovalRequest]) -> tuple[str, str]:
    """The sentence after the reason, Turkish and English: the approver's room with its day and periods, or the rooms
    found automatically. Empty without a suggestion."""
    from app.services import approvals

    names = await slot_labels.load(session)
    by_room: dict[str, tuple[set[str], dict[int, dict[str, Any]]]] = {}
    automatic: list[str] = []
    for r in reqs:
        s = r.suggestion or {}
        if "alternatives" in s:
            automatic = [*automatic, *(a["name"] for a in s["alternatives"] if a["name"] not in automatic)]
            continue
        if not s.get("room_id"):
            continue
        rows = await approvals.bookings_of(session, r)
        first, last = int(s["start_period"]), int(s["end_period"])
        dates, periods = by_room.setdefault(str(s["room_name"]), (set(), {}))
        dates |= {b.date.isoformat() for b in rows} if r.series_id is not None else {str(s["date"])}
        period = await session.get(BookingPeriod, s.get("period_id") or rows[0].period_id) if rows else None
        if period is not None and (period.start_period, period.end_period) == (first, last):
            start, end, name = period.time_start, period.time_end, names.key(period)
        else:
            start, end = n.PERIODS[first - 1].start, n.PERIODS[last - 1].end
            name = "" if names.time_only else (f"P{first}" if first == last else f"P{first}-P{last}")
        periods[first] = {
            "name": name,
            "start": f"{start:%H:%M}",
            "end": f"{end:%H:%M}",
            "start_period": first,
            "end_period": last,
        }
    if by_room:
        facts = [
            {"room": room, "dates": sorted(dates), "periods": [periods[k] for k in sorted(periods)]}
            for room, (dates, periods) in by_room.items()
        ]
        tr, en = ("; ".join(ctext.what_label(f, lang) for f in facts) for lang in ("tr", "en"))
        return f"\nOnaylayıcının önerisi: {tr}.", f"\nThe approver suggests: {en}."
    if automatic:
        listed = ", ".join(automatic[:SUGGESTED])
        return f"\nÖnerilen derslikler (otomatik): {listed}.", f"\nSuggested rooms (automatic): {listed}."
    return "", ""


# --------------------------------------------------------------------------------------------------
# #312: ask for the suggested room
# --------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class _Wanted:
    slot: Slot
    row: Booking


def _suggested(req: ApprovalRequest, room_id: int) -> dict[str, Any] | None:
    s = req.suggestion or {}
    return next((a for a in s.get("alternatives") or [s] if a.get("room_id") == room_id), None)


async def _what(session: AsyncSession, room: Room, wanted: Sequence[_Wanted]) -> tuple[str, str]:
    names = await slot_labels.load(session)
    periods = {
        w.slot.start: {
            "name": "" if names.time_only else f"P{w.slot.start}",
            "start": f"{n.PERIODS[w.slot.start - 1].start:%H:%M}",
            "end": f"{n.PERIODS[w.slot.end - 1].end:%H:%M}",
            "start_period": w.slot.start,
            "end_period": w.slot.end,
        }
        for w in wanted
    }
    facts = {
        "dates": sorted({w.slot.date.isoformat() for w in wanted}),
        "periods": [periods[k] for k in sorted(periods)],
    }
    return ctext.what_label(facts, "tr"), ctext.what_label(facts, "en")


async def request_suggestion(session: AsyncSession, access: Access, request_id: int, room_id: int) -> dict[str, Any]:
    """Ask for the room suggested with a rejection: the same day(s), periods, note, head count and department, for the
    whole submission when it was rejected as one. A room that was not suggested (one offered because the suggested one
    is taken by now) is asked for at the request's own time; only the refused room is out. It is a normal request, so
    every rule of :func:`app.services.bookings.create_single` / ``create_recurring`` applies. Returns
    ``{status, request_ids, bookings}``."""
    from app.services import approvals

    req = await session.get(ApprovalRequest, request_id)
    if req is None or req.requested_by != access.user_id:
        raise _refuse(404, "not_found", "no such request of yours", "Size ait böyle bir talep yok.")
    if req.status != REJECTED:
        raise _refuse(
            409,
            "not_rejected",
            f"the request is {approvals.STATUS_EN.get(req.status, req.status.lower())}, not declined",
            f"Bu talep reddedilmemiş, {approvals.STATUS_TR.get(req.status, req.status.lower())}.",
        )
    rows = await approvals.bookings_of(session, req)
    if not rows:
        raise _refuse(409, "no_bookings", "the request has no bookings any more", "talebin rezervasyonu kalmadı")
    named = _suggested(req, room_id) is not None
    if not named and room_id == rows[0].room_id:
        raise _refuse(
            422,
            "suggestion",
            "this room was declined for that time; choose another one",
            "Bu derslik bu saat için reddedildi; başka bir derslik seçin.",
        )
    gid = approvals._group_of(req, rows[0])
    reqs = [req]
    if gid is not None:
        q = (
            select(ApprovalRequest)
            .join(Booking, Booking.id == ApprovalRequest.booking_id)
            .where(
                Booking.multi_booking_id == gid,
                ApprovalRequest.requested_by == access.user_id,
                ApprovalRequest.status == REJECTED,
            )
            .order_by(Booking.date, Booking.start_period, ApprovalRequest.id)
        )
        reqs = [r for r in (await session.execute(q)).scalars() if not named or _suggested(r, room_id) is not None]
    wanted: list[_Wanted] = []
    for r in reqs:
        s = _suggested(r, room_id)
        own = await approvals.bookings_of(session, r)
        for b in own:
            # a series keeps its own dates; a room the service found is meant for this very slot
            if s is None or r.series_id is not None or "alternatives" in (r.suggestion or {}):
                wanted.append(_Wanted(slot_of(b), b))
            else:
                day = date.fromisoformat(str(s.get("date") or b.date.isoformat()))
                wanted.append(_Wanted(Slot(day, int(s["start_period"]), int(s["end_period"])), b))
    room = await bsvc.visible_room(session, access, room_id)
    await _refuse_own(session, access, room, wanted)
    info = await _term(session, rows[0].term_id)
    periods = _Periods(session, info) if info is not None else None
    found = [(w, await periods.find(room, w.slot)) for w in wanted] if periods is not None else []
    taken = not found or any(p is None for _w, p in found)
    for w in wanted:
        s_ = w.slot
        taken = taken or await bsvc.find_conflict(session, room.id, s_.date, s_.start, s_.end) is not None
    if taken:
        tr, en = await _what(session, room, wanted)
        others = [x for x in await suggest(session, access.user, room, _moved(wanted)) if x["room_id"] != room.id]
        raise _refuse(
            409,
            "suggestion_taken",
            f"{room.display_name} is no longer free: {en}",
            f"{room.display_name} artık boş değil: {tr}.",
            message_en=f"{room.display_name} is no longer free: {en}.",
            alternatives=others,
        )
    chosen = [(w, p) for w, p in found if p is not None]
    if req.series_id is not None:
        bookings = await _ask_series(session, access, room, chosen)
    else:
        bookings = await _ask_periods(session, access, room, chosen)
    ids = []
    for asked in bookings:
        made = await session.get(Booking, asked["id"])
        r2 = await approvals.request_for_booking(session, made) if made is not None else None
        if r2 is not None and r2.id not in ids:
            ids.append(r2.id)
    pending = any(asked["status"] == PENDING for asked in bookings)
    return {"status": PENDING if pending else BOOKED, "request_ids": ids, "bookings": bookings}


def _moved(wanted: Sequence[_Wanted]) -> list[Booking]:
    """The wanted slots as (unsaved) rows, for a search in another room."""
    return [
        Booking(
            term_id=w.row.term_id,
            date=w.slot.date,
            start_period=w.slot.start,
            end_period=w.slot.end,
            headcount=w.row.headcount,
        )
        for w in wanted
    ]


async def _refuse_own(session: AsyncSession, access: Access, room: Room, wanted: Sequence[_Wanted]) -> None:
    """The person asked for (or has) the room at that time already: the button was pressed twice."""
    for w in wanted:
        q = select(Booking).where(
            Booking.room_id == room.id,
            Booking.date == w.slot.date,
            Booking.status.in_((PENDING, BOOKED)),
            Booking.created_by == access.user_id,
            Booking.start_period <= w.slot.end,
            Booking.end_period >= w.slot.start,
        )
        b = (await session.execute(q.order_by(Booking.id))).scalars().first()
        if b is None:
            continue
        tr, en = await _what(session, room, wanted)
        waiting = b.status == PENDING
        raise _refuse(
            409,
            "duplicate_request",
            f"you already asked for {room.display_name}: {en}",
            f"{room.display_name} için talebiniz zaten var ve onay bekliyor: {tr}."
            if waiting
            else f"{room.display_name} zaten sizin adınıza rezerve: {tr}.",
            message_en=f"You already asked for {room.display_name}: {en}. The request is waiting for approval."
            if waiting
            else f"{room.display_name} is booked for you already: {en}.",
            booking_id=b.id,
        )


def _choice(access: Access, room: Room, row: Booking, kind: str) -> dict[str, Any]:
    """The person and department of the first request, where the requester may still set them."""
    out: dict[str, Any] = {}
    if row.user_id != access.user_id:
        out |= {"user_id": row.user_id, "user_given": True}
    if row.department_id != access.user.department_id and access.can(f"{kind}.set_department", room):
        out |= {"department_id": row.department_id, "department_given": True}
    return out


async def _ask_periods(
    session: AsyncSession, access: Access, room: Room, chosen: Sequence[tuple[_Wanted, BookingPeriod]]
) -> list[dict[str, Any]]:
    by_date: dict[date, list[BookingPeriod]] = defaultdict(list)
    for w, p in chosen:
        by_date[w.slot.date].append(p)
    for periods in by_date.values():
        await bsvc.check_min_length(session, access, periods)
    left = await bsvc.remaining_bookings(session, access)
    if left is not None and len(chosen) > left:
        raise _refuse(
            409,
            "max_active_bookings",
            f"you can make {left} more booking(s)",
            f"En çok {left} rezervasyon daha yapabilirsiniz.",
            remaining=left,
        )
    created = []
    for w, p in chosen:
        body = bsvc.SingleIn(
            room_id=room.id,
            date=w.slot.date,
            period_id=p.id,
            notes=w.row.notes,
            term_id=w.row.term_id,
            headcount=w.row.headcount,
            required_features=w.row.required_features,
            # the same day was asked for (and the warning answered) once already
            confirm_unpublished=w.slot.date == w.row.date,
            length_checked=True,
            **_choice(access, room, w.row, "book_single"),
        )
        created.append(await bsvc.create_single(session, access, body, commit=False))
    if len(created) > 1:  # one submission: one entry for the approvers, one row for the person
        group = MultiBooking(user_id=access.user_id, term_id=created[0].term_id)
        session.add(group)
        await session.flush()
        for b in created:
            b.multi_booking_id = group.id
    await session.commit()
    return [await bsvc.booking_out(session, access, b) for b in created]


async def _ask_series(
    session: AsyncSession, access: Access, room: Room, chosen: Sequence[tuple[_Wanted, BookingPeriod]]
) -> list[dict[str, Any]]:
    first, last = chosen[0], chosen[-1]
    wanted = {w.slot.date for w, _p in chosen}
    days = (first[0].slot.date + timedelta(days=7 * i) for i in range(200))
    skip = {d: {"action": "do_not_book"} for d in days if d <= last[0].slot.date and d not in wanted}
    out = await bsvc.create_recurring(
        session,
        access,
        bsvc.RecurIn(
            room_id=room.id,
            period_id=first[1].id,
            date=first[0].slot.date,
            start=first[0].slot.date,
            end=last[0].slot.date,
            notes=first[0].row.notes,
            term_id=first[0].row.term_id,
            instances=skip,
            **_choice(access, room, first[0].row, "book_recur"),
        ),
    )
    return list(out["created"])


__all__ = [
    "check_group",
    "free_for",
    "request_suggestion",
    "rooms_for",
    "suggest",
    "suggestion_text",
]
