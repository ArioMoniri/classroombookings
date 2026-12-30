"""``notify_dispatch.ChannelAdapter`` implementations: one per channel a user sees in the preferences.

``send`` runs inside the business transaction and only writes ``channel_deliveries`` rows (the worker sends them
after the commit). It returns ``skipped`` (never ``failed``) when the channel is not switched on by an administrator
with a KVKK sign-off, or when the user linked no address. ``default_enabled`` is False: linking an address is the
opt-in (``links._switch_on``), so a channel the user never linked writes nothing.
"""

from __future__ import annotations

from typing import ClassVar

from sqlalchemy.ext.asyncio import AsyncSession

from app.core import rls
from app.models import User
from app.models.catalog import Room
from app.models.channels import ChannelDepartmentTarget, UserChannel
from app.services import notify_dispatch as nd
from app.services.channels import config, links, outbox, targets, text

OFF = "channel not switched on by an administrator (configuration + KVKK sign-off + transfer register entry)"


async def _base(session: AsyncSession) -> str:
    from app.services.calendar_feeds import public_base

    base, _source = await public_base(session)
    return base


async def _addresses(session: AsyncSession, user: User, kind: str) -> list[UserChannel]:
    """The recipient's active addresses. The recipient is usually not the actor (an approver's decision notifies the
    requester), so the lookup runs as system: ``user_channels`` rows are owner-scoped (alembic 0051)."""
    async with rls.system_scope(session):
        return await links.active_channels(session, user.id, kind)


class AddressChannel(nd.ChannelAdapter):
    """Delivers to the addresses the user linked (``user_channels`` of ``name``)."""

    default_enabled: ClassVar[bool] = False

    async def available_for(self, session: AsyncSession, user: User) -> bool:
        if await config.sender_for(session, self.name) is None:
            return False
        return bool(await _addresses(session, user, self.name))

    async def send(self, session: AsyncSession, user: User, notice: nd.Notice) -> nd.Delivery:
        from app.services.bookings_notify import _language

        sender = await config.sender_for(session, self.name)
        if sender is None:
            return nd.Delivery(self.name, "skipped", detail=OFF)
        chans = await _addresses(session, user, self.name)
        if not chans:
            return nd.Delivery(self.name, "skipped", detail="no linked address")
        payload = text.notice_payload(notice, await _language(session, user), sender.content_mode, await _base(session))
        first: int | None = None
        created = 0
        for ch in chans:
            row, new = await outbox.queue(
                session,
                kind=self.name,
                event=notice.event,
                dedupe_key=f"{notice.key}|u{user.id}|c{ch.id}",
                payload=payload,
                user_id=user.id,
                user_channel_id=ch.id,
                not_before=notice.not_before,
            )
            first = first or row.id
            created += int(new)
        return nd.Delivery(self.name, "sent", ref_id=first, detail=f"queued {created} via {sender.kind}")


class DepartmentChannel(nd.ChannelAdapter):
    """A post in the channel of the room's department (Teams / Slack; :func:`targets.for_room`), whichever department
    the approver belongs to. Shared channels carry the approvers' events only (``approval.requested``): a decision
    about one person never goes to a shared channel. One post per occurrence and department, however many approvers
    are asked."""

    default_enabled: ClassVar[bool] = False
    EVENTS: ClassVar[tuple[str, ...]] = ("approval.requested",)

    async def available_for(self, session: AsyncSession, user: User) -> bool:
        if await config.effective(session, self.name) is None:
            return False
        return await targets.any_for(session, self.name)

    async def send(self, session: AsyncSession, user: User, notice: nd.Notice) -> nd.Delivery:
        if notice.event not in self.EVENTS:
            return nd.Delivery(self.name, "skipped", detail="department channels carry approval.requested only")
        cfg = await config.effective(session, self.name)
        if cfg is None:
            return nd.Delivery(self.name, "skipped", detail=OFF)
        found: dict[int, ChannelDepartmentTarget] = {}
        for room in await _rooms_of(session, notice):
            found.update({t.id: t for t in await targets.for_room(session, self.name, room, user)})
        if not found:
            return nd.Delivery(self.name, "skipped", detail="no channel mapped for the room's department")
        org_lang = await _org_language(session)
        payload = text.notice_payload(notice, org_lang, cfg.content_mode, await _base(session))
        first: int | None = None
        created = 0
        for target in found.values():
            row, new = await outbox.queue(
                session,
                kind=self.name,
                event=notice.event,
                dedupe_key=f"{notice.key}|{self.name}|t{target.id}",
                payload=payload,
                target_id=target.id,
            )
            first = first or row.id
            created += int(new)
        return nd.Delivery(
            self.name, "sent", ref_id=first, detail="queued" if created else "already queued for the department"
        )


async def _rooms_of(session: AsyncSession, notice: nd.Notice) -> list[Room | None]:
    """The rooms the request is about (one submission may ask for several); ``[None]`` when the notice names none."""
    data = notice.data or {}
    ids = [r.get("room_id") for r in data.get("rooms") or []] or [data.get("room_id")]
    rooms = [await session.get(Room, i) for i in ids if isinstance(i, int)]
    return list(rooms) or [None]


async def _org_language(session: AsyncSession) -> str:
    from app.services.bookings_settings import get_value

    return str(await get_value(session, "org", "default_language") or "tr")


def _make(base: type[nd.ChannelAdapter], name: str, tr: str, en: str) -> nd.ChannelAdapter:
    cls = type(f"{name.title()}Channel", (base,), {"name": name, "label_tr": tr, "label_en": en})
    adapter: nd.ChannelAdapter = cls()
    return adapter


ADAPTERS: tuple[nd.ChannelAdapter, ...] = (
    _make(AddressChannel, "webpush", "Tarayıcı / telefon bildirimi", "Browser / phone push"),
    _make(AddressChannel, "telegram", "Telegram", "Telegram"),
    _make(AddressChannel, "whatsapp", "WhatsApp", "WhatsApp"),
    _make(AddressChannel, "sms", "SMS", "SMS"),
    _make(DepartmentChannel, "teams", "Microsoft Teams (bölüm kanalı)", "Microsoft Teams (department channel)"),
    _make(DepartmentChannel, "slack", "Slack (bölüm kanalı)", "Slack (department channel)"),
)
