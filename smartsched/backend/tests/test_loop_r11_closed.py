"""Flow loop round 11: one answer to "can this person book here, and if not, why" (``app.services.bookable``).

* #276: a day a rule closes (a blackout) read as an open day: the grid gave no reason and no next day, the date list
  called it open and find-room said "1/1 tarih açık";
* #277: under quiet hours nothing named the hours that are missing, and find-room offered to wait for them;
* #282: the message about one decided request of a submission did not say that the others still wait.

Real Bahar 2026 data (``tests/crbs_env``; clock Monday 16 Feb 2026 08:00)."""

from __future__ import annotations

from datetime import date

import pytest
from app.api.v1 import find_room as find_api
from app.core import db as dbmod
from app.models import InAppNotification, NotificationOutbox, Room, RoomGroup
from sqlalchemy import event, select
from sqlalchemy.engine import Engine

from tests.crbs_env import env  # noqa: F401
from tests.wave2_support import free_rooms

GRID, DATES, FIND = "/api/v1/bookings/grid", "/api/v1/bookings/dates", "/api/v1/rooms/find"
WED, THU, FRI = date(2026, 2, 18), date(2026, 2, 19), date(2026, 2, 20)
EVENING = {"weekdays": [1, 2, 3, 4, 5, 6, 7], "start": "18:00", "end": "23:59"}


@pytest.fixture
def statements():  # type: ignore[no-untyped-def]
    """``await statements(call)``: how many SQL statements the call sent."""

    async def count(call) -> int:  # type: ignore[no-untyped-def]
        sent: list[str] = []

        def note(_conn, _cur, statement, *_rest) -> None:  # type: ignore[no-untyped-def]
            sent.append(statement)

        event.listen(Engine, "before_cursor_execute", note)
        try:
            await call
        finally:
            event.remove(Engine, "before_cursor_execute", note)
        return len(sent)

    return count


async def _policy(env, **body):  # type: ignore[no-untyped-def]  # noqa: F811
    r = await env.client.post("/api/v1/booking-policies", json={"name": "Kural", **body}, headers=env.admin)
    assert r.status_code == 201, r.text
    return r.json()


async def _get(env, url, headers, **params):  # type: ignore[no-untyped-def]  # noqa: F811
    r = await env.client.get(url, params=params, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def _find(env, headers, **body):  # type: ignore[no-untyped-def]  # noqa: F811
    find_api.FIND_LIMIT.reset()
    r = await env.client.post(FIND, json=body, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


# --------------------------------------------------------------------------------------------- #276: a closed day


async def test_a_blackout_closes_the_day_for_every_screen_with_the_same_reason(env):  # noqa: F811
    _, ayse = await env.user("ayse.yilmaz@uni.edu.tr")
    await _policy(env, name="Bakım", blackouts=[{"from": "2026-02-18", "to": "2026-02-19", "label": "Bakım"}])
    want = {"reason": "blackout", "tr": "Kapalı: Bakım", "en": "Closed: Bakım", "name": "Bakım"}

    grid = await _get(env, GRID, ayse, display="day", date=WED.isoformat())
    (day,) = grid["dates"]
    assert day["closed"] == want
    # the arrow still walks day by day, the button of the closed day jumps over the second closed day
    assert grid["nav"]["next"] == "2026-02-19" and grid["nav"]["next_open"] == "2026-02-20"

    dates = await _get(env, DATES, ayse, **{"from": "2026-02-18", "to": "2026-02-20"})
    assert [(d["date"], d["open"], d["closed"]) for d in dates["dates"]] == [
        ("2026-02-18", False, want),
        ("2026-02-19", False, want),
        ("2026-02-20", True, None),
    ]
    assert dates["dates"][0]["reason"] == "blackout" and dates["next_open"] == "2026-02-20"

    out = await _find(env, ayse, date=WED.isoformat(), start="10:10", end="10:50", headcount=20)
    assert out["summary"]["open_dates"] == 0 and "0/1 tarih açık" in out["summary"]["text_tr"]
    (closed,) = out["closed_dates"]
    assert closed["reason"] == "blackout" and closed["label"] == {"tr": want["tr"], "en": want["en"]}
    assert out["next_open"] == "2026-02-20" and out["waitable"] is False


async def test_a_blackout_binds_only_whom_it_names(env):  # noqa: F811
    """The administrator is above the rules, and a rule for one kind of room leaves the day open."""
    _, ayse = await env.user("ayse.yilmaz@uni.edu.tr")
    await _policy(env, name="TIP", scope_type="tag", tag="TIP", blackouts=[{"from": "2026-02-18", "label": "Sayım"}])
    grid = await _get(env, GRID, ayse, display="day", date=WED.isoformat())
    assert grid["dates"][0]["closed"] is None and grid["nav"]["next_open"] is None
    # that one room is closed on its own page
    one = await _get(env, GRID, ayse, display="room", date=WED.isoformat(), room_id=env.rooms["A201"])
    assert {d["date"]: d["closed"]["name"] for d in one["dates"] if d["closed"]} == {"2026-02-18": "Sayım"}
    (note,) = [x for x in grid["rules"] if x["rule"] == "blackout"]
    assert env.rooms["A201"] in note["room_ids"] and env.rooms["A102"] not in note["room_ids"]
    assert note["everywhere"] is False
    await _policy(env, name="Bakım", blackouts=[{"from": "2026-02-19", "label": "Bakım"}])
    dates = await _get(env, DATES, env.admin, **{"from": "2026-02-19", "to": "2026-02-19"})
    assert dates["dates"][0]["open"] is True
    grid = await _get(env, GRID, env.admin, display="day", date=THU.isoformat())
    assert grid["dates"][0]["closed"] is None


async def test_the_next_open_day_of_a_holiday_jumps_over_a_blackout(env):  # noqa: F811
    _, ayse = await env.user("ayse.yilmaz@uni.edu.tr")
    r = await env.client.post(
        "/api/v1/holidays",
        json={"term_id": env.term_id, "name": "Resmi tatil", "date_start": "2026-02-18", "date_end": "2026-02-18"},
        headers=env.admin,
    )
    assert r.status_code == 201, r.text
    await _policy(env, name="Bakım", blackouts=[{"from": "2026-02-19", "label": "Bakım"}])
    grid = await _get(env, GRID, ayse, display="day", date=WED.isoformat())
    assert grid["dates"][0]["closed"]["reason"] == "holiday"
    assert grid["dates"][0]["closed"]["tr"] == "Tatil: Resmi tatil"
    assert grid["nav"]["next_open"] == "2026-02-20"


async def test_the_week_of_one_room_names_every_closed_day(env):  # noqa: F811
    _, ayse = await env.user("ayse.yilmaz@uni.edu.tr")
    await _policy(env, name="Bakım", blackouts=[{"from": "2026-02-19", "label": "Bakım"}])
    grid = await _get(env, GRID, ayse, display="room", date=WED.isoformat(), room_id=env.rooms["A102"])
    shut = {d["date"]: d["closed"]["name"] for d in grid["dates"] if d["closed"]}
    assert shut == {"2026-02-19": "Bakım"}


# --------------------------------------------------------------------------------------------- #277: closed hours


async def test_quiet_hours_are_named_and_do_not_close_the_day(env):  # noqa: F811
    _, ayse = await env.user("ayse.yilmaz@uni.edu.tr")
    await _policy(env, name="Akşam", quiet_hours=[EVENING])
    grid = await _get(env, GRID, ayse, display="day", date=WED.isoformat())
    assert grid["dates"][0]["closed"] is None
    (note,) = grid["rules"]
    names = {p["id"]: p["name"] for p in grid["periods"]}
    assert note["rule"] == "quiet_hours" and note["everywhere"] is True and note["date"] == "2026-02-18"
    assert [names[i] for i in note["period_ids"]] == ["P13", "P14", "P15", "P16", "P17", "P18"]
    assert note["tr"] and note["en"] and note["tr"] != note["en"]
    assert note["hours"] == {"start": "18:00", "end": "23:59"}
    dates = await _get(env, DATES, ayse, **{"from": "2026-02-18", "to": "2026-02-18"})
    assert dates["dates"][0]["open"] is True


async def test_a_rule_for_the_block_on_the_grid_leaves_the_other_blocks_open(env):  # noqa: F811
    """The grid shows one block: its rule must not read as "closed everywhere" in a screen that offers every room."""
    _, ayse = await env.user("ayse.yilmaz@uni.edu.tr")
    async with dbmod.get_session_factory()() as s:
        blocks = [RoomGroup(name="A Blok", pos=0), RoomGroup(name="B Blok", pos=1)]
        s.add_all(blocks)
        await s.flush()
        for i, room in enumerate(await s.scalars(select(Room).order_by(Room.id))):
            room.room_group_id = blocks[i % 2].id
        block = blocks[0].id
        await s.commit()
    await _policy(env, name="Blok", scope_type="room_group", scope_id=block, quiet_hours=[EVENING])
    grid = await _get(env, GRID, ayse, display="day", date=WED.isoformat(), room_group_id=block)
    assert {r["room_group_id"] for r in grid["rooms"]} == {block}
    (note,) = grid["rules"]
    assert set(note["room_ids"]) <= {r["id"] for r in grid["rooms"]} and note["everywhere"] is False


async def test_find_room_names_the_rule_and_offers_no_wait_for_hours_it_closes(env):  # noqa: F811
    _, ayse = await env.user("ayse.yilmaz@uni.edu.tr")
    room = (await free_rooms(WED, 12, 13))[0]
    assert (await env.book(env.admin, room, WED, "P13")).status_code == 201  # taken *and* under the rule
    await _policy(env, name="Akşam", quiet_hours=[EVENING])
    out = await _find(env, ayse, date=WED.isoformat(), start=13, duration_periods=1, headcount=20, include_busy=True)
    assert out["summary"]["free"] == 0 and out["waitable"] is False
    assert out["blocked"]["rule"] == "quiet_hours" and out["blocked"]["tr"] and out["blocked"]["rooms"] > 1
    status = {x["code"]: x["status"] for x in out["results"]}
    assert status[room] == "policy", "waiting for a room the rule keeps closed is of no use"
    # what it suggests instead can be booked: nothing in the evening
    assert out["alternatives"] and all(a["end_period"] < 13 for a in out["alternatives"])
    r = await env.client.post(
        "/api/v1/bookings/waits",
        json={"date": WED.isoformat(), "start_period": 13, "end_period": 13, "room_id": env.rooms[room]},
        headers=ayse,
    )
    assert r.status_code == 409 and r.json()["detail"]["code"] == "policy_quiet_hours", r.text


async def test_find_room_says_when_waiting_is_of_use(env):  # noqa: F811
    _, ayse = await env.user("ayse.yilmaz@uni.edu.tr")
    room = (await free_rooms(WED, 13, 13))[0]
    assert (await env.book(env.admin, room, WED, "P13")).status_code == 201
    out = await _find(env, ayse, date=WED.isoformat(), start=13, duration_periods=1, headcount=1, include_busy=True)
    assert out["waitable"] is True and out["blocked"] is None and out["next_open"] is None


async def test_one_closed_date_of_several_does_not_refuse_the_room(env):  # noqa: F811
    _, ayse = await env.user("ayse.yilmaz@uni.edu.tr")
    await _policy(env, name="Perşembe", quiet_hours=[{"weekdays": [4], "start": "18:00", "end": "23:59"}])
    both = set(await free_rooms(WED, 13, 13, limit=50)) & set(await free_rooms(THU, 13, 13, limit=50))
    room = sorted(both)[0]
    out = await _find(
        env, ayse, date_from=WED.isoformat(), date_to=THU.isoformat(), start=13, headcount=1, include_busy=True
    )
    hit = next(x for x in out["results"] if x["code"] == room)
    assert hit["status"] == "partial"
    assert [(p["status"], p["reason"]) for p in hit["per_date"]] == [("free", None), ("closed", "quiet_hours")]


# --------------------------------------------------------------------------------------------- #282: the decision mail


async def _submission(env):  # type: ignore[no-untyped-def]  # noqa: F811
    c = env.client
    _, cantan = await env.user(
        "cantan.kuzudizen@uni.edu.tr", role="ADMIN", approves_for=[{"type": "tag", "tag": "tip"}]
    )
    r = await c.post(
        "/api/v1/approval-rules",
        json={"name": "TIP derslikleri", "entity_type": "tag", "tag": "TIP"},
        headers=env.admin,
    )
    assert r.status_code == 201, r.text
    uid, ayse = await env.user("ayse.yilmaz@uni.edu.tr")
    slots = [
        {"date": WED.isoformat(), "period_id": env.periods[p], "room_id": env.rooms["A201"]} for p in ("P3", "P4", "P5")
    ]
    mb = (await c.post("/api/v1/bookings/multi", json={"slots": slots}, headers=ayse)).json()
    r = await c.post(
        f"/api/v1/bookings/multi/{mb['id']}/create",
        json={"type": "single", "slots": [{"mbs_id": s["mbs_id"], "notes": "Telafi"} for s in mb["slots"]]},
        headers=ayse,
    )
    assert r.status_code in (200, 201, 202), r.text
    (entry,) = (await c.get("/api/v1/approvals/inbox", params={"grouped": 1}, headers=cantan)).json()
    return uid, cantan, entry


async def _told(uid: int) -> list[str]:
    """The decision notices of the person, oldest first; the mail carries the same words."""
    kinds = ("approval.approved", "approval.rejected")
    async with dbmod.get_session_factory()() as s:
        q = select(InAppNotification).where(InAppNotification.user_id == uid, InAppNotification.kind.in_(kinds))
        notes = [x.body for x in (await s.execute(q.order_by(InAppNotification.id))).scalars()]
        q2 = select(NotificationOutbox).where(
            NotificationOutbox.user_id == uid, NotificationOutbox.kind.in_([k.replace(".", "_") for k in kinds])
        )
        mails = [x.body for x in (await s.execute(q2.order_by(NotificationOutbox.id))).scalars()]
    assert mails == notes
    return notes


async def test_a_decision_on_one_of_several_requests_names_the_ones_that_still_wait(env):  # noqa: F811
    uid, cantan, entry = await _submission(env)
    ids = [r["id"] for r in entry["requests"]]

    async def decide(rid: int, **body: object) -> None:
        r = await env.client.post(f"/api/v1/approvals/{rid}/decide", json=body, headers=cantan)
        assert r.status_code == 200, r.text

    await decide(ids[0], decision="approve")
    first = (await _told(uid))[0]
    assert "hâlâ onay bekliyor" in first and "4.-5. ders" in first
    await decide(ids[1], decision="reject", note="Derslik bakımda")
    second = (await _told(uid))[1]
    waiting = second.rsplit("\n", 1)[1]
    assert "hâlâ onay bekliyor" in waiting and "5. ders" in waiting and "4." not in waiting
    await decide(ids[2], decision="approve")
    assert "onay bekliyor" not in (await _told(uid))[2]


async def test_a_submission_decided_together_waits_for_nothing(env):  # noqa: F811
    uid, cantan, entry = await _submission(env)
    r = await env.client.post(
        f"/api/v1/approvals/groups/{entry['group_id']}/decide", json={"decision": "approve"}, headers=cantan
    )
    assert r.status_code == 200, r.text
    (text,) = await _told(uid)
    assert "onay bekliyor" not in text


async def test_the_day_view_and_the_date_list_ask_little_of_the_database(env, statements):  # noqa: F811
    """One answer for every screen, not one query per room and day: a rule adds no query to the grid."""
    _, ayse = await env.user("ayse.yilmaz@uni.edu.tr")
    before = await statements(_get(env, GRID, ayse, display="day", date=WED.isoformat()))
    await _policy(env, name="Bakım", blackouts=[{"from": "2026-02-18", "to": "2026-03-20", "label": "Bakım"}])
    await _policy(env, name="Akşam", quiet_hours=[EVENING])
    after = await statements(_get(env, GRID, ayse, display="day", date=WED.isoformat()))
    assert after <= before + 3
    assert await statements(_get(env, DATES, ayse, **{"from": "2026-02-18"})) <= 32
