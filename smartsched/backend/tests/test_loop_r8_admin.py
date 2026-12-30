"""Round 8, lane admin: what the texts say about booking notes in calendars is what the feeds write (#248), the
preferences link of the mails opens the section it names (#237)."""

from __future__ import annotations

from datetime import date

import pytest
from app.services import calendar_feeds as feeds

from tests.crbs_env import env  # noqa: F401
from tests.integrations_support import calendar_consent, kvkk_sign_off

NOTE = "Jüri toplantısı"
MON = date(2026, 2, 16)  # Bahar week 3


@pytest.fixture(autouse=True)
async def _kvkk_signed(env):  # noqa: F811
    await kvkk_sign_off(env)


async def test_a_booking_event_carries_the_note_and_the_preview_says_so(env):  # noqa: F811
    c = env.client
    _, owner = await env.user("a.b@uni.edu.tr")
    booked = await env.book(owner, "A101", MON, "P1", notes=NOTE)
    assert booked.status_code == 201, booked.text
    await calendar_consent(c, owner)
    token = (await c.post("/api/v1/calendar/feeds/tokens", json={}, headers=owner)).json()["token"]
    ics = (await c.get(f"/api/v1/calendar/feeds/{token}/mine.ics")).text.replace("\r\n ", "")
    assert f"SUMMARY:{NOTE}" in ics and f"DESCRIPTION:{NOTE}" in ics

    opts = (await c.get("/api/v1/calendar/export/options", headers=owner)).json()
    preview = next(s for s in opts["scopes"] if s["kind"] == "my_bookings")["preview"]
    assert preview["fields"][0] == {
        "key": "booking_title",
        "label_tr": "Rezervasyonun notu",
        "label_en": "The booking's note",
    }
    assert "not ve" not in preview["never_tr"] and "notes" not in preview["never_en"]
    assert "rezervasyon notu yer alır" in preview["never_tr"]


def test_only_scopes_with_booking_events_announce_a_note():
    assert feeds.NOTE_SCOPES == {"my_bookings", "room", "room_group"}
