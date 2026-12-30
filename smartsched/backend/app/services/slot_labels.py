"""How a period is named in e-mails, push texts and calendar files: the administrator's slot display
(``booking.slot_display.label`` / ``period_name``; docs/design/v3/slot-display.md §5), as on the screens.

The clock range always stays in a message, whatever the setting: a text has no tooltip to look it up in. ``time_format``
is therefore a screen setting only.
"""

from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import BookingPeriod
from app.services import settings_service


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
        if own and not self.ordinal:
            return own
        return f"{period.start_period}. ders" if lang == "tr" else f"Period {period.start_period}"


async def load(session: AsyncSession) -> SlotNames:
    label = await settings_service.get_value(session, "booking.slot_display.label")
    name = await settings_service.get_value(session, "booking.slot_display.period_name")
    return SlotNames(
        ordinal=str(name or "").strip().lower() == "ordinal", time_only=str(label or "").strip().lower() == "time"
    )
