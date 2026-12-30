"""#188: a deadline tied to a booking's clock (``approval_requests.expires_at``, ``bookings.held_until``,
``booking_waits.offer_until``) is stored as wall time of the setting ``timezone``. The API sends it with the offset of
that day and the sweeps compare it with the same clock, here with the real ``now_local`` under a zone with summer time."""

from __future__ import annotations

from datetime import date, datetime, timedelta

import pytest
from app.core import db as dbmod
from app.models import ApprovalRequest, AuditEvent, BookingWait, NotificationOutbox
from app.services import booking_waits as waits
from app.services import bookings as bsvc
from app.services import settings_service, utilisation
from app.workers import approvals_sweeper
from app.workers import integrations as worker
from sqlalchemy import select

from tests.crbs_env import env  # noqa: F401

REAL_NOW_LOCAL, REAL_TODAY = bsvc.now_local, bsvc.today
WINTER, SUMMER = date(2026, 2, 19), date(2026, 4, 16)  # Thursdays; A 102 is free at P1 (08:30)


async def _live_clock(monkeypatch, zone: str, now_utc: datetime) -> dict[str, datetime]:  # type: ignore[no-untyped-def]
    """The product's own clock again (``crbs_env`` replaces it) on a fixed UTC moment and in ``zone``."""
    clock = {"utc": now_utc}
    monkeypatch.setattr(bsvc, "now_local", REAL_NOW_LOCAL)
    monkeypatch.setattr(bsvc, "today", REAL_TODAY)
    monkeypatch.setattr(bsvc, "utcnow", lambda: clock["utc"])
    async with dbmod.get_session_factory()() as s:
        await settings_service.set_value(s, "timezone", zone)
        await s.commit()
    return clock


async def _rule(env, room: str, **extra: int) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    await env.user("onay@uni.edu.tr", role="ADMIN", approves_for=[{"type": "all"}])
    body = {"entity_type": "room", "entity_id": env.rooms[room], **extra}
    r = await env.client.post("/api/v1/approval-rules", json=body, headers=env.admin)
    assert r.status_code == 201, r.text


@pytest.mark.parametrize(
    ("zone", "day", "offset", "start_utc"),
    [
        ("Europe/Berlin", WINTER, "+01:00", datetime(2026, 2, 19, 7, 30)),
        ("Europe/Berlin", SUMMER, "+02:00", datetime(2026, 4, 16, 6, 30)),
        ("America/New_York", WINTER, "-05:00", datetime(2026, 2, 19, 13, 30)),
        ("Europe/Istanbul", SUMMER, "+03:00", datetime(2026, 4, 16, 5, 30)),
    ],
)
async def test_the_deadline_carries_its_offset_and_the_sweep_expires_at_that_moment(  # type: ignore[no-untyped-def]
    env,  # noqa: F811
    monkeypatch,
    zone,
    day,
    offset,
    start_utc,
):
    await _rule(env, "A102")
    clock = await _live_clock(monkeypatch, zone, start_utc - timedelta(days=1))
    _, ayse = await env.user("ayse@uni.edu.tr")
    r = await env.book(ayse, "A102", day, "P1")
    assert r.status_code == 202, r.text

    async def mine() -> dict:
        return (await env.client.get("/api/v1/approvals/mine", headers=ayse)).json()[0]

    req = await mine()
    assert req["expires_at"] == f"{day.isoformat()}T08:30:00{offset}"
    assert datetime.fromisoformat(req["expires_at"]).utctimetuple()[:5] == start_utc.timetuple()[:5]
    assert req["bookings"][0]["time_start"] == "08:30"
    async with dbmod.get_session_factory()() as s:  # the column keeps its meaning: rows of a running server stay right
        assert (await s.execute(select(ApprovalRequest.expires_at))).scalar_one() == datetime(
            day.year, day.month, day.day, 8, 30
        )
        sent = (await s.execute(select(AuditEvent.after).where(AuditEvent.action == "approval.request"))).scalar_one()
        assert sent["expires_at"] == req["expires_at"]
    clock["utc"] = start_utc - timedelta(minutes=1)
    assert (await approvals_sweeper.sweep_once())["expired"] == 0
    assert (await mine())["status"] == "PENDING"
    clock["utc"] = start_utc
    assert (await approvals_sweeper.sweep_once())["expired"] == 1
    assert (await mine())["status"] == "EXPIRED"


@pytest.mark.parametrize(("day", "offset", "hours"), [(WINTER, "+01:00", 1), (SUMMER, "+02:00", 2)])
async def test_a_hold_has_one_end_for_the_api_the_mail_the_grid_and_the_report(  # type: ignore[no-untyped-def]
    env,  # noqa: F811
    monkeypatch,
    day,
    offset,
    hours,
):
    await _rule(env, "A102", hold_minutes=60)
    eve = day - timedelta(days=1)
    at = datetime(eve.year, eve.month, eve.day, 9, 0)  # wall time of the request
    clock = await _live_clock(monkeypatch, "Europe/Berlin", at - timedelta(hours=hours))
    _, ayse = await env.user("ayse@uni.edu.tr")
    r = await env.book(ayse, "A102", day, "P1")
    assert r.status_code == 202, r.text
    assert r.json()["held_until"] == f"{eve.isoformat()}T10:00:00{offset}"

    async def held_in_report() -> int:
        async with dbmod.get_session_factory()() as s:
            data = await utilisation.room_heatmap(s, term_id=env.term_id, scope="term")
            return int(data["overall"]["total"]["held"])

    async with dbmod.get_session_factory()() as s:
        q = select(NotificationOutbox).where(NotificationOutbox.kind == "approval_submitted")
        mail = (await s.execute(q)).scalars().first()
        assert mail is not None and f"{eve:%d.%m.%Y} 10:00" in mail.body
    clock["utc"] = at + timedelta(minutes=59) - timedelta(hours=hours)
    assert (await approvals_sweeper.sweep_once())["released"] == 0
    assert await held_in_report() == 1
    clock["utc"] = at + timedelta(minutes=60) - timedelta(hours=hours)
    assert await held_in_report() == 0  # the report has no sweep of its own: it reads the clock
    assert (await approvals_sweeper.sweep_once())["released"] == 1


async def test_a_waiting_list_offer_ends_at_the_time_it_says(env, monkeypatch):  # type: ignore[no-untyped-def]  # noqa: F811
    clock = await _live_clock(monkeypatch, "Europe/Berlin", datetime(2026, 4, 15, 8, 0))  # 10:00 in Berlin
    waits._seen.clear()
    _, holder = await env.user("tutan@uni.edu.tr")
    booked = (await env.book(holder, "A102", SUMMER, "P1")).json()
    _, ayse = await env.user("ayse@uni.edu.tr")
    body = {"date": SUMMER.isoformat(), "start_period": 1, "end_period": 1, "room_id": env.rooms["A102"]}
    assert (await env.client.post("/api/v1/bookings/waits", json=body, headers=ayse)).status_code == 201
    await env.client.post(f"/api/v1/bookings/{booked['id']}/cancel", json={}, headers=holder)
    await worker.wait_idle()
    await waits.sweep_once()
    offer = (await env.client.get("/api/v1/bookings/waits", headers=ayse)).json()[0]["offer"]
    assert offer["until"] == "2026-04-15T10:30:00+02:00"
    clock["utc"] = datetime(2026, 4, 15, 8, 29)
    await waits.sweep_once()
    async with dbmod.get_session_factory()() as s:
        assert (await s.execute(select(BookingWait))).scalars().all()
    clock["utc"] = datetime(2026, 4, 15, 8, 30)
    await waits.sweep_once()
    async with dbmod.get_session_factory()() as s:
        assert (await s.execute(select(BookingWait))).scalars().all() == []
    await worker.wait_idle()
