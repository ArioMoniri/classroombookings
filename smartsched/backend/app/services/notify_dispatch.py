"""One notification dispatcher for the approval workflow (owner requirement 2026-10-15: decisions and their reasons
"get notified to users by the email or other connections they added").

A caller builds one :class:`Notice` per recipient (title and body already in the recipient's language, plus the
structured ``data``) and calls :func:`dispatch`. The dispatcher

1. reads the recipient's channel preferences (:class:`Preferences`, the user setting ``notification_prefs``;
   default: every built-in channel on for every event);
2. for every registered channel that is on, claims the ledger row ``notification_deliveries`` keyed by
   (``notice.key``, recipient, channel) -- a key that exists already means the occurrence reached this recipient on
   this channel before (a retried job, a second sweep), so nothing is sent again;
3. hands the notice to the channel adapter and records the outcome on the ledger row.

Everything runs inside the caller's transaction: the ledger row, the in-app row and the outbox row commit (or roll
back) together with the change that caused them. The unique key is the referee if two transactions race.

Built-in channels
-----------------
* ``in_app``: a row in ``inapp_notifications`` (``GET /me/notifications``; ``data`` carries the payload);
* ``email``: a row in the e-mail outbox (``notification_outbox``, alembic 0021), sent after the commit by the
  integrations worker with retries; ``UNSENT`` without SMTP or without an address, as before.

Events
------
:data:`EVENTS` lists every event a user can switch per channel: the approval workflow (``approval.*``, sent by
:mod:`app.services.approvals`; approvers get one ``approval.requested`` per submission and an
``approval.withdrawn`` when the requester withdraws) and the CRBS booking e-mails (``booking.created``,
``booking.cancelled``, ``room_owner.booking``, sent by :mod:`app.services.bookings_notify` with their translatable
templates) and the publish digest (``timetable.published``: one notice per academician whose classes changed when a
timetable is published, sent by :func:`app.services.moderation.publish_digest`). The e-mail channel stores the event
as the outbox ``kind`` with ``_`` for ``.`` (``booking_created``, ``approval_requested``, ``timetable_published``), so
the outbox screen and its filters keep their names.

Quiet hours
-----------
A person may set quiet hours (:class:`QuietHours`, e.g. 22:00-07:00 institution time) next to the switches. A notice
raised inside them lands in the app at once, but its e-mail and its messages to the person's linked addresses are
queued for the end of the quiet hours (``Notice.not_before``). :data:`URGENT` events and mandatory ones go out as
always, and so does a post in a department channel, which belongs to nobody's night.

Digest
------
``Preferences.digest`` (``off`` by default, ``daily``, ``weekly``) asks for one summary in the app and by e-mail
(:mod:`app.services.notify_digest`, event :data:`DIGEST_EVENT`). The choice is its only switch, so the event is not in
the matrix.

Extension point: a third channel
--------------------------------
An external integration provider (chosen after the research in docs/product/2026-10-15-integrations-options.md) is
one :class:`ChannelAdapter` subclass registered at start-up with :func:`register_channel`::

    class ProviderChannel(ChannelAdapter):
        name = "<provider>"            # stored in the ledger and in the preferences; 32 characters at most
        label_tr = "..."; label_en = "..."
        default_enabled = False        # opt-in: the user switches it on after connecting an account

        async def available_for(self, session, user) -> bool:
            ...                        # True when the user has connected an account ("connections they added")

        async def send(self, session, user, notice) -> Delivery:
            ...                        # enqueue an outbox row of the provider (never call out from here) and
            return Delivery(self.name, "sent", ref_id=row.id)   # or "skipped" with a detail (not connected)

Nothing else changes: the preferences API lists the new channel, the matrix gets a column, every event fans out to
it. ``send`` runs inside the business transaction, so it must only write rows (an outbox with its own worker and
retries, like ``calendar_sync_jobs`` / ``webhook_deliveries``); a raised exception is logged and recorded as
``failed`` and never breaks the decision that triggered it. No such adapter ships with the product.
"""

from __future__ import annotations

import json
import logging
from abc import ABC, abstractmethod
from collections.abc import Mapping
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime, time, timedelta
from typing import Any, ClassVar
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.importers import normalize as n
from app.models import InAppNotification, NotificationDelivery, User
from app.models.base import utcnow
from app.services import bookings_notify as mail
from app.services.bookings_settings import get_user_value, set_user_value

log = logging.getLogger(__name__)

PREFS_KEY = "notification_prefs"  # settings row user.<id>.notification_prefs (JSON)

#: event -> (Turkish label, English label) as shown in the preferences screen
EVENTS: dict[str, tuple[str, str]] = {
    "approval.requested": ("Onayımı bekleyen yeni derslik talepleri", "New room requests awaiting my approval"),
    "approval.approved": ("Talebim onaylandı", "My request was approved"),
    "approval.rejected": ("Talebim reddedildi (gerekçesiyle)", "My request was declined (with the reason)"),
    "approval.withdrawn": (
        "Bir talep geri çekildi (benim ya da onayımı bekleyen)",
        "A request was withdrawn (mine, or one awaiting my approval)",
    ),
    "approval.expired": ("Talebimin süresi doldu", "My request expired"),
    # the CRBS booking e-mails (app.services.bookings_notify), same templates and outbox kinds as before
    "booking.created": ("Biri benim adıma rezervasyon yaptı", "Someone booked a room for me"),
    "booking.cancelled": ("Rezervasyonum iptal edildi", "My booking was cancelled"),
    "room_owner.booking": ("Sorumlu olduğum dersliğe rezervasyon yapıldı", "A room I look after was booked"),
    # Phase 19 publish digest (owner decision: in-app + one e-mail digest per affected academician;
    # app.services.moderation.publish_digest, POST /runs/{id}/activate {"notify_people": true})
    "timetable.published": ("Yayınlanan planda derslerim değişti", "My classes changed in a published timetable"),
    # P2 conflict resolver (app.services.booking_conflicts.apply): one digest per owner of the changed bookings
    "booking.conflict_resolved": (
        "Rezervasyonum yayınlanan programa göre değişti",
        "My booking changed to fit a published timetable",
    ),
    # W3E-20: a published timetable took the room of a booking (app.services.booking_conflicts.detect)
    "booking.displaced": (
        "Rezervasyonum yayınlanan programla çakıştı",
        "My booking clashes with a published timetable",
    ),
    # P19-T2 "Tercih ekle": the coordinator's decision on an academician's own preference
    # (app.services.teacher_preferences.decide; a rejection carries the coordinator's reason)
    "preference.accepted": ("Ders tercihim kabul edildi", "My class preference was accepted"),
    "preference.rejected": (
        "Ders tercihim kabul edilmedi (gerekçesiyle)",
        "My class preference was declined (with the reason)",
    ),
    # wave 3: budget / per-user AI usage thresholds (app.services.ai_usage; administrators and the user concerned)
    "ai.usage_alert": ("Yapay zekâ kullanım uyarıları", "AI usage alerts"),
    # wave 3: Prometheus alerts relayed to administrators (app.services.ops_alerts, every 60 s)
    "ops.alert": ("Sistem uyarıları (yöneticiler)", "System alerts (administrators)"),
    # wave 3b W3-HUB: integration cards in error / client secrets expiring within 30 days (app.api.v1.integrations)
    "integration.error": ("Entegrasyon hataları (yöneticiler)", "Integration errors (administrators)"),
    "integration.secret_expiring": (
        "Süresi dolacak gizli anahtarlar (yöneticiler)",
        "Expiring client secrets (administrators)",
    ),
    # RF-11 (2026-10-18): the senders of app.services.mail_senders (kinds booking_reminder, series_created,
    # series_changed, approval_submitted, calendar_consent, new_device_sign_in)
    "booking.reminder": ("Rezervasyon hatırlatmaları", "Booking reminders"),
    "series.created": ("Yinelenen rezervasyonum oluşturuldu", "My recurring booking was created"),
    "series.changed": (
        "Yinelenen rezervasyonum (ya da onayladığım bir seri) değişti",
        "My recurring booking (or a series I approved) changed",
    ),
    "approval.submitted": ("Talebim alındı", "My request was received"),
    # W3E-23: the running offer of the waiting list (app.services.booking_waits, kind waitlist_offer)
    "waitlist.offer": ("Beklediğim derslik boşaldı", "A room I am waiting for is free"),
}
#: events only these permissions receive (app.services.ops_alerts, app.api.v1.integrations): the switches are not
#: offered to anybody else (#295)
ADMIN_EVENTS: dict[str, frozenset[str]] = {
    "ops.alert": frozenset({"setup.settings", "planning.admin"}),
    "integration.error": frozenset({"setup.settings"}),
    "integration.secret_expiring": frozenset({"setup.settings"}),
}

#: Mandatory events (owner decision 2026-10-18, emails.md §8): security and legal notices. They always reach the
#: built-in channels (:data:`MANDATORY_CHANNELS`) whatever the person's preferences, are not listed in the
#: preferences screen and cannot be switched off there (``unknown_event``); other channels follow their own master
#: switch and default. The e-mail footer says so ("kapatılamaz"). A sender may also set ``Notice.mandatory``.
MANDATORY: dict[str, tuple[str, str]] = {
    "calendar.consent": ("Takvim eşitleme izni ve takvim bağlantıları", "Calendar sync consent and connections"),
    "new_device.sign_in": ("Hesaba yeni bir cihazdan giriş", "Sign-in from a new device"),
    # AU-B (outbox kinds mfa_reset_by_admin, password_reset_link_by_admin) when their senders use the dispatcher;
    # the password reset code itself is sent directly (bookings_notify.notify, deliver_now) and never switchable
    "mfa_reset.by_admin": ("Yönetici iki adımlı girişimi sıfırladı", "An administrator reset my two-step sign-in"),
    "password_reset_link.by_admin": (
        "Yönetici parola sıfırlama bağlantısı gönderdi",
        "An administrator sent me a password reset link",
    ),
}
MANDATORY_CHANNELS = ("in_app", "email")
DIGEST_EVENT = "digest.periodic"
DIGESTS = ("off", "daily", "weekly")
#: sent during quiet hours too: a system alert is acted on now, a reminder is worthless after its booking
URGENT = frozenset({"ops.alert", "booking.reminder"})


def is_mandatory(event: str) -> bool:
    return event in MANDATORY


class DispatchError(Exception):
    """Invalid preferences (422, Turkish and English)."""

    def __init__(self, code: str, message: str, message_tr: str) -> None:
        super().__init__(message)
        self.status, self.code, self.message, self.message_tr = 422, code, message, message_tr

    def as_detail(self) -> dict[str, Any]:
        return {"code": self.code, "message": self.message, "message_tr": self.message_tr}


@dataclass(frozen=True)
class Notice:
    """One notification for one recipient. ``key`` names the occurrence (``approval_request:12:rejected``); the
    dispatcher delivers it at most once per recipient and channel."""

    event: str
    key: str
    title: str
    body: str
    link: str | None = None
    booking_id: int | None = None
    request_id: int | None = None
    data: Mapping[str, Any] = field(default_factory=dict)
    #: in-app only: stored as already read (a record of the recipient's own action, e.g. their withdrawal: T-R1-15)
    read: bool = False
    #: a security / legal notice: reaches the built-in channels whatever the preferences (see :data:`MANDATORY`)
    mandatory: bool = False
    #: the in-app row's ``kind`` when it is finer than the preference event (#38: ``booking.created_for_you`` under
    #: the ``booking.created`` switch); the e-mail keeps the event's outbox kind and template
    kind: str | None = None
    #: set by :func:`dispatch` during the recipient's quiet hours (naive UTC): a channel that rings holds until then
    not_before: datetime | None = None
    #: only these channels (the person's switches still apply); ``None`` = every channel
    channels: frozenset[str] | None = None


@dataclass(frozen=True)
class Delivery:
    """The outcome on one channel: ``sent`` (handed over), ``skipped`` (channel cannot reach the user), ``failed``,
    ``off`` (the user switched it off) or ``duplicate`` (delivered before)."""

    channel: str
    status: str
    ref_id: int | None = None
    detail: str | None = None


class ChannelAdapter(ABC):
    """A notification channel. Subclass, set the class attributes, implement :meth:`send`, then
    :func:`register_channel` an instance (see the module docstring)."""

    name: ClassVar[str]
    label_tr: ClassVar[str]
    label_en: ClassVar[str]
    #: whether the channel is on for an event the user has not chosen for
    default_enabled: ClassVar[bool] = True

    async def available_for(self, session: AsyncSession, user: User) -> bool:
        """Whether the channel can reach ``user`` (an address / a connected account); shown in the preferences."""
        return True

    @abstractmethod
    async def send(self, session: AsyncSession, user: User, notice: Notice) -> Delivery:
        """Hand ``notice`` to the channel inside the caller's transaction (write rows only, no network calls)."""


class InAppChannel(ChannelAdapter):
    name = "in_app"
    label_tr = "Uygulama içi"
    label_en = "In-app"

    async def send(self, session: AsyncSession, user: User, notice: Notice) -> Delivery:
        row = InAppNotification(
            user_id=user.id,
            kind=(notice.kind or notice.event)[:32],
            title=notice.title[:255],
            body=notice.body,
            link=notice.link,
            booking_id=notice.booking_id,
            request_id=notice.request_id,
            data=dict(notice.data) or None,
            read_at=utcnow() if notice.read else None,
        )
        session.add(row)
        await session.flush()
        return Delivery(self.name, "sent", ref_id=row.id)


class EmailChannel(ChannelAdapter):
    name = "email"
    label_tr = "E-posta"
    label_en = "E-mail"

    async def available_for(self, session: AsyncSession, user: User) -> bool:
        return bool(user.email)

    async def send(self, session: AsyncSession, user: User, notice: Notice) -> Delivery:
        from app.services import mail_details  # imports this module through the channel texts

        row = await mail.notify(
            session,
            kind=notice.event.replace(".", "_")[:32],
            to_email=user.email,
            subject=notice.title,
            body=notice.body,
            user_id=user.id,
            booking_id=notice.booking_id,
            # wave 3b W3-MAIL: the themed HTML's button and language (the plain text stays the bell's body)
            link=notice.link,
            locale=await mail._language(session, user),
            details=mail_details.facts(notice.data),
        )
        if notice.not_before is not None and row.status == mail.QUEUED:
            row.next_attempt_at = notice.not_before
            await session.flush()
        # the outbox row is the e-mail's own record (PENDING -> SENT / FAILED, or UNSENT without SMTP / address)
        return Delivery(self.name, "sent", ref_id=row.id, detail=row.status)


_CHANNELS: list[ChannelAdapter] = [InAppChannel(), EmailChannel()]


def channels() -> list[ChannelAdapter]:
    return list(_CHANNELS)


def channel(name: str) -> ChannelAdapter:
    for a in _CHANNELS:
        if a.name == name:
            return a
    raise KeyError(name)


def register_channel(adapter: ChannelAdapter) -> None:
    """Add a channel (once per name; the name is stored in the ledger and in the users' preferences)."""
    if not getattr(adapter, "name", None) or len(adapter.name) > 32:
        raise ValueError("a channel needs a name of at most 32 characters")
    if any(a.name == adapter.name for a in _CHANNELS):
        raise ValueError(f"channel {adapter.name!r} is registered already")
    _CHANNELS.append(adapter)


def unregister_channel(name: str) -> None:
    _CHANNELS[:] = [a for a in _CHANNELS if a.name != name]


# --------------------------------------------------------------------------------------------------
# Preferences
# --------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class QuietHours:
    """``start`` to ``end`` as ``HH:MM`` in the institution's time zone; past midnight when ``end`` is earlier."""

    enabled: bool = False
    start: str = "22:00"
    end: str = "07:00"

    @classmethod
    def parse(cls, raw: Any) -> QuietHours:
        if not isinstance(raw, Mapping):
            return cls()
        start, end = _clock(raw.get("start")), _clock(raw.get("end"))
        if start is None or end is None or start == end:
            return cls()
        return cls(bool(raw.get("enabled")), start, end)

    def dump(self) -> dict[str, Any]:
        return {"enabled": self.enabled, "start": self.start, "end": self.end}

    def ends_at(self, now: datetime, tz: ZoneInfo) -> datetime | None:
        """When the quiet hours that hold at ``now`` end (both naive UTC); ``None`` outside them."""
        if not self.enabled:
            return None
        local = now.replace(tzinfo=UTC).astimezone(tz)
        start, end, at = time.fromisoformat(self.start), time.fromisoformat(self.end), local.time()
        if start < end:
            inside, days = start <= at < end, 0
        else:
            inside, days = at >= start or at < end, 1 if at >= start else 0
        if not inside:
            return None
        until = datetime.combine(local.date() + timedelta(days=days), end, tzinfo=tz)
        return until.astimezone(UTC).replace(tzinfo=None)


def _clock(value: Any) -> str | None:
    """``22:00``, ``22.00`` or ``7.30`` as ``HH:MM``; ``None`` when it is not a time of day."""
    parsed = n.parse_time(value) if value not in (None, "") else None
    return parsed.strftime("%H:%M") if parsed is not None else None


@dataclass
class Preferences:
    """``channels``: a master switch per channel (off = off for every event); ``events``: event -> channel -> on.
    Anything not chosen: the channel's ``default_enabled``. ``quiet``: the quiet hours, off by default. ``digest``:
    one of :data:`DIGESTS`."""

    channels: dict[str, bool] = field(default_factory=dict)
    events: dict[str, dict[str, bool]] = field(default_factory=dict)
    quiet: QuietHours = field(default_factory=QuietHours)
    digest: str = "off"

    @classmethod
    def parse(cls, raw: str | None) -> Preferences:
        try:
            data = json.loads(raw) if raw else {}
        except ValueError:
            data = {}
        if not isinstance(data, dict):
            data = {}
        chans = {str(k): bool(v) for k, v in (data.get("channels") or {}).items() if isinstance(v, bool)}
        events: dict[str, dict[str, bool]] = {}
        for ev, per in (data.get("events") or {}).items():
            if isinstance(per, dict):
                events[str(ev)] = {str(k): bool(v) for k, v in per.items() if isinstance(v, bool)}
        digest = data.get("digest") if data.get("digest") in DIGESTS else "off"
        return cls(chans, events, QuietHours.parse(data.get("quiet")), str(digest))

    def dump(self) -> str:
        data: dict[str, Any] = {"channels": self.channels, "events": self.events, "quiet": self.quiet.dump()}
        if self.digest != "off":
            data["digest"] = self.digest
        return json.dumps(data, ensure_ascii=False, sort_keys=True)

    def channel_on(self, adapter: ChannelAdapter) -> bool:
        return self.channels.get(adapter.name, True)

    def event_on(self, event: str, adapter: ChannelAdapter) -> bool:
        return self.events.get(event, {}).get(adapter.name, adapter.default_enabled)

    def enabled(self, event: str, adapter: ChannelAdapter) -> bool:
        return self.channel_on(adapter) and self.event_on(event, adapter)


async def load_preferences(session: AsyncSession, user_id: int) -> Preferences:
    return Preferences.parse(await get_user_value(session, user_id, PREFS_KEY))


async def update_preferences(
    session: AsyncSession,
    user_id: int,
    channels_in: Mapping[str, bool] | None = None,
    events_in: Mapping[str, Mapping[str, bool]] | None = None,
    quiet_in: Mapping[str, Any] | None = None,
    digest_in: str | None = None,
) -> Preferences:
    """Merge the given switches into the stored preferences (what is not named keeps its value)."""
    names = {a.name for a in _CHANNELS}

    def check_channel(name: str) -> None:
        if name not in names:
            raise DispatchError(
                "unknown_channel",
                f"unknown channel {name!r}; channels: {', '.join(sorted(names))}",
                f"bilinmeyen kanal {name!r}; kanallar: {', '.join(sorted(names))}",
            )

    prefs = await load_preferences(session, user_id)
    for name, on in (channels_in or {}).items():
        check_channel(name)
        prefs.channels[name] = bool(on)
    for event, per in (events_in or {}).items():
        if event not in EVENTS:
            raise DispatchError(
                "unknown_event",
                f"unknown event {event!r}; events: {', '.join(EVENTS)}",
                f"bilinmeyen bildirim türü {event!r}; türler: {', '.join(EVENTS)}",
            )
        for name, on in per.items():
            check_channel(name)
            prefs.events.setdefault(event, {})[name] = bool(on)
    if quiet_in is not None:
        wanted = {**prefs.quiet.dump(), **{k: v for k, v in quiet_in.items() if v is not None}}
        start, end = _clock(wanted["start"]), _clock(wanted["end"])
        if start is None or end is None or start == end:
            raise DispatchError(
                "quiet_hours",
                "quiet hours need a start and an end time that differ, e.g. 22:00 and 07:00",
                "Sessiz saatler için birbirinden farklı bir başlangıç ve bitiş saati girin (ör. 22.00 ve 07.00)",
            )
        prefs.quiet = QuietHours(bool(wanted["enabled"]), start, end)
    if digest_in is not None and digest_in != prefs.digest:
        from app.services import notify_digest

        prefs.digest = digest_in
        await notify_digest.chosen(session, user_id, digest_in)
    await set_user_value(session, user_id, PREFS_KEY, prefs.dump())
    return prefs


async def preferences_out(session: AsyncSession, user: User) -> dict[str, Any]:
    from app.services.bookings_perms import load_access

    prefs = await load_preferences(session, user.id)
    perms = set((await load_access(session, user)).perms)
    return {
        "quiet": prefs.quiet.dump(),
        "digest": prefs.digest,
        "channels": [
            {
                "name": a.name,
                "label_tr": a.label_tr,
                "label_en": a.label_en,
                "enabled": prefs.channel_on(a),
                "available": await a.available_for(session, user),
                "default_enabled": a.default_enabled,
            }
            for a in _CHANNELS
        ],
        "events": [
            {
                "event": ev,
                "label_tr": tr,
                "label_en": en,
                "channels": {a.name: prefs.enabled(ev, a) for a in _CHANNELS},
            }
            for ev, (tr, en) in EVENTS.items()
            if ev not in ADMIN_EVENTS or ADMIN_EVENTS[ev] & perms
        ],
    }


# --------------------------------------------------------------------------------------------------
# Dispatch
# --------------------------------------------------------------------------------------------------


async def _zone(session: AsyncSession) -> ZoneInfo:
    from app.services import settings_service

    try:
        return ZoneInfo(str(await settings_service.get_value(session, "timezone") or "Europe/Istanbul"))
    except (ZoneInfoNotFoundError, ValueError):
        return ZoneInfo("Europe/Istanbul")


async def _delivered(session: AsyncSession, key: str, user_id: int, name: str) -> bool:
    q = select(NotificationDelivery.id).where(
        NotificationDelivery.event_key == key,
        NotificationDelivery.user_id == user_id,
        NotificationDelivery.channel == name,
    )
    return (await session.execute(q)).first() is not None


async def dispatch(session: AsyncSession, user: User, notice: Notice) -> list[Delivery]:
    """Fan ``notice`` out to ``user``'s channels, at most once per (``notice.key``, user, channel)."""
    if notice.event not in EVENTS and notice.event not in MANDATORY and notice.event != DIGEST_EVENT:
        raise ValueError(f"unknown notification event {notice.event!r}")
    mandatory = notice.mandatory or is_mandatory(notice.event)
    prefs = await load_preferences(session, user.id)
    if prefs.quiet.enabled and not mandatory and notice.event not in URGENT:
        until = prefs.quiet.ends_at(utcnow(), await _zone(session))
        if until is not None:
            notice = replace(notice, not_before=until)
    out: list[Delivery] = []
    for adapter in list(_CHANNELS):
        if notice.channels is not None and adapter.name not in notice.channels:
            continue
        forced = mandatory and adapter.name in MANDATORY_CHANNELS
        if not forced and not prefs.enabled(notice.event, adapter):
            out.append(Delivery(adapter.name, "off"))
            continue
        if await _delivered(session, notice.key, user.id, adapter.name):
            out.append(Delivery(adapter.name, "duplicate"))
            continue
        ledger = NotificationDelivery(
            event=notice.event, event_key=notice.key[:160], user_id=user.id, channel=adapter.name, status="sent"
        )
        session.add(ledger)
        await session.flush()
        try:
            result = await adapter.send(session, user, notice)
        except Exception as exc:  # noqa: BLE001 - a broken channel never undoes the decision that triggered it
            log.exception("notification channel %s failed for %s", adapter.name, notice.key)
            result = Delivery(adapter.name, "failed", detail=f"{type(exc).__name__}: {exc}"[:255])
        ledger.status, ledger.ref_id, ledger.detail = result.status, result.ref_id, result.detail
        out.append(result)
    await session.flush()
    return out
