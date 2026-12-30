"""W3E-23 waiting list of full slots (app/services/booking_waits.py), on the real Bahar data (``tests/crbs_env``).

Clock: Monday 16 Feb 2026 08:00. A 201, A 202 and A 203 are free on Wednesday 18 Feb at P3-P5."""

from __future__ import annotations

from datetime import date, datetime

import pytest
from app.core import db as dbmod
from app.models import Booking, BookingWait, InAppNotification, NotificationOutbox, User
from app.services import booking_waits as waits
from app.services import kvkk
from app.workers import integrations as worker
from sqlalchemy import select

from tests.crbs_env import env  # noqa: F401
from tests.test_crbs_fixes_bookings import _custom_role

WED = date(2026, 2, 18)
URL = "/api/v1/bookings/waits"


@pytest.fixture(autouse=True)
async def _quiet_worker():  # type: ignore[no-untyped-def]
    """No sweep of one test outlives its database."""
    waits._seen.clear()
    yield
    await worker.wait_idle()


async def _sweep() -> dict[str, int]:
    await worker.wait_idle()  # the sweep a change kicked
    return await waits.sweep_once()


def _slot(env, room: str | None = "A201", start: int = 3, end: int = 3, **extra: object) -> dict[str, object]:  # type: ignore[no-untyped-def]  # noqa: F811
    room_id = env.rooms[room] if room else None
    return {"date": WED.isoformat(), "start_period": start, "end_period": end, "room_id": room_id, **extra}


async def _join(env, headers, **kw):  # type: ignore[no-untyped-def]  # noqa: F811
    return await env.client.post(URL, json=_slot(env, **kw), headers=headers)


async def _mine(env, headers) -> list[dict]:  # type: ignore[no-untyped-def]  # noqa: F811
    r = await env.client.get(URL, headers=headers)
    assert r.status_code == 200, r.text
    return list(r.json())


async def _bell(user_id: int) -> list[InAppNotification]:
    async with dbmod.get_session_factory()() as s:
        q = select(InAppNotification).where(
            InAppNotification.user_id == user_id, InAppNotification.kind == "waitlist.offer"
        )
        return list((await s.execute(q.order_by(InAppNotification.id))).scalars())


async def _full(env, room: str = "A201", periods: tuple[str, ...] = ("P3",)) -> tuple[dict, list[int]]:  # type: ignore[no-untyped-def]  # noqa: F811
    _, holder = await env.user(f"tutan-{room.lower()}@uni.edu.tr")
    ids = []
    for p in periods:
        r = await env.book(holder, room, WED, p)
        assert r.status_code == 201, r.text
        ids.append(r.json()["id"])
    return holder, ids


async def _cancel(env, headers, booking_id: int) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    r = await env.client.post(f"/api/v1/bookings/{booking_id}/cancel", json={}, headers=headers)
    assert r.status_code == 200, r.text


async def _held_request(env) -> tuple[dict, int]:  # type: ignore[no-untyped-def]  # noqa: F811
    """A 201 needs approval and an open request holds it for an hour."""
    r = await env.client.post(
        "/api/v1/approval-rules",
        json={"entity_type": "room", "entity_id": env.rooms["A201"], "hold_minutes": 60},
        headers=env.admin,
    )
    assert r.status_code == 201, r.text
    _, asker = await env.user("isteyen@uni.edu.tr")
    b = await env.book(asker, "A201", WED, "P3")
    assert b.status_code == 202, b.text
    return asker, b.json()["id"]


async def test_a_cancelled_booking_is_offered_and_one_tap_books_it(env):  # noqa: F811
    holder, (bid,) = await _full(env)
    uid, a = await env.user("sira-a@uni.edu.tr")
    r = await _join(env, a)
    assert r.status_code == 201, r.text
    row = r.json()
    assert row["room_name"] and row["offer"] is None
    again = await _join(env, a)
    assert again.status_code == 200 and again.json()["id"] == row["id"]
    assert (await _sweep())["offered"] == 0 and await _bell(uid) == []

    await _cancel(env, holder, bid)
    await worker.wait_idle()  # the change itself starts the sweep: no wait for the next minute
    (item,) = await _mine(env, a)
    assert item["offer"] == {
        "room_id": env.rooms["A201"],
        "room_name": row["room_name"],
        "until": "2026-02-16T08:30:00+03:00",
        "action": "book",
    }
    (bell,) = await _bell(uid)
    assert "Boşaldı" in bell.title and "ilk alan kazanır" in bell.body and "08:30" in bell.body
    assert bell.link == "/my-bookings"
    async with dbmod.get_session_factory()() as s:  # nothing is booked or held for them
        assert (await s.execute(select(Booking.id).where(Booking.user_id == uid))).first() is None
        assert (await s.execute(select(NotificationOutbox).where(NotificationOutbox.kind == "waitlist_offer"))).first()

    r = await env.client.post(f"{URL}/{row['id']}/take", json={}, headers=a)
    assert r.status_code == 201, r.text
    assert r.json()["status"] == "BOOKED" and len(r.json()["booking_ids"]) == 1
    assert await _mine(env, a) == []
    assert len(await _bell(uid)) == 1


async def test_an_offer_that_runs_out_goes_to_the_next_person(env):  # noqa: F811
    holder, (bid,) = await _full(env)
    (ua, a), (ub, b) = await env.user("sira-a@uni.edu.tr"), await env.user("sira-b@uni.edu.tr")
    first = (await _join(env, a)).json()["id"]
    await _join(env, b)
    await _cancel(env, holder, bid)
    await _sweep()
    assert len(await _bell(ua)) == 1 and await _bell(ub) == []  # one person at a time
    env.set_now(datetime(2026, 2, 16, 8, 29))
    assert await _sweep() == {"offered": 0, "ended": 0, "returned": 0}
    env.set_now(datetime(2026, 2, 16, 8, 30))
    r = await env.client.post(f"{URL}/{first}/take", json={}, headers=a)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "offer_over"
    assert await _sweep() == {"offered": 1, "ended": 1, "returned": 0}
    assert await _mine(env, a) == [] and len(await _bell(ub)) == 1


async def test_the_first_to_take_it_wins_and_the_other_keeps_the_place(env):  # noqa: F811
    holder, (bid,) = await _full(env)
    ua, a = await env.user("sira-a@uni.edu.tr")
    _, c = await env.user("hizli-c@uni.edu.tr")
    wid = (await _join(env, a)).json()["id"]
    await _cancel(env, holder, bid)
    await _sweep()
    taken = await env.book(c, "A201", WED, "P3")  # the slot is not held for A
    assert taken.status_code == 201
    r = await env.client.post(f"{URL}/{wid}/take", json={}, headers=a)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "slot_taken"
    assert "yeriniz duruyor" in r.json()["detail"]["message_tr"]
    await _sweep()
    (item,) = await _mine(env, a)
    assert item["id"] == wid and item["offer"] is None
    env.set_now(datetime(2026, 2, 16, 9, 0))
    await _cancel(env, c, taken.json()["id"])
    await _sweep()
    assert (await _mine(env, a))[0]["offer"]["until"] == "2026-02-16T09:30:00+03:00" and len(await _bell(ua)) == 2


async def test_taking_a_room_that_needs_approval_sends_a_request(env):  # noqa: F811
    holder, (bid,) = await _full(env)
    r = await env.client.put("/api/v1/org/settings", json={"approval_mode": "all"}, headers=env.admin)
    assert r.status_code == 200, r.text
    ua, a = await env.user("sira-a@uni.edu.tr")
    wid = (await _join(env, a)).json()["id"]
    await _cancel(env, holder, bid)
    await _sweep()
    assert (await _mine(env, a))[0]["offer"]["action"] == "request"
    async with dbmod.get_session_factory()() as s:
        mail = (await s.execute(select(NotificationOutbox).where(NotificationOutbox.kind == "waitlist_offer"))).scalar()
        assert mail is not None and "onay" in mail.body
    r = await env.client.post(f"{URL}/{wid}/take", json={}, headers=a)
    assert r.status_code == 202 and r.json()["status"] == "PENDING"
    assert await _mine(env, a) == []


async def test_a_withdrawn_request_and_a_moved_booking_free_the_slot_too(env):  # noqa: F811
    asker, _bid = await _held_request(env)
    ua, a = await env.user("sira-a@uni.edu.tr")
    r = await _join(env, a)
    assert r.status_code == 201, r.text
    (req,) = (await env.client.get("/api/v1/approvals/mine", headers=asker)).json()
    r = await env.client.post(f"/api/v1/approvals/{req['id']}/withdraw", json={}, headers=asker)
    assert r.status_code == 200, r.text
    await _sweep()
    assert len(await _bell(ua)) == 1

    held = await env.book(env.admin, "A202", WED, "P4")
    ub, b = await env.user("sira-b@uni.edu.tr")
    r = await _join(env, b, room="A202", start=4, end=4)
    assert r.status_code == 201, r.text
    r = await env.client.put(
        f"/api/v1/bookings/{held.json()['id']}", json={"room_id": env.rooms["A203"]}, headers=env.admin
    )
    assert r.status_code == 200, r.text
    await _sweep()
    assert len(await _bell(ub)) == 1


async def test_a_span_is_taken_whole(env):  # noqa: F811
    holder, (bid,) = await _full(env, periods=("P4",))
    _, a = await env.user("sira-a@uni.edu.tr")
    wid = (await _join(env, a, start=3, end=5)).json()["id"]
    await _cancel(env, holder, bid)
    await _sweep()
    r = await env.client.post(f"{URL}/{wid}/take", json={}, headers=a)
    assert r.status_code == 201 and len(r.json()["booking_ids"]) == 3


async def test_overlapping_waits_never_get_the_same_room_twice(env):  # noqa: F811
    holder, ids = await _full(env, periods=("P3", "P4"))
    (ua, a), (ub, b) = await env.user("sira-a@uni.edu.tr"), await env.user("sira-b@uni.edu.tr")
    assert (await _join(env, a, start=3, end=4)).status_code == 201
    assert (await _join(env, b, start=4, end=5)).status_code == 201
    for i in ids:
        await _cancel(env, holder, i)
    await _sweep()
    assert len(await _bell(ua)) == 1 and await _bell(ub) == []


async def test_any_room_waits_for_one_that_fits_the_search(env):  # noqa: F811
    c = env.client
    _, a = await env.user("sira-a@uni.edu.tr")
    find = {"date": WED.isoformat(), "start": 3, "duration_periods": 1, "include_busy": False}
    free = [r for r in (await c.post("/api/v1/rooms/find", json=find, headers=a)).json()["results"]]
    big = max(r["capacity"] for r in free)
    r = await _join(env, a, room=None, headcount=big)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "room_free"
    _, holder = await env.user("tutan@uni.edu.tr")
    code_of = {v: k for k, v in env.rooms.items()}
    held = {}
    for room in [x for x in free if x["capacity"] >= big]:
        b = await env.book(holder, code_of[room["room_id"]], WED, "P3")
        assert b.status_code == 201, b.text
        held[room["room_id"]] = b.json()["id"]
    r = await _join(env, a, room=None, headcount=big)
    assert r.status_code == 201 and r.json()["room_name"] is None
    room_id, bid = next(iter(held.items()))
    await _cancel(env, holder, bid)
    await _sweep()
    assert (await _mine(env, a))[0]["offer"]["room_id"] == room_id


async def test_only_people_who_may_book_the_room_can_wait_for_it(env):  # noqa: F811
    holder, (bid,) = await _full(env)
    looker = await _custom_role(env, "Yalnız bakan", ["room.view"])
    _, v = await env.user("bakan@uni.edu.tr", role=None, role_id=looker)
    r = await _join(env, v)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "cannot_wait"
    # somebody who loses the right while waiting is passed over
    both = await _custom_role(env, "Rezervasyoncu", ["room.view", "book_single.create"])
    ua, a = await env.user("sira-a@uni.edu.tr", role=None, role_id=both)
    ub, b = await env.user("sira-b@uni.edu.tr")
    assert (await _join(env, a)).status_code == 201 and (await _join(env, b)).status_code == 201
    r = await env.client.put(f"/api/v1/users/{ua}", json={"role_id": looker}, headers=env.admin)
    assert r.status_code == 200, r.text
    await _cancel(env, holder, bid)
    await _sweep()
    assert await _bell(ua) == [] and len(await _bell(ub)) == 1


async def test_limit_past_free_and_foreign_rows(env):  # noqa: F811
    _, a = await env.user("sira-a@uni.edu.tr")
    _, b = await env.user("sira-b@uni.edu.tr")
    r = await _join(env, a)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "room_free"
    env.set_now(datetime(2026, 2, 18, 12, 0))
    r = await _join(env, a)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "past"
    env.set_now(datetime(2026, 2, 16, 8, 0))
    await _full(env, periods=("P3", "P4", "P5"))
    await _full(env, "A202", periods=("P3", "P4", "P5"))
    mine = []
    for room, p in (("A201", 3), ("A201", 4), ("A201", 5), ("A202", 3), ("A202", 4)):
        r = await _join(env, a, room=room, start=p, end=p)
        assert r.status_code == 201, r.text
        mine.append(r.json()["id"])
    r = await _join(env, a, room="A202", start=5, end=5)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "wait_limit"
    assert "En çok 5 saat" in r.json()["detail"]["message_tr"]
    # one tap leaves; nobody touches another person's row
    assert await _mine(env, b) == []
    assert (await env.client.delete(f"{URL}/{mine[0]}", headers=b)).status_code == 404
    assert (await env.client.post(f"{URL}/{mine[0]}/take", json={}, headers=b)).status_code == 404
    assert (await env.client.delete(f"{URL}/{mine[0]}", headers=a)).status_code == 204
    assert len(await _mine(env, a)) == 4


async def test_the_wait_ends_when_the_person_books_elsewhere_or_the_slot_starts(env):  # noqa: F811
    holder, (bid,) = await _full(env)
    _, a = await env.user("sira-a@uni.edu.tr")
    ub, b = await env.user("sira-b@uni.edu.tr")
    await _join(env, a)
    await _join(env, b)
    await _cancel(env, holder, bid)
    await _sweep()
    assert (await env.book(a, "A201", WED, "P3")).status_code == 201  # on the grid, not through the offer
    await _sweep()
    assert await _mine(env, a) == [] and len(await _mine(env, b)) == 1
    env.set_now(datetime(2026, 2, 18, 12, 0))
    await _sweep()
    async with dbmod.get_session_factory()() as s:
        assert list((await s.execute(select(BookingWait))).scalars()) == []


async def test_the_time_to_answer_starts_in_the_morning_and_ends_with_the_slot(env):  # noqa: F811
    uid, headers = await env.user("sira-a@uni.edu.tr")
    start = datetime(2026, 2, 18, 10, 10)
    async with dbmod.get_session_factory()() as s:

        async def until(now: datetime) -> datetime:
            return await waits.offer_until(s, uid, now, start)

        assert await until(datetime(2026, 2, 16, 14, 0)) == datetime(2026, 2, 16, 14, 30)
        assert await until(datetime(2026, 2, 16, 23, 0)) == datetime(2026, 2, 17, 8, 30)
        assert await until(datetime(2026, 2, 17, 5, 0)) == datetime(2026, 2, 17, 8, 30)
        assert await until(datetime(2026, 2, 18, 9, 55)) == start
    r = await env.client.put(
        "/api/v1/me/notification-preferences",
        json={"quiet": {"enabled": True, "start": "20:00", "end": "09:00"}},
        headers=headers,
    )
    assert r.status_code == 200, r.text
    async with dbmod.get_session_factory()() as s:
        got = await waits.offer_until(s, uid, datetime(2026, 2, 16, 21, 0), start)
        assert got == datetime(2026, 2, 17, 9, 30)


async def test_export_and_erasure_cover_the_waiting_list(env):  # noqa: F811
    await _full(env)
    uid, a = await env.user("sira-a@uni.edu.tr")
    await _join(env, a)
    async with dbmod.get_session_factory()() as s:
        user = await s.get(User, uid)
        data = await kvkk.export_data(s, user)
        text = str(data)
        assert "booking_waits" in text and WED.isoformat() in text
        admin = (await s.execute(select(User).where(User.role == "ADMIN"))).scalars().first()
        out = await kvkk.erase_user(s, admin, user)
        await s.commit()
        assert "booking_waits" in str(out)
        assert list((await s.execute(select(BookingWait))).scalars()) == []


async def test_a_hold_that_runs_out_is_offered(env):  # noqa: F811
    """The hold ends without any booking event: the minute sweep sees the free slot."""
    await _held_request(env)
    ua, a = await env.user("sira-a@uni.edu.tr")
    assert (await _join(env, a)).status_code == 201
    env.set_now(datetime(2026, 2, 16, 9, 1))
    from app.workers import approvals_sweeper

    await approvals_sweeper.sweep_once()
    await _sweep()
    assert len(await _bell(ua)) == 1
