"""Flow-loop round 16, FL-R16-ACA-005: the calendar export's preview knows the events the one-off file still carries
after the last one is over (``integrations.feed_past_days``). Real Bahar 2026 data (``tests/crbs_env``)."""

from __future__ import annotations

from datetime import date, datetime

from tests.cal_support import events
from tests.crbs_env import env  # noqa: F401
from tests.integrations_support import calendar_consent, kvkk_sign_off

OPTIONS = "/api/v1/calendar/export/options"


async def _preview(env, headers, kind: str) -> dict:  # type: ignore[no-untyped-def]  # noqa: F811
    r = await env.client.get(OPTIONS, headers=headers)
    assert r.status_code == 200, r.text
    return next(x for x in r.json()["scopes"] if x["kind"] == kind)["preview"]


async def test_the_preview_counts_the_past_events_of_the_file(env):  # noqa: F811
    await kvkk_sign_off(env)
    _, user = await env.user("gecmis@uni.edu.tr")
    await calendar_consent(env.client, user)
    r = await env.book(user, "A101", date(2026, 2, 17), "P1")
    assert r.status_code == 201, r.text
    before = await _preview(env, user, "my_bookings")
    assert (before["upcoming_count"], before["past_count"]) == (1, 0) and before["sample"]
    env.set_now(datetime(2026, 2, 21, 9, 0))
    after = await _preview(env, user, "my_bookings")
    file = await env.client.get("/api/v1/calendar/export/bookings.ics", headers=user)
    assert after["sample"] is None and after["upcoming_count"] == 0
    assert after["past_count"] == len(events(file.text)) == 1
