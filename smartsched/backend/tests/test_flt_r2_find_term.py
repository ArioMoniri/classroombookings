"""Flow-loop round 2, lane BE, GitHub #32: ``POST /rooms/find`` follows the date when the given ``term_id`` does
not cover it but another open term does (the booking page sends the current term next to a date in the next one);
the refusal when no open term covers the date names the date and the open terms in Turkish and English.

Real Bahar 2026 data (``tests/crbs_env``; clock Monday 16 Feb 2026). A second, open Güz term (21.09.2026-08.01.2027)
plays the "current" term the page pins."""

from __future__ import annotations

from datetime import date

from app.api.v1 import find_room as find_api

from tests.crbs_env import env  # noqa: F401

FIND = "/api/v1/rooms/find"
WED = date(2026, 2, 18)  # Bahar week 3


async def _open_term(env, code: str, name: str, start: str, end: str) -> int:  # type: ignore[no-untyped-def]  # noqa: F811
    r = await env.client.post(
        "/api/v1/terms", json={"code": code, "name": name, "start_date": start, "end_date": end}, headers=env.admin
    )
    assert r.status_code == 201, r.text
    tid = r.json()["id"]
    r = await env.client.put(f"/api/v1/booking-admin/sessions/{tid}", json={"is_selectable": True}, headers=env.admin)
    assert r.status_code == 200, r.text
    return tid


async def test_32_find_follows_the_date_when_the_given_term_does_not_cover_it(env):  # noqa: F811
    find_api.FIND_LIMIT.reset()
    guz = await _open_term(env, "2026-GUZ", "2026-2027 Güz", "2026-09-21", "2027-01-08")
    _, teacher = await env.user("bahar.arayan@uni.edu.tr")
    body = {"term_id": guz, "date": WED.isoformat(), "start": 3, "end": 5, "headcount": 90}
    r = await env.client.post(FIND, json=body, headers=teacher)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["term_id"] == env.term_id  # the term that covers the date, not the one the client pinned
    assert {x["code"] for x in out["results"] if x["status"] == "free"} >= {"A201", "A202", "A203"}
    # the same body without a term answers the same
    del body["term_id"]
    same = await env.client.post(FIND, json=body, headers=teacher)
    assert same.status_code == 200 and same.json()["term_id"] == env.term_id


async def test_32_no_open_term_covers_the_date_names_the_date_and_the_open_terms(env):  # noqa: F811
    find_api.FIND_LIMIT.reset()
    guz = await _open_term(env, "2026-GUZ", "2026-2027 Güz", "2026-09-21", "2027-01-08")
    _, teacher = await env.user("uzak.tarih@uni.edu.tr")
    body = {"term_id": guz, "date": "2030-01-01", "start": 3, "end": 5, "headcount": 10}
    r = await env.client.post(FIND, json=body, headers=teacher)
    assert r.status_code == 409, r.text
    d = r.json()["detail"]
    assert d["code"] == "calendar"
    for text, day in ((d["message_tr"], "01.01.2030"), (d["message_en"], "01/01/2030")):
        assert day in text and "2026-BAHAR" in text and "2026-GUZ" in text, text
    assert "hiçbir açık dönemin içinde değil" in d["message_tr"]
    assert "is not inside any open term" in d["message_en"]
    # without a term the answer is the same refusal
    del body["term_id"]
    r = await env.client.post(FIND, json=body, headers=teacher)
    assert r.status_code == 409 and "2030" in r.json()["detail"]["message_tr"]
