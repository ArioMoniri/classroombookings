"""Per-user quiet hours (notification hub A3; app/services/notify_dispatch.py): inside them the app shows a notice at
once while the e-mail and the linked addresses wait for the end; urgent and mandatory notices still go through."""

from __future__ import annotations

from datetime import UTC, datetime
from zoneinfo import ZoneInfo

import pytest
from app.core import db as dbmod
from app.models import ChannelDelivery, InAppNotification, NotificationOutbox, User
from app.services import bookings_notify
from app.services import notify_dispatch as nd
from sqlalchemy import select

from tests.crbs_env import env  # noqa: F401
from tests.test_channels_dispatch import _setup
from tests.test_channels_support import net  # noqa: F401

PREFS = "/api/v1/me/notification-preferences"
TR = ZoneInfo("Europe/Istanbul")


def _utc(text: str) -> datetime:
    """An Istanbul wall-clock time as the naive UTC the app stores."""
    return datetime.fromisoformat(text).replace(tzinfo=TR).astimezone(UTC).replace(tzinfo=None)


@pytest.mark.parametrize(
    ("start", "end", "at", "until"),
    [
        ("22:00", "07:00", "2026-12-24T22:00", "2026-12-25T07:00"),  # the first minute counts
        ("22:00", "07:00", "2026-12-25T03:15", "2026-12-25T07:00"),
        ("22:00", "07:00", "2026-12-25T07:00", None),  # the end does not
        ("22:00", "07:00", "2026-12-24T21:59", None),
        ("12:00", "13:30", "2026-12-24T12:45", "2026-12-24T13:30"),  # inside one day
        ("12:00", "13:30", "2026-12-24T14:00", None),
        ("22:00", "07:00", "2026-12-31T23:59", "2027-01-01T07:00"),
    ],
)
def test_when_quiet_hours_end(start: str, end: str, at: str, until: str | None) -> None:
    quiet = nd.QuietHours(True, start, end)
    assert quiet.ends_at(_utc(at), TR) == (_utc(until) if until else None)
    assert nd.QuietHours(False, start, end).ends_at(_utc(at), TR) is None


async def test_preferences_take_dotted_times_and_refuse_nonsense(env):  # type: ignore[no-untyped-def]  # noqa: F811
    c, h = env.client, env.admin
    assert (await c.get(PREFS, headers=h)).json()["quiet"] == {"enabled": False, "start": "22:00", "end": "07:00"}
    r = await c.put(PREFS, json={"quiet": {"enabled": True, "start": "21.30", "end": "7.15"}}, headers=h)
    assert r.status_code == 200 and r.json()["quiet"] == {"enabled": True, "start": "21:30", "end": "07:15"}, r.text
    # the other switches do not touch it, and it does not touch them
    r = await c.put(PREFS, json={"events": {"approval.approved": {"email": False}}}, headers=h)
    assert r.json()["quiet"]["enabled"] is True
    r = await c.put(PREFS, json={"quiet": {"enabled": False}}, headers=h)
    assert r.json()["quiet"] == {"enabled": False, "start": "21:30", "end": "07:15"}
    row = next(e for e in r.json()["events"] if e["event"] == "approval.approved")
    assert row["channels"]["email"] is False
    for bad in ({"start": "akşam"}, {"start": "08:00", "end": "08.00"}):
        r = await c.put(PREFS, json={"quiet": bad}, headers=h)
        assert r.status_code == 422 and r.json()["detail"]["code"] == "quiet_hours" and r.json()["detail"]["message_tr"]


async def test_ringing_channels_wait_and_urgent_ones_do_not(env, net, monkeypatch):  # type: ignore[no-untyped-def]  # noqa: F811
    _gid, _gozde, aid, ayse = await _setup(env, net)
    r = await env.client.put(
        "/api/v1/org/smtp", json={"host": "smtp.uni.edu.tr", "from_address": "no-reply@uni.edu.tr"}, headers=env.admin
    )
    assert r.status_code == 200, r.text
    r = await env.client.put(PREFS, json={"quiet": {"enabled": True, "start": "22.00", "end": "07.00"}}, headers=ayse)
    assert r.status_code == 200, r.text
    r = await env.client.put(
        PREFS,
        json={"events": {e: {"telegram": True} for e in ("approval.approved", "ops.alert")}},
        headers=ayse,
    )
    assert r.status_code == 200, r.text
    night, morning = _utc("2026-12-24T23:30"), _utc("2026-12-25T07:00")
    for module in (nd, bookings_notify):
        monkeypatch.setattr(module, "utcnow", lambda: night)

    async def send(event: str, key: str) -> tuple[datetime | None, datetime | None]:
        async with dbmod.get_session_factory()() as s:
            user = await s.get(User, aid)
            await nd.dispatch(s, user, nd.Notice(event=event, key=key, title="Talebiniz onaylandı", body="A 102"))
            mail = (
                await s.execute(select(NotificationOutbox).order_by(NotificationOutbox.id.desc()).limit(1))
            ).scalar_one()
            chat = (await s.execute(select(ChannelDelivery).order_by(ChannelDelivery.id.desc()).limit(1))).scalar_one()
            seen = (
                await s.execute(select(InAppNotification).order_by(InAppNotification.id.desc()).limit(1))
            ).scalar_one()
            assert seen.user_id == aid  # in the app at once, always
            due = (
                mail.next_attempt_at,
                chat.next_attempt_at if event in chat.dedupe_key or chat.event == event else None,
            )
            await s.rollback()
            return due

    assert await send("approval.approved", "approval_request:1:approved") == (morning, morning)
    mail_at, chat_at = await send("ops.alert", "ops.alert:1")
    assert mail_at == night and chat_at is not None and chat_at != morning
    mail_at, _chat = await send("new_device.sign_in", "new_device.sign_in:1")  # mandatory
    assert mail_at == night

    # outside the quiet hours nothing waits
    for module in (nd, bookings_notify):
        monkeypatch.setattr(module, "utcnow", lambda: morning)
    mail_at, _chat = await send("approval.approved", "approval_request:2:approved")
    assert mail_at == morning
