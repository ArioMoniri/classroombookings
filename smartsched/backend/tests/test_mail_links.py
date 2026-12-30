"""Signed links in e-mails (emails.md EM-13 and §6): "stop these e-mails" in one click, and one booking as .ics."""

from __future__ import annotations

import re
from datetime import date

import pytest
from app.core import db as dbmod
from app.models import AuditEvent
from app.services import mail_links
from app.workers import integrations as worker
from sqlalchemy import select

from tests.crbs_env import env  # noqa: F401
from tests.test_crbs_users import FakeSMTP
from tests.test_w3b_mail_wiring import _parts, _sent_to, _smtp

THU = date(2026, 2, 19)
BASE = "https://plan.uni.edu.tr"


@pytest.fixture(autouse=True)
async def _stop_worker():
    yield
    await worker.wait_idle()
    await worker.shutdown()


async def _booked_mail(env, monkeypatch, address: str):  # type: ignore[no-untyped-def]  # noqa: F811
    """An administrator books for someone else: that person gets the ``booking_created`` e-mail."""
    await _smtp(env, monkeypatch)
    uid, headers = await env.user(address, firstname="B.", lastname="K.")
    r = await env.book(env.admin, "A102", THU, "P1", user_id=uid, notes="kapalı oturum")
    assert r.status_code in (200, 201), r.text
    await worker.wait_idle()
    [msg] = _sent_to(address)
    return uid, headers, msg


async def test_one_click_stops_one_event_and_can_be_taken_back(env, monkeypatch):  # noqa: F811
    address = "ml-off@uni.edu.tr"
    uid, headers, msg = await _booked_mail(env, monkeypatch, address)
    assert msg["List-Unsubscribe-Post"] == "List-Unsubscribe=One-Click"
    url = msg["List-Unsubscribe"].strip("<>")
    assert url.startswith(f"{BASE}/api/v1/mail/off/")
    path = url.removeprefix(BASE)
    c = env.client

    async def on(event: str, channel: str) -> bool:
        prefs = (await c.get("/api/v1/me/notification-preferences", headers=headers)).json()
        row = next(e for e in prefs["events"] if e["event"] == event)
        return bool(row["channels"][channel])

    page = await c.get(path)  # a link scanner opens it too: nothing changes
    assert page.status_code == 200 and "Bu e-postalar durdurulsun mu?" in page.text
    assert "script-src" not in page.headers["content-security-policy"] and "<script" not in page.text
    assert await on("booking.created", "email")

    for _ in range(2):  # a mail program may post twice
        r = await c.post(path, data={"List-Unsubscribe": "One-Click"})
        assert r.status_code == 200 and "Geri al" in r.text
    assert not await on("booking.created", "email")
    assert await on("booking.created", "in_app") and await on("booking.cancelled", "email")
    FakeSMTP.sent = []
    r = await env.book(env.admin, "A102", THU, "P2", user_id=uid)
    assert r.status_code in (200, 201), r.text
    await worker.wait_idle()
    assert _sent_to(address) == []

    r = await c.post(path, data={"to": "on"})
    assert r.status_code == 200 and await on("booking.created", "email")
    async with dbmod.get_session_factory()() as s:
        q = select(AuditEvent.action).where(AuditEvent.action.like("notification.email_%")).order_by(AuditEvent.id)
        assert list((await s.execute(q)).scalars()) == ["notification.email_off", "notification.email_on"]


async def test_the_calendar_link_opens_that_booking_only(env, monkeypatch):  # noqa: F811
    _, _, msg = await _booked_mail(env, monkeypatch, "ml-ics@uni.edu.tr")
    plain, html = _parts(msg)
    found = re.search(rf"{re.escape(BASE)}(/api/v1/mail/calendar/\S+\.ics)", plain)
    assert found and "Takvime ekle (.ics)" in html
    path = found.group(1)
    r = await env.client.get(path)
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/calendar")
    assert r.text.count("BEGIN:VEVENT") == 1 and "A 102" in r.text and "20260219T" in r.text
    assert "kapalı oturum" not in r.text  # the e-mail may have been forwarded
    # another booking, a changed signature or the other purpose: nothing
    kind, user, what, mac = path.rsplit("/", 1)[1].removesuffix(".ics").split(".")
    for bad in (f"{kind}.{user}.{int(what) + 1}.{mac}", f"{kind}.{user}.{what}.{mac[::-1]}", "x", "é.1.2.é"):
        assert (await env.client.get(f"/api/v1/mail/calendar/{bad}.ics")).status_code == 404
        assert (await env.client.post(f"/api/v1/mail/off/{bad}")).status_code == 404


def test_security_and_legal_mails_cannot_be_switched_off():
    assert mail_links.event_of("booking_created") == "booking.created"
    for kind in ("password_reset", "new_device_sign_in", "calendar_consent", "invitation"):
        assert mail_links.event_of(kind) is None
