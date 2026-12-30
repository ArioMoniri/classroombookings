"""One answer to "can this person book this room on this day at this time, and if not, why" (#276, #277).

The booking grid, the date list, "find me a room", quick reservation and the helper used to decide on their own: the
grid knew the booking rules slot by slot, find-room and the date list only the term calendar, and the screens guessed
the rest. A day closed by a blackout was therefore drawn as an open day everywhere. They now all ask :class:`Bookable`:

* :meth:`Bookable.calendar`: the date itself: outside the term, a holiday, no timetable week;
* :meth:`Bookable.day`: the whole day for this person in these rooms: the calendar, a weekday without periods, or a rule
  that refuses every period of every room (a blackout, an exam week, the notice or the advance limit, quiet hours from
  morning to night). A rule that leaves one period of one room open does not close the day;
* :meth:`Bookable.slot`: one room at one time, with the word the grid shows and the broken rule;
* :meth:`Bookable.next_open`: the next day one can book on, past holidays **and** blackouts.

It answers what the calendar, the permissions and the rules say; whether somebody else holds the room is occupancy and
stays with ``bookings.booking_occupancy`` / ``timetable_occupancy``. The booking itself is still checked by
``bookings.create_single`` (``_open_date``, ``check_window``, ``booking_policies.enforce``), which reads the same
calendar and the same :class:`app.services.booking_policies.PolicyIndex`.

What is loaded once is kept, so asking for a hundred rooms costs the queries of one."""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from datetime import date, time, timedelta
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import BookingPeriod, BookingSchedule
from app.models.catalog import Room
from app.services.booking_policies import DAY_EN, DAY_TR, PolicyIndex, Violation, exam_exempt, exempt
from app.services.bookings_calendar import DateInfo, TermInfo, applied_schedule, date_infos
from app.services.bookings_perms import Access
from app.services.closed_days import is_generic

#: which rule names a closed day when several refuse it: the one about the day before the one about the hours
RULE_FIRST = ("blackout", "exam_period", "min_notice", "max_advance", "quiet_hours")


@dataclass(frozen=True)
class Closed:
    """Why a day cannot be booked. ``tr`` / ``en`` is a short label ("Tatil: 23 Nisan", "Kapalı: Bakım")."""

    reason: str  # holiday | date_range | no_week | closed_day | one of ``booking_policies.RULES``
    tr: str
    en: str
    name: str | None = None  # the holiday or the blackout
    rule: Violation | None = None

    @property
    def label(self) -> dict[str, str]:
        return {"tr": self.tr, "en": self.en}

    def as_dict(self) -> dict[str, Any]:
        return {"reason": self.reason, "tr": self.tr, "en": self.en, "name": self.name}


def calendar_label(d: date, reason: str | None, holiday: str | None = None) -> dict[str, str]:
    """Why a date is closed as far as the calendar goes, in Turkish and English ("Pazar rezervasyona kapalı")."""
    if reason == "holiday":
        tail = "" if is_generic(holiday) else f": {holiday}"
        return {"tr": f"Tatil{tail}", "en": f"Holiday{tail}"}
    if reason == "date_range":
        return {"tr": "Dönem dışında", "en": "Outside the term"}
    if reason == "no_week":
        return {"tr": "Ders haftası yok", "en": "No timetable week"}
    wd = d.isoweekday()
    return {"tr": f"{DAY_TR[wd]} rezervasyona kapalı", "en": f"{DAY_EN[wd]} is closed for bookings"}


def _by_calendar(d: date, reason: str, holiday: str | None = None) -> Closed:
    lab = calendar_label(d, reason, holiday)
    return Closed(reason, lab["tr"], lab["en"], holiday)


def _by_rule(v: Violation) -> Closed:
    if v.rule == "blackout":
        name = str((v.data.get("blackout") or {}).get("label") or "") or None
        if name:
            return Closed(v.rule, f"Kapalı: {name}", f"Closed: {name}", name, v)
        return Closed(v.rule, "Rezervasyona kapalı", "Closed for bookings", None, v)
    return Closed(v.rule, *rule_words(v), None, v)


def rule_words(v: Violation) -> tuple[str, str]:
    """The rule for a whole day or a list of rooms: an exam rule names one room, which is not the reason for all."""
    if v.rule != "exam_period":
        return v.message_tr, v.message_en
    week = v.data.get("exam_week")
    if week:
        return f"Sınav dönemi ({week}): rezervasyona kapalı", f"Exam period ({week}): closed for bookings"
    return "Sınav saatlerinde rezervasyona kapalı", "Closed for bookings during exams"


def _all_day(v: Violation) -> bool:
    """The rule refuses every hour of the day, not only the asked one."""
    return v.rule != "quiet_hours" and "exam_slot" not in v.data


@dataclass
class Verdict:
    """One room at one time for this person, nobody else's booking considered."""

    reason: str | None = None  # None = bookable; else the grid's word: limit, permissions, past, range_min, policy …
    single: bool = False
    recur: bool = False
    #: the broken rule: ``refuse`` (reason ``policy``) or ``request`` (bookable, but it goes to the approvers)
    rule: Violation | None = None


@dataclass
class Bookable:
    session: AsyncSession
    access: Access
    info: TermInfo
    policies: PolicyIndex
    today: date
    #: rooms another faculty owns (``room_faculty``): never bookable for this person
    faculty_blocked: set[int] = field(default_factory=set)
    #: how many more bookings the person may have; None = no limit (or not asked)
    left: int | None = None
    range_min: int | None = None
    range_max: int | None = None
    _infos: dict[date, DateInfo] = field(default_factory=dict)
    _schedules: dict[int, BookingSchedule | None] = field(default_factory=dict)
    _rules: bool | None = None

    @classmethod
    async def load(
        cls, session: AsyncSession, access: Access, info: TermInfo, today: date, rooms: Sequence[Room] = ()
    ) -> Bookable:
        from app.services import room_faculty

        blocked = await room_faculty.restricted_room_ids(session, access, list(rooms)) if rooms else set()
        return cls(session, access, info, await PolicyIndex.load(session), today, blocked)

    # ---------------------------------------------------------------------------------------- the calendar

    async def dates(self, days: Iterable[date]) -> dict[date, DateInfo]:
        """The calendar of ``days`` (the whole term is read once, with the first question)."""
        wanted = list(days)
        if missing := [d for d in wanted if d not in self._infos]:
            span = (self.info.end - self.info.start).days
            term = [self.info.start + timedelta(days=i) for i in range(span + 1)] if not self._infos else []
            self._infos |= await date_infos(self.session, self.info, sorted({*missing, *term}))
        return {d: self._infos[d] for d in wanted}

    async def calendar(self, d: date) -> Closed | None:
        di = (await self.dates([d]))[d]
        return None if di.open else _by_calendar(d, di.reason or "date_range", di.holiday)

    # ---------------------------------------------------------------------------------------- the periods

    async def schedule(self, room: Room) -> BookingSchedule | None:
        key = room.room_group_id or 0
        if key not in self._schedules:
            self._schedules[key] = await applied_schedule(self.session, self.info, room)
        return self._schedules[key]

    async def periods(self, room: Room, d: date) -> list[BookingPeriod]:
        """The bookable periods the room's schedule offers on ``d``, in grid order."""
        sch = await self.schedule(room)
        out = [p for p in (sch.periods if sch else []) if p.bookable and d.isoweekday() in (p.days or [])]
        return sorted(out, key=lambda p: (p.start_period, p.end_period, p.id))

    async def weekdays(self, room: Room) -> set[int] | None:
        """BUG-01: the ISO weekdays the room's schedule offers a bookable period on; ``None`` when it has no schedule or
        no bookable period (nothing to tell, the booking check refuses it anyway)."""
        sch = await self.schedule(room)
        return {int(x) for p in (sch.periods if sch else []) if p.bookable for x in (p.days or [])} or None

    # ---------------------------------------------------------------------------------------- the rules

    def allowed(self, room: Room) -> tuple[bool, bool]:
        """(single, recurring): what the person may book in ``room`` at all."""
        ok = room.id not in self.faculty_blocked
        return ok and self.access.can("book_single.create", room), ok and self.access.can("book_recur.create", room)

    def open_to_me(self, room: Room) -> bool:
        return room.id not in self.faculty_blocked and any(
            self.access.can(p, room) for p in ("book_single.create", "book_single.request", "book_recur.create")
        )

    async def any_rules(self) -> bool:
        """Whether any rule could refuse something, so that a term without rules costs one query, not one per day."""
        if self._rules is None and exempt(self.access) and exam_exempt(self.access):
            self._rules = False
        if self._rules is None:
            from app.services import seasons

            idx = self.policies
            if idx._profiles is None:
                idx._profiles = await seasons.active_profiles(self.session)
            overlays = any(p.booking_overlays for p in idx._profiles)
            self._rules = bool(idx.policies) or idx.exam["mode"] != "off" or overlays
        return self._rules

    async def rules(self, room: Room, d: date, t_start: time, t_end: time) -> list[Violation]:
        return await self.policies.static_violations(
            self.session, self.access, room, self.info.term.id, d, t_start, t_end, self.today
        )

    async def refused(self, room: Room, d: date, t_start: time, t_end: time) -> Violation | None:
        """The rule that refuses the time (a rule that only asks for an approval does not)."""
        return next((v for v in await self.rules(room, d, t_start, t_end) if v.effect == "refuse"), None)

    def _signature(self, room: Room) -> tuple[Any, ...]:
        """Rooms with the same signature get the same answer from the rules; an exam room may differ from the next."""
        varies = self.policies.exam["mode"] != "off" or any(p.booking_overlays for p in self.policies._profiles or [])
        covering = tuple(p.id for p in self.policies.for_access(self.access, room, self.info.term.id))
        return (covering, room.id if varies else None)

    async def _ruled(self, d: date, rooms: Iterable[Room]) -> Closed | None:
        if not await self.any_rules():
            return None
        hits: list[Violation] = []
        seen: set[tuple[Any, ...]] = set()
        for room in rooms:
            if not self.open_to_me(room):
                continue
            key = (*self._signature(room), room.room_group_id)  # the group decides the schedule, so the hours
            if key in seen:
                continue
            seen.add(key)
            for p in await self.periods(room, d):
                found = [v for v in await self.rules(room, d, p.time_start, p.time_end) if v.effect == "refuse"]
                if not found:
                    return None  # one bookable time: the day is open
                hits += found
                if any(_all_day(v) for v in found):
                    break  # the other hours of this room get the same answer
        if not hits:
            return None
        rank = {r: i for i, r in enumerate(RULE_FIRST)}
        return _by_rule(min(hits, key=lambda v: rank.get(v.rule, len(rank))))

    # ---------------------------------------------------------------------------------------- the answers

    async def day(self, d: date, rooms: Sequence[Room], taught: set[int] | None = None) -> Closed | None:
        """Why nothing in ``rooms`` can be booked on ``d``; ``None`` when the day is open. ``taught``: the weekdays with
        a bookable period, where the caller knows them already (else read from the schedules of ``rooms``)."""
        if closed := await self.calendar(d):
            return closed
        offered: set[int] = set(taught or ())
        for r in rooms if taught is None else ():
            offered |= await self.weekdays(r) or set()
        if offered and d.isoweekday() not in offered:
            return _by_calendar(d, "closed_day")
        # a day that is over is not "closed" by a notice rule: its bookings are what one looks at it for
        return await self._ruled(d, rooms) if d >= self.today else None

    async def next_open(self, after: date, rooms: Sequence[Room]) -> date | None:
        """The first day after ``after`` (and not before today) one can book on in ``rooms``."""
        d = max(after + timedelta(days=1), self.today, self.info.start)
        while d <= self.info.end:
            if await self.day(d, rooms) is None:
                return d
            d += timedelta(days=1)
        return None

    async def slot(self, room: Room, d: date, t_start: time, t_end: time, *, started: bool, may_past: bool) -> Verdict:
        """One room at one time (an open date, a period of the room's schedule, nobody in it)."""
        # owner report item 2: another faculty's room (Tıp) is not bookable for this user
        single, recur = self.allowed(room)
        out = Verdict(None, single, recur)
        only_single = single and not recur
        if self.left is not None and self.left < 1:
            out.reason = "limit"
        elif not single and not recur:
            out.reason = "permissions"
        elif started and not may_past and d < self.today:
            out.reason = "past"  # PER-F10: a past day reads "Geçmiş", not "Çok yakın"
        elif only_single and d < self.today + timedelta(days=self.range_min or 0):
            out.reason = "range_min"
        elif only_single and d > self.last_day:
            out.reason = "range_max"
        elif started and not may_past:
            out.reason = "past"  # U-04: the period already started
        else:
            # P8: a rule refuses the time or makes it request-only
            found = await self.rules(room, d, t_start, t_end)
            refused = next((v for v in found if v.effect == "refuse"), None)
            out.rule = refused or (found[0] if found else None)
            if refused is not None:
                out.reason = "policy"
        return out

    @property
    def last_day(self) -> date:
        return self.today + timedelta(days=self.range_max) if self.range_max is not None else self.info.end

    async def rule_notes(
        self,
        slots: Sequence[dict[str, Any]],
        refusals: dict[tuple[str, int, int], Violation],
        rooms: Sequence[Room],
        periods: Sequence[BookingPeriod],
        every_room: Sequence[Room] = (),
    ) -> list[dict[str, Any]]:
        """The rules that refuse times of a grid, once each, with the periods and rooms they close: what a list of the
        bookable times has to say about the others (#277). ``everywhere``: no room can be booked at these times and a
        taken one would not be either once it is free, so there is nothing to wait for. ``refusals``: the broken rule
        by (date, period, room); ``every_room``: the rooms the person sees, also those outside the grid."""
        notes: dict[tuple[str, str], dict[str, Any]] = {}
        for s in slots:
            if s["reason"] != "policy":
                continue
            v = refusals[(s["date"], s["period_id"], s["room_id"])]
            tr, en = rule_words(v)
            note = notes.setdefault(
                (s["date"], tr),
                {
                    "date": s["date"],
                    "rule": v.rule,
                    "tr": tr,
                    "en": en,
                    "hours": {k: v.data["window"][k] for k in ("start", "end")} if "window" in v.data else None,
                    "period_ids": [],
                    "room_ids": [],
                    "everywhere": True,
                },
            )
            if s["period_id"] not in note["period_ids"]:
                note["period_ids"].append(s["period_id"])
            if s["room_id"] not in note["room_ids"]:
                note["room_ids"].append(s["room_id"])
        if not notes:
            return []
        shut = {(n["date"], pid) for n in notes.values() for pid in n["period_ids"]}
        room_of, period_of = {r.id: r for r in rooms}, {p.id: p for p in periods}
        elsewhere: set[tuple[str, int]] = set()
        for s in slots:
            at = (s["date"], s["period_id"])
            if at not in shut or at in elsewhere:
                continue
            if s["status"] == "available":
                elsewhere.add(at)
            elif s["status"] in ("booked", "timetable") and self.open_to_me(room_of[s["room_id"]]):
                p = period_of[s["period_id"]]
                day = date.fromisoformat(s["date"])
                if await self.refused(room_of[s["room_id"]], day, p.time_start, p.time_end) is None:
                    elsewhere.add(at)
        # the rooms of the other blocks (the grid shows one): a rule for this block alone leaves theirs open
        shown = set(room_of)
        for d_iso, pid in shut - elsewhere:
            p, seen = period_of[pid], set()
            for room in every_room:
                key = self._signature(room)
                if room.id in shown or key in seen or not self.open_to_me(room):
                    continue
                seen.add(key)
                if await self.refused(room, date.fromisoformat(d_iso), p.time_start, p.time_end) is None:
                    elsewhere.add((d_iso, pid))
                    break
        for note in notes.values():
            note["everywhere"] = not any((note["date"], pid) in elsewhere for pid in note["period_ids"])
        return list(notes.values())
