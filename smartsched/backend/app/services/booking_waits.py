"""Waiting list of full slots (W3E-23, "Boşalırsa haber ver"; docs/design/v3/quick-reserve.md §12).

A person waits for one slot: a room, or any room that fits their search. :func:`sweep` compares the waiting rows with
the slots as they are now, so every way a slot becomes free counts (cancel, refusal, withdrawal, move, a hold that ran
out, a conflict resolution, a new timetable). In line order the first person who may really book or request the room
gets **an offer**: one notice and :data:`OFFER_MIN` minutes to take it.

* Nothing is booked or held here. Whoever books first gets the room ("ilk alan kazanır"); :func:`take` runs the normal
  booking or request path, so an approval rule still applies.
* One room is offered to one person at a time, also when the waiting slots only overlap.
* An offer that ran out ends that person's wait and the next one is asked. A room somebody else took meanwhile puts
  the person back to the same place in line.
* A row ends when the slot starts, when the person books that slot by any path, or when they leave.

The sweep runs with the approvals sweep every minute and soon after a booking change (:func:`on_domain_event`). It
works in its own background session: inside a request row-level security hides the other people's rows."""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from weakref import WeakKeyDictionary

from sqlalchemy import delete, event, exists, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import rls
from app.importers import normalize as n
from app.models import Booking, BookingPeriod, BookingWait, MultiBooking, User
from app.models.booking import BOOKED, PENDING
from app.models.catalog import Room
from app.services import bookings as bsvc
from app.services import events
from app.services import find_room as finder
from app.services.bookings import BookingError
from app.services.bookings_calendar import CalendarError, resolve_term
from app.services.bookings_perms import Access, load_access
from app.services.bookings_settings import get_value

log = logging.getLogger("smartsched.waits")

EVENT = "waitlist.offer"
OFFER_MIN = 30
#: slots one person may wait for at a time
MAX_PER_PERSON = 5
#: an offer raised in the night starts to run in the morning
NIGHT_FROM, NIGHT_TO = time(22, 0), time(8, 0)
#: the same free rooms are not searched again for the same person within this time (the sweep runs every minute)
RECHECK = timedelta(minutes=10)
JOB_KEY = "booking-waits:sweep"


def _refuse(status: int, code: str, tr: str, en: str, **data: Any) -> BookingError:
    return BookingError(status, code, en, message_tr=tr, message_en=en, **data)


@dataclass
class JoinIn:
    date: date
    start_period: int
    end_period: int
    term_id: int | None = None
    room_id: int | None = None
    headcount: int = 0
    features: list[dict[str, Any]] = field(default_factory=list)
    buildings: list[str] = field(default_factory=list)


def slot_start(d: date, start_period: int) -> datetime:
    return datetime.combine(d, n.PERIODS[start_period - 1].start)


async def _search(session: AsyncSession, access: Access, w: BookingWait | JoinIn, *, busy: bool) -> dict[str, Any]:
    """The person's own search for the slot: their rooms, faculty, rules, policies and approval mode."""
    any_room = w.room_id is None
    return await finder.find_rooms(
        session,
        access,
        finder.FindQuery(
            term_id=w.term_id,
            dates=[w.date],
            start=w.start_period,
            duration_periods=w.end_period - w.start_period + 1,
            headcount=w.headcount if any_room else 0,
            features=[finder.FeatureReq(f["field"], f.get("op"), f.get("value")) for f in w.features or []]
            if any_room
            else [],
            buildings=[str(b) for b in w.buildings or []] if any_room else [],
            include_busy=busy,
            flex_periods=0,
            limit=100_000,
        ),
    )


async def _periods(session: AsyncSession, ids: list[int]) -> list[BookingPeriod]:
    rows = (await session.execute(select(BookingPeriod).where(BookingPeriod.id.in_(ids)))).scalars()
    return sorted(rows, key=lambda p: (p.start_period, p.id))


async def _check_rules(
    session: AsyncSession, access: Access, room: Room, d: date, term_id: int, ids: list[int]
) -> None:
    """The booking checks the room search does not make: the booking window and the shortest length."""
    info = await resolve_term(session, d, term_id, view_all=access.can("system.view_all_sessions"))
    await bsvc.check_window(session, access, info, d, room)
    await bsvc.check_min_length(session, access, await _periods(session, ids))


async def _quota_left(session: AsyncSession, access: Access, count: int) -> bool:
    """Whether the person may still make ``count`` bookings (one lesson: only where the setting enforces it)."""
    if count == 1 and not await get_value(session, "bookings", "enforce_max_active_on_create"):
        return True
    left = await bsvc.remaining_bookings(session, access)
    return left is None or left >= count


async def _ready_room(
    session: AsyncSession,
    access: Access,
    w: BookingWait,
    *,
    only: int | None = None,
    skip: frozenset[int] = frozenset(),
) -> dict[str, Any] | None:
    """The best free room this person can book or request for the slot now, as the search describes it."""
    try:
        found = await _search(session, access, w, busy=False)
    except finder.FindError:
        return None
    wanted = only or w.room_id
    for r in found["results"]:
        if r["status"] not in ("free", "requestable") or r["action"] == "none" or not r["period_ids"]:
            continue
        if r["room_id"] in skip or (wanted is not None and r["room_id"] != wanted):
            continue
        room = await session.get(Room, r["room_id"])
        if room is None or not await _quota_left(session, access, len(r["period_ids"])):
            continue
        try:
            await _check_rules(session, access, room, w.date, found["term_id"], r["period_ids"])
        except (BookingError, CalendarError):
            continue
        return dict(r)
    return None


# --------------------------------------------------------------------------------------------------
# The person's side: join, list, leave, take
# --------------------------------------------------------------------------------------------------


async def join(session: AsyncSession, access: Access, body: JoinIn) -> tuple[BookingWait, bool]:
    """Put the caller in line for a full slot; ``(row, created)``. The same slot twice keeps the first place."""
    from app.services import approvals
    from app.services.booking_policies import PolicyIndex

    now = await bsvc.now_local(session)
    if slot_start(body.date, body.start_period) <= now:
        raise _refuse(
            409, "past", "Bu saat başladı; sıraya girilemez.", "This time has started; you cannot wait for it."
        )
    own = list(
        (
            await session.execute(
                select(BookingWait).where(BookingWait.user_id == access.user_id, BookingWait.date >= now.date())
            )
        ).scalars()
    )
    same = next(
        (
            w
            for w in own
            if (w.date, w.start_period, w.end_period, w.room_id)
            == (body.date, body.start_period, body.end_period, body.room_id)
        ),
        None,
    )
    if same is None and sum(1 for w in own if slot_start(w.date, w.start_period) > now) >= MAX_PER_PERSON:
        raise _refuse(
            409,
            "wait_limit",
            f"En çok {MAX_PER_PERSON} saat için sıraya girebilirsiniz. Önce Rezervasyonlarım'da birinden vazgeçin.",
            f"You can wait for at most {MAX_PER_PERSON} times. Leave one in My bookings first.",
            limit=MAX_PER_PERSON,
        )
    try:
        found = await _search(session, access, body, busy=True)
    except finder.FindError as exc:
        raise BookingError(
            exc.status, exc.code, exc.message, message_tr=exc.message_tr, message_en=exc.message_en
        ) from exc
    if found["closed_dates"]:
        label = found["closed_dates"][0]["label"] or {"tr": "Bu gün kapalı", "en": "This day is closed"}
        raise _refuse(409, "closed", f"{label['tr']}; sıraya girilemez.", f"{label['en']}; you cannot wait for it.")
    rows = found["results"]
    if body.room_id is not None:
        rows = [r for r in rows if r["room_id"] == body.room_id]
        if not rows:
            raise BookingError(404, "room_not_found", f"room {body.room_id} not found")
    if any(r["status"] in ("free", "requestable") and r["action"] != "none" for r in rows):
        raise _refuse(
            409,
            "room_free",
            "Bu saatte boş derslik var; beklemeden alabilirsiniz.",
            "A room is free at this time; you can take it now.",
        )
    if any(r["status"] == "mine_pending" for r in rows):
        raise _refuse(
            409,
            "duplicate_request",
            "Bu saat için talebiniz zaten onay bekliyor.",
            "Your request for this time is already waiting for approval.",
        )
    # waiting only makes sense for a room the person could book or request once it is free
    rules, policies = await approvals.RulesIndex.load(session), await PolicyIndex.load(session)
    t0, t1 = n.PERIODS[body.start_period - 1].start, n.PERIODS[body.end_period - 1].end
    refusal: BookingError | None = None
    allowed = False
    for r in rows:
        room = await session.get(Room, r["room_id"])
        if r["status"] != "busy" or room is None or not r["period_ids"]:
            continue
        if await rules.mode_for(session, access, room, found["term_id"]) == "none":
            continue
        hits = await policies.static_violations(session, access, room, found["term_id"], body.date, t0, t1, now.date())
        hit = next((v for v in hits if v.effect == "refuse"), None)
        if hit is not None:
            refusal = refusal or _refuse(409, f"policy_{hit.rule}", hit.message_tr, hit.message_en)
            continue
        try:
            await _check_rules(session, access, room, body.date, found["term_id"], r["period_ids"])
        except BookingError as exc:
            refusal = refusal or exc
            continue
        allowed = True
        break
    if not allowed:
        raise refusal or _refuse(
            409,
            "cannot_wait",
            "Bu saatte size uygun bir derslik yok; boşalsa da alamazsınız.",
            "No room at this time suits you; you could not take it even when it is free.",
        )
    if same is not None:
        same.headcount, same.features, same.buildings = body.headcount, body.features or None, body.buildings or None
        await session.commit()
        return same, False
    row = BookingWait(
        user_id=access.user_id,
        term_id=found["term_id"],
        room_id=body.room_id,
        date=body.date,
        start_period=body.start_period,
        end_period=body.end_period,
        headcount=body.headcount,
        features=body.features or None,
        buildings=body.buildings or None,
    )
    session.add(row)
    await session.commit()
    return row, True


async def _own(session: AsyncSession, access: Access, wait_id: int) -> BookingWait:
    row = await session.get(BookingWait, wait_id)
    if row is None or row.user_id != access.user_id:
        raise _refuse(404, "not_found", "Bu bekleme artık listede değil.", "This entry is no longer on the list.")
    return row


async def leave(session: AsyncSession, access: Access, wait_id: int) -> None:
    row = await _own(session, access, wait_id)
    offered = row.offer_until is not None
    await session.delete(row)
    if offered:
        kick_after_commit(session)  # the next person is asked now, not at the next round
    await session.commit()


async def out(session: AsyncSession, w: BookingWait) -> dict[str, Any]:
    async def name(room_id: int | None) -> str | None:
        room = await session.get(Room, room_id) if room_id is not None else None
        return room.display_name if room is not None else None

    offer = None
    if w.offer_until is not None and w.offered_room_id is not None:
        offer = {
            "room_id": w.offered_room_id,
            "room_name": await name(w.offered_room_id),
            "until": w.offer_until.isoformat(timespec="minutes"),
        }
    return {
        "id": w.id,
        "term_id": w.term_id,
        "date": w.date.isoformat(),
        "start_period": w.start_period,
        "end_period": w.end_period,
        "time_start": f"{n.PERIODS[w.start_period - 1].start:%H:%M}",
        "time_end": f"{n.PERIODS[w.end_period - 1].end:%H:%M}",
        "room_id": w.room_id,
        "room_name": await name(w.room_id),
        "headcount": w.headcount,
        "offer": offer,
    }


async def mine(session: AsyncSession, access: Access) -> list[dict[str, Any]]:
    """The caller's open waits, running offers first; ``action`` says whether taking the room books or requests it."""
    now = await bsvc.now_local(session)
    rows = (
        await session.execute(
            select(BookingWait)
            .where(
                BookingWait.user_id == access.user_id,
                BookingWait.date >= now.date(),
                or_(BookingWait.offer_until.is_(None), BookingWait.offer_until > now),
            )
            .order_by(BookingWait.date, BookingWait.start_period, BookingWait.id)
        )
    ).scalars()
    items = []
    for w in rows:
        if slot_start(w.date, w.start_period) <= now:
            continue
        item = await out(session, w)
        if item["offer"] is not None:
            ready = await _ready_room(session, access, w, only=w.offered_room_id)
            item["offer"]["action"] = ready["action"] if ready is not None else "none"
        items.append(item)
    return sorted(items, key=lambda x: x["offer"] is None)


async def take(
    session: AsyncSession, access: Access, wait_id: int, *, confirm_unpublished: bool = False
) -> list[Booking]:
    """Take the offered room through the normal booking path: bookings, or PENDING rows when it needs approval."""
    w = await _own(session, access, wait_id)
    now = await bsvc.now_local(session)
    if w.offer_until is not None and w.offer_until <= now:
        raise _refuse(409, "offer_over", "Bu teklifin süresi doldu.", "This offer has run out.")
    if w.offered_room_id is None:  # the sweep saw it go before this tap
        raise await _lost(session, wait_id)
    room_id, day, term_id = w.offered_room_id, w.date, w.term_id
    ready = await _ready_room(session, access, w, only=room_id)
    if ready is None:
        raise await _lost(session, wait_id)
    ids: list[int] = ready["period_ids"]
    try:
        if len(ids) == 1:
            created = [
                await bsvc.create_single(
                    session,
                    access,
                    bsvc.SingleIn(
                        room_id=room_id,
                        date=day,
                        period_id=ids[0],
                        term_id=term_id,
                        headcount=w.headcount or None,
                        confirm_unpublished=confirm_unpublished,
                    ),
                )
            ]
        else:
            created = await _take_span(session, access, room_id, day, term_id, ids, confirm_unpublished)
    except BookingError as exc:
        await session.rollback()
        if exc.code in ("conflict", "slots_unavailable"):
            raise await _lost(session, wait_id) from exc
        raise
    await session.execute(delete(BookingWait).where(BookingWait.id == wait_id))
    await session.commit()
    return created


async def _take_span(
    session: AsyncSession,
    access: Access,
    room_id: int,
    day: date,
    term_id: int,
    ids: list[int],
    confirm_unpublished: bool,
) -> list[Booking]:
    mb = await bsvc.create_selection(
        session, access, [{"date": day, "period_id": p, "room_id": room_id, "term_id": term_id} for p in ids]
    )
    mb_id = mb.id
    try:
        done = await bsvc.create_from_selection(
            session, access, mb_id, "single", {}, False, confirm_unpublished=confirm_unpublished
        )
    except BookingError:
        await session.rollback()
        left = await session.get(MultiBooking, mb_id)
        if left is not None:
            await session.delete(left)
            await session.commit()
        raise
    made = [int(b["id"]) for b in done["created"]]
    return list((await session.execute(select(Booking).where(Booking.id.in_(made)).order_by(Booking.id))).scalars())


async def _lost(session: AsyncSession, wait_id: int) -> BookingError:
    """Somebody else was first: the person keeps their place in line."""
    row = await session.get(BookingWait, wait_id)
    if row is not None:
        _clear(row)
        await session.commit()
    return _refuse(
        409,
        "slot_taken",
        "Derslik az önce doldu. Sıradaki yeriniz duruyor.",
        "The room was just taken. You keep your place in line.",
    )


def _clear(w: BookingWait) -> None:
    w.offered_room_id = w.offered_at = w.offer_until = None


# --------------------------------------------------------------------------------------------------
# The sweep
# --------------------------------------------------------------------------------------------------

#: one sweep at a time per event loop (a lock belongs to the loop it was first awaited in)
_locks: WeakKeyDictionary[asyncio.AbstractEventLoop, asyncio.Lock] = WeakKeyDictionary()
#: wait row -> (free rooms, when): what the last fruitless search looked at
_seen: dict[tuple[int, datetime], tuple[frozenset[int], datetime]] = {}


async def _free_rooms(session: AsyncSession, d: date, cache: dict[date, Any], start: int, end: int) -> set[int]:
    if d not in cache:
        cache[d] = (
            set((await session.execute(select(Room.id))).scalars()),
            await bsvc.booking_occupancy(session, None, d, d),
            await bsvc.timetable_occupancy(session, None, d, d),
        )
    rooms, booked, taught = cache[d]
    return {
        r for r in rooms if not any(h.overlaps(start, end) for h in (*booked.get((r, d), []), *taught.get((r, d), [])))
    }


async def _served(session: AsyncSession, w: BookingWait) -> bool:
    """The person has booked or asked for a room in this slot since they joined, on any screen."""
    q = select(Booking.id).where(
        Booking.user_id == w.user_id,
        Booking.date == w.date,
        Booking.status.in_((BOOKED, PENDING)),
        Booking.start_period <= w.end_period,
        Booking.end_period >= w.start_period,
        Booking.created_at >= w.created_at,
    )
    if w.room_id is not None:
        q = q.where(Booking.room_id == w.room_id)
    return (await session.execute(q.limit(1))).first() is not None


async def offer_until(session: AsyncSession, user_id: int, now: datetime, start: datetime) -> datetime:
    """:data:`OFFER_MIN` minutes, from the morning for an offer raised in the night and from the end of the person's
    own quiet hours; never past the start of the slot."""
    from app.services import notify_dispatch as nd

    begin = now
    if now.time() >= NIGHT_FROM:
        begin = datetime.combine(now.date() + timedelta(days=1), NIGHT_TO)
    elif now.time() < NIGHT_TO:
        begin = datetime.combine(now.date(), NIGHT_TO)
    quiet, tz = (await nd.load_preferences(session, user_id)).quiet, await nd._zone(session)
    quiet_end = quiet.ends_at(now.replace(tzinfo=tz).astimezone(UTC).replace(tzinfo=None), tz)
    if quiet_end is not None:
        begin = max(begin, quiet_end.replace(tzinfo=UTC).astimezone(tz).replace(tzinfo=None))
    return min(begin + timedelta(minutes=OFFER_MIN), start)


async def _notify(session: AsyncSession, user: User, w: BookingWait, room: Room, *, request: bool) -> None:
    from app.services import bookings_i18n, mail_senders
    from app.services.bookings_notify import _language

    assert w.offered_at is not None and w.offer_until is not None
    lang = await _language(session, user)
    fmt = await bookings_i18n.formatter(session, lang)
    until = fmt.time(w.offer_until.time())
    if w.offer_until.date() != w.offered_at.date():
        until = f"{fmt.long(w.offer_until.date())} {until}"
    await mail_senders.send(
        session,
        user,
        event=EVENT,
        key=f"wait:{w.id}:{w.user_id}:{w.offered_at.isoformat()}",
        kind="waitlist_offer",
        link="/my-bookings",
        locale=lang,
        data={"wait_id": w.id, "room_id": room.id, "date": w.date.isoformat()},
        action="request" if request else "book",
        room=room.display_name,
        date=fmt.long(w.date),
        start=fmt.time(n.PERIODS[w.start_period - 1].start),
        end=fmt.time(n.PERIODS[w.end_period - 1].end),
        until=until,
    )


async def sweep(session: AsyncSession) -> dict[str, int]:
    """End old rows and offer the free slots, in line order (idempotent). Commits when something changed."""
    if session.get_bind().dialect.name == "postgresql":  # one sweep at a time over all processes, until the commit
        await session.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": JOB_KEY})
    now = await bsvc.now_local(session)
    counts = {"offered": 0, "ended": 0, "returned": 0}
    rows = list((await session.execute(select(BookingWait).order_by(BookingWait.id))).scalars())
    cache: dict[date, Any] = {}
    open_rows: list[BookingWait] = []
    for w in rows:
        started = slot_start(w.date, w.start_period) <= now
        ran_out = w.offer_until is not None and w.offer_until <= now
        if started or ran_out or await _served(session, w):
            await session.delete(w)
            counts["ended"] += 1
            continue
        if w.offer_until is not None:
            free = await _free_rooms(session, w.date, cache, w.start_period, w.end_period)
            if w.offered_room_id not in free:
                _clear(w)
                counts["returned"] += 1
        open_rows.append(w)
    offers = [w for w in open_rows if w.offer_until is not None]
    for w in [w for w in open_rows if w.offer_until is None]:
        skip = frozenset(
            o.offered_room_id
            for o in offers
            if o.offered_room_id is not None
            and o.date == w.date
            and o.start_period <= w.end_period
            and w.start_period <= o.end_period
        )
        free = await _free_rooms(session, w.date, cache, w.start_period, w.end_period) - skip
        if w.room_id is not None:
            free &= {w.room_id}
        if not free:
            continue
        key, state = (w.id, w.created_at), frozenset(free)
        last = _seen.get(key)
        if last is not None and last[0] == state and timedelta(0) <= now - last[1] < RECHECK:
            continue
        user = await session.get(User, w.user_id)
        if user is None or not user.is_active:
            continue
        ready = await _ready_room(session, await load_access(session, user), w, skip=skip)
        room = await session.get(Room, ready["room_id"]) if ready is not None else None
        if ready is None or room is None:
            _seen[key] = (state, now)
            continue
        w.offered_room_id, w.offered_at = room.id, now
        w.offer_until = await offer_until(session, user.id, now, slot_start(w.date, w.start_period))
        await session.flush()
        await _notify(session, user, w, room, request=ready["action"] == "request")
        offers.append(w)
        counts["offered"] += 1
    known = {(w.id, w.created_at) for w in open_rows}
    for gone in [k for k in _seen if k not in known]:
        del _seen[gone]
    if any(counts.values()):
        await session.commit()
    return counts


async def sweep_once() -> dict[str, int]:
    """One sweep in a background session; one at a time in this process."""
    from app.core.db import get_session_factory

    lock = _locks.setdefault(asyncio.get_running_loop(), asyncio.Lock())
    async with lock, get_session_factory()() as session:
        done = await sweep(session)
    if any(done.values()):
        log.info("waiting list sweep: %s", done)
    return done


# --------------------------------------------------------------------------------------------------
# Soon after a change
# --------------------------------------------------------------------------------------------------


def kick_after_commit(session: AsyncSession) -> None:
    """Run the sweep on the integrations queue once the caller's transaction commits."""
    sync = session.sync_session
    if sync.info.get(JOB_KEY):
        return
    sync.info[JOB_KEY] = True

    async def job() -> None:
        await sweep_once()

    def after_commit(s: Any) -> None:
        from app.workers import integrations as worker

        if s.info.pop(JOB_KEY, None):
            worker.run_detached(job, JOB_KEY)

    def after_rollback(s: Any, _previous: Any = None) -> None:
        s.info.pop(JOB_KEY, None)

    event.listen(sync, "after_commit", after_commit, once=True)
    event.listen(sync, "after_soft_rollback", after_rollback, once=True)


async def on_domain_event(session: AsyncSession, _ev: events.DomainEvent) -> None:
    """A booking, request or timetable changed: look at the line after the commit, if anybody waits at all."""
    async with rls.system_scope(session):
        waiting = (await session.execute(select(exists().where(BookingWait.id.is_not(None))))).scalar()
    if waiting:
        kick_after_commit(session)


for _pattern in ("booking.*", "series.*", "approval.*", "run.activate"):
    events.subscribe(_pattern, on_domain_event)


# --------------------------------------------------------------------------------------------------
# KVKK
# --------------------------------------------------------------------------------------------------


async def export(session: AsyncSession, user_id: int) -> list[dict[str, Any]]:
    rows = (
        await session.execute(select(BookingWait).where(BookingWait.user_id == user_id).order_by(BookingWait.id))
    ).scalars()
    return [
        {**(await out(session, w)), "features": w.features, "buildings": w.buildings, "created_at": w.created_at}
        for w in rows
    ]
