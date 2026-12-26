"""W3E-20: a published timetable takes the room of a booking; its owner hears about it once and accepts a suggested
room with one tap (``tests/crbs_env``, the real Bahar 2026 board; invented people)."""

from __future__ import annotations

from datetime import date

from app.core import db as dbmod
from app.models import ApprovalRequest, Booking, BookingSlot, InAppNotification
from app.models.conflicts import BookingConflict
from sqlalchemy import func, select

from tests.crbs_env import env  # noqa: F401
from tests.test_wave2_conflicts import _board_slots, _unpublish

MINE = "/api/v1/bookings/conflicts/mine"


async def _displace(env, headers, n: int = 1) -> list[int]:  # type: ignore[no-untyped-def]  # noqa: F811
    """``n`` bookings of ``headers`` on slots the unpublished board holds, then the board is published."""
    await _unpublish(env.run_id)
    by_id = {v: k for k, v in env.rooms.items()}
    made: list[int] = []
    for rid, d, p in await _board_slots(env.run_id, date(2026, 2, 17), date(2026, 3, 13)):
        if len(made) == n:
            break
        r = await env.book(headers, by_id[rid], d, f"P{p}", confirm_unpublished=True, headcount=20)
        if r.status_code == 201:
            made.append(r.json()["id"])
    assert len(made) == n
    r = await env.client.post(f"/api/v1/runs/{env.run_id}/activate", headers=env.planner)
    assert r.status_code == 200, r.text
    return made


async def _booking(bid: int) -> tuple[Booking, int]:
    async with dbmod.get_session_factory()() as s:
        b = await s.get(Booking, bid)
        assert b is not None
        q = select(func.count()).select_from(BookingSlot).where(BookingSlot.booking_id == bid)
        return b, int((await s.execute(q)).scalar_one())


async def test_owner_is_told_once_and_accepts_with_one_tap(env):  # noqa: F811
    c = env.client
    uid, owner = await env.user("p.teacher@uni.edu.tr", firstname="P.", lastname="T.")
    _, other = await env.user("r.teacher@uni.edu.tr", firstname="R.", lastname="S.")
    first, second = await _displace(env, owner, 2)
    async with dbmod.get_session_factory()() as s:
        q = select(InAppNotification).where(InAppNotification.kind == "booking.displaced")
        (note,) = (await s.execute(q)).scalars()
        assert note.user_id == uid and note.title.endswith(": 2") and note.link == "/my-bookings"
        assert note.data is not None and note.data["booking_ids"] == [first, second]
    assert (await c.get(MINE)).status_code == 401
    assert (await c.get(MINE, headers=other)).json() == {"items": [], "more": 0}
    items = (await c.get(MINE, headers=owner)).json()["items"]
    assert [i["booking_ids"] for i in items] == [[first], [second]]
    item = next(i for i in items if i["suggestion"])
    room, bid = item["suggestion"], item["booking_ids"][0]
    assert room["mode"] == "book" and room["reason"]["tr"]
    body = {"conflict_id": item["conflict_id"], "room_id": room["room_id"]}
    # nobody else can move it, and only a room that is offered now is accepted
    assert (await c.post(f"{MINE}/accept", json=body, headers=other)).status_code == 404
    b, _ = await _booking(bid)
    r = await c.post(f"{MINE}/accept", json={**body, "room_id": b.room_id}, headers=owner)
    assert r.status_code == 409 and r.json()["detail"]["message_tr"].startswith("Önerilen derslik")
    r = await c.post(f"{MINE}/accept", json=body, headers=owner)
    assert r.status_code == 200 and r.json()["status"] == "BOOKED", r.text
    b, slots = await _booking(bid)
    assert b.room_id == room["room_id"] and b.status == "BOOKED" and slots == b.end_period - b.start_period + 1
    async with dbmod.get_session_factory()() as s:
        conf = await s.get(BookingConflict, item["conflict_id"])
        assert conf is not None and conf.status == "RESOLVED" and conf.resolved_by == uid
        kinds = (await s.execute(select(InAppNotification.kind).where(InAppNotification.user_id == uid))).scalars()
        assert "booking.conflict_resolved" not in set(kinds)  # no digest about one's own tap
    # done: a second tap finds nothing to do, and scanning again does not tell the owner again
    assert (await c.post(f"{MINE}/accept", json=body, headers=owner)).status_code == 404
    r = await c.post(f"/api/v1/bookings/conflicts/{env.run_id}/detect", headers=env.planner)
    assert r.status_code == 200 and r.json()["new"] == 0
    left = (await c.get(MINE, headers=owner)).json()["items"]
    assert len(left) == 1


async def test_a_room_that_needs_approval_becomes_a_request(env):  # noqa: F811
    c = env.client
    await env.user("a.admin@uni.edu.tr", role="ADMIN", firstname="A.", lastname="B.", approves_for=[{"type": "all"}])
    _, owner = await env.user("p.teacher@uni.edu.tr", firstname="P.", lastname="T.")
    (bid,) = await _displace(env, owner)
    r = await c.put("/api/v1/org/settings", json={"approval_mode": "all"}, headers=env.admin)
    assert r.status_code == 200, r.text
    (item,) = (await c.get(MINE, headers=owner)).json()["items"]
    assert item["suggestion"]["mode"] == "request"
    body = {"conflict_id": item["conflict_id"], "room_id": item["suggestion"]["room_id"]}
    r = await c.post(f"{MINE}/accept", json=body, headers=owner)
    assert r.status_code == 200 and r.json()["status"] == "PENDING", r.text
    b, _ = await _booking(bid)
    assert b.status == "PENDING" and b.room_id == item["suggestion"]["room_id"]
    async with dbmod.get_session_factory()() as s:
        (req,) = (await s.execute(select(ApprovalRequest).where(ApprovalRequest.booking_id == bid))).scalars()
        assert req.status == "PENDING" and req.room_id == b.room_id
