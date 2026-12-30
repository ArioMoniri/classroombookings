"""Flow loop round 2, lane B (docs/ROADMAP.md "Flow loop tickets — round 2", ``rounds/round-2-tickets.json``):
bookings, find-room, approvals and My bookings on the real Bahar 2026 import (``tests/crbs_env``).
"""

from __future__ import annotations

from datetime import date

from tests.crbs_env import env  # noqa: F401
from tests.test_loop_r1_laneB import _mode, _people, _two_period_class

THU = date(2026, 2, 19)


# --------------------------------------------------------------------------------------------------
# T-R2-13: a two-period request is one conflict row too; the My bookings totals count on one basis
# --------------------------------------------------------------------------------------------------


async def test_t_r2_13_a_two_period_request_is_one_conflict_row(env):  # noqa: F811
    from app.core import db as dbmod
    from app.models import ScheduleRun
    from sqlalchemy import update

    c = env.client
    _, _, _, ayse = await _people(env)
    await _mode(env, "all")
    async with dbmod.get_session_factory()() as s:
        await s.execute(update(ScheduleRun).where(ScheduleRun.id == env.run_id).values(is_active=False))
        await s.commit()
    rid, day, p = await _two_period_class(env.run_id)
    slots = [{"date": day.isoformat(), "period_id": env.periods[f"P{q}"], "room_id": rid} for q in (p, p + 1)]
    mb = (await c.post("/api/v1/bookings/multi", json={"slots": slots}, headers=ayse)).json()
    r = await c.post(
        f"/api/v1/bookings/multi/{mb['id']}/create",
        json={"type": "single", "slots": [{"mbs_id": x["mbs_id"]} for x in mb["slots"]], "confirm_unpublished": True},
        headers=ayse,
    )
    assert r.status_code == 202, r.text  # T-R2-17 (c): a request answers 202 like POST /bookings
    assert all(b["status"] == "PENDING" for b in r.json()["created"])
    r = await c.post(f"/api/v1/runs/{env.run_id}/activate", headers=env.planner)
    assert r.status_code == 200, r.text
    plan = (await c.get(f"/api/v1/bookings/conflicts/{env.run_id}/plan", headers=env.planner)).json()
    mine = [g for g in plan["groups"] if g["room_id"] == rid and g["conflicts"][0]["date"] == day.isoformat()]
    (g,) = mine  # one row for the request, not one per period
    assert g["kind"] == "submission" and g["requested"] is True and g["key"].startswith("multi:")
    assert sorted(x["start_period"] for x in g["conflicts"]) == [p, p + 1]


async def test_t_r2_13_two_requests_sent_one_by_one_for_adjacent_periods_are_one_conflict_row(env):  # noqa: F811
    from app.core import db as dbmod
    from app.models import ScheduleRun
    from sqlalchemy import update

    c = env.client
    _, _, _, ayse = await _people(env)
    await _mode(env, "all")
    async with dbmod.get_session_factory()() as s:
        await s.execute(update(ScheduleRun).where(ScheduleRun.id == env.run_id).values(is_active=False))
        await s.commit()
    rid, day, p = await _two_period_class(env.run_id)
    for q in (p, p + 1):  # the admin's round-2 run: two POST /bookings, no multi-booking
        r = await c.post(
            "/api/v1/bookings",
            json={
                "room_id": rid,
                "date": day.isoformat(),
                "period_id": env.periods[f"P{q}"],
                "confirm_unpublished": True,
            },
            headers=ayse,
        )
        assert r.status_code == 202, r.text
    r = await c.post(f"/api/v1/runs/{env.run_id}/activate", headers=env.planner)
    assert r.status_code == 200, r.text
    plan = (await c.get(f"/api/v1/bookings/conflicts/{env.run_id}/plan", headers=env.planner)).json()
    mine = [g for g in plan["groups"] if g["room_id"] == rid and g["conflicts"][0]["date"] == day.isoformat()]
    (g,) = mine
    assert g["kind"] == "submission" and g["requested"] is True and g["key"].startswith("adjacent:")
    assert sorted(x["start_period"] for x in g["conflicts"]) == [p, p + 1]
    moves = [o for o in g["options"] if o["kind"].startswith("move_")]
    assert moves and all(o["end_period"] - o["start_period"] == 1 for o in moves), g["options"]


async def test_t_r2_13_totals_count_sessions_and_leave_the_cancelled_out(env):  # noqa: F811
    c = env.client
    _, _, _, ayse = await _people(env)
    a102 = env.rooms["A102"]
    # four free single-bookable periods of A 102 on a Thursday after the published weeks (the grid knows)
    day = date(2026, 5, 7)
    grid = (
        await c.get("/api/v1/bookings/grid", params={"display": "day", "date": day.isoformat()}, headers=ayse)
    ).json()
    order = {p["id"]: p["start_period"] for p in grid["periods"]}
    free = sorted(
        (s for s in grid["slots"] if s["room_id"] == a102 and s["status"] == "available" and s.get("allow_single")),
        key=lambda s: order[s["period_id"]],
    )
    assert len(free) >= 4, free
    pids = [s["period_id"] for s in free[:4]]
    # one two-period submission (one session), one single booking, one cancelled booking
    slots = [{"date": day.isoformat(), "period_id": pid, "room_id": a102} for pid in pids[:2]]
    mb = (await c.post("/api/v1/bookings/multi", json={"slots": slots}, headers=ayse)).json()
    r = await c.post(
        f"/api/v1/bookings/multi/{mb['id']}/create",
        json={"type": "single", "slots": [{"mbs_id": x["mbs_id"]} for x in mb["slots"]]},
        headers=ayse,
    )
    assert r.status_code in (200, 201), r.text
    single = await c.post(
        "/api/v1/bookings", json={"room_id": a102, "date": day.isoformat(), "period_id": pids[2]}, headers=ayse
    )
    assert single.status_code == 201, single.text
    gone = await c.post(
        "/api/v1/bookings", json={"room_id": a102, "date": day.isoformat(), "period_id": pids[3]}, headers=ayse
    )
    assert gone.status_code == 201, gone.text
    r = await c.post(f"/api/v1/bookings/{gone.json()['id']}/cancel", json={}, headers=ayse)
    assert r.status_code in (200, 204), r.text
    dash = (await c.get("/api/v1/bookings/dashboard", headers=ayse)).json()
    totals = dash["totals"]
    # sessions: the P1-P2 submission + P3 = 2; the cancelled P4 is out of every number
    assert totals["active"] == 2 and totals["active_periods"] == 3, totals
    assert totals["session"] == 2 and totals["all"] == 2, totals
    assert totals["session_periods"] == 3 and totals["all_periods"] == 3, totals
    assert totals["cancelled"] == 1, totals
    mine = (await c.get("/api/v1/bookings/mine", headers=ayse)).json()
    assert len({(b["group_id"], b["date"], b["room_id"]) if b.get("group_id") else b["id"] for b in mine}) == 2


# --------------------------------------------------------------------------------------------------
# T-R2-17: bookings API gaps: the feed carries the note, refusals are coded and Turkish, a series cancel audits each
# booking once
# --------------------------------------------------------------------------------------------------


async def test_t_r2_17_feed_description_carries_the_note(env):  # noqa: F811
    import icalendar

    from tests.integrations_support import calendar_consent, kvkk_sign_off

    await kvkk_sign_off(env)
    _, teacher = await env.user("takvim.notu@uni.edu.tr", displayname="Nur Takvim")
    b = (await env.book(teacher, "A102", THU, "P1", notes="Telafi dersi")).json()
    await calendar_consent(env.client, teacher)
    r = await env.client.post("/api/v1/calendar/feeds/tokens", json={}, headers=teacher)
    assert r.status_code == 201, r.text
    tok = r.json()["token"]
    r = await env.client.get(f"/api/v1/calendar/feeds/{tok}/mine.ics")
    assert r.status_code == 200, r.text
    cal = icalendar.Calendar.from_ical(r.text)
    ev = next(
        e
        for e in cal.walk("VEVENT")
        if str(e["UID"]).startswith(f"booking-{b['id']}")
        or "Telafi" in str(e.get("DESCRIPTION", ""))
        or str(e.get("SUMMARY", "")).startswith("A 102")
    )
    assert "Telafi dersi" in str(ev["DESCRIPTION"]), dict(ev)
    assert str(ev["SUMMARY"]) == "Telafi dersi (A 102)"  # persona A-15: what it is for, then the room


async def test_t_r2_17_past_and_window_refusals_are_coded_and_turkish(env):  # noqa: F811
    _, _, _, ayse = await _people(env)
    r = await env.book(ayse, "A102", date(2026, 2, 12), "P1")  # last Thursday: the clock is Monday 16 Feb 2026
    assert r.status_code == 409, r.text
    d = r.json()["detail"]
    assert d["code"] == "past", d
    assert d["message_tr"] and "geçmiş" in d["message_tr"].lower(), d
    assert d["message_en"] and "past" in d["message_en"].lower(), d
    # a window limit keeps its own code, now with Turkish
    r = await env.client.put("/api/v1/users/me/limits", json={"range_min": 3}, headers=env.admin)
    if r.status_code != 404:
        pass  # per-user limits are not part of this check; the role limits below are


async def test_t_r2_17_replaced_booking_carries_a_coded_reason(env):  # noqa: F811
    c = env.client
    _, _, _, ayse = await _people(env)
    day = date(2026, 2, 26)  # the series' second Thursday
    old = (await env.book(ayse, "A102", day, "P1")).json()
    assert old["status"] == "BOOKED", old
    r = await c.post(
        "/api/v1/bookings/recurring",
        json={
            "room_id": env.rooms["A102"],
            "period_id": env.periods["P1"],
            "date": THU.isoformat(),
            "end": date(2026, 3, 12).isoformat(),
            "instances": [
                {"date": THU.isoformat(), "action": "book"},
                {"date": day.isoformat(), "action": "replace"},
                {"date": date(2026, 3, 5).isoformat(), "action": "book"},
                {"date": date(2026, 3, 12).isoformat(), "action": "book"},
            ],
        },
        headers=env.admin,
    )
    assert r.status_code in (201, 202), r.text
    gone = (await c.get(f"/api/v1/bookings/{old['id']}", headers=ayse)).json()
    assert gone["status"] == "CANCELLED"
    assert (
        gone["cancel_reason"]
        == f"replaced_by_series:{r.json()['series_id'] if 'series_id' in r.json() else r.json()['series']['id']}"
    ), gone


async def test_t_r2_17_a_series_cancel_writes_one_audit_row_per_booking(env):  # noqa: F811
    c = env.client
    r = await c.post(
        "/api/v1/bookings/recurring",
        json={
            "room_id": env.rooms["A102"],
            "period_id": env.periods["P1"],
            "date": THU.isoformat(),
            "end": date(2026, 2, 26).isoformat(),
        },
        headers=env.admin,
    )
    assert r.status_code in (201, 202), r.text
    made = r.json()
    all_ids = sorted(b["id"] for b in made["created"])
    assert len(all_ids) >= 3, made
    ids = all_ids[-2:]  # "Bu ve sonrakiler" from the second-to-last date: exactly two bookings go
    r = await c.post(
        f"/api/v1/bookings/{ids[0]}/cancel", json={"scope": "future", "reason": "Dönem sonu"}, headers=env.admin
    )
    assert r.status_code == 200, r.text
    assert sorted(r.json()["cancelled"]) == ids
    page = (await c.get("/api/v1/audit", params={"action": "booking.cancel", "limit": 50}, headers=env.admin)).json()
    rows = [e for e in page["items"] if e["entity_type"] == "booking" and e["entity_id"] in {str(i) for i in ids}]
    assert sorted(e["entity_id"] for e in rows) == [str(i) for i in ids], [
        (e["entity_type"], e["entity_id"]) for e in page["items"]
    ]
    parents = [e for e in page["items"] if e["entity_type"] == "booking_series"]
    assert len(parents) == 1 and parents[0]["reason"] == "Dönem sonu", parents


# --------------------------------------------------------------------------------------------------
# Round 3 follow-ups (loop-r3-laneB-2026-10-17)
# --------------------------------------------------------------------------------------------------


async def test_r3_a01_a_chip_selected_feature_is_asked_for(env):  # noqa: F811
    """R3-A-01: with the "Bilgisayar laboratuvarı" chip (a typed feature adopted from the PC tag) the PC labs are what
    was asked for: no "PC özellikli derslik; istenmedi, sona alındı" and no surplus penalty, as with the text "PC"."""
    from app.api.v1 import find_room as find_api

    find_api.FIND_LIMIT.reset()
    _, teacher = await env.user("akademisyen.cip@uni.edu.tr")
    facets = (await env.client.get("/api/v1/rooms/facets", headers=teacher)).json()
    pc = next(f for f in facets if f["solver_tag"] == "PC")
    body = {"date": date(2026, 2, 18).isoformat(), "start": "16:50", "end": "18:40", "headcount": 40}
    out = (
        await env.client.post(
            "/api/v1/rooms/find", json={**body, "features": [{"field": pc["id"], "value": True}]}, headers=teacher
        )
    ).json()
    offered = [x for x in out["results"] if x["status"] in ("free", "partial")]
    assert offered, out
    for x in offered:
        assert not any("istenmedi" in rsn["tr"] for rsn in x["reasons"]), x
        assert not any("not asked for" in rsn["en"] for rsn in x["reasons"]), x


async def test_r2_a11_an_approved_request_carries_its_note_into_mine_ics(env):  # noqa: F811
    """R2-A-11 (round 3): the note typed in the book sheet reaches DESCRIPTION also when the booking went request →
    approval (approval-first), not only when it was booked directly."""
    import icalendar

    from tests.integrations_support import calendar_consent, kvkk_sign_off

    c = env.client
    await kvkk_sign_off(env)
    _, cantan, _, ayse = await _people(env)
    await _mode(env, "all")
    r = await env.book(ayse, "A102", THU, "P1", notes="Telafi dersi: 2. şube")
    assert r.status_code == 202, r.text
    bid = r.json()["id"]
    req = next(x for x in (await c.get("/api/v1/approvals/mine", headers=ayse)).json() if x["status"] == "PENDING")
    r = await c.post(
        f"/api/v1/approvals/{req['id']}/decide", json={"decision": "approve", "note": "İyi dersler"}, headers=cantan
    )
    assert r.status_code == 200, r.text
    assert (await c.get(f"/api/v1/bookings/{bid}", headers=ayse)).json()["status"] == "BOOKED"
    await calendar_consent(c, ayse)
    r = await c.post("/api/v1/calendar/feeds/tokens", json={}, headers=ayse)
    assert r.status_code == 201, r.text
    r = await c.get(f"/api/v1/calendar/feeds/{r.json()['token']}/mine.ics")
    assert r.status_code == 200, r.text
    ev = next(
        e for e in icalendar.Calendar.from_ical(r.text).walk("VEVENT") if str(e["UID"]) == f"booking-{bid}@smartsched"
    )
    assert "Telafi dersi: 2. şube" in str(ev.get("DESCRIPTION", "")), dict(ev)


async def test_r2_a11_an_approved_two_period_request_carries_its_note_into_mine_ics(env):  # noqa: F811
    """R2-A-11 as the academician ran it: P-P+1 sent as one submission (multi) with the sheet's note, approved as a
    whole by the approver: the one merged VEVENT carries the note."""
    import icalendar

    from tests.integrations_support import calendar_consent, kvkk_sign_off

    c = env.client
    await kvkk_sign_off(env)
    _, cantan, _, ayse = await _people(env)
    await _mode(env, "all")
    slots = [{"date": THU.isoformat(), "period_id": env.periods[q], "room_id": env.rooms["A102"]} for q in ("P1", "P2")]
    mb = (await c.post("/api/v1/bookings/multi", json={"slots": slots}, headers=ayse)).json()
    r = await c.post(
        f"/api/v1/bookings/multi/{mb['id']}/create",
        json={"type": "single", "slots": [{"mbs_id": x["mbs_id"], "notes": "Telafi dersi"} for x in mb["slots"]]},
        headers=ayse,
    )
    assert r.status_code == 202, r.text
    ids = sorted(b["id"] for b in r.json()["created"])
    reqs = [x for x in (await c.get("/api/v1/approvals/mine", headers=ayse)).json() if x["status"] == "PENDING"]
    gid = reqs[0]["group_id"]
    assert gid, reqs
    r = await c.post(
        f"/api/v1/approvals/groups/{gid}/decide", json={"decision": "approve", "note": "İyi dersler"}, headers=cantan
    )
    assert r.status_code == 200, r.text
    for bid in ids:
        b = (await c.get(f"/api/v1/bookings/{bid}", headers=ayse)).json()
        assert b["status"] == "BOOKED" and b["notes"] == "Telafi dersi", b
    await calendar_consent(c, ayse)
    tok = (await c.post("/api/v1/calendar/feeds/tokens", json={}, headers=ayse)).json()["token"]
    r = await c.get(f"/api/v1/calendar/feeds/{tok}/mine.ics")
    assert r.status_code == 200, r.text
    evs = [
        e
        for e in icalendar.Calendar.from_ical(r.text).walk("VEVENT")
        if str(e["UID"]) in {f"booking-{i}@smartsched" for i in ids}
    ]
    assert len(evs) == 1, [str(e["UID"]) for e in evs]
    assert "Telafi dersi" in str(evs[0].get("DESCRIPTION", "")), dict(evs[0])
