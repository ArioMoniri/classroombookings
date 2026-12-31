"""Booking calendar: term (session) ranges, holidays, date -> timetable week, recurring dates, schedules and
periods on the shared 18-period grid (CRBS ``Dates_model``, ``Sessions_model``, ``Schedules_model``)."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, time, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.importers import normalize as n
from app.models import (
    BookingPeriod,
    BookingSchedule,
    Term,
    TermBookingSettings,
    TermDate,
    TermSchedule,
    TimetableWeek,
    Week,
)
from app.models.catalog import Room
from app.services.calendar import term_monday, week_index_for_date
from app.services.terms import by_dates

#: an English sentence writes a day as the English screens do (R20 NAI-002); a Turkish one with dots
EN_DAY = "%d/%m/%Y"


class CalendarError(ValueError):
    """A booking request does not fit the calendar (409 with this message). ``message_tr`` / ``message_en`` (E2EB-F07)
    are what a person reads; the plain message stays English for logs and older clients."""

    def __init__(self, message: str, *, message_tr: str | None = None, message_en: str | None = None) -> None:
        super().__init__(message)
        self.message_tr, self.message_en = message_tr, message_en

    @property
    def texts(self) -> dict[str, str]:
        """``{message_tr, message_en}`` when the refusal has its own words, else empty."""
        if not self.message_tr:
            return {}
        return {"message_tr": self.message_tr, "message_en": self.message_en or str(self)}


def _term_label(term: Term) -> str:
    return term.name or term.code


# --------------------------------------------------------------------------------------------------
# Periods on the grid
# --------------------------------------------------------------------------------------------------


def parse_clock(value: str) -> time:
    """``09:20``, ``09.20`` (dotted), ``9:20`` or ``9`` -> time; NBSP and Turkish punctuation tolerated."""
    t = n.parse_time(value)
    if t is None:
        raise ValueError(f"cannot read time {value!r}")
    return t


def grid_span(start: time, end: time) -> tuple[int, int]:
    """Map a period's times onto the university grid (P1 08:30 … P18 22:10-22:50)."""
    if end <= start:
        raise ValueError("time_end must be after time_start")
    rng = n.time_range_to_periods(start, end)
    if rng.start_period is None or rng.end_period is None:
        day = f"{n.PERIODS[0].start:%H:%M}-{n.PERIODS[-1].end:%H:%M}"
        raise ValueError(f"{start:%H:%M}-{end:%H:%M} is outside the {day} period grid")
    return rng.start_period, rng.end_period


def fgcol(bgcol: str) -> str:
    """CRBS ``colour_brightness``: black text on light backgrounds, white on dark ones."""
    h = bgcol.lstrip("#")
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    bright = (r * 299 + g * 587 + b * 114) / 1000
    return "#000000" if bright > 160 else "#ffffff"


# --------------------------------------------------------------------------------------------------
# Terms (sessions)
# --------------------------------------------------------------------------------------------------


@dataclass
class TermInfo:
    term: Term
    start: date
    end: date
    weeks: list[Week]
    is_selectable: bool
    default_schedule_id: int | None


async def term_info(session: AsyncSession, term: Term) -> TermInfo | None:
    """Range of a term: its dates, or the span of its calendar weeks when the end date is unknown."""
    weeks = list((await session.execute(select(Week).where(Week.term_id == term.id).order_by(Week.index))).scalars())
    starts = [w.start_date for w in weeks if w.start_date]
    start = term.start_date or (min(starts) if starts else None)
    if start is None:
        monday = term_monday(term, weeks)
        start = monday
    end = term.end_date
    if end is None and starts:
        end = max(starts) + timedelta(days=6)
    if end is None and start is not None and term.week_count:
        end = start + timedelta(weeks=term.week_count, days=-1)
    if start is None or end is None:
        return None
    settings = await session.get(TermBookingSettings, term.id)
    return TermInfo(
        term=term,
        start=start,
        end=end,
        weeks=weeks,
        # no settings row yet: the active (current) term is selectable, others are not
        is_selectable=settings.is_selectable if settings is not None else bool(term.is_active),
        default_schedule_id=settings.default_schedule_id if settings is not None else None,
    )


async def terms_for_date(session: AsyncSession, d: date) -> list[TermInfo]:
    out = []
    for term in (await session.execute(select(Term).order_by(Term.id))).scalars():
        info = await term_info(session, term)
        if info is not None and info.start <= d <= info.end:
            out.append(info)
    return out


async def open_terms(session: AsyncSession) -> list[TermInfo]:
    """The terms open for bookings (``is_selectable``), in date order."""
    out = []
    for term in (await session.execute(select(Term).order_by(Term.id))).scalars():
        info = await term_info(session, term)
        if info is not None and info.is_selectable:
            out.append(info)
    out.sort(key=lambda i: (i.start, i.term.id))
    return out


async def no_open_term_error(session: AsyncSession, d: date) -> CalendarError:
    """#32: the refusal for a date no open term covers names the date and the open terms, so the reader sees which
    dates they may search: ``01.01.2030 hiçbir açık dönemin içinde değil (açık dönemler: 2026-BAHAR 09.02–29.05.2026,
    2026-GUZ 21.09.2026–08.01.2027)``. Each language writes its dates as the screens do (``EN_DAY``)."""
    terms = await open_terms(session)
    tr_list = ", ".join(f"{i.term.code} {i.start:%d.%m.%Y}–{i.end:%d.%m.%Y}" for i in terms)
    en_list = ", ".join(f"{i.term.code} {i.start:{EN_DAY}}–{i.end:{EN_DAY}}" for i in terms)
    tr_tail = f" (açık dönemler: {tr_list})" if terms else " (rezervasyona açık dönem yok)"
    en_tail = f" (open terms: {en_list})" if terms else " (no term is open for bookings)"
    return CalendarError(
        f"no open term covers {d:{EN_DAY}}",
        message_tr=f"{d:%d.%m.%Y} hiçbir açık dönemin içinde değil{tr_tail}.",
        message_en=f"{d:{EN_DAY}} is not inside any open term{en_tail}.",
    )


async def current_term_ids(session: AsyncSession, today: date) -> set[int]:
    """The current session. CRBS (``Sessions_model::auto_set_current``): the session whose dates contain
    today, computed, never typed in; when sessions overlap here (Bahar and its Final) the latest-starting one,
    like ``app.services.terms.current_term``. ``bookings.manual_current_term`` keeps the old manual flag
    (``terms.is_active``) instead (audit B3 / deliberate difference i)."""
    from app.services.bookings_settings import get_value

    terms = list((await session.execute(select(Term).order_by(Term.id))).scalars())
    if await get_value(session, "bookings", "manual_current_term"):
        return {t.id for t in terms if t.is_active}
    containing: list[TermInfo] = []
    for t in terms:
        info = await term_info(session, t)
        if info is not None and info.start <= today <= info.end:
            containing.append(info)
    if not containing:
        return set()
    best = max(containing, key=lambda i: (i.start, i.term.id))
    return {best.term.id}


async def usable_terms(session: AsyncSession, *, view_all: bool) -> list[TermInfo]:
    """The terms with dates a user may open (every one, or the selectable ones), latest start first."""
    terms = (await session.execute(select(Term).order_by(Term.start_date.desc().nullslast(), Term.id))).scalars()
    infos = [await term_info(session, t) for t in terms]
    return [i for i in infos if i is not None and (view_all or i.is_selectable)]


def default_term(infos: Sequence[TermInfo], current: set[int], today: date) -> TermInfo | None:
    """The term the booking pages open on (#214): the current one (:func:`current_term_ids`), else by the dates like
    every other page (``app.services.terms``): the next to start, else the most recent past one."""
    now = next((i for i in infos if i.term.id in current), None)
    return now or by_dates(infos, lambda i: (i.start, i.end, i.term.id), today)


async def resolve_term(
    session: AsyncSession, d: date, term_id: int | None, *, view_all: bool, clamp: bool = False
) -> TermInfo:
    """The term a date belongs to: the given ``term_id`` (the date must lie inside it unless ``clamp``), else the
    term covering ``d``. ``clamp`` (#10, the date picker): with a ``term_id`` the date is only a hint, so a term
    whose range lies before or after today still answers; without one the date must be covered by a term."""
    if term_id is not None:
        term = await session.get(Term, term_id)
        if term is None:
            raise CalendarError(
                f"term {term_id} not found", message_tr="Dönem bulunamadı.", message_en="The term was not found."
            )
        info = await term_info(session, term)
        if info is None:
            name = _term_label(term)
            raise CalendarError(
                f"term {term.code} has no dates",
                message_tr=f"{name} döneminin tarihleri girilmemiş.",
                message_en=f"The term {name} has no dates yet.",
            )
        if not clamp and not (info.start <= d <= info.end):
            name = _term_label(term)
            raise CalendarError(
                f"{d:{EN_DAY}} is outside term {term.code} ({info.start:{EN_DAY}}-{info.end:{EN_DAY}})",
                message_tr=f"{d:%d.%m.%Y} tarihi {name} döneminin dışında ({info.start:%d.%m.%Y}–{info.end:%d.%m.%Y}).",
                message_en=f"{d:{EN_DAY}} is outside the term {name} ({info.start:{EN_DAY}}–{info.end:{EN_DAY}}).",
            )
    else:
        cands = await terms_for_date(session, d)
        cands.sort(key=lambda t: (not t.term.is_active, not t.is_selectable, t.term.id))
        if not cands:
            raise CalendarError(
                f"no term covers {d:{EN_DAY}}",
                message_tr=f"{d:%d.%m.%Y} hiçbir dönemin içinde değil.",
                message_en=f"No term covers {d:{EN_DAY}}.",
            )
        info = cands[0]
    if not view_all and not info.is_selectable:
        name = _term_label(info.term)
        raise CalendarError(
            f"term {info.term.code} is not open for bookings",
            message_tr=f"{name} dönemi rezervasyona açık değil.",
            message_en=f"The term {name} is not open for bookings.",
        )
    return info


# --------------------------------------------------------------------------------------------------
# Holidays and timetable weeks
# --------------------------------------------------------------------------------------------------


async def holidays_by_date(session: AsyncSession, info: TermInfo) -> dict[date, str]:
    """Dates closed for bookings: ``holidays`` rows, plus whole calendar weeks marked HOLIDAY."""
    from app.services.closed_days import closed_dates

    return await closed_dates(session, info.term, info.weeks)


async def week_map(session: AsyncSession, term_id: int) -> dict[date, int | None]:
    rows = (await session.execute(select(TermDate).where(TermDate.term_id == term_id))).scalars()
    return {r.date: r.timetable_week_id for r in rows}


@dataclass
class DateInfo:
    date: date
    weekday: int
    term_week: int | None  # calendar week index of the term
    timetable_week_id: int | None
    mapped: bool  # the term uses timetable weeks and this date has one
    holiday: str | None
    open: bool  # bookable as far as the calendar is concerned
    reason: str | None


async def date_infos(session: AsyncSession, info: TermInfo, dates: list[date]) -> dict[date, DateInfo]:
    holidays = await holidays_by_date(session, info)
    mapping = await week_map(session, info.term.id)
    uses_weeks = any(v is not None for v in mapping.values())
    out: dict[date, DateInfo] = {}
    for d in dates:
        wk = week_index_for_date(info.term, d, info.weeks)
        tw = mapping.get(d)
        reason = None
        if not (info.start <= d <= info.end):
            reason = "date_range"
        elif d in holidays:
            reason = "holiday"
        elif uses_weeks and tw is None:
            reason = "no_week"
        out[d] = DateInfo(
            date=d,
            weekday=d.isoweekday(),
            term_week=wk,
            timetable_week_id=tw,
            mapped=tw is not None,
            holiday=holidays.get(d),
            open=reason is None,
            reason=reason,
        )
    return out


async def recurring_dates(session: AsyncSession, info: TermInfo, anchor: date) -> list[DateInfo]:
    """CRBS ``get_recurring_dates``: same weekday and same timetable week as ``anchor``, holidays skipped.
    A term without timetable-week mapping recurs every week."""
    all_dates = []
    d = info.start + timedelta(days=(anchor.isoweekday() - info.start.isoweekday()) % 7)
    while d <= info.end:
        all_dates.append(d)
        d += timedelta(days=7)
    infos = await date_infos(session, info, all_dates)
    anchor_info = (await date_infos(session, info, [anchor]))[anchor]
    return [
        x
        for x in infos.values()
        if x.holiday is None and x.reason in (None,) and x.timetable_week_id == anchor_info.timetable_week_id
    ]


async def recurring_gaps(session: AsyncSession, info: TermInfo, anchor: date) -> list[DateInfo]:
    """The dates :func:`recurring_dates` leaves out because nothing can be booked then: a holiday, a day of a closed
    week, a date without a timetable week. The other timetable week of an A/B term is not a gap of the series."""
    first = info.start + timedelta(days=(anchor.isoweekday() - info.start.isoweekday()) % 7)
    days = [first + timedelta(days=7 * i) for i in range(max(0, (info.end - first).days // 7 + 1))]
    infos = await date_infos(session, info, [*days, anchor])
    own = infos[anchor].timetable_week_id
    return [x for d in days if not (x := infos[d]).open and x.timetable_week_id in (None, own)]


async def timetable_week(session: AsyncSession, week_id: int | None) -> TimetableWeek | None:
    return await session.get(TimetableWeek, week_id) if week_id else None


# --------------------------------------------------------------------------------------------------
# Schedules
# --------------------------------------------------------------------------------------------------


async def applied_schedule(session: AsyncSession, info: TermInfo, room: Room) -> BookingSchedule | None:
    """CRBS ``get_applied_schedule``: the term's schedule for the room's group, else the term default."""
    if room.room_group_id is not None:
        ts = await session.get(TermSchedule, (info.term.id, room.room_group_id))
        if ts is not None:
            return await session.get(BookingSchedule, ts.schedule_id)
    if info.default_schedule_id is not None:
        return await session.get(BookingSchedule, info.default_schedule_id)
    return None


async def period_for(session: AsyncSession, info: TermInfo, room: Room, period_id: int, d: date) -> BookingPeriod:
    period = await session.get(BookingPeriod, period_id)
    if period is None:
        raise CalendarError(
            f"period {period_id} not found", message_tr="Ders saati bulunamadı.", message_en="The period was not found."
        )
    schedule = await applied_schedule(session, info, room)
    if schedule is None:
        term = _term_label(info.term)
        raise CalendarError(
            f"no schedule is set for {room.display_name} in term {info.term.code}",
            message_tr=f"{room.display_name} için {term} döneminde ders saatleri tanımlanmamış.",
            message_en=f"No periods are set for {room.display_name} in the term {term}.",
        )
    if period.schedule_id != schedule.id:
        raise CalendarError(
            f"period {period.name} is not in the schedule of {room.display_name} ({schedule.name})",
            message_tr=f"{period.name} ders saati {room.display_name} dersliğinin ders saatlerinde yok.",
            message_en=f"{period.name} is not one of {room.display_name}'s periods.",
        )
    if not period.bookable:
        raise CalendarError(
            f"period {period.name} is not bookable",
            message_tr=f"{period.name} ders saati rezervasyona açık değil.",
            message_en=f"{period.name} is not open for bookings.",
        )
    if d.isoweekday() not in (period.days or []):
        raise CalendarError(
            f"period {period.name} is not available on {n.DAY_LABELS_TR.get(d.isoweekday(), d)}",
            message_tr=f"{period.name} ders saati {n.DAY_LABELS_TR.get(d.isoweekday(), d)} günü yok.",
            message_en=f"{period.name} is not available on {d:%A}.",
        )
    return period
