"""W3E-17: an approver refuses or approves single dates of a recurring request (tests/crbs_env, Bahar 2026: A 102 is
free at P1 every Thursday; the clock says Monday 16 Feb 2026 08:00). Invented people."""

from __future__ import annotations

from app.core import db as dbmod
from app.models import Booking, BookingSlot, InAppNotification
from sqlalchemy import func, select

from tests.crbs_env import env  # noqa: F401

APPR = "/api/v1/approvals"
ALL = [{"type": "all"}]
DATES = ["2026-02-19", "2026-02-26", "2026-03-05", "2026-03-12"]


async def _setup(env, *steps):  # type: ignore[no-untyped-def]  # noqa: F811
    body0 = {"entity_type": "room", "entity_id": env.rooms["A102"]}
    body: dict[str, object] = {**body0, "hold_minutes": 600}
    if steps:
        body["steps"] = [{"approvers": {"type": "users", "ids": [uid]}, "min_approvals": 1} for uid in steps]
    r = await env.client.post("/api/v1/approval-rules", json=body, headers=env.admin)
    assert r.status_code == 201, r.text
    uid, asker = await env.user("p.teacher@uni.edu.tr", firstname="P.", lastname="T.")
    r = await env.client.post(
        "/api/v1/room-admin/acl",
        json={**body0, "context_type": "user", "context_id": uid, "permissions": ["book_recur.request"]},
        headers=env.admin,
    )
    assert r.status_code < 300, r.text
    r = await env.client.post(
        "/api/v1/bookings/recurring",
        json={
            "room_id": env.rooms["A102"],
            "period_id": env.periods["P1"],
            "date": DATES[0],
            "start": DATES[0],
            "end": DATES[-1],
        },
        headers=asker,
    )
    assert r.status_code == 202, r.text
    (req,) = (await env.client.get(f"{APPR}/mine", headers=asker)).json()
    return req["id"], uid, asker


def _status(out: dict) -> dict[str, str]:
    return {b["date"]: b["status"] for b in out["bookings"]}


async def _notes(uid: int, kind: str) -> list[InAppNotification]:
    async with dbmod.get_session_factory()() as s:
        q = select(InAppNotification).where(InAppNotification.user_id == uid, InAppNotification.kind == kind)
        return list((await s.execute(q.order_by(InAppNotification.id))).scalars())


async def _held_slots() -> int:
    async with dbmod.get_session_factory()() as s:
        q = select(func.count()).select_from(BookingSlot).join(Booking, Booking.id == BookingSlot.booking_id)
        return int((await s.execute(q.where(Booking.status == "PENDING"))).scalar_one())


async def test_refuse_one_date_then_approve_the_rest(env):  # noqa: F811
    c = env.client
    _, boss = await env.user(
        "a.admin@uni.edu.tr", role="ADMIN", firstname="A.", lastname="B.", approves_for=[{"type": "all"}]
    )
    rid, uid, _ = await _setup(env)
    held = await _held_slots()
    # a date that is not in the series, and a refusal without a reason
    r = await c.post(
        f"{APPR}/{rid}/decide", json={"decision": "reject", "instances": ["2026-04-02"], "reason": "x"}, headers=boss
    )
    assert r.status_code == 422 and r.json()["detail"]["code"] == "instances"
    r = await c.post(f"{APPR}/{rid}/decide", json={"decision": "reject", "instances": [DATES[1]]}, headers=boss)
    assert r.status_code == 422 and r.json()["detail"]["code"] == "reason_required"
    r = await c.post(
        f"{APPR}/{rid}/decide",
        json={"decision": "reject", "instances": [DATES[1]], "reason_code": "room_unavailable", "reason": "Bakım var"},
        headers=boss,
    )
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["status"] == "PENDING" and out["reason"] is None  # the request itself stays open
    assert _status(out) == dict(zip(DATES, ["PENDING", "REJECTED", "PENDING", "PENDING"], strict=True))
    assert out["decisions"][-1]["note"] == "26.02.2026: Bakım var"
    assert await _held_slots() < held  # the refused date is free for others
    (note,) = await _notes(uid, "approval.rejected")
    assert note.data is not None and note.data["dates"] == [DATES[1]] and note.data["status"] == "PENDING"
    assert "Bakım var" in note.body and "kalan 3 tarihi hâlâ onay bekliyor" in note.body
    # refusing another date is a second notice
    r = await c.post(
        f"{APPR}/{rid}/decide",
        json={"decision": "reject", "instances": [DATES[2]], "reason_code": "capacity"},
        headers=boss,
    )
    assert r.status_code == 200 and len(await _notes(uid, "approval.rejected")) == 2
    # approving books what is left, and the notice names what was booked and what was not
    r = await c.post(f"{APPR}/{rid}/decide", json={"decision": "approve"}, headers=boss)
    assert r.status_code == 200 and r.json()["status"] == "APPROVED", r.text
    assert _status(r.json()) == dict(zip(DATES, ["BOOKED", "REJECTED", "REJECTED", "BOOKED"], strict=True))
    (ok,) = await _notes(uid, "approval.approved")
    assert ok.data is not None and ok.data["dates"] == [DATES[0], DATES[3]]
    assert "Onaylanmayan tarihler: 26.02.2026, 05.03.2026" in ok.body


async def test_refusing_every_date_closes_the_request(env):  # noqa: F811
    _, boss = await env.user(
        "a.admin@uni.edu.tr", role="ADMIN", firstname="A.", lastname="B.", approves_for=[{"type": "all"}]
    )
    rid, _uid, _ = await _setup(env)
    r = await env.client.post(
        f"{APPR}/{rid}/decide",
        json={"decision": "reject", "instances": DATES, "reason_code": "capacity"},
        headers=boss,
    )
    assert r.status_code == 200 and r.json()["status"] == "REJECTED", r.text


async def test_the_first_step_choice_holds_for_the_next_step(env):  # noqa: F811
    c = env.client
    one, first = await env.user("a.admin@uni.edu.tr", role="ADMIN", firstname="A.", lastname="B.", approves_for=ALL)
    two, second = await env.user("c.admin@uni.edu.tr", role="ADMIN", firstname="C.", lastname="D.", approves_for=ALL)
    rid, _uid, _ = await _setup(env, one, two)
    r = await c.post(f"{APPR}/{rid}/decide", json={"decision": "approve", "instances": DATES[:2]}, headers=first)
    assert r.status_code == 200 and r.json()["step"] == 2, r.text
    assert _status(r.json()) == dict(zip(DATES, ["PENDING", "PENDING", "REJECTED", "REJECTED"], strict=True))
    r = await c.post(f"{APPR}/{rid}/decide", json={"decision": "approve"}, headers=second)
    assert _status(r.json()) == dict(zip(DATES, ["BOOKED", "BOOKED", "REJECTED", "REJECTED"], strict=True)), r.text
