"""Booking exports: CSV with the CRBS columns (``Bookings_model::export_unbuffered``) and iCalendar feeds."""

from __future__ import annotations

import csv
import io
import re
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.export_safety import ics_text, safe_writer
from app.models import (
    Booking,
    BookingPeriod,
    BookingSchedule,
    Program,
    RoomGroup,
    Term,
    TermDate,
    TimetableWeek,
    User,
)
from app.models.booking import BOOKED
from app.models.catalog import Room
from app.services.bookings_perms import Access
from app.services.bookings_settings import get_value

CSV_COLUMNS = (
    "Booking ID",
    "Recurring ID",
    "Type",
    "Status",
    "Session",
    "Date",
    "Weekday",
    "Timetable Week",
    "Period",
    "Schedule",
    "Start Time",
    "End Time",
    "Room",
    "Room Group",
    "Notes",
    "Username",
    "User",
    "Department",
    "Created At",
    "Created User",
    "Updated At",
    "Updated User",
    "Cancelled At",
    "Cancelled User",
)
#: FLT R4 #85: the same columns for a Turkish reader (``lang=tr`` or the booker's profile language on the own export)
CSV_COLUMNS_TR = (
    "Rezervasyon No",
    "Seri No",
    "Tür",
    "Durum",
    "Dönem",
    "Tarih",
    "Gün",
    "Ders haftası",
    "Ders saati",
    "Saat planı",
    "Başlangıç",
    "Bitiş",
    "Derslik",
    "Derslik grubu",
    "Notlar",
    "Kullanıcı adı",
    "Kullanıcı",
    "Bölüm",
    "Oluşturulma",
    "Oluşturan",
    "Güncellenme",
    "Güncelleyen",
    "İptal zamanı",
    "İptal eden",
)
WEEKDAYS_EN = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
WEEKDAYS_TR = ("Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar")


def _ts(v: datetime | None) -> str:
    return v.strftime("%Y-%m-%d %H:%M:%S") if v else ""


#: a building's group as the setup names it ("A Blok"); an English file writes it as the English screens do
#: (frontend lib/i18n/product-names.ts). A name an administrator typed stays as it is, and so does every name in the
#: CRBS export (no ``lang``).
_BLOCK = re.compile(r"^([A-ZÇĞİÖŞÜ]\d?) Blok$")


def _group_name(name: str, lang: str | None) -> str:
    return _BLOCK.sub(r"Block \1", name) if (lang or "").strip().lower().startswith("en") else name


def is_turkish(lang: str | None) -> bool:
    return (lang or "").strip().lower().startswith("tr")


async def export_csv(
    session: AsyncSession,
    *,
    term_id: int | None,
    room_group_id: int | None,
    include_cancelled: bool,
    user_id: int | None = None,
    lang: str | None = None,
) -> str:
    """UTF-8 CSV with a BOM so that Excel shows Turkish letters (ç, ğ, ı, İ, ö, ş, ü) correctly.

    ``user_id`` (FLT R4 #85): the booker's own export, the rows ``/bookings/mine`` lists (``Booking.user_id``,
    bookings made on their behalf included); it ignores the CRBS "ungrouped rooms are left out" rule, a person wants
    every booking of theirs. ``lang`` ``tr`` writes the header row and the Type / Status / Weekday cells in Turkish;
    the default is the CRBS English export (``Bookings_model::export_unbuffered``)."""
    tr = is_turkish(lang)
    q = select(Booking).order_by(Booking.date, Booking.start_period, Booking.room_id)
    if not include_cancelled:
        q = q.where(Booking.status == BOOKED)
    if term_id is not None:
        q = q.where(Booking.term_id == term_id)
    if user_id is not None:
        q = q.where(Booking.user_id == user_id)
    rows = list((await session.execute(q)).scalars())
    cache: dict[tuple[type, int], Any] = {}

    async def get(model: type, key: int | None) -> Any:
        if key is None:
            return None
        if (model, key) not in cache:
            cache[(model, key)] = await session.get(model, key)
        return cache[(model, key)]

    weeks = {(r.term_id, r.date): r.timetable_week_id for r in (await session.execute(select(TermDate))).scalars()}
    # CRBS export_unbuffered joins room_groups INNER: rooms without a group are left out (deliberate
    # difference j; bookings.export_ungrouped_rooms includes them)
    include_ungrouped = user_id is not None or bool(await get_value(session, "bookings", "export_ungrouped_rooms"))
    buf = io.StringIO()
    buf.write("\ufeff")
    w = safe_writer(csv.writer(buf, lineterminator="\r\n"))  # review M8
    w.writerow(CSV_COLUMNS_TR if tr else CSV_COLUMNS)
    recurring, single = ("Tekrarlı", "Tek") if tr else ("Recurring", "Single")
    booked, cancelled = ("Rezerve", "İptal") if tr else ("Booked", "Cancelled")
    weekdays = WEEKDAYS_TR if tr else WEEKDAYS_EN
    for b in rows:
        room: Room | None = await get(Room, b.room_id)
        if room_group_id is not None and (room is None or room.room_group_id != room_group_id):
            continue
        if not include_ungrouped and (room is None or room.room_group_id is None):
            continue
        period: BookingPeriod | None = await get(BookingPeriod, b.period_id)
        sched: BookingSchedule | None = await get(BookingSchedule, period.schedule_id if period else None)
        term: Term | None = await get(Term, b.term_id)
        group: RoomGroup | None = await get(RoomGroup, room.room_group_id if room else None)
        user: User | None = await get(User, b.user_id)
        tw: TimetableWeek | None = await get(TimetableWeek, weeks.get((b.term_id, b.date)))
        dep: Program | None = await get(Program, b.department_id)
        cre: User | None = await get(User, b.created_by)
        upd: User | None = await get(User, b.updated_by)
        can: User | None = await get(User, b.cancelled_by)
        w.writerow(
            [
                b.id,
                b.series_id or "",
                recurring if b.series_id else single,
                booked if b.status == BOOKED else cancelled,
                term.name if term else "",
                b.date.isoformat(),
                weekdays[b.date.weekday()],
                tw.name if tw else "",
                period.name if period else "",
                sched.name if sched else "",
                f"{period.time_start:%H:%M}" if period else "",
                f"{period.time_end:%H:%M}" if period else "",
                room.display_name if room else "",
                _group_name(group.name, lang) if group else "",
                b.notes or "",
                (user.username or user.email or "") if user else "",
                (user.full_name or user.username or user.email or "") if user else "",
                dep.name if dep else "",
                _ts(b.created_at),
                (cre.username or cre.email or "") if cre else "",
                _ts(b.updated_at),
                (upd.username or upd.email or "") if upd else "",
                _ts(b.cancelled_at),
                (can.username or can.email or "") if can else "",
            ]
        )
    return buf.getvalue()


# --------------------------------------------------------------------------------------------------
# iCalendar
# --------------------------------------------------------------------------------------------------


def _esc(text: str) -> str:
    return ics_text(text)  # RFC 5545 escaping; CR/LF can never start a new property (review M8)


def _tz(name: str) -> ZoneInfo:
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError):
        return ZoneInfo("Europe/Istanbul")


def _fixed_offset(tz: ZoneInfo, years: set[int]) -> timedelta | None:
    """The zone's UTC offset when it is the same all year in ``years`` (Turkey: +03:00 since 2016)."""
    offsets = {datetime(y, m, 15, 12, tzinfo=tz).utcoffset() for y in years for m in (1, 4, 7, 10)}
    return next(iter(offsets)) if len(offsets) == 1 else None


def _offset(td: timedelta) -> str:
    minutes = int(td.total_seconds() // 60)
    sign = "+" if minutes >= 0 else "-"
    minutes = abs(minutes)
    return f"{sign}{minutes // 60:02d}{minutes % 60:02d}"


def _vtimezone(name: str, offset: timedelta) -> list[str]:
    return [
        "BEGIN:VTIMEZONE",
        f"TZID:{name}",
        "BEGIN:STANDARD",
        "DTSTART:19700101T000000",
        f"TZOFFSETFROM:{_offset(offset)}",
        f"TZOFFSETTO:{_offset(offset)}",
        "END:STANDARD",
        "END:VTIMEZONE",
    ]


def _fold(line: str) -> list[str]:
    """RFC 5545 line folding at 75 octets (UTF-8 aware, never splitting a multi-byte character)."""
    out: list[str] = []
    cur = ""
    for ch in line:
        limit = 75 if not out else 74
        if len((cur + ch).encode("utf-8")) > limit:
            out.append(cur)
            cur = ch
        else:
            cur += ch
    out.append(cur)
    return [out[0]] + [" " + x for x in out[1:]]


@dataclass(frozen=True)
class IcsEvent:
    """One VEVENT. ``start`` / ``end`` are naive local times of the organisation's zone; ``last_modified`` is naive
    UTC (it is also the DTSTAMP, so an unchanged booking renders byte-identically and feeds keep their ETag)."""

    uid: str
    start: datetime
    end: datetime
    summary: str
    location: str
    description: str | None
    status: str  # CONFIRMED | TENTATIVE | CANCELLED
    sequence: int
    last_modified: datetime


def _utc(v: datetime) -> str:
    return f"{v:%Y%m%dT%H%M%SZ}"


def render_calendar(
    title: str, tz_name: str, events: list[IcsEvent], *, refresh_minutes: int = 60, extra: list[str] | None = None
) -> str:
    """RFC 5545 VCALENDAR. Audit B11: a zone with one offset all year (Europe/Istanbul) is written as TZID +
    VTIMEZONE; a zone with daylight saving is written in UTC, which every client reads correctly. ``extra``:
    further calendar properties, already escaped (CAL-02: RFC 7986 ``NAME`` / ``SOURCE``)."""
    tz = _tz(tz_name)
    fixed = _fixed_offset(tz, {e.start.year for e in events} or {datetime.now(UTC).year})
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//SmartSched//Bookings//TR",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        f"X-WR-CALNAME:{_esc(title)}",
        f"X-WR-TIMEZONE:{tz.key}",
        # polling hints (Outlook / Apple honour X-PUBLISHED-TTL, RFC 7986 REFRESH-INTERVAL)
        f"REFRESH-INTERVAL;VALUE=DURATION:PT{refresh_minutes}M",
        f"X-PUBLISHED-TTL:PT{refresh_minutes}M",
    ]
    for prop in extra or []:
        lines.extend(_fold(prop))
    if fixed is not None:
        lines += _vtimezone(tz.key, fixed)

    def when(prop: str, local: datetime) -> str:
        if fixed is not None:
            return f"{prop};TZID={tz.key}:{local:%Y%m%dT%H%M%S}"
        return f"{prop}:{_utc(local.replace(tzinfo=tz).astimezone(UTC))}"

    for e in events:
        ev = [
            "BEGIN:VEVENT",
            f"UID:{e.uid}",
            f"DTSTAMP:{_utc(e.last_modified)}",
            f"LAST-MODIFIED:{_utc(e.last_modified)}",
            f"SEQUENCE:{e.sequence}",
            when("DTSTART", e.start),
            when("DTEND", e.end),
            f"SUMMARY:{_esc(e.summary)}",
            f"LOCATION:{_esc(e.location)}",
            f"STATUS:{e.status}",
            "TRANSP:" + ("TRANSPARENT" if e.status == "CANCELLED" else "OPAQUE"),
        ]
        if e.description:
            ev.append(f"DESCRIPTION:{_esc(e.description)}")
        ev.append("END:VEVENT")
        for line in ev:
            lines.extend(_fold(line))
    lines.append("END:VCALENDAR")
    return "\r\n".join(lines) + "\r\n"


async def ics_feed(
    session: AsyncSession, access: Access, *, title: str, user_id: int | None = None, room_id: int | None = None
) -> str:
    """The CRBS-parity feeds (``/bookings/feed/*.ics``, ``/ics/{token}/*``): the same engine as the calendar
    subscription feeds (``app.services.calendar_feeds``), so they carry SEQUENCE, STATUS and cancellations too."""
    from app.services import calendar_feeds

    if room_id is not None:
        scope = calendar_feeds.FeedScope("room", room_id)
    else:
        scope = calendar_feeds.FeedScope("mine", user_id if user_id is not None else access.user_id)
    feed = await calendar_feeds.build_feed(session, access, scope, title=title)
    return feed.text
