"""ROADMAP A3: the periodic digest (app/services/notify_digest.py). Real Bahar rooms (tests/crbs_env; the clock starts
on Monday 16 Feb 2026 08:00): off by default, one summary per period in the app and by e-mail, nothing when there is
nothing to say, and the quiet hours and channel switches of the person hold for it."""

from __future__ import annotations

from datetime import date, datetime

import pytest
from app.core import db as dbmod
from app.models import InAppNotification, NotificationOutbox, User
from app.services import notify_digest
from app.services import notify_dispatch as nd
from sqlalchemy import select

from tests.crbs_env import env  # noqa: F401

PREFS = "/api/v1/me/notification-preferences"
TUE = date(2026, 2, 17)


async def _set(env, h, **body) -> dict:  # type: ignore[no-untyped-def]  # noqa: F811
    r = await env.client.put(PREFS, json=body, headers=h)
    assert r.status_code == 200, r.text
    return r.json()


async def _bell(uid: int) -> list[InAppNotification]:
    async with dbmod.get_session_factory()() as s:
        q = select(InAppNotification).where(InAppNotification.user_id == uid, InAppNotification.kind == nd.DIGEST_EVENT)
        return list((await s.execute(q.order_by(InAppNotification.id))).scalars())


async def _mails(uid: int) -> list[NotificationOutbox]:
    async with dbmod.get_session_factory()() as s:
        q = select(NotificationOutbox).where(
            NotificationOutbox.user_id == uid, NotificationOutbox.kind == "digest_periodic"
        )
        return list((await s.execute(q)).scalars())


async def _notice(uid: int, key: str, title: str) -> None:
    async with dbmod.get_session_factory()() as s:
        user = await s.get(User, uid)
        await nd.dispatch(s, user, nd.Notice(event="approval.approved", key=key, title=title, body="x"))
        await s.commit()


async def test_the_choice_is_off_by_default_and_is_one_value(env):  # type: ignore[no-untyped-def]  # noqa: F811
    _, h = await env.user("a.b@uni.edu.tr")
    out = (await env.client.get(PREFS, headers=h)).json()
    assert out["digest"] == "off"
    assert nd.DIGEST_EVENT not in {e["event"] for e in out["events"]}  # not a row of the matrix
    assert (await _set(env, h, digest="weekly"))["digest"] == "weekly"
    assert (await _set(env, h, quiet={"enabled": True}))["digest"] == "weekly"  # other switches leave it
    assert (await _set(env, h, digest="off"))["digest"] == "off"
    assert (await env.client.put(PREFS, json={"digest": "hourly"}, headers=h)).status_code == 422


async def test_a_daily_digest_goes_once_with_the_day_and_the_unread_notices(env):  # type: ignore[no-untyped-def]  # noqa: F811
    uid, h = await env.user("a.b@uni.edu.tr")
    other, _ = await env.user("c.d@uni.edu.tr")
    await _set(env, h, digest="daily")
    assert (await env.book(h, "A201", TUE, "P3")).status_code == 201
    await _notice(uid, "t:1", "Talebiniz onaylandı")
    await _notice(other, "t:1", "Başkasının bildirimi")
    assert await notify_digest.sweep_once() == 0  # switched on this morning after 08:00: the next one
    env.set_now(datetime(2026, 2, 17, 7, 59))
    assert await notify_digest.sweep_once() == 0
    env.set_now(datetime(2026, 2, 17, 8, 1))
    assert await notify_digest.sweep_once() == 1
    assert await notify_digest.sweep_once() == 0  # once a period
    (note,) = await _bell(uid)
    assert note.title == "Günlük özet: 1 rezervasyon, 1 okunmamış bildirim"
    assert "Rezervasyon: A 201, " in note.body and "Okunmadı: Talebiniz onaylandı" in note.body
    assert "Başkasının" not in note.body and note.link == "/my-bookings"
    (mail,) = await _mails(uid)
    assert mail.subject == note.title and mail.to_email == "a.b@uni.edu.tr"
    assert await _bell(other) == [] and await _mails(other) == []
    # the next day: no booking, and yesterday's digest is itself unread but never counted
    env.set_now(datetime(2026, 2, 18, 8, 1))
    assert await notify_digest.sweep_once() == 1
    assert (await _bell(uid))[-1].title == "Günlük özet: 0 rezervasyon, 1 okunmamış bildirim"


async def test_nothing_to_say_sends_nothing_all_morning(env):  # type: ignore[no-untyped-def]  # noqa: F811
    uid, h = await env.user("a.b@uni.edu.tr")
    await _set(env, h, digest="daily")
    env.set_now(datetime(2026, 2, 17, 8, 0))
    assert await notify_digest.sweep_once() == 0
    await _notice(uid, "t:2", "Yeni bildirim")
    env.set_now(datetime(2026, 2, 17, 9, 0))
    assert await notify_digest.sweep_once() == 0  # not a trickle of digests as notices come in
    assert await _bell(uid) == []


async def test_a_weekly_digest_goes_on_mondays_and_looks_a_week_ahead(env):  # type: ignore[no-untyped-def]  # noqa: F811
    uid, h = await env.user("a.b@uni.edu.tr")
    await _set(env, h, digest="weekly")
    assert (await env.book(h, "A201", date(2026, 2, 26), "P3")).status_code == 201
    env.set_now(datetime(2026, 2, 17, 8, 1))
    assert await notify_digest.sweep_once() == 0  # Tuesday
    env.set_now(datetime(2026, 2, 23, 13, 0))
    assert await notify_digest.sweep_once() == 0  # the server was down all morning
    env.set_now(datetime(2026, 2, 23, 8, 1))
    assert await notify_digest.sweep_once() == 1
    (note,) = await _bell(uid)
    assert note.title.startswith("Haftalık özet: 1 rezervasyon") and "26 Şubat 2026" in note.body


async def test_channel_switches_and_quiet_hours_hold(env, monkeypatch):  # type: ignore[no-untyped-def]  # noqa: F811
    uid, h = await env.user("a.b@uni.edu.tr")
    await _set(
        env, h, digest="daily", channels={"in_app": False}, quiet={"enabled": True, "start": "22:00", "end": "09:00"}
    )
    await _notice(uid, "t:3", "Yok")  # the bell is off: nothing is unread
    assert (await env.book(h, "A201", TUE, "P3")).status_code == 201
    env.set_now(datetime(2026, 2, 17, 8, 1))
    monkeypatch.setattr(nd, "utcnow", lambda: datetime(2026, 2, 17, 5, 1))  # 08:01 in Istanbul
    assert await notify_digest.sweep_once() == 1
    assert await _bell(uid) == []
    (mail,) = await _mails(uid)
    assert mail.subject.startswith("Günlük özet: 1 rezervasyon, 0 ")
    if mail.status == "QUEUED":
        assert mail.next_attempt_at == datetime(2026, 2, 17, 6, 0)


@pytest.mark.parametrize("name", ["webpush", "telegram", "whatsapp", "sms"])
async def test_every_personal_channel_waits_for_the_quiet_hours(env, monkeypatch, name):  # type: ignore[no-untyped-def]  # noqa: F811
    """The end of the quiet hours reaches the outbox row of each linked address, whatever the channel."""
    from types import SimpleNamespace

    from app.services.channels import adapters, config, links, outbox, text

    seen: list[datetime | None] = []
    until = datetime(2026, 2, 17, 6, 0)

    async def queue(_session, **kw):  # type: ignore[no-untyped-def]
        seen.append(kw["not_before"])
        return SimpleNamespace(id=1), True

    async def sender(_session, _kind):  # type: ignore[no-untyped-def]
        return SimpleNamespace(kind=name, content_mode="minimal")

    async def active(_session, _user_id, _kind):  # type: ignore[no-untyped-def]
        return [SimpleNamespace(id=7)]

    monkeypatch.setattr(outbox, "queue", queue)
    monkeypatch.setattr(config, "sender_for", sender)
    monkeypatch.setattr(links, "active_channels", active)
    monkeypatch.setattr(text, "notice_payload", lambda *_a, **_k: {})
    adapter = next(a for a in adapters.ADAPTERS if a.name == name)
    uid, _h = await env.user("a.b@uni.edu.tr")
    async with dbmod.get_session_factory()() as s:
        user = await s.get(User, uid)
        notice = nd.Notice(event="approval.approved", key="k", title="t", body="b", not_before=until)
        out = await adapter.send(s, user, notice)
    assert out.status == "sent" and seen == [until]
