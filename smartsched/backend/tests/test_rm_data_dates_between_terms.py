"""Issue 162: "what day is it?" between two terms (Bahar 2026 fixture: the term ends on 29.05.2026)."""

from __future__ import annotations

from datetime import datetime

from tests.crbs_env import env  # noqa: F401


async def test_today_is_answered_when_no_term_covers_it(env):  # noqa: F811
    _, teacher = await env.user("ara-donem@uni.edu.tr")
    env.set_now(datetime(2026, 8, 3, 10, 0))
    r = await env.client.get("/api/v1/bookings/dates", headers=teacher)
    assert r.status_code == 200, r.text
    assert r.json() == {"term_id": None, "today": "2026-08-03", "next_open": None, "weeks": [], "dates": []}
    # a named day is still refused with its reason
    r = await env.client.get("/api/v1/bookings/dates", params={"from": "2026-08-03"}, headers=teacher)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "calendar"
    # inside the term nothing changed
    env.set_now(datetime(2026, 3, 2, 10, 0))
    out = (await env.client.get("/api/v1/bookings/dates", headers=teacher)).json()
    assert out["term_id"] == env.term_id and out["today"] == "2026-03-02" and out["dates"]
