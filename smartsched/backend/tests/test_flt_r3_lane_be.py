"""Flow-loop round 3, lane BE (GitHub #55, #54, #56).

* #55  ``GET /moderation/me`` lists every term the person can open Taleplerim on (``terms``: the active term, the
  term covering today and every term with the person's classes, newest first, counts only) and names the one the
  page should open on (``default_term_id``: today's term when the person teaches there, else the most recent
  term with classes, else the active term). ``current_term`` stays for compatibility.
* #54  the appearance choice follows the account: ``users.theme`` (``system`` / ``light`` / ``dark`` / null),
  ``PUT /auth/profile {"theme": …}`` saves it, ``GET /auth/profile`` returns it, an unknown value is a coded 422
  with ``message_tr`` / ``message_en``; alembic ``0050_user_theme`` adds the nullable column.
* #56  a forced move's audit reason keeps the administrator's words and a suffix in the request language
  (``lang`` of the bulk-move body, Turkish by default: "… (1 çakışmaya rağmen zorlandı: …)"); the capacity 422 of a
  hard room pin carries ``override_tr`` / ``override_en`` next to ``override``.

Real Bahar 2026 data (``tests/crbs_env``; the published grid run, clock Monday 16 Feb 2026) for #55; the small
``tests/test_api_calendar._seed`` run for #56 (C 202 is blocked by HAZIRLIK, so moving ENG there is a hard break);
``tests/studio_support.bahar`` with ING 302 (100 students) and B 201 (30 seats) for the pin.
"""

from __future__ import annotations

import sqlite3
from datetime import date
from pathlib import Path
from typing import Any

from app.core import db as dbmod
from app.models import AuditEvent
from sqlalchemy import select

from tests.api_fixtures import client, login  # noqa: F401
from tests.crbs_env import env  # noqa: F401
from tests.studio_support import bahar, room  # noqa: F401
from tests.test_api_calendar import _seed
from tests.test_p19_t2_teacher_preferences import ROW, _row, _teacher
from tests.test_r1_integrity import _ing302, _pin

API = "/api/v1"
BAHAR_2026 = date(2026, 2, 16)  # the fixture clock, inside Bahar 2026
WINTER = date(2026, 12, 23)  # the round-3 test day: after Bahar 2026, before Bahar 2027


async def _wish(c: Any, headers: dict[str, str], request_id: int, room_id: int) -> None:
    body = {"kind": "room_preference", "request_ids": [request_id], "room_ids": [room_id]}
    r = await c.post(f"{API}/moderation/me/preferences", json=body, headers=headers)
    assert r.status_code == 201, r.text


async def _future_active_term(env) -> int:  # type: ignore[no-untyped-def]  # noqa: F811
    """Bahar 2027, made the active term (the ticket's situation: the active term is not the one being taught)."""
    r = await env.client.post(
        f"{API}/terms",
        json={
            "code": "2027-BAHAR",
            "name": "2026-2027 Bahar",
            "start_date": "2027-02-08",
            "end_date": "2027-06-04",
            "is_active": True,
        },
        headers=env.admin,
    )
    assert r.status_code == 201, r.text
    return int(r.json()["id"])


# --------------------------------------------------------------------------------------------------
# #55 /moderation/me names every term of the person and the one to open
# --------------------------------------------------------------------------------------------------


async def test_55_me_lists_the_terms_and_opens_on_the_one_with_classes(env, monkeypatch):  # noqa: F811
    monkeypatch.setattr("app.services.terms.today", lambda: BAHAR_2026)
    c = env.client
    rid, iid, _dept = await _row(env.term_id, ROW)
    _uid, teacher = await _teacher(c, env.admin, iid, "r3.aca@uni.edu.tr")
    bahar27 = await _future_active_term(env)

    me = (await c.get(f"{API}/moderation/me", headers=teacher)).json()
    assert me["current_term"]["id"] == bahar27  # compatibility: the active term, as before
    assert me["default_term_id"] == env.term_id  # today's term, and the person teaches there
    by_id = {t["id"]: t for t in me["terms"]}
    assert [t["id"] for t in me["terms"]] == [bahar27, env.term_id]  # newest first
    assert by_id[env.term_id]["has_classes"] is True and by_id[env.term_id]["covers_today"] is True
    assert by_id[env.term_id]["is_active"] is False and by_id[env.term_id]["pending_wishes"] == 0
    assert by_id[bahar27] == {
        "id": bahar27,
        "code": "2027-BAHAR",
        "name": "2026-2027 Bahar",
        "is_active": True,
        "has_classes": False,
        "pending_wishes": 0,
        "covers_today": False,
    }
    # a pending wish is counted on its term (counts only: no class or room ids here)
    await _wish(c, teacher, rid, env.rooms["A101"])
    me = (await c.get(f"{API}/moderation/me", headers=teacher)).json()
    assert {t["id"]: t["pending_wishes"] for t in me["terms"]} == {bahar27: 0, env.term_id: 1}
    assert set(me["terms"][1]) == {"id", "code", "name", "is_active", "has_classes", "pending_wishes", "covers_today"}
    # the list endpoints keep their term filters: the default term lists the classes, the active term none
    mine = (await c.get(f"{API}/moderation/me/matchings", params={"term_id": env.term_id}, headers=teacher)).json()
    assert mine["total"] >= 1 and all(it["teacher_preferences"] or True for it in mine["items"])
    assert (await c.get(f"{API}/moderation/me/matchings", params={"term_id": bahar27}, headers=teacher)).json()[
        "total"
    ] == 0
    prefs = (await c.get(f"{API}/moderation/me/preferences", params={"term_id": env.term_id}, headers=teacher)).json()
    assert prefs["counts"]["pending"] == 1 and prefs["term_id"] == env.term_id


async def test_55_default_falls_back_to_the_latest_term_with_classes_then_the_active_term(env, monkeypatch):  # noqa: F811
    monkeypatch.setattr("app.services.terms.today", lambda: WINTER)  # no term covers today
    c = env.client
    _rid, iid, _dept = await _row(env.term_id, ROW)
    _uid, teacher = await _teacher(c, env.admin, iid, "r3.aca2@uni.edu.tr")
    bahar27 = await _future_active_term(env)
    me = (await c.get(f"{API}/moderation/me", headers=teacher)).json()
    assert me["default_term_id"] == env.term_id  # the most recent term with the person's classes
    assert all(t["covers_today"] is False for t in me["terms"])
    # a signed-in user without classes anywhere opens on the active term and sees it in the list
    _sid, staff = await env.user("r3.staff@uni.edu.tr")
    me = (await c.get(f"{API}/moderation/me", headers=staff)).json()
    assert me["default_term_id"] == bahar27
    assert [t["id"] for t in me["terms"]] == [bahar27] and me["terms"][0]["has_classes"] is False


# --------------------------------------------------------------------------------------------------
# #54 the appearance choice lives on the account
# --------------------------------------------------------------------------------------------------


async def test_54_profile_saves_and_returns_the_theme(client):  # noqa: F811
    h = await login(client)
    before = (await client.get(f"{API}/auth/profile", headers=h)).json()
    assert before["theme"] is None  # unset = system
    r = await client.put(f"{API}/auth/profile", json={"theme": "dark"}, headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["theme"] == "dark"
    assert (await client.get(f"{API}/auth/profile", headers=h)).json()["theme"] == "dark"
    # another profile field does not reset it; an explicit null returns to "system"
    r = await client.put(f"{API}/auth/profile", json={"language": "en"}, headers=h)
    assert r.status_code == 200 and r.json()["theme"] == "dark"
    r = await client.put(f"{API}/auth/profile", json={"theme": None}, headers=h)
    assert r.status_code == 200 and r.json()["theme"] is None
    for value in ("system", "light"):
        assert (await client.put(f"{API}/auth/profile", json={"theme": value}, headers=h)).json()["theme"] == value


async def test_54_an_unknown_theme_is_a_coded_422_in_both_languages(client):  # noqa: F811
    h = await login(client)
    r = await client.put(f"{API}/auth/profile", json={"theme": "purple"}, headers=h)
    assert r.status_code == 422, r.text
    d = r.json()["detail"]
    assert d["code"] == "theme"
    assert d["message_tr"] == "Görünüm sistem, açık ya da koyu olabilir."
    assert d["message_en"] == "Appearance must be system, light or dark." and d["message"] == d["message_en"]
    assert (await client.get(f"{API}/auth/profile", headers=h)).json()["theme"] is None


def test_54_migration_0050_adds_the_nullable_theme_column_on_a_fresh_sqlite(tmp_path: Path, monkeypatch) -> None:
    from alembic import command
    from alembic.config import Config
    from alembic.script import ScriptDirectory

    backend = Path(__file__).resolve().parents[1]
    cfg = Config(str(backend / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend / "alembic"))
    db = tmp_path / "fresh.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{db}")  # alembic/env.py reads it first
    heads = ScriptDirectory.from_config(cfg).get_heads()
    assert heads == ["0050_user_theme"], heads  # one head, on top of 0049
    command.upgrade(cfg, "head")
    con = sqlite3.connect(db)
    try:
        cols = {r[1]: r for r in con.execute("pragma table_info(users)")}
        assert "theme" in cols and cols["theme"][3] == 0  # nullable, no backfill
        assert con.execute("select version_num from alembic_version").fetchone() == ("0050_user_theme",)
    finally:
        con.close()
    command.downgrade(cfg, "0049_room_owner_faculty")
    con = sqlite3.connect(db)
    try:
        assert "theme" not in {r[1] for r in con.execute("pragma table_info(users)")}
    finally:
        con.close()


# --------------------------------------------------------------------------------------------------
# #56 forced-move reason and the capacity override hint in Turkish
# --------------------------------------------------------------------------------------------------


async def _audit_reasons(action: str) -> list[str]:
    async with dbmod.get_session_factory()() as s:
        q = select(AuditEvent.reason).where(AuditEvent.action == action, AuditEvent.reason.is_not(None))
        return [str(x) for x in (await s.execute(q.order_by(AuditEvent.id))).scalars()]


async def test_a_single_forced_move_says_why_in_the_request_language(client):  # noqa: F811
    h = await login(client)
    ids = await _seed()
    url = f"{API}/runs/{ids['run']}/assignments/{ids['eng']}/move"
    body = {"room_ids": [ids["C202"]], "force": True, "reason": "Dekanlık talebi"}
    r = await client.post(url, json=body, headers=h)
    assert r.status_code == 200, r.text
    (reason,) = await _audit_reasons("assignment.move")
    assert reason.startswith("Dekanlık talebi (1 çakışmaya rağmen zorlandı: "), reason
    assert "kapalı: HAZIRLIK" in reason and "blocked" not in reason, reason
    assert (await client.post(url, json={"room_ids": [ids["A101"]]}, headers=h)).status_code == 200
    r = await client.post(url, json={**body, "reason": "Dean's request", "lang": "en"}, headers=h)
    assert r.status_code == 200, r.text
    english = (await _audit_reasons("assignment.move"))[-1]
    assert english.startswith("Dean's request (forced despite 1 conflict: ") and "is blocked" in english, english


async def test_56_forced_move_reason_follows_the_request_language(client):  # noqa: F811
    h = await login(client)
    ids = await _seed()
    url = f"{API}/runs/{ids['run']}/assignments/bulk-move"
    blocked = [{"aid": ids["eng"], "room_ids": [ids["C202"]]}]  # HAZIRLIK block: a hard break
    out = (
        await client.post(url, json={"moves": blocked, "force": True, "reason": "Dekanlık talebi"}, headers=h)
    ).json()
    assert out["applied"] and not out["ok"]
    reasons = await _audit_reasons("assignment.bulk_move")
    assert reasons and all("forced despite" not in r for r in reasons), reasons
    assert any(r.startswith("Dekanlık talebi (1 çakışmaya rağmen zorlandı: ") and "ENG" in r for r in reasons), reasons
    # the audit list and the Turkish CSV show the same words
    rows = (await client.get(f"{API}/audit", params={"entity_type": "assignment"}, headers=h)).json()["items"]
    assert any("çakışmaya rağmen zorlandı" in (r.get("reason") or "") for r in rows)
    csv_text = (await client.get(f"{API}/audit/export.csv", params={"entity_type": "assignment"}, headers=h)).text
    assert "çakışmaya rağmen zorlandı" in csv_text and "forced despite" not in csv_text
    # an English client gets the English suffix
    back = [{"aid": ids["eng"], "room_ids": [ids["A101"]]}]
    assert (await client.post(url, json={"moves": back}, headers=h)).json()["applied"]
    r = await client.post(
        url, json={"moves": blocked, "force": True, "reason": "Dean's request", "lang": "en"}, headers=h
    )
    assert r.json()["applied"]
    assert any(
        x.startswith("Dean's request (forced despite 1 conflict: ")
        for x in await _audit_reasons("assignment.bulk_move")
    )


async def test_56_capacity_refusal_carries_the_override_hint_in_turkish(bahar):  # noqa: F811
    c, term = bahar.client, bahar.term_id
    ing, b201 = await _ing302(), (await room("B201")).id
    r = await c.post(f"{API}/constraints", json=_pin(term, ing, b201), headers=bahar.admin)
    assert r.status_code == 422, r.text
    d = r.json()["detail"]
    assert d["code"] == "capacity" and d["message_tr"] == "100 öğrenci 30 kişilik B 201'e sığmaz"
    assert d["override_tr"] == "Planlama yöneticisi yazılı gerekçeyle yine de sabitleyebilir."
    assert d["override_en"] == "A planning administrator may keep it with a written reason."
    assert d["override"] == d["override_en"]
