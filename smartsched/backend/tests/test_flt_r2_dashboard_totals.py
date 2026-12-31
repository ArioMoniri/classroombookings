"""Flow-loop round 2, lane BE, GitHub #40: ``GET /bookings/dashboard`` ``totals`` gain ``upcoming`` (every live
booking of mine still to come, whoever made it, any term, series included), ``upcoming_on_behalf`` and
``session_term``; ``active`` stays the quota counter (future single bookings I made myself).

Real Bahar 2026 data (``tests/crbs_env``; clock Monday 16 Feb 2026 08:00): A 102 is free at P1 every Thursday."""

from __future__ import annotations

from datetime import date, datetime, timedelta

from tests.crbs_env import env  # noqa: F401

THU = date(2026, 2, 19)
DASH = "/api/v1/bookings/dashboard"


async def _totals(env, headers) -> dict:  # type: ignore[no-untyped-def]  # noqa: F811
    r = await env.client.get(DASH, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["totals"]


async def test_40_a_booking_made_for_me_in_a_later_term_counts_as_upcoming(env):  # noqa: F811
    c = env.client
    tid, teacher = await env.user("tile.sahibi@uni.edu.tr")
    t = await _totals(env, teacher)
    assert t["upcoming"] == 0 and t["upcoming_on_behalf"] == 0 and t["active"] == 0
    assert t["session_term"] == {"id": env.term_id, "code": "2026-BAHAR"}
    # an open Güz term with the same booking schedule: the "next" term the booking page lets people pick
    r = await c.post(
        "/api/v1/terms",
        json={"code": "2026-GUZ", "name": "2026-2027 Güz", "start_date": "2026-09-21", "end_date": "2027-01-08"},
        headers=env.admin,
    )
    assert r.status_code == 201, r.text
    guz = r.json()["id"]
    r = await c.put(
        f"/api/v1/booking-admin/sessions/{guz}",
        json={"is_selectable": True, "default_schedule_id": env.schedule_id},
        headers=env.admin,
    )
    assert r.status_code == 200, r.text
    # the planner books A 102 for her: Thursday 1 Oct 2026 (Güz) and Thursday 19 Feb 2026 (Bahar, this week)
    r = await env.book(env.planner, "A102", date(2026, 10, 1), "P1", user_id=tid, confirm_unpublished=True)
    assert r.status_code == 201, r.text
    r = await env.book(env.planner, "A102", THU, "P1", user_id=tid)
    assert r.status_code == 201, r.text
    t = await _totals(env, teacher)
    assert t["all"] == 2 and t["session"] == 1  # the Güz one is outside the session that contains today
    assert t["upcoming"] == 2 and t["upcoming_on_behalf"] == 2
    assert t["active"] == 0 and t["active_periods"] == 0  # the quota counts only what she made herself
    assert t["session_term"]["code"] == "2026-BAHAR"
    # her own booking counts in both
    r = await env.book(teacher, "A102", date(2026, 2, 26), "P1")
    assert r.status_code == 201, r.text
    t = await _totals(env, teacher)
    assert t["upcoming"] == 3 and t["upcoming_on_behalf"] == 2 and t["active"] == 1
    # later today still counts; once P1 has started it does not
    mine = (await c.get("/api/v1/bookings/mine", headers=teacher)).json()
    p1 = next(b for b in mine if b["date"] == THU.isoformat())
    hh, mm = (int(x) for x in p1["time_start"].split(":"))
    starts = datetime(2026, 2, 19, hh, mm)
    env.set_now(starts - timedelta(minutes=1))
    assert (await _totals(env, teacher))["upcoming"] == 3
    env.set_now(starts + timedelta(minutes=1))
    assert (await _totals(env, teacher))["upcoming"] == 2


async def test_40_a_series_made_for_me_counts_once_per_date(env):  # noqa: F811
    tid, teacher = await env.user("seri.tile@uni.edu.tr")
    r = await env.client.post(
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
    created = r.json()["created"]
    future = [b for b in created if b["date"] >= "2026-02-16"]  # "session" starts at the term's first Thursday
    assert len(created) > len(future) > 3
    t = await _totals(env, teacher)
    assert t["all"] == len(created)
    assert t["upcoming"] == len(future) and t["upcoming_on_behalf"] == len(future) and t["active"] == 0
