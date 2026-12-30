"""Flow loop round 11 (#284): a rule for a room type names a type that rooms have."""

from __future__ import annotations

from app.core import db as dbmod
from app.models import ApprovalRule, BookingPolicy
from app.models.base import utcnow

from tests.test_crbs_fixes_org import env  # noqa: F401

POL, RULES, TYPES = "/api/v1/booking-policies", "/api/v1/approval-rules", "/api/v1/room-types"


async def test_the_types_of_the_rooms_with_their_numbers(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    r = await env.client.get(TYPES, headers=env.admin)
    assert r.status_code == 200, r.text
    types = {t["tag"]: t for t in r.json()}
    assert types["TIP"]["label_tr"] == "Tıp Fakültesi dersliği" and types["TIP"]["rooms"] >= 1
    assert types["PC"]["label_en"] == "Computer lab"
    _, teacher = await env.user("ogretmen@uni.edu.tr")
    assert (await env.client.get(TYPES, headers=teacher)).status_code == 403


async def test_a_label_is_stored_as_its_code(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    c = env.client
    pc = next(t["rooms"] for t in (await c.get(TYPES, headers=env.admin)).json() if t["tag"] == "PC")
    for text in ("Bilgisayar laboratuvarı", "bilgisayar", "pc"):
        r = await c.post(
            POL, json={"name": "Lab", "scope_type": "tag", "tag": text, "max_advance_days": 5}, headers=env.admin
        )
        assert r.status_code == 201, r.text
        assert r.json()["tag"] == "PC" and r.json()["matching_rooms"] == pc
        r = await c.post(RULES, json={"entity_type": "tag", "tag": text}, headers=env.admin)
        assert r.status_code == 201, r.text
        assert r.json()["tag"] == "PC" and r.json()["matching_rooms"] == pc


async def test_a_type_no_room_has_is_refused_with_the_ones_that_exist(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    c = env.client
    body = {"name": "Lab", "scope_type": "tag", "tag": "Laboratuvar", "max_advance_days": 5}
    r = await c.post(POL, json=body, headers=env.admin)
    assert r.status_code == 422 and r.json()["detail"]["code"] == "tag", r.text
    assert "“Laboratuvar” türünde derslik yok" in r.json()["detail"]["message_tr"]
    assert "Bilgisayar laboratuvarı (" in r.json()["detail"]["message_tr"]
    r = await c.post(RULES, json={"entity_type": "tag", "tag": "Laboratuvar"}, headers=env.admin)
    assert r.status_code == 422 and r.json()["detail"]["code"] == "tag", r.text


async def test_a_stored_rule_that_matches_nothing_says_so_and_can_still_be_changed(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    c = env.client
    async with dbmod.get_session_factory()() as s:
        pol = BookingPolicy(name="Eski", scope_type="tag", tag="LABORATUVAR", max_advance_days=5, created_at=utcnow())
        rule = ApprovalRule(name="Eski", entity_type="tag", tag="LABORATUVAR", steps=[])
        s.add_all([pol, rule])
        await s.commit()
        pol_id, rule_id = pol.id, rule.id
    p = next(x for x in (await c.get(POL, headers=env.admin)).json()["policies"] if x["id"] == pol_id)
    a = next(x for x in (await c.get(RULES, headers=env.admin)).json() if x["id"] == rule_id)
    assert p["matching_rooms"] == 0 and a["matching_rooms"] == 0
    r = await c.put(f"{POL}/{pol_id}", json={**p, "enabled": False}, headers=env.admin)
    assert r.status_code == 200 and r.json()["tag"] == "LABORATUVAR", r.text
    r = await c.put(
        f"{RULES}/{rule_id}", json={"entity_type": "tag", "tag": "LABORATUVAR", "active": False}, headers=env.admin
    )
    assert r.status_code == 200 and r.json()["active"] is False, r.text


async def test_an_approver_scope_given_by_its_label_covers_the_rooms(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    uid, _ = await env.user(
        "onayci@uni.edu.tr", role="ADMIN", approves_for=[{"type": "tag", "tag": "Bilgisayar laboratuvarı"}]
    )
    r = await env.client.get(f"/api/v1/users/{uid}", headers=env.admin)
    assert r.json()["approves_for"] == [{"type": "tag", "id": None, "tag": "PC"}], r.text
