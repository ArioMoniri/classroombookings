"""How a period is named in e-mails, push texts and calendar files: the administrator's slot display
(``booking.slot_display.label`` / ``period_name``; docs/design/v3/slot-display.md §5).

#316: a schedule that names its periods by their grid code only ("P3") reads "3. ders" / "Period 3" in a message, and a
range has one form ("3.-4. ders" / "Periods 3-4"): the code is a label of the board, not a word. A name the
administrator gave ("Öğle arası") stays as it is. Bell, mail, linked channels and calendar files all come here.

The clock range always stays in a message, whatever the setting: a text has no tooltip to look it up in. ``time_format``
is therefore a screen setting only.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import BookingPeriod
from app.services import settings_service

#: "P3", "P3-P4", "P3–4": the grid code, no name of its own
_CODE = re.compile(r"^P\s*\d{1,2}(\s*[-–]\s*P?\s*\d{1,2})?$", re.IGNORECASE)


def is_code(name: str | None) -> bool:
    return bool(_CODE.match((name or "").strip()))


def span(start: int, end: int | None, lang: str) -> str:
    """``3. ders`` / ``3.-4. ders`` (TR), ``Period 3`` / ``Periods 3-4`` (EN)."""
    if end is None or end <= start:
        return f"{start}. ders" if lang == "tr" else f"Period {start}"
    return f"{start}.-{end}. ders" if lang == "tr" else f"Periods {start}-{end}"


def join(first: str, last: str, start: int, end: int, lang: str) -> str:
    """The name of a run of periods from its first and last name (as :meth:`SlotNames.name` gives them)."""
    if not first or not last:
        return ""
    if first == span(start, start, lang) and last == span(end, end, lang):
        return span(start, end, lang)
    return first if first == last else f"{first} - {last}"


@dataclass(frozen=True)
class SlotNames:
    #: "schedule" = the schedule's own name ("P3"), "ordinal" = "3. ders" / "Period 3"
    ordinal: bool = False
    #: the administrator names slots by their time only
    time_only: bool = False

    def name(self, period: BookingPeriod | None, lang: str) -> str:
        """``""`` when slots are named by their time."""
        if period is None or self.time_only:
            return ""
        own = (period.name or "").strip()
        if own and not self.ordinal and not is_code(own):
            return own
        return span(period.start_period, period.end_period, lang)

    def key(self, period: BookingPeriod) -> str:
        """The name as stored with a notice (the readers' languages differ): ``""`` by time, the administrator's own
        name, else the grid code, which :func:`app.services.channels.text.what_label` puts into words."""
        if self.time_only:
            return ""
        own = (period.name or "").strip()
        if own and not self.ordinal:
            return own
        s, e = period.start_period, period.end_period
        return f"P{s}" if e <= s else f"P{s}-P{e}"


async def load(session: AsyncSession) -> SlotNames:
    label = await settings_service.get_value(session, "booking.slot_display.label")
    name = await settings_service.get_value(session, "booking.slot_display.period_name")
    return SlotNames(
        ordinal=str(name or "").strip().lower() == "ordinal", time_only=str(label or "").strip().lower() == "time"
    )
