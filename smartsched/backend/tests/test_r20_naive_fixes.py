"""Round 20, naive user (docs/testing/flows/rounds/r20-naive.md): the backend side of FL-R20-NAI-001 (which period was
taken), 002 (the date of an English refusal) and 003 (the language of a personal calendar feed and of the generated
building groups). Real Bahar 2026 data (``tests/crbs_env``; clock Monday 16 Feb 2026)."""

from __future__ import annotations

from datetime import date

from app.services import bookings as svc
from app.services.bookings import SLOT_TAKEN, BookingError

from tests.crbs_env import env  # noqa: F401
from tests.integrations_support import calendar_consent, kvkk_sign_off

MON = date(2026, 2, 16)


async def _select(env, headers, *periods: str) -> dict:  # noqa: F811
    slots = [{"date": MON.isoformat(), "period_id": env.periods[p], "room_id": env.rooms["A101"]} for p in periods]
    r = await env.client.post("/api/v1/bookings/multi", json={"slots": slots}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


async def test_001_the_refusal_names_the_slot_of_each_problem(env):  # noqa: F811
    _, teacher = await env.user("dolan.saat@uni.edu.tr")
    mb = await _select(env, teacher, "P1", "P2", "P3")
    assert (await env.book(env.admin, "A101", MON, "P2")).status_code in (201, 202)
    r = await env.client.post(f"/api/v1/bookings/multi/{mb['id']}/create", json={"type": "single"}, headers=teacher)
    assert r.status_code == 409, r.text
    d = r.json()["detail"]
    assert d["code"] == "slots_unavailable"
    [p] = d["problems"]
    assert p["code"] == "conflict" and p["conflict"]["start_period"] == 2  # as before
    want = {"room_id": env.rooms["A101"], "date": MON.isoformat(), "period_id": env.periods["P2"]}
    assert {k: p[k] for k in want} == want


async def test_001_a_slot_lost_in_the_race_is_named_too(env, monkeypatch):  # noqa: F811
    """The slot goes between the check and the insert: the unique key refuses it, without a holder."""
    _, teacher = await env.user("yaris@uni.edu.tr")
    mb = await _select(env, teacher, "P1", "P2")
    real = svc.create_single

    async def lost(session, access, body, **kw):  # type: ignore[no-untyped-def]
        if body.period_id == env.periods["P2"]:
            raise BookingError(409, "conflict", "the slot was booked by someone else a moment ago", **SLOT_TAKEN)
        return await real(session, access, body, **kw)

    monkeypatch.setattr(svc, "create_single", lost)
    r = await env.client.post(f"/api/v1/bookings/multi/{mb['id']}/create", json={"type": "single"}, headers=teacher)
    assert r.status_code == 409, r.text
    d = r.json()["detail"]
    assert d["code"] == "conflict" and d["message_tr"] == SLOT_TAKEN["message_tr"]
    assert [p["period_id"] for p in d["problems"]] == [env.periods["P2"]]
    assert (await env.client.get("/api/v1/bookings/mine", headers=teacher)).json() == []


async def test_002_an_english_refusal_writes_the_date_with_slashes(env):  # noqa: F811
    _, teacher = await env.user("tarih.bicimi@uni.edu.tr")
    r = await env.client.post(
        "/api/v1/rooms/find", json={"date": "2030-12-31", "start": 3, "end": 5, "headcount": 10}, headers=teacher
    )
    assert r.status_code == 409, r.text
    d = r.json()["detail"]
    assert d["message"] == "no open term covers 31/12/2030"
    assert d["message_en"].startswith("31/12/2030 is not inside any open term (open terms: 2026-BAHAR 02/02/2026–")
    assert d["message_tr"].startswith(
        "31.12.2030 hiçbir açık dönemin içinde değil (açık dönemler: 2026-BAHAR 02.02.2026–"
    )
    r = await env.client.get("/api/v1/bookings/grid", params={"date": "2030-12-31"}, headers=teacher)
    d = r.json()["detail"]
    assert d["message_en"] == "No term covers 31/12/2030." and d["message_tr"].startswith("31.12.2030 ")
    q = {"date": "2030-12-31", "term_id": env.term_id}
    d = (await env.client.get("/api/v1/bookings/grid", params=q, headers=teacher)).json()["detail"]
    assert "31/12/2030 is outside the term" in d["message_en"] and "02/02/2026" in d["message_en"]


async def _summary(env, url: str) -> list[str]:  # noqa: F811
    r = await env.client.get(url)
    assert r.status_code == 200, r.text
    return [x.removeprefix("SUMMARY:") for x in r.text.replace("\r\n ", "").split("\r\n") if x.startswith("SUMMARY:")]


async def test_003_a_personal_feed_speaks_the_persons_language(env):  # noqa: F811
    await kvkk_sign_off(env)
    _, teacher = await env.user("ingilizce@uni.edu.tr")
    r = await env.client.put("/api/v1/auth/profile", json={"language": "en"}, headers=teacher)
    assert r.status_code == 200, r.text
    b = await env.book(teacher, "A101", MON, "P1")
    assert b.status_code in (201, 202), b.text
    await calendar_consent(env.client, teacher)
    tok = (await env.client.post("/api/v1/calendar/feeds/tokens", json={}, headers=teacher)).json()["token"]
    base = f"/api/v1/calendar/feeds/{tok}"
    assert await _summary(env, f"{base}/mine.ics") == ["A 101 – Period 1"]
    assert "A 101 – 1. ders" in await _summary(env, f"{base}/room/{env.rooms['A101']}.ics")
    # what the panel previews is what the link sends
    options = await env.client.get("/api/v1/calendar/export/options", headers=teacher)
    assert options.status_code == 200 and "A 101 – Period 1" in options.text


async def test_003_the_generated_building_group_says_which_building_it_is(env):  # noqa: F811
    groups = (await env.client.post("/api/v1/room-admin/groups/from-buildings", headers=env.admin)).json()
    a_block = next(g for g in groups if env.rooms["A101"] in g["room_ids"])

    async def shown() -> dict:
        ctx = (await env.client.get("/api/v1/bookings/context", headers=env.admin)).json()
        return next(g for g in ctx["room_groups"] if g["id"] == a_block["id"])

    assert (await shown())["name"] == "A Blok" and (await shown())["building"] == "A"
    # a name the administrator typed is theirs
    r = await env.client.put(f"/api/v1/room-admin/groups/{a_block['id']}", json={"name": "Hazırlık"}, headers=env.admin)
    assert r.status_code == 200, r.text
    assert (await shown())["name"] == "Hazırlık" and (await shown())["building"] is None
