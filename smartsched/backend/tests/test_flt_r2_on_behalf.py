"""Flow-loop round 2, lane BE, GitHub #38: a booking made on someone's behalf. The owner gets ONE in-app notice
(kind ``booking.created_for_you``, "… adınıza rezerve edildi", link to the booking in Rezervasyonlarım) and the
mail; a series keeps RF-11's single ``series_created`` notice; the rows carry ``created_by_id`` /
``created_by_name`` / ``on_behalf``; the audit row records both people.

Real Bahar 2026 data (``tests/crbs_env``; clock Monday 16 Feb 2026 08:00): A 101 is free at P1 on Tuesday 17 Feb,
A 102 at P1 every Thursday."""

from __future__ import annotations

from datetime import date

from tests.crbs_env import env  # noqa: F401

TUE = date(2026, 2, 17)
THU = date(2026, 2, 19)
NOTIFS = "/api/v1/me/notifications"


async def _me(env, headers) -> int:  # type: ignore[no-untyped-def]  # noqa: F811
    return int((await env.client.get("/api/v1/auth/me", headers=headers)).json()["id"])


async def test_38_single_booking_for_someone_else_carries_the_creator_and_tells_the_owner(env):  # noqa: F811
    c = env.client
    tid, teacher = await env.user("p.t@uni.edu.tr", firstname="Pelin", lastname="T.")
    planner_id = await _me(env, env.planner)
    before = len((await c.get(NOTIFS, headers=teacher)).json())
    r = await env.book(env.planner, "A101", TUE, "P1", user_id=tid, notes="Bölüm toplantısı")
    assert r.status_code == 201, r.text
    created = r.json()
    bid = created["id"]
    # the payload names who made it, for whom
    assert created["on_behalf"] is True
    assert created["created_by_id"] == planner_id and created["created_by_name"]
    # Rezervasyonlarım of the owner: the same fields
    mine = (await c.get("/api/v1/bookings/mine", headers=teacher)).json()
    row = next(b for b in mine if b["id"] == bid)
    assert row["is_owner"] is True and row["on_behalf"] is True
    assert row["created_by_id"] == planner_id and row["created_by_name"] == created["created_by_name"]
    # the owner's own booking is not "on behalf"
    own = await env.book(teacher, "A102", THU, "P1")
    assert own.status_code == 201, own.text
    assert own.json()["on_behalf"] is False and own.json()["created_by_id"] == tid
    # ONE in-app notice for the owner, in her words, pointing at the booking
    notes = [x for x in (await c.get(NOTIFS, headers=teacher)).json() if x["booking_id"] == bid]
    assert len(notes) == 1, notes
    note = notes[0]
    assert note["kind"] == "booking.created_for_you"
    assert "adınıza rezerve edildi" in note["title"] and "A 101" in note["title"]
    assert "tarafından" in note["body"]
    assert note["link"] == f"/my-bookings?booking={bid}"
    assert len((await c.get(NOTIFS, headers=teacher)).json()) == before + 1
    # the mail (queued in the outbox; sent when SMTP is configured)
    outbox = (await c.get("/api/v1/booking-admin/outbox", headers=env.admin)).json()
    mails = [o for o in outbox if o["to_email"] == "p.t@uni.edu.tr" and o["booking_id"] == bid]
    assert len(mails) == 1 and "adınıza rezerve edildi" in mails[0]["subject"], mails
    # the audit row records both people
    r = await c.get("/api/v1/audit", params={"entity_type": "booking", "entity_id": bid}, headers=env.admin)
    assert r.status_code == 200, r.text
    ev = next(e for e in r.json()["items"] if e["action"] == "booking.create")
    assert ev["actor_id"] == planner_id and ev["after"]["user_id"] == tid


async def test_38_series_for_someone_else_tells_the_owner_once_naming_the_count(env):  # noqa: F811
    c = env.client
    tid, teacher = await env.user("seri.sahibi@uni.edu.tr")
    before = len((await c.get(NOTIFS, headers=teacher)).json())
    r = await c.post(
        "/api/v1/bookings/recurring",
        json={
            "room_id": env.rooms["A102"],
            "date": THU.isoformat(),
            "period_id": env.periods["P1"],
            "start": "session",
            "end": "session",
            "user_id": tid,
        },
        headers=env.planner,
    )
    assert r.status_code in (200, 201), r.text
    out = r.json()
    assert len(out["created"]) > 3
    assert all(b["on_behalf"] is True and b["created_by_id"] for b in out["created"])
    # ONE notice for the owner: RF-11's ``series_created`` ("sizin için … her Perşembe P1"), every date listed
    notes = (await c.get(NOTIFS, headers=teacher)).json()
    assert len(notes) == before + 1, [n["kind"] for n in notes]
    note = notes[0]
    assert note["kind"] == "series.created" and note["data"]["actor"]["id"] != tid
    assert "sizin için" in note["body"] and note["body"].count("A 102, ") == len(out["created"])
    assert note["link"].startswith(f"/bookings/mine?series={out['series_id']}&booking=")
