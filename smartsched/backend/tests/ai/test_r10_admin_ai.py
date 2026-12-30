"""Round 10, AI admin (#253, #255, #257): 0 = blocked for a person or a role, old zeros keep meaning "no limit",
the last key test belongs to the current key and shows on both tabs, one unit word in the allocation warning."""

from __future__ import annotations

import pytest
from app.ai import gateway as gw
from app.core.db import get_session_factory
from app.core.security import hash_password
from app.models import Setting, User
from app.services import ai_usage as meter

from tests.api_fixtures import login

LIMITS = "/api/v1/ai/admin/limits"
KEY_1 = "sk-" + "test-" + "a" * 24
KEY_2 = "sk-" + "test-" + "b" * 24


@pytest.fixture(autouse=True)
def _reset():
    meter.reset_state()
    yield
    meter.reset_state()


async def _user(session, email: str = "a@uni.edu.tr", role: str = "PLANNER") -> User:
    u = User(email=email, password_hash=hash_password("parola-1234"), role=role, full_name="A. B.")
    session.add(u)
    await session.commit()
    await session.refresh(u)
    return u


async def _reserve(session, u: User) -> meter.Reservation:
    return await meter.reserve(session, user_id=u.id, est_tokens=10, est_cost=0, feature="chat")


# ------------------------------------------------------------------ #255: 0 = blocked


@pytest.mark.parametrize("level", ["users", "roles"])
async def test_zero_blocks_a_person_and_a_role(session, level):
    u, other = await _user(session), await _user(session, "b@uni.edu.tr", role="VIEWER")
    key = str(u.id) if level == "users" else "PLANNER"
    await gw.put_json(session, gw.LIMITS_KEY, {"limits_version": 2, level: {key: {"daily": 0}}})
    await session.commit()
    with pytest.raises(meter.LimitRefusal) as exc:
        await _reserve(session, u)
    assert (exc.value.code, exc.value.scope) == ("ai_user_blocked", "user_blocked")
    await meter.release(await _reserve(session, other))
    st = await meter.user_state(session, u)
    assert st["blocked"] is True and st["state"] == "hard" and st["pct"] is None
    assert await meter.check_alerts(u.id) == []  # nobody is told that "100 % is used"


async def test_a_persons_own_value_wins_over_the_blocked_role(session):
    u = await _user(session)
    for own in ({"daily": 500}, {"daily": None}):
        limits = {"limits_version": 2, "roles": {"PLANNER": {"daily": 0}}, "users": {str(u.id): own}}
        await gw.put_json(session, gw.LIMITS_KEY, limits)
        await session.commit()
        await meter.release(await _reserve(session, u))


async def test_zeros_stored_before_the_change_still_mean_no_limit(session):
    """Stored without ``limits_version``: 0 for a person lifted the default of 5, and still does."""
    u = await _user(session)
    old = {
        "user_daily_tokens": 5,
        "users": {str(u.id): {"daily": 0, "audio_daily": 0}},
        "roles": {"ADMIN": {"monthly": 0}},
    }
    await gw.put_json(session, gw.LIMITS_KEY, old)
    await session.commit()
    await meter.release(await _reserve(session, u))
    limits = await gw.get_limits(session)
    assert limits["users"][str(u.id)] == {"daily": None, "audio_daily": None}
    assert limits["roles"] == {"ADMIN": {"monthly": None}} and limits["user_daily_tokens"] == 5
    assert meter.user_limits(limits, u)["blocked"] is False
    assert meter.user_audio_limits(limits, u) == {"daily_s": 0, "monthly_s": 6000, "blocked": False}


async def test_zero_minutes_block_voice(session):
    u = await _user(session)
    await gw.put_json(session, gw.LIMITS_KEY, {"limits_version": 2, "users": {str(u.id): {"audio_daily": 0}}})
    await session.commit()
    with pytest.raises(meter.LimitRefusal) as exc:
        await meter.reserve_audio(session, user_id=u.id, est_audio_s=3, est_cost=0)
    assert exc.value.code == "ai_voice_blocked"
    await meter.release(await _reserve(session, u))  # writing to the AI is another limit


async def test_the_api_keeps_null_and_zero_apart_and_refuses_an_old_pages_zero(client):
    h = await login(client)
    async with get_session_factory()() as s:
        await gw.put_json(s, gw.LIMITS_KEY, {"users": {"7": {"daily": 0}}})
        await s.commit()
    assert (await client.get(LIMITS, headers=h)).json()["users"] == {"7": {"daily": None}}
    # a page opened before the update sends 0 for "no limit": neither meaning is guessed
    r = await client.put(LIMITS, json={"users": {"7": {"daily": 0}}}, headers=h)
    assert r.status_code == 422 and r.json()["detail"]["code"] == "limit_zero_changed"
    # an unrelated save keeps the old person unlimited
    r = await client.put(LIMITS, json={"soft_pct": 70}, headers=h)
    assert r.status_code == 200 and r.json()["users"] == {"7": {"daily": None}}
    body = {"limits_version": 2, "users": {"7": {"daily": None, "monthly": 40}, "8": {"daily": 0}}}
    r = await client.put(LIMITS, json=body, headers=h)
    assert r.status_code == 200, r.text
    again = (await client.get(LIMITS, headers=h)).json()
    assert again["users"] == body["users"] and again["limits_version"] == 2


# ------------------------------------------------------------------ #253: the last key test


async def _put_key(client, h, key: str) -> None:
    r = await client.put("/api/v1/settings", json={"anthropic_api_key": key}, headers=h)
    assert r.status_code == 200, r.text


async def _card(client, h) -> dict:
    d = (await client.get("/api/v1/ai/admin/providers", headers=h)).json()
    return next(p for p in d["providers"] if p["id"] == "anthropic")


async def test_a_key_test_on_the_overview_shows_on_the_provider_card_until_the_key_changes(client, monkeypatch):
    from app.api.v1 import settings as api

    async def rejected(_key, _model):
        return False, "Anthropic rejected the API key (authentication error)"

    monkeypatch.setattr(api, "_probe_ai", rejected)
    h = await login(client)
    await _put_key(client, h, KEY_1)
    assert not (await _card(client, h))["last_test"].get("at")
    assert (await client.post("/api/v1/settings/test-ai", json={}, headers=h)).json()["ok"] is False
    t = (await _card(client, h))["last_test"]
    assert t["ok"] is False and "rejected" in t["detail"] and "fp" not in t
    assert (await client.get("/api/v1/settings", headers=h)).json()["anthropic_api_key"]["status"] == "failed"
    await _put_key(client, h, KEY_2)
    assert not (await _card(client, h))["last_test"].get("at")


async def test_a_provider_test_is_forgotten_with_its_key_and_never_shows_the_fingerprint(client):
    async with get_session_factory()() as s:
        await gw.set_provider_secret(s, "openai", "api_key", KEY_1)
        secrets = await gw.provider_secrets(s, "openai")
        await gw.store_test(s, "openai", {"at": "2026-12-30T10:00:00+00:00", "ok": False, "detail": "x"}, secrets)
        await s.commit()
        assert KEY_1 not in (await s.get(Setting, "ai.provider.openai.test")).value
        assert await gw.last_test(s, "openai") == {"at": "2026-12-30T10:00:00+00:00", "ok": False, "detail": "x"}
        await gw.set_provider_secret(s, "openai", "api_key", KEY_2)
        assert await gw.last_test(s, "openai") == {}


# ------------------------------------------------------------------ #257: one unit word


async def test_the_allocation_sentences_say_units(session):
    from app.models import Faculty

    f = Faculty(name="Tıp Fakültesi", canonical_name="tip fakultesi")
    session.add(f)
    await session.commit()
    limits = {"org_monthly_tokens": 1000, "faculties": {str(f.id): {"monthly_tokens": 1200}}}
    _, warnings = await meter.check_allocations(session, limits)
    assert "1200 AI units" in warnings[0]["message_en"] and "1200 birim" in warnings[0]["message_tr"]
    assert "token" not in warnings[0]["message_en"] and "jeton" not in warnings[0]["message_tr"]
