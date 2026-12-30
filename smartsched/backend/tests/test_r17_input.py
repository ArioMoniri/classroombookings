"""Flow loop round 17, administrator and academician: what the server accepts as a name or a rule, and what a double
press does (FL-R17-ADM-001, -002, -003, FL-R17-ACA-002, #286)."""

from __future__ import annotations

from typing import Any

import pytest
from app import emails
from app.core import db as dbmod
from app.emails import KINDS, sample_context
from app.importers.room_master import parse_room_master
from app.importers.warning_text import classify
from app.models import AuditEvent, ConstraintRow, ScheduleRun
from app.schemas import names
from app.schemas.messages import Refusal
from app.services import publish_guard
from sqlalchemy import func, select

from tests.crbs_env import env  # noqa: F401

API = "/api/v1"


def said(r: Any) -> dict[str, Any]:
    """The first refused field of a 422 with both sentences."""
    assert r.status_code == 422, r.text
    issue = r.json()["detail"][0]
    assert issue["ctx"]["message_tr"] and issue["ctx"]["message_en"], issue
    return {"field": issue["loc"][-1], **issue["ctx"]}


# --- ADM-001: one rule for codes and names ----------------------------------------------------------


@pytest.mark.parametrize("bad", ["<b>Z 998</b>", "A<İ>1</İ>", "A'OR1=1", "Z 9\x0798", "-- 101", "A" * 600, "  ", "-"])
async def test_a_room_code_is_checked_by_the_server(env, bad: str) -> None:  # noqa: F811
    r = await env.client.post(f"{API}/rooms", json={"code": bad, "create_building": True}, headers=env.admin)
    assert said(r)["field"] == "code"


async def test_a_room_name_is_checked_wherever_it_is_typed(env) -> None:  # noqa: F811
    c, h = env.client, env.admin
    r = await c.post(f"{API}/rooms", json={"code": "A 998", "display_name": "n" * 65}, headers=h)
    got = said(r)
    assert got["field"] == "display_name" and "64" in got["message_tr"] and "65" in got["message_en"]
    r = await c.post(f"{API}/rooms", json={"code": "\u00a0 A  998 ", "display_name": " Küçük\tsalon "}, headers=h)
    assert r.status_code == 201, r.text
    room = r.json()
    assert (room["code"], room["display_name"]) == ("A998", "Küçük salon")
    for path in (f"{API}/rooms/{room['id']}", f"{API}/room-admin/rooms/{room['id']}"):
        assert said(await c.put(path, json={"display_name": "<i>x</i>"}, headers=h))["field"] == "display_name"
    # no name of its own: the code, never an empty or missing name
    r = await c.put(f"{API}/rooms/{room['id']}", json={"display_name": " "}, headers=h)
    assert r.status_code == 200 and r.json()["display_name"] == "A 998", r.text
    for code in ("Konferans Salonu 1", "LAB-3/B", "Şh. 12 (ek)"):
        r = await c.post(f"{API}/rooms", json={"code": code, "create_building": True}, headers=h)
        assert r.status_code == 201, r.text


@pytest.mark.parametrize(
    ("path", "body", "field", "limit"),
    [
        ("/room-admin/groups", {"name": "x"}, "name", 32),
        ("/departments", {"name": "x"}, "name", 255),
        ("/room-admin/fields", {"name": "x", "type": "TEXT"}, "name", 64),
        ("/room-admin/features", {"name": "x", "type": "BOOLEAN"}, "name", 64),
        ("/faculties", {"name": "x"}, "name", 255),
        ("/buildings", {"code": "x", "name": "Blok"}, "code", 16),
        ("/terms", {"code": "x"}, "code", 32),
        ("/terms", {"code": "2031-GUZ", "name": "x"}, "name", 128),
    ],
)
async def test_the_same_rule_for_every_named_record(env, path: str, body: dict[str, Any], field: str, limit: int):  # noqa: F811
    for bad in ("<script>1</script>", "x" * (limit + 1)):
        r = await env.client.post(f"{API}{path}", json={**body, field: bad}, headers=env.admin)
        assert said(r)["field"] == field, path


def test_the_shortest_way_from_a_bad_text_to_a_storable_one() -> None:
    assert names.fit(" A  Blok\n", names.GROUP_NAME) == ("A Blok", None)
    text, why = names.fit("<b>" + "x" * 80, names.ROOM_NAME)
    assert text == ("b" + "x" * 80)[:64] and why
    assert names.fit("<>", names.ROOM_NAME)[0] == ""
    assert names.clean_name("Derslik\u200b\u202e 1", names.ROOM_NAME) == "Derslik 1"
    with pytest.raises(Refusal):
        names.clean_name("a\x00b", names.ROOM_NAME)


def test_a_bad_row_of_the_room_list_is_named_and_the_others_come_in() -> None:
    rows, errors = parse_room_master(
        "code,capacity,building,floor\nA 101,40,A,1\nA 102,40,A<b>,1\nA 103,40,A,zemin ile birinci kat arası\n"
    )
    assert [r["code"] for r in rows] == ["A101"] and len(errors) == 2
    for text, line in zip(errors, (3, 4), strict=True):
        got = classify(text)
        assert got.row == line and got.code == "room_row_refused" and "Satır alınmadı" in got.message_tr


async def test_an_upload_does_not_make_a_term_with_markup_in_its_code(env) -> None:  # noqa: F811
    r = await env.client.post(
        f"{API}/imports/planning-list",
        data={"term_code": "<b>2031</b>"},
        files={"file": ("liste.xlsx", b"PK\x03\x04", "application/octet-stream")},
        headers=env.admin,
    )
    assert r.status_code == 422 and r.json()["detail"]["code"] == "name_characters", r.text
    assert "Dönem kodu" in r.json()["detail"]["message_tr"]


# --- ADM-002 / ACA-002: a second press has nothing left to do ---------------------------------------


async def _count(action: str) -> int:
    async with dbmod.get_session_factory()() as s:
        return int((await s.execute(select(func.count(AuditEvent.id)).where(AuditEvent.action == action))).scalar_one())


async def test_a_double_press_on_publish_activates_once(env, monkeypatch) -> None:  # noqa: F811
    async with dbmod.get_session_factory()() as s:
        run = ScheduleRun(term_id=env.term_id, kind="COURSE", status="OPTIMAL", hard_score=100.0, horizon="TERM")
        s.add(run)
        await s.commit()
        rid = run.id
    from app.api.v1 import runs

    async def clean(*_: Any) -> list[Any]:
        return []

    monkeypatch.setattr(runs, "publish_blockers", clean)
    monkeypatch.setattr(runs, "forced_breaks", clean)
    before = await _count("run.activate")
    calls: list[int] = []

    async def meanwhile(*_: Any) -> None:
        # the first press ends between the second one's look at the run and its write
        if not calls:
            calls.append(1)
            first = await env.client.post(f"{API}/runs/{rid}/activate", headers=env.admin)
            assert first.status_code == 200, first.text

    monkeypatch.setattr(publish_guard, "scope_reduction", meanwhile)
    second = await env.client.post(f"{API}/runs/{rid}/activate", json={"notify_people": True}, headers=env.admin)
    assert second.status_code == 200 and second.json()["is_active"], second.text
    assert second.json()["notified"] is None
    assert await _count("run.activate") == before + 1
    assert (await env.client.post(f"{API}/runs/{rid}/activate", headers=env.admin)).status_code == 200
    assert await _count("run.activate") == before + 1


# --- ADM-003: a rule that names nothing -------------------------------------------------------------


@pytest.mark.parametrize(
    ("kind", "params"),
    [
        ("room_forbid", {"match": ""}),
        ("room_forbid", {}),
        ("room_forbid", {"match": " ", "room_ids": [1]}),
        ("room_preference", {"match": ""}),
        ("room_preference", {"event_ids": [], "room_ids": [1]}),
        ("room_preference", {}),
        ("day_window", {}),
        ("day_window", {"match": "", "latest": 11}),
        ("day_window", {"program": "PSI"}),
    ],
)
async def test_an_empty_rule_is_refused_with_a_sentence(env, kind: str, params: dict[str, Any]) -> None:  # noqa: F811
    body = {"term_id": env.term_id, "kind": kind, "params": params, "hardness": "hard"}
    r = await env.client.post(f"{API}/constraints", json=body, headers=env.admin)
    assert r.status_code == 422, r.text
    assert r.json()["message_tr"].startswith("Kural boş")


async def test_a_rule_for_everyone_and_an_old_empty_rule_stay_editable(env) -> None:  # noqa: F811
    c, h = env.client, env.admin
    body = {"term_id": env.term_id, "kind": "day_window", "params": {"latest": 11}, "hardness": "hard"}
    assert (await c.post(f"{API}/constraints", json=body, headers=h)).status_code == 201
    async with dbmod.get_session_factory()() as s:
        old = ConstraintRow(term_id=env.term_id, kind="room_preference", params={"match": ""}, source="ADMIN")
        s.add(old)
        await s.commit()
        cid = old.id
    r = await c.put(f"{API}/constraints/{cid}", json={"params": {"match": ""}, "enabled": False}, headers=h)
    assert r.status_code == 200, r.text
    r = await c.put(f"{API}/constraints/{cid}", json={"params": {"match": " "}}, headers=h)
    assert r.status_code == 422, r.text


# --- #286: mails without the panel's address --------------------------------------------------------


@pytest.mark.parametrize("locale", ("tr", "en"))
@pytest.mark.parametrize("kind", sorted(KINDS))
def test_without_the_panel_address_no_mail_opens_an_example_host(kind: str, locale: str) -> None:
    ctx = sample_context(kind, locale, "")
    ctx.pop("host", None)
    out = emails.render(kind, locale, brand=emails.Brand(org_name="Üniversite", base_url=""), **ctx)
    assert "smartsched.example" not in out.html and "smartsched.example" not in out.text
    assert out.cta_url is None
    where = "Entegrasyonlar › Takvim" if locale == "tr" else "Integrations › Calendar"
    with_address = emails.render(kind, locale, **sample_context(kind, locale, "https://ders.kurum.example"))
    assert (where in out.text) == (where in out.html) == bool(with_address.cta_url), kind
    assert where not in with_address.text and where not in out.content


async def test_the_test_mail_and_the_preview_say_where_the_address_is_set(env) -> None:  # noqa: F811
    r = await env.client.post(
        f"{API}/mail/templates/approval_approved/preview", json={"locale": "tr"}, headers=env.admin
    )
    assert r.status_code == 200, r.text
    assert "smartsched.example" not in r.json()["html"] and "Entegrasyonlar › Takvim" in r.json()["text"]
