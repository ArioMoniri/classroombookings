"""Round 9, administrator: the KVKK screens and the pages around them (issues #232-#239).

* #232 the inventory names every table with personal data; a table nobody listed fails here;
* #233 the retention run says how many records first (``GET /admin/retention/preview``, writes nothing);
* #234 an erasure needs the typed word, checked by the server;
* #235 every count key an erasure or a retention run returns has a word in both languages;
* #238 the public day view is a card of its own in the integrations gallery;
* #239 the access checker answers with a verdict and the role in the reader's language.
"""

from __future__ import annotations

import importlib
import json
import pkgutil
import re
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import app.models
import pytest
from app.core import db as dbmod
from app.models import AuditEvent, Booking, InAppNotification, User
from app.models.base import Base, utcnow
from app.models.kvkk import RetentionPolicy
from app.services import kvkk
from sqlalchemy import func, select, update

from tests.crbs_env import env  # noqa: F401
from tests.wave2_support import free_rooms

MESSAGES = Path(__file__).resolve().parents[2] / "frontend" / "messages"

# --------------------------------------------------------------------------------------------------- #232 inventory

#: a column that names a person, or keeps a copy of something that may
PERSON_COLUMN = re.compile(
    r"(^|_)user_id$|actor|instructor|e?mail|full_name|displayname|username|person|phone|invigilator|requested_by"
    r"|(created|updated|decided|resolved|approved|handled|undone|cancelled)_by|owner_id|source_row|payload"
)


def _tables() -> dict[str, Any]:
    for mod in pkgutil.walk_packages(app.models.__path__, "app.models."):
        importlib.import_module(mod.name)
    return dict(Base.metadata.tables)


def _inventoried() -> set[str]:
    return {re.split(r"[ .]", t)[0] for spec in kvkk.DATA_CLASSES.values() for t in spec["tables"]}


def _names_a_person(table: Any) -> list[str]:
    out = []
    for c in table.columns:
        to = {fk.target_fullname.split(".")[0] for fk in c.foreign_keys}
        if to & {"users", "instructors"} or PERSON_COLUMN.search(c.name):
            out.append(c.name)
    return out


def test_every_table_is_in_the_inventory_or_has_a_reason() -> None:
    """A new model table fails here until it is in ``DATA_CLASSES`` or, without personal data, in
    ``NO_PERSONAL_DATA``."""
    listed = _inventoried() | set(kvkk.NO_PERSONAL_DATA)
    assert sorted(set(_tables()) - listed) == []
    assert sorted(listed - set(_tables())) == [], "a listed table that no longer exists"
    assert sorted(_inventoried() & set(kvkk.NO_PERSONAL_DATA)) == []
    assert all(why.strip() for why in kvkk.NO_PERSONAL_DATA.values())


def test_a_table_that_names_a_person_cannot_be_called_free_of_personal_data() -> None:
    tables = _tables()
    wrong = {t: cols for t in kvkk.NO_PERSONAL_DATA if (cols := _names_a_person(tables[t]))}
    assert wrong == {}


def test_the_tables_of_the_finding_are_listed_and_no_legal_basis_is_invented() -> None:
    by_table = {t: spec for spec in kvkk.DATA_CLASSES.values() for t in spec["tables"]}
    for t in ("consents", "dsr_requests", "ai_usage", "notice_acks", "constraints"):
        assert t in by_table, t
    for code, spec in kvkk.DATA_CLASSES.items():
        undecided = spec["legal_basis"] == kvkk.UNCONFIRMED
        assert undecided == ("legal_basis" in spec.get("to_confirm", [])), code


async def test_the_inventory_answer_counts_them_and_says_what_is_open(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    uid, ayse = await env.user("ayse.yilmaz@uni.edu.tr")
    assert (await env.client.post("/api/v1/me/consents/ai_personal", headers=ayse)).status_code == 200
    inv = (await env.client.get("/api/v1/admin/kvkk/inventory", headers=env.admin)).json()
    by = {c["code"]: c for c in inv["classes"]}
    assert by["consent_records"]["rows"]["consents"] == 1
    assert by["consent_records"]["to_confirm"] == ["legal_basis", "retention"]
    assert by["account"]["to_confirm"] == []
    # a part of a table is not counted: no key, so the screen shows a dash and not 0
    assert by["personal_settings"]["rows"] == {}


# --------------------------------------------------------------------------------------------------- #233 retention


async def _old_rows(env, uid: int) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    old = utcnow() - timedelta(days=900)
    async with dbmod.get_session_factory()() as s:
        s.add(AuditEvent(ts=old, action="test.event", entity_type="user", entity_id="1", actor_type="system"))
        for _ in range(3):
            s.add(InAppNotification(user_id=uid, kind="approval", title="x", body="y", created_at=old))
        await s.commit()


async def _rows(model: Any) -> int:
    async with dbmod.get_session_factory()() as s:
        return int((await s.execute(select(func.count()).select_from(model))).scalar_one())


async def test_the_preview_counts_what_the_run_removes_and_removes_nothing(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    c = env.client
    uid, ayse = await env.user("ayse.yilmaz@uni.edu.tr")
    await _old_rows(env, uid)
    day = date(2026, 2, 17)
    room = (await free_rooms(day, 1, 1))[0]
    b = await env.book(ayse, room, day, "P1")
    assert b.status_code in (200, 201), b.text
    async with dbmod.get_session_factory()() as s:  # a class three years ago
        await s.execute(update(Booking).values(date=(utcnow() - timedelta(days=1500)).date()))
        await s.commit()
    # every rule is off on a fresh installation: the preview says so and counts nothing
    r = (await c.get("/api/v1/admin/retention/preview", headers=env.admin)).json()
    assert r["total"] == 0 and {x["state"] for x in r["rules"]} == {"off"}
    for cls, body in (
        ("audit", {"retain_days": 730, "enabled": True}),
        ("notification", {"enabled": True, "legal_hold": True, "legal_hold_reason": "Yargı süreci"}),
        ("booking", {"enabled": True}),
    ):
        assert (await c.put(f"/api/v1/admin/retention/{cls}", json=body, headers=env.admin)).status_code == 200
    before = await _rows(InAppNotification), await _rows(AuditEvent)
    r = (await c.get("/api/v1/admin/retention/preview", headers=env.admin)).json()
    rules = {x["data_class"]: x for x in r["rules"]}
    assert rules["audit"]["counts"] == {"audit_events": 1}
    assert rules["booking"]["counts"]["bookings"] == 1
    assert rules["notification"]["state"] == "legal_hold" and rules["notification"]["counts"] == {}
    assert r["total"] == sum(x["total"] for x in r["rules"]) + sum(r["automatic"].values())
    assert (await _rows(InAppNotification), await _rows(AuditEvent)) == before

    # the hold is lifted by someone else after the numbers were shown: nothing is removed, the new numbers come back
    r2 = await c.put("/api/v1/admin/retention/notification", json={"legal_hold": False}, headers=env.admin)
    assert r2.status_code == 200
    stale = await c.post("/api/v1/admin/retention/run", json={"expected": r["total"]}, headers=env.admin)
    assert stale.status_code == 409 and stale.json()["detail"]["code"] == "counts_changed"
    fresh = stale.json()["detail"]["preview"]
    assert await _rows(InAppNotification) == before[0]
    assert fresh["total"] == r["total"] + 3

    ran = await c.post("/api/v1/admin/retention/run", json={"expected": fresh["total"]}, headers=env.admin)
    assert ran.status_code == 200, ran.text
    for rule in fresh["rules"]:
        assert ran.json()[rule["data_class"]] == rule["counts"]
    assert {**ran.json()["demand"], **ran.json()["helper"]} == fresh["automatic"]
    after = (await c.get("/api/v1/admin/retention/preview", headers=env.admin)).json()
    assert after["total"] == 0


async def test_the_preview_is_for_the_settings_administrator(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    _, ayse = await env.user("ayse.yilmaz@uni.edu.tr")
    assert (await env.client.get("/api/v1/admin/retention/preview", headers=ayse)).status_code == 403


# --------------------------------------------------------------------------------------------------- #234 typed word


async def test_an_erasure_needs_the_typed_word(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    c = env.client
    uid, ayse = await env.user("ayse.yilmaz@uni.edu.tr")
    rid = (await c.post("/api/v1/me/data-requests", json={"kind": "erase"}, headers=ayse)).json()["id"]
    for word in (None, "", "sıl", "sill", "evet"):
        r = await c.post(f"/api/v1/admin/dsr/{rid}/complete", json={"confirm_word": word}, headers=env.admin)
        assert r.status_code == 422, word
        d = r.json()["detail"]
        assert d["code"] == "erase_word_mismatch" and "SİL" in d["message_tr"]
    async with dbmod.get_session_factory()() as s:
        assert (await s.get(User, uid)).email == "ayse.yilmaz@uni.edu.tr"
    r = await c.post(f"/api/v1/admin/dsr/{rid}/complete", json={"confirm_word": " sil "}, headers=env.admin)
    assert r.status_code == 200 and r.json()["status"] == "DONE"


@pytest.mark.parametrize("word", ["SİL", "sil", "Sil", "ERASE", "erase"])
def test_the_erase_words(word: str) -> None:
    kvkk.check_erase_word(word)


async def test_other_requests_need_no_word(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    _, ayse = await env.user("ayse.yilmaz@uni.edu.tr")
    rid = (await env.client.post("/api/v1/me/data-requests", json={"kind": "info"}, headers=ayse)).json()["id"]
    r = await env.client.post(f"/api/v1/admin/dsr/{rid}/complete", json={"note": "Tamam"}, headers=env.admin)
    assert r.status_code == 200, r.text


# --------------------------------------------------------------------------------------------------- #235 words


def _words(lang: str, *path: str) -> dict[str, str]:
    node = json.loads((MESSAGES / f"{lang}.json").read_text("utf-8"))["kvkk"]
    for key in path:
        node = node[key]
    return node


async def test_every_count_key_has_a_word_in_both_languages(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    """The keys an erasure really returns, plus the ones only some erasures have; and the retention run's."""
    c = env.client
    _, ayse = await env.user("ayse.yilmaz@uni.edu.tr")
    rid = (await c.post("/api/v1/me/data-requests", json={"kind": "erase"}, headers=ayse)).json()["id"]
    r = await c.post(f"/api/v1/admin/dsr/{rid}/complete", json={"confirm_word": "SİL"}, headers=env.admin)
    keys = set(r.json()["result"]["counts"]) | {"helper_file_stages", "learning"}
    run = {key for cls in kvkk.FLOORS for key, _m, _c in kvkk._targets(cls, utcnow())}
    run |= set((await c.get("/api/v1/admin/retention/preview", headers=env.admin)).json()["automatic"])
    for lang in ("tr", "en"):
        assert sorted(keys - set(_words(lang, "dsr", "count"))) == [], lang
        assert sorted(run - set(_words(lang, "retention", "record"))) == [], lang


# --------------------------------------------------------------------------------------------------- #238 public card


async def test_the_public_view_has_its_own_card(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    c = env.client

    async def card() -> dict[str, Any]:
        areas = (await c.get("/api/v1/integrations/status", headers=env.admin)).json()["areas"]
        cal = next(a for a in areas if a["key"] == "calendar")
        return next(x for x in cal["cards"] if x["key"] == "calendar.public")

    off = await card()
    assert off["status"] == "disabled" and off["enabled"] is False
    assert off["toggle"]["path"] == "/public-schedule/admin/settings" and off["toggle"]["enable_in_setup"] is True
    r = await c.put("/api/v1/public-schedule/admin/settings", json={"enabled": True}, headers=env.admin)
    assert r.status_code == 200, r.text
    on = await card()
    assert on["status"] == "connected" and on["enabled"] is True and on["changed_by"]


# --------------------------------------------------------------------------------------------------- #239 access checker


async def test_the_access_checker_answers_in_one_line(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    c = env.client
    uid, _ = await env.user("ayse.yilmaz@uni.edu.tr")
    room = (await free_rooms(date(2026, 2, 17), 1, 1))[0]
    rid = env.rooms[room]

    async def check() -> dict[str, Any]:
        r = await c.get(
            "/api/v1/booking-admin/access-check", params={"user_id": uid, "room_id": rid}, headers=env.admin
        )
        assert r.status_code == 200, r.text
        return r.json()

    out = await check()
    assert out["role_label"]["tr"] == "Öğretim elemanı"
    assert out["verdict"]["answer"] in ("yes", "approval"), out["verdict"]
    rule = {"name": "Sınav salonları", "entity_type": "room", "entity_id": rid}
    r = await c.post("/api/v1/approval-rules", json=rule, headers=env.admin)
    assert r.status_code in (200, 201), r.text
    assert (await check())["verdict"] == {"answer": "approval", "reason": "rule", "rule": "Sınav salonları"}
    async with dbmod.get_session_factory()() as s:
        await s.execute(update(app.models.Room).where(app.models.Room.id == rid).values(is_bookable=False))
        await s.commit()
    assert (await check())["verdict"]["reason"] == "not_bookable"
    async with dbmod.get_session_factory()() as s:
        await s.execute(update(User).where(User.id == uid).values(is_active=False))
        await s.commit()
    assert (await check())["verdict"] == {"answer": "no", "reason": "inactive", "rule": None}


def test_the_retention_policy_model_is_used() -> None:
    """Every class with a policy has something to count: a new one without ``_targets`` would show 0 for ever."""
    for cls in kvkk.FLOORS:
        assert kvkk._targets(cls, utcnow()), cls
    assert RetentionPolicy.__tablename__ == "retention_policies"
