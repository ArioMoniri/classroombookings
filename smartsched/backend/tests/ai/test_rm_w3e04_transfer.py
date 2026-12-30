"""W3E-04: the transfer register. No personal data to an AI provider without a complete entry, the default provider,
a fallback and the scope classifier included; the admin sees what is missing; the product fills in nothing."""

from __future__ import annotations

import httpx
import pytest
from app.ai import gateway as gw
from app.ai import pipeline
from app.ai.client import AIUpstreamError, get_client
from app.ai.context import FEATURES, ai_scope
from app.ai.pipeline import AIGuardError
from app.ai.readiness import readiness
from app.services import transfer_register as tr

from tests.ai.conftest import store_key, text
from tests.api_fixtures import (
    client,  # noqa: F401
    login,
)
from tests.transfer_support import ENTRY, allow_transfer

ASK = {"system": "x", "messages": [{"role": "user", "content": "PHAR 240"}], "max_tokens": 10}
PROVIDERS = "/api/v1/ai/admin/providers"


@pytest.fixture(autouse=True)
def _clean():
    pipeline.reset_state()
    yield
    pipeline.TEST_TRANSPORT[0] = None
    pipeline.reset_state()


@pytest.mark.parametrize(
    ("change", "gaps"),
    [
        ({}, []),
        ({"zdr": True, "retention": None}, []),  # nothing is kept: no period to give
        ({"zdr": None}, ["zdr"]),
        ({"zdr": False, "retention": ""}, ["retention"]),
        ({"kvkk_mechanism": "none"}, ["kvkk_mechanism"]),
        ({"contract_date": None, "notification_date": None}, ["contract_date", "notification_date"]),
        ({"kvkk_mechanism": "adequacy", "contract_date": None, "notification_date": None}, []),
        ({"region": None}, ["region"]),
    ],
)
def test_what_an_entry_lacks(change, gaps):
    assert tr.missing({**ENTRY, **change}) == gaps


def test_an_empty_entry_lacks_everything_that_applies():
    assert tr.missing(None) == tr.missing({}) == ["kvkk_mechanism", "region", "zdr", "retention"]


def test_every_feature_but_the_connection_test_can_carry_personal_data():
    assert all(gw.carries_personal_data(f) for f in (*FEATURES, "guard", "other"))
    assert not gw.carries_personal_data("test")


@pytest.mark.parametrize("feature", ["chat", "explain"])
async def test_the_default_provider_is_refused_without_an_entry(session, fake_sdk, feature):
    await store_key(session, transfer=False)
    await session.commit()
    c = await get_client(session, feature=feature)
    with ai_scope(feature), pytest.raises(AIGuardError) as exc:
        await c.complete(**ASK)
    assert exc.value.status_code == 409 and exc.value.code == "ai_transfer_basis_missing" and fake_sdk.calls == []
    await allow_transfer(session)
    await session.commit()
    fake_sdk.script = [text("Tamam.")]
    c = await get_client(session, feature=feature)
    with ai_scope(feature):
        await c.complete(**ASK)
    assert len(fake_sdk.calls) == 1


async def test_a_fallback_without_an_entry_is_not_used(session, fake_sdk):
    await store_key(session, transfer=False)
    await gw.set_provider_secret(session, "openai", "api_key", "sk-" + "openai-123456")
    await allow_transfer(session, "openai")
    route = {
        "provider": "openai",
        "model": "gpt-5-mini",
        "fallback_provider": "anthropic",
        "fallback_model": "claude-sonnet-5-5",
    }
    await gw.put_json(session, gw.ROUTES_KEY, {"features": {"chat": route}})
    await session.commit()
    pipeline.TEST_TRANSPORT[0] = httpx.MockTransport(lambda r: httpx.Response(503, json={"error": "down"}))
    c = await get_client(session, feature="chat")
    with ai_scope("chat"), pytest.raises(AIUpstreamError):
        await c.complete(**ASK)
    assert fake_sdk.calls == []


async def test_the_file_council_reads_locally_while_the_entry_is_open(session, fake_sdk, monkeypatch):
    from types import SimpleNamespace

    from app.council import orchestrator

    async def allowed(*_a):  # type: ignore[no-untyped-def]
        return True

    monkeypatch.setattr(orchestrator, "ai_allowed", allowed)
    job = SimpleNamespace(id=1, mode="general", lang="tr", year_hint=None, settings={"ai": True})
    await store_key(session, transfer=False)
    await session.commit()
    ctx = await orchestrator.make_ctx(job)  # type: ignore[arg-type]
    assert ctx.client is None and "transfer record is incomplete" in ctx.ai_note
    await allow_transfer(session)
    assert (await orchestrator.make_ctx(job)).client is not None  # type: ignore[arg-type]


async def test_the_readiness_list_names_the_gap(session):
    await store_key(session, transfer=False)
    await session.commit()
    gate = next(g for g in (await readiness(session))["gates"] if g["id"] == "transfer")
    assert gate["state"] == "fail" and gate["who"] == "kvkk" and gate["fix"]["href"] == "/admin/ai?tab=providers"
    assert gate["detail"]["missing"] == ["kvkk_mechanism", "region", "zdr", "retention"]
    await allow_transfer(session)
    gate = next(g for g in (await readiness(session))["gates"] if g["id"] == "transfer")
    assert gate["state"] == "ok"


async def test_the_admin_page_gets_what_is_missing(client):  # noqa: F811
    h = await login(client)

    async def put(entry):
        r = await client.put(f"{PROVIDERS}/anthropic", json={"transfer": entry}, headers=h)
        assert r.status_code == 200, r.text
        return r.json()

    rows = (await client.get(PROVIDERS, headers=h)).json()["providers"]
    default = next(p for p in rows if p["id"] == "anthropic")
    assert default["transfer"] == {} and default["transfer_ok"] is False  # nothing is filled in for the institution
    assert default["transfer_missing"] == ["kvkk_mechanism", "region", "zdr", "retention"]
    out = await put({"region": " test-region ", "zdr": False})
    assert out["transfer"]["region"] == "test-region" and out["transfer"]["zdr"] is False
    assert out["transfer_missing"] == ["kvkk_mechanism", "retention"] and out["transfer_ok"] is False
    out = await put(ENTRY)
    assert out["transfer_ok"] is True and out["transfer_missing"] == []
    bad = {**ENTRY, "contract_date": "dün"}
    assert (await client.put(f"{PROVIDERS}/anthropic", json={"transfer": bad}, headers=h)).status_code == 422
