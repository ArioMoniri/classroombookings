"""BUG-01 follow-up: the helper's ``create_booking`` card checks the closed weekday like ``POST /bookings``.

Real Bahar 2026 data (``tests/crbs_env``), the schedule set to Monday-Friday as on the stack. Sunday 22 Feb 2026 is
in Bahar week 3: the card is refused as 409 ``closed_day`` with the Turkish "… rezervasyona kapalı bir gün" text, not
as the generic ``calendar`` error."""

from __future__ import annotations

from datetime import date

from app.ai.helper.actions import registry as reg
from app.api.v1 import find_room as find_api

from tests.crbs_env import env  # noqa: F401
from tests.helper.support import card, personas
from tests.test_bug01_find_room_closed_day import _weekdays_only

SUN = date(2026, 2, 22)


async def test_helper_booking_on_a_closed_day_is_refused_as_closed_day(env) -> None:  # noqa: F811
    reg.RATE.reset()
    await _weekdays_only(env)
    t = (await personas(env))["teacher"]
    for args in ({"period_id": env.periods["P3"]}, {"start": "10:00"}):
        r = await card(env, t, "create_booking", room="A 102", date=SUN.isoformat(), **args)
        assert r.status_code == 409, r.text
        d = r.json()["detail"]
        assert d["code"] == "closed_day", d
        assert d["message_tr"] == "22.02.2026 Pazar rezervasyona kapalı bir gün"
        assert d["message_en"] == "22.02.2026 is a Sunday, closed for bookings"
        assert d["card"]["type"] in ("refusal", "error")


async def test_a_day_outside_every_term_is_refused_in_the_reader_s_language(env):  # noqa: F811
    """HX-05: the calendar's own Turkish words reach the card ("no term covers …" stood in a Turkish sheet)."""
    p = (await personas(env))["teacher"]
    for action, args in (("room_day_schedule", {}), ("create_booking", {"start": "09:00"})):
        r = await card(env, p, action, room="A101", date="2026-12-31", **args)
        assert r.status_code == 409, r.text
        said = r.json()["detail"]["card"]["message"]
        assert said["tr"].startswith("31.12.2026") and "dönemin" in said["tr"], (action, said)
        assert "31/12/2026" in said["en"] and "term" in said["en"], (action, said)


async def test_the_helper_says_why_a_day_is_closed(env):  # noqa: F811
    """#276: "no room is free" was the answer on a day a blackout closes, and the room's day only said "Kapalı"."""
    find_api.FIND_LIMIT.reset()
    r = await env.client.post(
        "/api/v1/booking-policies",
        json={"name": "Bakım", "blackouts": [{"from": "2026-02-18", "label": "Bakım"}]},
        headers=env.admin,
    )
    assert r.status_code == 201, r.text
    t = (await personas(env))["teacher"]
    r = await card(env, t, "find_free_rooms", date="2026-02-18", start="10:10", end="10:50")
    assert r.status_code == 200, r.text
    out = r.json().get("card", r.json())
    assert out["rows"] == [] and out["empty"]["tr"] == "Kapalı: Bakım"
    r = await card(env, t, "room_day_schedule", room="A 102", date="2026-02-18")
    assert r.status_code == 200, r.text
    out = r.json().get("card", r.json())
    said = {x["cells"]["status"]["tr"] for x in out["rows"]}
    assert "Kapalı: Bakım" in said and "Boş" not in said
