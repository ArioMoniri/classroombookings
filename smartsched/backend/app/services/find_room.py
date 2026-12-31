"""T1 "find me a room" (docs/product/booking-enhancements.md §4.2): a deterministic free-room search.

Given dates (one date, a list, a date range with weekdays, or a weekday in term weeks), a slot on the 18-period
grid (``start``/``end`` as ``HH:MM``, ``HH.MM`` or a period number, or ``start`` + a duration, optionally sliding
up to ``window_end``), a headcount, required features (typed features of P10 or solver tags), buildings and free
text, it answers every room the caller may view with a status and the reasons, free rooms ranked by fit:

* occupancy = the published timetable (active runs) + blocks + bookings, including PENDING requests that hold
  their slot (``app.services.bookings.booking_occupancy``), loaded once for all rooms and dates;
* holidays, dates outside the term, dates without a timetable week and weekdays the rooms' schedules do not offer
  (BUG-01: Sunday on a Monday-Friday schedule, reason ``closed_day``) are closed (the count and a label show them);
* faculty-owned rooms (owner report 2026-11-02, ``app.services.room_faculty``): a room another faculty owns (the Tıp
  rooms for a non-Tıp academician) is left out; ``summary.faculty_hidden`` counts them (admins see every room);
* room ACL: only rooms with ``room.view`` (role or room ACL); ``action`` says whether the caller can book,
  must request approval (P1) or can only look;
* score = wasted seats ``(capacity - headcount) / capacity`` + 0.15 per solver tag the room has but the search
  did not ask for (do not give the PC lab to a lecture) - 0.2 when the room is in the preferred building (given,
  or the building of most of the caller's bookings in the last 90 days); ties: room order, Turkish name;
* fewer than 3 free rooms: alternatives (same rooms ±1/±2 periods, other weekdays of that week, near misses
  with ≤ 10 % fewer seats or one feature missing), each with a reason;
* every result and alternative names the booking periods of its slot (``period_ids`` in grid order, ``period_id``
  = the first, ``[]`` / ``None`` when the room's schedule has no bookable period inside the slot that weekday), from
  the room's applied schedule on its first free date, so "Neden?" can ask ``GET /booking-policies/effective`` with
  ``period_id`` for the full verdict (backend asks batch 3 item 2).

Text matching is Turkish-aware (``tr_casefold``: İ/ı, NBSP); times accept dots (``10.10``)."""

from __future__ import annotations

import re
import time as _time
from collections import Counter
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.importers import normalize as n
from app.models import Booking, Building, Program, User
from app.models.booking import BOOKED
from app.models.catalog import Room
from app.services import bookings as bsvc
from app.services import room_needs
from app.services import rooms_features as feat
from app.services.bookable import Bookable, Closed, calendar_label, rule_words
from app.services.booking_policies import DAY_EN, DAY_TR, PolicyIndex, Violation
from app.services.bookings_calendar import CalendarError, TermInfo, applied_schedule, resolve_term
from app.services.bookings_collation import tr_sort_key
from app.services.bookings_perms import Access
from app.services.calendar import date_for

MAX_DATES = 120
SURPLUS_PENALTY = 0.15
BUILDING_BONUS = 0.2


class FindError(Exception):
    """A refused search. ``message_tr`` is what a person reads; ``message_en`` (#32, like the booking refusals)
    defaults to the plain English ``message``."""

    def __init__(
        self, status: int, code: str, message: str, message_tr: str, *, message_en: str | None = None, **data: Any
    ) -> None:
        super().__init__(message)
        self.status, self.code, self.message, self.message_tr, self.data = status, code, message, message_tr, data
        self.message_en = message_en or message

    def as_detail(self) -> dict[str, Any]:
        return {
            "code": self.code,
            "message": self.message,
            "message_tr": self.message_tr,
            "message_en": self.message_en,
            **self.data,
        }


@dataclass
class FeatureReq:
    field: Any  # feature id or name
    op: str | None = None
    value: Any = None


@dataclass
class FindQuery:
    term_id: int | None = None
    dates: list[date] = field(default_factory=list)
    date_from: date | None = None
    date_to: date | None = None
    weekdays: list[int] = field(default_factory=list)
    weekday: int | None = None
    weeks: list[int] = field(default_factory=list)
    start: str | int | None = None
    end: str | int | None = None
    duration_periods: int | None = None
    duration_min: int | None = None
    window_end: str | int | None = None
    headcount: int = 0
    purpose: str = "teaching"  # teaching | exam
    features: list[FeatureReq] = field(default_factory=list)
    tags: list[str] = field(default_factory=list)
    buildings: list[str] = field(default_factory=list)
    preferred_building: str | None = None
    room_group_id: int | None = None
    text: str | None = None
    include_busy: bool = True
    include_requestable: bool = True
    flex_periods: int = 2
    other_days: bool = False
    limit: int = 50
    usual: bool = False  # W3E-15: name the caller's usual rooms among the free ones


def _reason(tr: str, en: str) -> dict[str, str]:
    return {"tr": tr, "en": en}


LARGEST_N = 3  # FLT #37: how many too-small rooms the "largest rooms" hint names
_LARGEST_KEYS = ("room_id", "code", "name", "building", "capacity", "exam_capacity", "tags", "status", "reason")


def _largest_view(item: dict[str, Any]) -> dict[str, Any]:
    return {k: item[k] for k in _LARGEST_KEYS if k in item}


# --------------------------------------------------------------------------------------------------
# Query resolution
# --------------------------------------------------------------------------------------------------


def _bad_time(value: Any) -> FindError:
    return FindError(
        422,
        "time_outside_grid",
        f"{value} is outside the {n.PERIODS[0].start:%H:%M}-{n.PERIODS[-1].end:%H:%M} teaching day",
        f"{value} saati {n.PERIODS[0].start:%H:%M}-{n.PERIODS[-1].end:%H:%M} ders gününün dışında",
    )


def _clock(value: str | int | None, kind: str) -> tuple[int | None, time | None]:
    """A period number (1..18) or a clock time (``10:10``, ``10.10``, NBSP tolerated) -> (period, time)."""
    if value is None:
        return None, None
    if isinstance(value, int) or (isinstance(value, str) and value.strip().isdigit() and len(value.strip()) <= 2):
        p = int(value)
        if not 1 <= p <= n.PERIODS_PER_DAY:
            raise FindError(422, "period", f"period {p} is not on the grid (1-18)", f"P{p} ders saatlerinde yok (1-18)")
        return p, None
    t = n.parse_time(value)
    if t is None:
        raise FindError(422, "time", f"cannot read the time {value!r}", f"{value!r} saati okunamadı")
    grid_start, grid_end = n.PERIODS[0].start, n.PERIODS[-1].end  # the admins' grid (RF-09)
    if t < grid_start or t > grid_end or (kind == "start" and t >= grid_end):
        raise _bad_time(f"{t:%H:%M}")
    m = n.time_to_period(t, kind)
    if m.period is None:
        raise _bad_time(f"{t:%H:%M}")
    return m.period, t


def resolve_periods(q: FindQuery) -> tuple[int, int, int]:
    """(first start, last start, duration) on the grid; ``first start == last start`` without a window."""
    s, s_time = _clock(q.start, "start")
    if s is None:
        raise FindError(422, "start", "a start time or period is needed", "başlangıç saati gerekli")
    e, e_time = _clock(q.end, "end") if q.end is not None else (None, None)
    if s_time is not None and e_time is not None:
        rng = n.time_range_to_periods(s_time, e_time)
        if rng.start_period is None or rng.end_period is None:
            raise FindError(422, "time_range", "; ".join(rng.warnings), "saat aralığı geçersiz")
        s, e = rng.start_period, rng.end_period
    if q.duration_periods is not None:
        dur = q.duration_periods
    elif q.duration_min is not None:
        start_p = n.PERIODS[s - 1]
        need = start_p.start.hour * 60 + start_p.start.minute + q.duration_min
        dur = next(
            (p.index - s + 1 for p in n.PERIODS[s - 1 :] if p.end.hour * 60 + p.end.minute >= need),
            n.PERIODS_PER_DAY - s + 2,
        )
    elif e is not None:
        dur = e - s + 1
    else:
        dur = 1
    if dur < 1:
        raise FindError(422, "duration", "the end is before the start", "bitiş başlangıçtan önce")
    last = s
    if q.window_end is not None:
        w, _ = _clock(q.window_end, "end")
        assert w is not None
        last = w - dur + 1
        if last < s:
            raise FindError(422, "window", "the window is shorter than the duration", "aralık süreden kısa")
    if last + dur - 1 > n.PERIODS_PER_DAY:
        raise _bad_time(f"P{last + dur - 1}")
    return s, last, dur


def resolve_dates(q: FindQuery, info: TermInfo | None) -> list[date]:
    out: set[date] = set(q.dates)
    if q.date_from is not None:
        end = q.date_to or q.date_from
        if (end - q.date_from).days > 366:
            raise FindError(422, "range", "the date range is longer than a year", "tarih aralığı bir yıldan uzun")
        d = q.date_from
        while d <= end:
            if not q.weekdays or d.isoweekday() in q.weekdays:
                out.add(d)
            d += timedelta(days=1)
    if q.weekday is not None:
        if info is None:
            raise FindError(422, "term", "weekday + weeks needs a term", "gün + hafta için dönem gerekli")
        weeks = (
            q.weeks or [w.index for w in info.weeks if w.kind != "HOLIDAY"] or list(range(1, info.term.week_count + 1))
        )
        for w in weeks:
            d2 = date_for(info.term, w, q.weekday, info.weeks)
            if d2 is not None:
                out.add(d2)
    if not out:
        raise FindError(422, "no_dates", "choose a date, a date range or a weekday", "tarih ya da gün seçin")
    if len(out) > MAX_DATES:
        raise FindError(422, "too_many_dates", f"at most {MAX_DATES} dates", f"en çok {MAX_DATES} tarih")
    return sorted(out)


async def _building_codes(session: AsyncSession, texts: list[str]) -> set[str]:
    """``A``, ``a blok``, ``A Blok'ta``, ``C BLOĞU`` -> building codes (Turkish-insensitive)."""
    buildings = list((await session.execute(select(Building))).scalars())
    out: set[str] = set()
    for raw in texts:
        text = n.clean_text(raw)
        if not text:
            continue
        key = n.tr_casefold(text)
        hit = next((b.code for b in buildings if key in (n.tr_casefold(b.code), n.tr_casefold(b.name))), None)
        if hit is None:
            m = re.match(r"^\s*([a-zçğıöşü])(?:\s*blo[kğ]\w*|\s*$|['’]\w*)", key)
            if m:
                hit = n.tr_upper(m.group(1))
        if hit is None:
            raise FindError(422, "building", f"unknown building {raw!r}", f"{raw!r} binası bulunamadı")
        out.add(hit)
    return out


def _tags_named_in(text: str | None) -> set[str]:
    """Solver tags whose name or a synonym appears in the free search text as whole words (Turkish-insensitive)."""
    if not text:
        return set()
    folded = n.tr_casefold(text)
    return {
        tag
        for tag, syns in feat.TAG_SYNONYMS.items()
        if any(n.has_phrase(folded, n.tr_casefold(s)) for s in (tag.lower(), *syns))
    }


def _tags_from_words(words: list[str]) -> set[str]:
    out = set()
    for w in words:
        key = n.tr_casefold(w)
        for tag, syns in feat.TAG_SYNONYMS.items():
            if key == tag.lower() or key in syns:
                out.add(tag)
        if not any(key in syns or key == tag.lower() for tag, syns in feat.TAG_SYNONYMS.items()):
            out.add(feat.ascii_upper(w.strip()).replace(" ", "_"))
    return out


USUAL_ROOMS = 3
USUAL_DAYS = 365
USUAL_MIN = 2  # one booking is not a habit


async def usual_rooms(session: AsyncSession, access: Access, today: date) -> list[int]:
    """W3E-15 "Genellikle kullandığınız": the rooms the caller books most, most used first. Read from the caller's own
    live bookings only (``user_id``, stated here because the RLS policy on ``bookings`` lets every booking-module member
    read all rows, docs/SECURITY.md §4). A use is a day, so the periods of one session count once; ties go to the room
    used last. The caller still has to check that a room is visible and free: :func:`find_rooms` does."""
    if access.user_id is None:
        return []
    uses = func.count(func.distinct(Booking.date))
    q = (
        select(Booking.room_id)
        .where(
            Booking.user_id == access.user_id,
            Booking.status == BOOKED,
            Booking.date >= today - timedelta(days=USUAL_DAYS),
        )
        .group_by(Booking.room_id)
        .having(uses >= USUAL_MIN)
        .order_by(uses.desc(), func.max(Booking.date).desc(), Booking.room_id)
    )
    return list((await session.execute(q)).scalars())


async def _usual_building(session: AsyncSession, access: Access, today: date) -> str | None:
    since = datetime.combine(today - timedelta(days=90), time())
    q = (
        select(Room.building_id)
        .join(Booking, Booking.room_id == Room.id)
        .where(Booking.user_id == access.user_id, Booking.created_at >= since, Booking.status == BOOKED)
    )
    counts = Counter(bid for bid in (await session.execute(q)).scalars() if bid is not None)
    if not counts:
        return None
    (bid, top), *rest = counts.most_common(2)
    if rest and rest[0][1] == top:
        return None
    b = await session.get(Building, bid)
    return b.code if b else None


# --------------------------------------------------------------------------------------------------
# Search
# --------------------------------------------------------------------------------------------------


@dataclass
class _Cand:
    room: Room
    building: str | None
    cap: int
    static: str | None = None  # capacity_unknown | too_small | feature_missing
    missing: list[tuple[str, str]] = field(default_factory=list)  # (TR, EN) names, never a tag code
    short_pct: float = 0.0


async def _own_pending(
    session: AsyncSession, access: Access, room_ids: set[int], d0: date, d1: date, bocc: Any
) -> set[int]:
    """T-R1-14: the caller's own PENDING requests in these rooms and dates hold their slots for the caller too (a
    request without a live hold is not in ``booking_occupancy``): they are added to ``bocc``; returns their ids."""
    if access.user_id is None or not room_ids:
        return set()
    from app.models.booking import PENDING

    q = select(Booking).where(
        Booking.status == PENDING,
        Booking.user_id == access.user_id,
        Booking.room_id.in_(room_ids),
        Booking.date.between(d0, d1),
    )
    out: set[int] = set()
    for b in (await session.execute(q)).scalars():
        out.add(b.id)
        held = bocc.setdefault((b.room_id, b.date), [])
        if all(h.ref_id != b.id for h in held):
            held.append(
                bsvc.Held("booking", b.room_id, b.date, b.start_period, b.end_period, b.notes or "", b.id, pending=True)
            )
    return out


def _free_on(occ: list[bsvc.Held], s: int, e: int) -> bsvc.Held | None:
    return next((h for h in occ if h.overlaps(s, e)), None)


async def _busy_label(session: AsyncSession, access: Access, held: bsvc.Held, room: Room) -> dict[str, str]:
    """What holds the room, as a TR/EN pair like the reasons (a course code or a person's name is the same in both)."""
    if held.kind != "booking":
        if held.label:
            return _reason(held.label, held.label)
        return _reason("Ders", "Class") if held.kind == "timetable" else _reason("Blok", "Block")
    b = await session.get(Booking, held.ref_id)
    if b is None:
        return _reason("Rezervasyon", "Booking")
    what = (
        _reason("Rezervasyon", "Booking") if b.status == BOOKED else _reason("Onay bekleyen talep", "Pending request")
    )
    who: list[str] = []
    if bsvc.can_view_user(access, b, room):
        u = await session.get(User, b.user_id) if b.user_id else None
        if u is not None:
            who.append(u.full_name or u.username or u.email or "")
        if b.department_id:
            dep = await session.get(Program, b.department_id)
            if dep is not None:
                who.append(dep.name)
    return {lang: " · ".join(p for p in (word, *who) if p) for lang, word in what.items()}


async def _period_ids(may: Bookable, room: Room, d: date, start: int, end: int) -> list[int]:
    """Booking period ids of a slot in a room: the bookable periods its applied schedule offers that weekday that lie
    inside ``start..end`` on the 18-period grid."""
    return [p.id for p in await may.periods(room, d) if start <= p.start_period and p.end_period <= end]


async def slot_period_ids(session: AsyncSession, info: TermInfo, room: Room, d: date, start: str | int) -> list[int]:
    """The booking periods of ``room`` on ``d`` for a slot that starts at ``start`` (``HH:MM`` / ``HH.MM`` / a period
    number; one grid period, as :func:`find_rooms` without an end), in grid order. The helper's ``create_booking``
    resolves a clock time with it (HB-17 P1). Raises :class:`FindError` for a time outside the teaching day."""
    s0, _last, dur = resolve_periods(FindQuery(dates=[d], start=start))
    schedule = await applied_schedule(session, info, room)
    return [
        p.id
        for p in sorted(schedule.periods if schedule else [], key=lambda p: (p.start_period, p.end_period, p.id))
        if p.bookable and d.isoweekday() in (p.days or []) and s0 <= p.start_period and p.end_period <= s0 + dur - 1
    ]


def _calendar_refusal(exc: CalendarError) -> FindError:
    """409 ``calendar`` with the refusal's own Turkish and English words (#32; the old fixed sentence "bu tarih için
    açık bir dönem yok" stays the fallback for a refusal without them)."""
    return FindError(
        409,
        "calendar",
        str(exc),
        exc.message_tr or "bu tarih için açık bir dönem yok",
        message_en=exc.message_en or "no open term covers this date",
    )


async def term_for_date(session: AsyncSession, d: date, term_id: int | None, *, view_all: bool) -> TermInfo:
    """The term a search on ``d`` runs in (#32). The given ``term_id`` when it covers ``d``; else the open term that
    does (the booking page pins the current term next to a date in the next one, as ``GET /bookings/dates`` since
    #10): the search follows the **date**, and the answer names the term it used. Refused only when no selectable
    term covers ``d``; then the message names the date and the open terms."""
    from app.services.bookings_calendar import no_open_term_error

    if term_id is not None:
        try:
            return await resolve_term(session, d, term_id, view_all=view_all)
        except CalendarError:
            pass  # the given term does not cover the date (or is not open): follow the date
    try:
        return await resolve_term(session, d, None, view_all=view_all)
    except CalendarError as exc:
        if exc.message_tr and "hiçbir dönemin içinde değil" not in exc.message_tr:
            raise  # a term covers the date but is closed: that refusal has its own words
        raise await no_open_term_error(session, d) from exc


async def find_rooms(session: AsyncSession, access: Access, q: FindQuery, *, ledger: bool = False) -> dict[str, Any]:
    """``ledger``: append one aggregate row to the demand ledger (AS-05, ``app.services.demand``; the search screen
    only: internal re-finds of conflicts and alternatives are not demand)."""
    from app.services import approvals

    t0 = _time.perf_counter()
    view_all = access.can("system.view_all_sessions")
    first = sorted(q.dates)[0] if q.dates else q.date_from
    info: TermInfo | None = None
    try:
        if first is not None:
            info = await term_for_date(session, first, q.term_id, view_all=view_all)
        elif q.term_id is not None:
            from app.models import Term
            from app.services.bookings_calendar import term_info

            term = await session.get(Term, q.term_id)
            info = await term_info(session, term) if term else None
            if info is not None and not (view_all or info.is_selectable):
                raise CalendarError(
                    f"term {info.term.code} is not open for bookings",
                    message_tr=f"{info.term.name or info.term.code} dönemi rezervasyona açık değil.",
                    message_en=f"The term {info.term.name or info.term.code} is not open for bookings.",
                )
    except CalendarError as exc:
        raise _calendar_refusal(exc) from exc
    dates = resolve_dates(q, info)
    if info is None:
        try:
            info = await term_for_date(session, dates[0], None, view_all=view_all)
        except CalendarError as exc:
            raise _calendar_refusal(exc) from exc
    s0, s1, dur = resolve_periods(q)

    # candidates: rooms the caller may view (role or ACL), bookable, CRBS ungrouped rule, filters
    rooms = await bsvc.visible_rooms(session, access, q.room_group_id)
    # owner report 2026-11-02 item 2: rooms another faculty owns (Tıp) are left out for this user (admins see all)
    from app.services import room_faculty

    faculty_hidden = await room_faculty.restricted_room_ids(session, access, rooms)
    rooms = [r for r in rooms if r.id not in faculty_hidden]
    # what can be booked is one answer for every screen (app.services.bookable): the calendar, BUG-01 a weekday none of
    # the rooms' schedules offers (Sunday on a Monday-Friday schedule), #276 a day a rule closes from morning to night
    # (a blackout). A closed day has no slot, no "Boş" room and a reason in the closed dates
    today_ = await bsvc.today(session)
    may = Bookable(session, access, info, await PolicyIndex.load(session), today_, faculty_hidden)
    room_days = {r.id: await may.weekdays(r) for r in rooms}
    why_closed = {d: await may.day(d, rooms) for d in dates}
    open_dates = [d for d in dates if why_closed[d] is None]
    closed = [
        {
            "date": d.isoformat(),
            "reason": c.reason,
            "holiday": c.name if c.reason == "holiday" else None,
            "label": c.label,
        }
        for d, c in why_closed.items()
        if c is not None
    ]
    bcodes = {b.id: b.code for b in (await session.execute(select(Building))).scalars()}
    rooms_all = rooms
    if q.buildings:
        wanted_b = await _building_codes(session, q.buildings)
        rooms = [r for r in rooms if bcodes.get(r.building_id or 0, r.code[:1]) in wanted_b]
    preferred = None
    if q.preferred_building:
        preferred = next(iter(await _building_codes(session, [q.preferred_building])))
    else:
        preferred = await _usual_building(session, access, today_)
    fields = await feat.catalogue(session)
    try:
        crit = [feat.criterion(fields, fr.field, fr.op, fr.value) for fr in q.features]
    except feat.FeatureError as exc:
        raise FindError(exc.status, exc.code, exc.message, exc.message) from exc
    tags = _tags_from_words(q.tags)
    tags |= _tags_named_in(q.text)  # A-11: "PC" in the search text asks for PC rooms (no "not asked for" penalty)
    # R3-A-01: a feature chip asks for its source tag too ("Bilgisayar laboratuvarı" = PC), so the labs it finds are
    # not marked "PC özellikli derslik; istenmedi" nor ranked lower
    tags |= {str(c.field.solver_tag) for c in crit if c.field.solver_tag and c.op == "eq" and c.value is True}
    vals = await feat.room_values(session, rooms, fields)
    if q.text:
        words = [w for w in n.tr_casefold(q.text).split(" ") if w]

        def hay(r: Room) -> str:
            names = [f.name for f in fields if feat.truthy(f, vals[r.id].get(f.id))]
            syn = [s for t in (r.tags or []) for s in feat.TAG_SYNONYMS.get(str(t), (str(t),))]
            return n.tr_casefold(" ".join([r.code, r.display_name, r.location or "", r.notes or "", *names, *syn]))

        rooms = [r for r in rooms if all(w in hay(r) for w in words)]

    exam = q.purpose == "exam"
    needs = await room_needs.labels(session)  # persona A-10: the reasons name a feature, never its tag
    cands: list[_Cand] = []
    for r in rooms:
        cap = (r.exam_capacity if exam else r.capacity) or 0
        c = _Cand(r, bcodes.get(r.building_id or 0, r.code[:1]), cap)
        missing = [(cr.label(), cr.label()) for cr in crit if not feat.matches(cr, vals[r.id].get(cr.field.id))]
        missing += [feat.tag_text(t, needs) for t in sorted(tags) if t not in (r.tags or [])]
        c.missing = missing
        if missing:
            c.static = "feature_missing"
        elif cap <= 0 and q.headcount > 0:
            c.static = "capacity_unknown"
        elif q.headcount > cap:
            c.static = "too_small"
            c.short_pct = (q.headcount - cap) / q.headcount
        cands.append(c)

    ids = {c.room.id for c in cands}
    if open_dates:
        d0, d1 = min(open_dates), max(open_dates)
        if q.other_days:
            d0, d1 = d0 - timedelta(days=d0.isoweekday() - 1), d1 + timedelta(days=7 - d1.isoweekday())
        bocc = await bsvc.booking_occupancy(session, ids, d0, d1)
        tocc = await bsvc.timetable_occupancy(session, ids, d0, d1)
        own_ids = await _own_pending(session, access, ids, d0, d1, bocc)
    else:
        bocc, tocc = {}, {}
        own_ids = set()

    def own_hold(h: bsvc.Held | None) -> bool:
        return h is not None and h.kind == "booking" and h.ref_id in own_ids

    def holders(rid: int, d: date) -> list[bsvc.Held]:
        return [*bocc.get((rid, d), []), *tocc.get((rid, d), [])]

    rules = await approvals.RulesIndex.load(session)

    def scan(c: _Cand, ds: list[date], first_s: int, last_s: int) -> tuple[int | None, dict[date, bsvc.Held | None]]:
        """Earliest start in [first_s, last_s] free on the most dates (all, ideally)."""
        best: tuple[int | None, dict[date, bsvc.Held | None]] = (None, {})
        best_free = -1
        for s in range(first_s, last_s + 1):
            per = {d: _free_on(holders(c.room.id, d), s, s + dur - 1) for d in ds}
            free = sum(1 for h in per.values() if h is None)
            if free > best_free:
                best, best_free = (s, per), free
            if free == len(ds):
                break
        return best

    results: list[dict[str, Any]] = []
    free_count = 0
    waitable = False
    refused: list[Violation] = []
    for c in cands:
        r = c.room
        mode = await rules.mode_for(session, access, r, info.term.id)
        # BUG-01: the dates this room's own schedule offers (a room group may have a shorter week than the others)
        rdays = room_days.get(r.id)
        ropen = [d for d in open_dates if rdays is None or d.isoweekday() in rdays]
        start, per = scan(c, ropen, s0, s1) if ropen else (s0, {})
        start = start or s0
        # P8 booking policies + exam-period mode, on every date: a rule refuses the time whoever holds the room now
        # (#277: a taken room under quiet hours never becomes free for this person), or makes it request-only
        ruled: dict[date, Violation] = {}
        asks: Violation | None = None
        if not c.static and mode in ("book", "request"):
            t0_, t1_ = n.PERIODS[start - 1].start, n.PERIODS[start + dur - 2].end
            for d_, h_ in per.items():
                found = await may.rules(r, d_, t0_, t1_)
                no = next((v for v in found if v.effect == "refuse"), None)
                if no is not None:
                    ruled[d_] = no
                elif found and h_ is None:
                    asks = asks or found[0]
            if asks is not None:
                mode = "request"
        policy_hit = next(iter(ruled.values()), asks)
        busy_n = sum(1 for d_, h in per.items() if h is not None and d_ not in ruled)
        free_n = len(per) - busy_n - len(ruled)
        mine_n = sum(1 for h in per.values() if own_hold(h))
        if c.static:
            status = c.static
        elif mine_n and mine_n == sum(1 for h in per.values() if h is not None):
            # T-R1-14 (R1-A-06): the caller's own open request holds the slot: "Talebiniz bekliyor", not "just taken"
            status = "mine_pending"
        elif not ropen:
            status = "closed"
        elif len(ruled) == len(per):
            status = "policy"
        elif busy_n == 0 and not ruled:
            status = "requestable" if mode == "request" else "free"
        elif free_n == 0:
            status = "busy"
        else:
            status = "partial"
        if status == "requestable" and not q.include_requestable:
            continue
        reasons: list[dict[str, str]] = []
        waste = None
        score = 0.0
        if c.cap > 0 and q.headcount > 0 and c.cap >= q.headcount:
            waste = (c.cap - q.headcount) / c.cap
            score += waste
            reasons.append(
                _reason(
                    f"Kapasite {c.cap}: {q.headcount} kişi için %{round(waste * 100)} boş koltuk",
                    f"Capacity {c.cap}: {round(waste * 100)}% empty seats for {q.headcount}",
                )
            )
        surplus = sorted(str(t) for t in (r.tags or []) if str(t) not in tags)
        if surplus:
            score += SURPLUS_PENALTY * len(surplus)
            named = [feat.tag_text(t, needs) for t in surplus]
            reasons.append(
                _reason(
                    f"Özel derslik ({', '.join(tr for tr, _ in named)}): istenmedi, sona alındı",
                    f"Special room ({', '.join(en for _, en in named)}): not asked for, ranked lower",
                )
            )
        if preferred and c.building == preferred:
            score -= BUILDING_BONUS
            reasons.append(_reason(f"Tercih edilen bina ({preferred})", f"Preferred building ({preferred})"))
        if status == "too_small":
            reasons.insert(
                0, _reason(f"{c.cap} kişilik; {q.headcount} kişi sığmaz", f"Seats {c.cap}; {q.headcount} do not fit")
            )
        elif status == "capacity_unknown":
            reasons.insert(0, _reason("Kapasite bilinmiyor", "Capacity unknown"))
        elif status == "feature_missing":
            reasons.insert(
                0,
                _reason(
                    "Eksik: " + ", ".join(tr for tr, _ in c.missing), "Missing: " + ", ".join(en for _, en in c.missing)
                ),
            )
        elif status == "policy" and policy_hit is not None:
            reasons.insert(0, _reason(policy_hit.message_tr, policy_hit.message_en))
        elif status == "requestable" and policy_hit is not None:
            reasons.insert(0, _reason(policy_hit.message_tr, policy_hit.message_en))
        elif status == "requestable":
            reasons.insert(0, _reason("Onay gerekli: talep oluşturulur", "Needs approval: a request is created"))
        elif status == "partial":
            reasons.insert(0, _reason(f"{free_n}/{len(per)} tarih boş", f"free on {free_n} of {len(per)} dates"))
        elif status == "closed":
            d_closed = next((d for d in dates if why_closed[d] is not None or d not in ropen), dates[0])
            shut = why_closed[d_closed]
            lab = shut.label if shut is not None else calendar_label(d_closed, "closed_day")
            reasons.insert(0, _reason(lab["tr"], lab["en"]))
        elif status == "mine_pending":
            reasons.insert(
                0,
                _reason(
                    "Talebiniz bekliyor: onaylayıcılar karar verene kadar bu saat sizin talebinizde",
                    "Your request is waiting: the slot is yours until the approvers decide",
                ),
            )
        busy_with: dict[str, str] | None = None
        first_held = next((h for d_, h in per.items() if h is not None and d_ not in ruled), None)
        if status in ("busy", "partial") and first_held is not None:
            busy_with = await _busy_label(session, access, first_held, r)
            if status == "busy":
                reasons.insert(0, _reason(f"Dolu: {busy_with['tr']}", f"Busy: {busy_with['en']}"))
        item: dict[str, Any] = {
            "room_id": r.id,
            "code": r.code,
            "name": r.display_name,
            "building": c.building,
            "capacity": r.capacity or 0,
            "exam_capacity": r.exam_capacity or 0,
            "tags": list(r.tags or []),
            "features": [f.name for f in fields if feat.truthy(f, vals[r.id].get(f.id)) and (f.public is not False)],
            "status": status,
            "action": mode if status in ("free", "requestable", "partial") else "none",
            "start_period": start,
            "end_period": start + dur - 1,
            "reason": reasons[0] if reasons else _reason("Uygun", "Fits"),
            "reasons": reasons,
            "busy_with": busy_with["tr"] if busy_with else None,
            "busy_label": busy_with,
            "fit": {"waste_pct": round(waste * 100) if waste is not None else None, "score": round(score, 4)},
            "free_dates": free_n,
            "open_dates": len(per),
            "policy": policy_hit.as_dict() if policy_hit is not None and status in ("policy", "requestable") else None,
            "pos": r.pos or 0,
        }
        if len(dates) > 1:
            item["per_date"] = [
                {"date": d.isoformat(), "status": "closed", "reason": _reason_of(why_closed[d])}
                if d not in per
                else {"date": d.isoformat(), "status": "closed", "reason": ruled[d].rule}
                if d in ruled
                else {"date": d.isoformat(), "status": "free" if per[d] is None else "busy"}
                for d in dates
            ]
        if status in ("free", "requestable"):
            free_count += 1
        # #277: somebody else holds it, and the person could take it if that ended: only then is waiting of any use
        waitable = waitable or (status == "busy" and mode != "none")
        if status == "policy" and policy_hit is not None:
            refused.append(policy_hit)
        results.append(item)

    rank = {
        "free": 0,
        "requestable": 0,
        "mine_pending": 1,
        "partial": 1,
        "busy": 2,
        "too_small": 3,
        "feature_missing": 4,
        "policy": 4,
        "capacity_unknown": 5,
        "closed": 6,
    }
    results.sort(key=lambda x: (rank[x["status"]], x["fit"]["score"], x["pos"], tr_sort_key(x["name"]), x["room_id"]))
    # FLT R2 #37 (reopened R4): the largest rooms that are too small for the head count, whatever ``include_busy``
    # says. The screen offers them ("En büyük derslikler") when nothing fits, so with the default ``include_busy:
    # false`` and no free room the three largest stay in ``results`` as well.
    largest = [
        _largest_view(x)
        for x in sorted(
            (x for x in results if x["status"] == "too_small" and x["capacity"] > 0),
            key=lambda x: (-x["capacity"], x["pos"], tr_sort_key(x["name"])),
        )[:LARGEST_N]
    ]
    # FL-R14 (academician, friction): an exam search says how many rooms it left out for their exam seats, and why
    unfit = Counter(x["status"] for x in results)
    left_out = {"too_small": unfit["too_small"], "no_exam_capacity": unfit["capacity_unknown"]} if exam else None
    blocked = _blocked(refused) if open_dates and free_count == 0 else None
    if not q.include_busy:
        kept = [x for x in results if x["status"] in ("free", "requestable", "partial", "mine_pending")]
        if free_count == 0 and q.headcount > 0:
            by_room = {x["room_id"]: x for x in results}
            kept += [by_room[x["room_id"]] for x in largest]  # capacity descending, as the hint lists them
        results = kept

    alternatives: list[dict[str, Any]] = []
    if free_count < 3 and open_dates:
        alternatives = await _alternatives(may, q, cands, open_dates, s0, s1, dur, holders, rooms, room_days=room_days)
    for x in results:
        x.pop("pos", None)
    # W3E-15: the caller's usual rooms that are free for this very search (so visible, big enough, with the features
    # asked for, and bookable or requestable); they stay in the list even when many rooms fit better
    usual: list[int] = []
    if q.usual:
        ready = {x["room_id"] for x in results if x["status"] in ("free", "requestable") and x["action"] != "none"}
        usual = [rid for rid in await usual_rooms(session, access, today_) if rid in ready][:USUAL_ROOMS]
    cut = max(1, q.limit)
    results = results[:cut] + [x for x in results[cut:] if x["room_id"] in usual]
    by_id = {c.room.id: c.room for c in cands}
    for x in results:
        free_on = [d for d in open_dates if not x.get("per_date")] or [
            date.fromisoformat(p["date"]) for p in x.get("per_date") or [] if p["status"] == "free"
        ]  # BUG-01: a single closed date has no per_date (was a KeyError, a 500 on "Dolu olanları da göster")
        d_ = (free_on or open_dates or dates)[0]
        x["period_ids"] = await _period_ids(may, by_id[x["room_id"]], d_, x["start_period"], x["end_period"])
        x["period_id"] = x["period_ids"][0] if x["period_ids"] else None
    for a in alternatives:
        a["period_ids"] = await _period_ids(
            may, by_id[a["room_id"]], date.fromisoformat(a["dates"][0]), a["start_period"], a["end_period"]
        )
        a["period_id"] = a["period_ids"][0] if a["period_ids"] else None
    if ledger:
        from app.services import demand

        await demand.record_search(info.term.id, open_dates or dates, s0, s1 + dur - 1, q, free_count, sorted(tags))
    return {
        "query_echo": _echo(q),
        "term_id": info.term.id,
        "slots": [{"date": d.isoformat(), "start_period": s0, "end_period": s1 + dur - 1} for d in open_dates],
        "duration_periods": dur,
        "time": {"start": f"{n.PERIODS[s0 - 1].start:%H:%M}", "end": f"{n.PERIODS[s1 + dur - 2].end:%H:%M}"},
        "closed_dates": closed,
        #: #276: every searched date is closed: the next day one can book on
        "next_open": (await _next_open(may, dates, rooms_all)) if not open_dates else None,
        #: #277: the booking rule behind an answer without a free room ({tr, en, rule, rooms}), else null
        "blocked": blocked,
        #: a full slot can be waited for: a room is taken that the person could book or request once it is free
        "waitable": waitable,
        "preferred_building": preferred,
        "summary": {
            "rooms": len(results),
            "free": free_count,
            "dates": len(dates),
            "open_dates": len(open_dates),
            **headline(free_count, len(open_dates), len(dates)),
            #: rooms left out because another faculty owns them (room_faculty)
            "faculty_hidden": len(faculty_hidden),
            #: exam search: rooms with too few exam seats / with no exam capacity on record (null for teaching)
            "left_out": left_out,
        },
        "results": results,
        "alternatives": alternatives,
        #: FLT #37: the largest rooms that are too small for the head count (capacity descending), for the hint
        "largest": largest,
        #: W3E-15: up to three of the caller's usual rooms that are free now, most used first (only when asked for)
        "usual": usual,
        "timing_ms": round((_time.perf_counter() - t0) * 1000, 1),
    }


def headline(free: int, open_dates: int, dates: int) -> dict[str, str]:
    """The result's first line; the dates only where they say something: several of them, or the one is closed."""
    tell = dates > 1 or not open_dates
    return {
        "text_tr": f"{free} boş derslik" + (f" · {open_dates}/{dates} tarih açık" if tell else ""),
        "text_en": f"{free} free room{'' if free == 1 else 's'}"
        + (f" · {open_dates}/{dates} dates open" if tell else ""),
    }


def _reason_of(c: Closed | None) -> str:
    return c.reason if c is not None else "closed_day"


def _blocked(refused: list[Violation]) -> dict[str, Any] | None:
    """The rule that refuses the most rooms of the answer, with how many."""
    if not refused:
        return None
    (words, rooms), *_rest = Counter((v.rule, *rule_words(v)) for v in refused).most_common(1)
    return {"rule": words[0], "tr": words[1], "en": words[2], "rooms": rooms}


async def _next_open(may: Bookable, dates: list[date], rooms: list[Room]) -> str | None:
    d = await may.next_open(dates[-1], rooms)
    return d.isoformat() if d is not None else None


async def _alternatives(
    may: Bookable,
    q: FindQuery,
    cands: list[_Cand],
    dates: list[date],
    s0: int,
    s1: int,
    dur: int,
    holders: Any,
    rooms: list[Room],
    *,
    room_days: dict[int, set[int] | None] | None = None,
) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []

    def offers(c: _Cand, d: date) -> bool:
        ds = (room_days or {}).get(c.room.id)
        return ds is None or d.isoweekday() in ds

    def all_free(c: _Cand, ds: list[date], s: int) -> bool:
        return all(_free_on(holders(c.room.id, d), s, s + dur - 1) is None for d in ds)

    async def takes(c: _Cand, ds: list[date], s: int) -> bool:
        """Free on every date, and no booking rule refuses it: an alternative the person cannot take is none."""
        t0, t1 = n.PERIODS[s - 1].start, n.PERIODS[s + dur - 2].end
        if not may.open_to_me(c.room) or not all_free(c, ds, s):
            return False
        for d in ds:
            if await may.refused(c.room, d, t0, t1) is not None:
                return False
        return True

    # rooms that fit but are taken (or refused by a rule) at the asked time (free ones are results already)
    fits = [c for c in cands if c.static is None and not await takes(c, dates, s0)]

    # same rooms, earlier / later
    for shift in [1, -1, 2, -2][: max(0, min(q.flex_periods, 2)) * 2]:
        s = s0 + shift
        if s < 1 or s + dur - 1 > n.PERIODS_PER_DAY:
            continue
        for c in fits:
            if await takes(c, dates, s):
                p0, p1 = n.PERIODS[s - 1], n.PERIODS[s + dur - 2]
                out.append(
                    {
                        "kind": "time",
                        "room_id": c.room.id,
                        "code": c.room.code,
                        "name": c.room.display_name,
                        "dates": [d.isoformat() for d in dates],
                        "start_period": s,
                        "end_period": s + dur - 1,
                        "reason": _reason(
                            f"{c.room.display_name} {p0.start:%H:%M}-{p1.end:%H:%M} boş ({shift_words(shift, 'tr')})",
                            f"{c.room.display_name} free {p0.start:%H:%M}-{p1.end:%H:%M} ({shift_words(shift, 'en')})",
                        ),
                    }
                )
    # other weekdays of the same week (single date searches)
    if q.other_days and len(dates) == 1:
        d = dates[0]
        monday = d - timedelta(days=d.isoweekday() - 1)
        others = [monday + timedelta(days=i) for i in range(5) if monday + timedelta(days=i) != d]
        for od in others:
            if await may.day(od, rooms) is not None:
                continue
            for c in fits:
                if offers(c, od) and await takes(c, [od], s0):
                    out.append(
                        {
                            "kind": "day",
                            "room_id": c.room.id,
                            "code": c.room.code,
                            "name": c.room.display_name,
                            "dates": [od.isoformat()],
                            "start_period": s0,
                            "end_period": s0 + dur - 1,
                            "reason": _reason(
                                f"{c.room.display_name} {DAY_TR[od.isoweekday()]} {od:%d.%m} aynı saatte boş",
                                f"{c.room.display_name} free on {DAY_EN[od.isoweekday()]} {od:%d/%m} at the same time",
                            ),
                        }
                    )
    # near misses: a little too small, then (T-R1-14, R1-A-07) the rooms lacking the one asked feature; the screen
    # folds the latter away ("Özelliği eksik derslikler (n)"); the English reason of those says "missing: <feature>"
    for c in sorted(cands, key=lambda c: c.static != "too_small"):
        near = (c.static == "too_small" and c.short_pct <= 0.10) or (
            c.static == "feature_missing" and len(c.missing) == 1
        )
        if near and await takes(c, dates, s0):
            why_tr = (
                f"{c.cap} kişilik (%{round(c.short_pct * 100)} eksik)"
                if c.static == "too_small"
                else f"eksik özellik: {c.missing[0][0]}"
            )
            why_en = (
                f"{c.cap} seats ({round(c.short_pct * 100)}% short)"
                if c.static == "too_small"
                else f"missing: {c.missing[0][1]}"
            )
            out.append(
                {
                    "kind": "near_miss",
                    "room_id": c.room.id,
                    "code": c.room.code,
                    "name": c.room.display_name,
                    "dates": [d.isoformat() for d in dates],
                    "start_period": s0,
                    "end_period": s0 + dur - 1,
                    "reason": _reason(f"{c.room.display_name} boş; {why_tr}", f"{c.room.display_name} free; {why_en}"),
                }
            )
    seen: set[tuple[Any, ...]] = set()
    unique = []
    for a in out:
        key = (a["kind"], a["room_id"], tuple(a["dates"]), a["start_period"])
        if key not in seen:
            seen.add(key)
            unique.append(a)
    return unique[:20]


def shift_words(shift: int, lang: str) -> str:
    """``+1`` -> "1 ders saati geç başlar" / "starts 1 period later" (R1-A-07: "(-1 ders saati)" said nothing)."""
    k = abs(shift)
    if lang == "tr":
        return f"{k} ders saati {'geç' if shift > 0 else 'erken'} başlar"
    return f"starts {k} period{'s' if k != 1 else ''} {'later' if shift > 0 else 'earlier'}"


def _echo(q: FindQuery) -> dict[str, Any]:
    from app.services.audit import jsonable

    out = {k: jsonable(v) for k, v in q.__dict__.items() if v not in (None, [], "")}
    out["features"] = [jsonable(f.__dict__) for f in q.features]
    return out


async def alternatives_for(
    session: AsyncSession, access: Access, room: Room, d: date, start: int, end: int, headcount: int | None = None
) -> list[dict[str, Any]]:
    """Top free rooms for a slot that could not be booked (undo, approvals): same date and periods, at least the
    original room's capacity (or ``headcount``), the original room's solver tags."""
    q = FindQuery(
        dates=[d],
        start=start,
        end=end,
        headcount=headcount if headcount is not None else (room.capacity or 0),
        tags=[str(t) for t in (room.tags or [])],
        include_busy=False,
        limit=5,
    )
    try:
        res = await find_rooms(session, access, q)
    except FindError:
        return []
    return [
        {k: x[k] for k in ("room_id", "code", "name", "capacity", "start_period", "end_period", "status", "reason")}
        for x in res["results"]
        if x["room_id"] != room.id and x["status"] in ("free", "requestable")
    ][:3]
