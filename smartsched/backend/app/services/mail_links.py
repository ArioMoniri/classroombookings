"""Signed links in e-mails that work without signing in (docs/design/v3/emails.md §6, EM-13):

* ``List-Unsubscribe``: turns **one event** off on the e-mail channel for **one person** (RFC 8058 one-click), and the
  same link turns it on again ("Geri al");
* "Takvime ekle (.ics)": the person's own booking of that e-mail as a calendar file, as it stands when it is opened.

A token is ``<purpose>.<user>.<what>.<HMAC-SHA256>`` with a key derived from ``APP_SECRET`` for these links only. It
does not expire (an old e-mail must still let people stop the next one) and opens nothing else: not the panel, not
another event, not another booking.
"""

from __future__ import annotations

import base64
import hashlib
import hmac

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import emails
from app.core.config import get_settings
from app.models import Booking, NotificationOutbox, User
from app.models.booking import BOOKED
from app.services import audit
from app.services import notify_dispatch as nd

_LABEL = b"smartsched/mail/links/v1"
PATH = "/api/v1/mail"
#: e-mails about the reader's own confirmed booking
CALENDAR_KINDS = frozenset({"booking_created", "approval_approved", "booking_reminder"})
#: outbox kind -> event (EmailChannel stores the event with underscores)
_EVENT_OF = {e.replace(".", "_")[:32]: e for e in nd.EVENTS}


def _mac(text: str) -> str:
    key = hmac.new(get_settings().app_secret.encode("utf-8"), _LABEL, hashlib.sha256).digest()
    return base64.urlsafe_b64encode(hmac.new(key, text.encode("utf-8"), hashlib.sha256).digest()).decode().rstrip("=")


def _sign(purpose: str, user_id: int, what: str) -> str:
    text = f"{purpose}.{user_id}.{what}"
    return f"{text}.{_mac(text)}"


def _read(purpose: str, token: str) -> tuple[int, str] | None:
    text, _, mac = token.rpartition(".")
    if not text or not hmac.compare_digest(mac.encode("utf-8"), _mac(text).encode("utf-8")):
        return None
    kind, user, what = text.split(".", 2)
    return (int(user), what) if kind == purpose else None


def event_of(kind: str) -> str | None:
    """The event an outbox kind may be switched off by; ``None`` for security and legal mails and one-off mails."""
    return _EVENT_OF.get(kind) if emails.spec(kind).footer == "switchable" else None


def unsubscribe_url(row: NotificationOutbox, base_url: str) -> str | None:
    event = event_of(row.kind)
    if not base_url.startswith("https://") or row.user_id is None or event is None:  # RFC 8058: https only
        return None
    return f"{base_url}{PATH}/off/{_sign('u', row.user_id, event)}"


async def calendar_url(session: AsyncSession, row: NotificationOutbox, base_url: str) -> str | None:
    if not base_url or row.kind not in CALENDAR_KINDS or row.booking_id is None or row.user_id is None:
        return None
    b = await session.get(Booking, row.booking_id)
    if b is None or b.user_id != row.user_id or b.status != BOOKED:
        return None
    return f"{base_url}{PATH}/calendar/{_sign('c', row.user_id, str(b.id))}.ics"


async def _person(session: AsyncSession, user_id: int) -> User | None:
    user = await session.get(User, user_id)
    return user if user is not None and user.is_active else None


async def subscription(session: AsyncSession, token: str) -> tuple[User, str] | None:
    """The person and the event of an unsubscribe token; ``None`` when it is not one of ours any more."""
    got = _read("u", token)
    if got is None or got[1] not in nd.EVENTS:
        return None
    user = await _person(session, got[0])
    return (user, got[1]) if user is not None else None


async def switch(session: AsyncSession, user: User, event: str, on: bool) -> None:
    """Turn ``event`` on or off on the e-mail channel only; asking twice changes nothing (and writes no second
    audit row)."""
    prefs = await nd.load_preferences(session, user.id)
    was = prefs.event_on(event, nd.channel("email"))
    if was == on:
        return
    await nd.update_preferences(session, user.id, events_in={event: {"email": on}})
    await audit.record(
        session,
        "notification.email_on" if on else "notification.email_off",
        "user",
        user.id,
        before={"event": event, "email": was},
        after={"event": event, "email": on},
        actor=user,
        reason="e-mail link",
    )


async def calendar_file(session: AsyncSession, token: str) -> str | None:
    """The booking as a calendar file, with the other periods of the same submission. Notes stay out: whoever the
    e-mail was forwarded to can open the link too."""
    from app.services import calendar_feeds as feeds

    got = _read("c", token)
    if got is None or not got[1].isdigit():
        return None
    b = await session.get(Booking, int(got[1]))
    if b is None or b.user_id != got[0] or await _person(session, got[0]) is None:
        return None
    rows = [b]
    if b.multi_booking_id is not None:
        q = select(Booking).where(
            Booking.multi_booking_id == b.multi_booking_id, Booking.user_id == b.user_id, Booking.status == b.status
        )
        rows = list((await session.execute(q)).scalars())
    return await feeds.bookings_file(session, rows)
