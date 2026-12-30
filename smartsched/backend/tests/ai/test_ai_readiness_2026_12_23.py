"""Owner report (December 2026): "the AI option and the AI in chat are not working" although a key was saved.

The chain between a saved key and an AI answer has nine gates on five screens; nothing showed which one was off.
``GET /ai/admin/readiness`` lists them with a repair each, ``POST /ai/admin/readiness/fix`` applies the one-click
repairs (audited), ``POST /runs/{id}/chat`` answers a coded, bilingual 409 instead of one English sentence, and the
helper counts the institution's default route as routing. No network: the keys are fakes built by concatenation
and no model is called.
"""

from __future__ import annotations

import json

from app.ai import gateway as gw
from app.core import db as dbmod
from app.core.security import hash_password
from app.models import AuditEvent, User
from app.services import kvkk
from sqlalchemy import select

from tests.ai.conftest import seed_small
from tests.api_fixtures import client, login  # noqa: F401 - fixture
from tests.transfer_support import ENTRY

KEY = "sk-ant-api03-" + "y" * 40
OTHER_KEY = "sk-" + "z" * 40
TEACHER = ("hoca@uni.edu.tr", "parola-hoca-1234")
R = "/api/v1/ai/admin/readiness"


async def _teacher(*, consent: bool = False) -> int:
    async with dbmod.get_session_factory()() as s:
        u = User(email=TEACHER[0], password_hash=hash_password(TEACHER[1]), role="TEACHER", full_name="H. Ö.")
        s.add(u)
        await s.commit()
        if consent:
            await kvkk.grant(s, u, "ai_personal")
            await s.commit()
        return u.id


def _gate(body: dict, gid: str) -> dict:
    return next(g for g in body["gates"] if g["id"] == gid)


async def _readiness(client, h) -> dict:  # noqa: F811
    r = await client.get(R, headers=h)
    assert r.status_code == 200, r.text
    return r.json()


# ------------------------------------------------------------------ the list


async def test_fresh_install_lists_every_missing_gate_with_its_repair(client):  # noqa: F811
    admin = await login(client)
    body = await _readiness(client, admin)
    assert body["ready"] is False
    assert set(body["failing"]) >= {"key", "routes", "kvkk_personal"}
    key = _gate(body, "key")
    assert key["state"] == "fail" and key["fix"] == {"kind": "link", "href": "/admin/ai?tab=providers"}
    assert key["message"]["tr"] and key["message"]["en"] and "key" in key["message"]["en"].lower()
    routes = _gate(body, "routes")
    assert routes["state"] == "fail" and routes["fix"]["kind"] == "link"  # nothing to route to yet
    kv = _gate(body, "kvkk_personal")
    assert kv["state"] == "fail" and kv["who"] == "kvkk" and kv["fix"] == {"kind": "link", "href": "/admin/kvkk"}
    assert kv["detail"] == {"default": "excluded", "grants": 0, "people": 1}
    assert _gate(body, "helper_enabled")["state"] == "ok" and _gate(body, "helper_mode")["state"] == "ok"
    assert _gate(body, "turn")["state"] == "ok" and _gate(body, "turn")["who"] == "server"
    assert _gate(body, "intake")["state"] == "info" and _gate(body, "intake")["fix"]["href"] == "/admin/ai#ai-policy"
    assert KEY not in json.dumps(body)


async def test_a_saved_key_turns_the_gates_green_except_the_kvkk_decision(client):  # noqa: F811
    admin = await login(client)
    r = await client.put("/api/v1/ai/admin/providers/anthropic", json={"api_key": KEY}, headers=admin)
    assert r.status_code == 200, r.text
    body = await _readiness(client, admin)
    assert _gate(body, "key")["state"] == "ok" and _gate(body, "key")["detail"]["providers"] == ["anthropic"]
    assert _gate(body, "provider")["state"] == "ok"
    # the key alone sends nothing: the KVKK transfer record is a decision of its own (W3E-04)
    assert body["failing"] == ["transfer", "kvkk_personal"] and _gate(body, "transfer")["who"] == "kvkk"
    r = await client.put("/api/v1/ai/admin/providers/anthropic", json={"transfer": ENTRY}, headers=admin)
    assert r.status_code == 200, r.text
    body = await _readiness(client, admin)
    assert _gate(body, "routes")["state"] == "ok"
    assert body["features"]["helper"]["source"] == "feature" and body["features"]["chat"]["usable"] is True
    assert body["failing"] == ["kvkk_personal"]  # nobody granted ai_personal: the helper answers nobody with AI
    assert KEY not in json.dumps(body)
    # one person's grant: the gate becomes a warning (a KVKK decision, never flipped by this endpoint)
    await _teacher(consent=True)
    body = await _readiness(client, admin)
    assert body["ready"] is True and body["failing"] == []
    kv = _gate(body, "kvkk_personal")
    assert kv["state"] == "warn" and kv["detail"]["grants"] == 1 and kv["detail"]["default"] == "excluded"
    async with dbmod.get_session_factory()() as s:
        assert await kvkk.ai_personal_default(s) == "excluded"  # untouched


async def test_readiness_needs_an_ai_admin(client):  # noqa: F811
    await _teacher()
    h = await login(client, *TEACHER)
    assert (await client.get(R, headers=h)).status_code == 403
    assert (await client.post(f"{R}/fix", json={"action": "helper_enable"}, headers=h)).status_code == 403


# ------------------------------------------------------------------ bug: a default route did not count for the helper


async def test_bug_default_route_to_another_provider_left_the_helper_in_guide_mode(client):  # noqa: F811
    """Repro: key saved for a non-Anthropic provider (activation finds no usable provider: no default route yet), then
    the admin picks that provider as the default route. Every feature resolves to it, the helper said ``not_routed``."""
    await _teacher(consent=True)
    admin = await login(client)
    r = await client.put("/api/v1/ai/admin/providers/openai", json={"api_key": OTHER_KEY}, headers=admin)
    assert r.status_code == 200, r.text
    async with dbmod.get_session_factory()() as s:
        assert (await gw.get_routes(s))["features"].get("helper") is None  # nothing to activate with
        await gw.put_json(s, gw.ROUTES_KEY, {"default": {"provider": "openai", "model": "gpt-x"}, "features": {}})
        await s.commit()
    h = await login(client, *TEACHER)
    st = (await client.get("/api/v1/helper/status", headers=h)).json()
    assert st["mode"] == "ai" and st["reason"] is None, st
    body = await _readiness(client, admin)
    assert _gate(body, "routes")["state"] == "ok" and body["features"]["helper"]["source"] == "default"
    assert _gate(body, "provider")["detail"]["provider"] == "openai"


# ------------------------------------------------------------------ one-click repairs


async def test_fix_helper_mode_and_switch(client):  # noqa: F811
    admin = await login(client)
    await client.put("/api/v1/ai/admin/providers/anthropic", json={"api_key": KEY}, headers=admin)
    r = await client.put("/api/v1/ai/admin/helper", json={"enabled": False, "mode": "index"}, headers=admin)
    assert r.status_code == 200, r.text
    body = await _readiness(client, admin)
    assert _gate(body, "helper_enabled")["fix"] == {"kind": "action", "action": "helper_enable"}
    assert _gate(body, "helper_mode")["fix"] == {"kind": "action", "action": "helper_ai_mode"}
    r = await client.post(f"{R}/fix", json={"action": "helper_enable"}, headers=admin)
    assert r.status_code == 200, r.text
    assert _gate(r.json(), "helper_enabled")["state"] == "ok" and r.json()["applied"] == {"helper": {"enabled": True}}
    r = await client.post(f"{R}/fix", json={"action": "helper_ai_mode"}, headers=admin)
    assert r.status_code == 200 and _gate(r.json(), "helper_mode")["state"] == "ok"
    r = await client.get("/api/v1/ai/admin/helper", headers=admin)
    assert r.json()["settings"] == {**r.json()["settings"], "enabled": True, "mode": "ai"}
    async with dbmod.get_session_factory()() as s:
        ev = (await s.execute(select(AuditEvent).where(AuditEvent.action == "ai.helper"))).scalars().all()
        assert len(ev) == 3 and all("readiness" in (e.reason or "") for e in ev[1:])


async def test_fix_enable_provider_and_the_chat_409_says_disabled(client, fake_sdk):  # noqa: F811
    """Repro: the institution's default route points at a provider whose switch is off. The UI showed the chat as
    usable (a key is stored) and the turn ended in "No Anthropic API key is configured" although the provider was
    not Anthropic and the problem was the switch."""
    admin = await login(client)
    await client.put("/api/v1/ai/admin/providers/openai", json={"api_key": OTHER_KEY}, headers=admin)
    async with dbmod.get_session_factory()() as s:
        await gw.put_json(s, gw.ROUTES_KEY, {"default": {"provider": "openai", "model": "gpt-x"}, "features": {}})
        await s.commit()
    r = await client.put("/api/v1/ai/admin/providers/openai", json={"enabled": False}, headers=admin)
    assert r.status_code == 200, r.text
    body = await _readiness(client, admin)
    gate = _gate(body, "provider")
    assert gate["state"] == "fail" and gate["fix"] == {
        "kind": "action",
        "action": "enable_provider",
        "provider": "openai",
    }
    assert "kapalı" in gate["message"]["tr"] and "switched off" in gate["message"]["en"]
    # the chat says the same thing to the planner, in both languages, instead of "No Anthropic API key"
    async with dbmod.get_session_factory()() as s:
        sd = await seed_small(s)
    r = await client.post(f"/api/v1/runs/{sd.run_id}/chat", json={"message": "merhaba", "lang": "tr"}, headers=admin)
    assert r.status_code == 409, r.text
    d = r.json()["detail"]
    assert d["code"] == "ai_not_configured" and d["cause"] == "disabled" and d["provider"] == "openai"
    assert "kapalı" in d["message_tr"] and "switched off" in d["message_en"] and d["fix_href"] == "/admin/ai"
    assert d["feature"] == "chat" and OTHER_KEY not in r.text
    assert not fake_sdk.calls
    r = await client.post(f"{R}/fix", json={"action": "enable_provider", "provider": "openai"}, headers=admin)
    assert r.status_code == 200 and _gate(r.json(), "provider")["state"] == "ok", r.text
    async with dbmod.get_session_factory()() as s:
        ev = (await s.execute(select(AuditEvent).where(AuditEvent.action == "ai.provider"))).scalars().all()
        assert any("readiness" in (e.reason or "") for e in ev)
    r = await client.post(f"{R}/fix", json={"action": "enable_provider", "provider": "nope"}, headers=admin)
    assert r.status_code == 422 and r.json()["detail"]["code"] == "unknown_provider"


async def test_fix_route_helper_replaces_a_route_to_a_provider_without_a_key(client):  # noqa: F811
    await _teacher(consent=True)
    admin = await login(client)
    await client.put("/api/v1/ai/admin/providers/anthropic", json={"api_key": KEY}, headers=admin)
    async with dbmod.get_session_factory()() as s:  # the admin's helper route points at a provider that has no key
        await gw.put_json(
            s, gw.ROUTES_KEY, {"default": None, "features": {"helper": {"provider": "openai", "model": "m"}}}
        )
        await s.commit()
    h = await login(client, *TEACHER)
    assert (await client.get("/api/v1/helper/status", headers=h)).json()["reason"] == "provider_unusable"
    body = await _readiness(client, admin)
    assert _gate(body, "routes")["state"] == "fail" and _gate(body, "routes")["fix"] == {
        "kind": "action",
        "action": "route_helper",
    }
    r = await client.post(f"{R}/fix", json={"action": "route_helper"}, headers=admin)
    assert r.status_code == 200, r.text
    assert r.json()["applied"]["helper"] == "routed" and _gate(r.json(), "routes")["state"] == "ok"
    assert (await client.get("/api/v1/helper/status", headers=h)).json()["mode"] == "ai"
    async with dbmod.get_session_factory()() as s:
        assert (await gw.get_routes(s))["features"]["helper"]["provider"] == "anthropic"
        ev = (await s.execute(select(AuditEvent).where(AuditEvent.action == "ai.routes"))).scalars().all()
        assert len(ev) == 3  # activation on key save, the removal, the new route


async def test_fix_route_helper_without_any_key_is_a_clear_409(client):  # noqa: F811
    admin = await login(client)
    r = await client.post(f"{R}/fix", json={"action": "route_helper"}, headers=admin)
    assert r.status_code == 409, r.text
    assert r.json()["detail"]["code"] == "no_provider" and r.json()["detail"]["message_tr"]
    r = await client.post(f"{R}/fix", json={"action": "flip_kvkk"}, headers=admin)
    assert r.status_code == 422  # there is no repair that changes the KVKK default


# ------------------------------------------------------------------ the chat's 409 without a key


async def test_chat_409_without_a_key_is_coded_and_bilingual_on_both_routes(client, fake_sdk):  # noqa: F811
    admin = await login(client)
    async with dbmod.get_session_factory()() as s:
        sd = await seed_small(s)
    for path in (f"/api/v1/runs/{sd.run_id}/chat", f"/api/v1/runs/{sd.run_id}/chat/stream"):
        r = await client.post(path, json={"message": "merhaba", "lang": "tr"}, headers=admin)
        assert r.status_code == 409, (path, r.text)
        d = r.json()["detail"]
        assert d["code"] == "ai_not_configured" and d["cause"] == "no_key" and d["who"] == "admin"
        assert "anahtar" in d["message_tr"] and "no key is saved" in d["message_en"]
        assert d["provider"] == "anthropic" and d["feature"] == "chat"
    assert not fake_sdk.calls
