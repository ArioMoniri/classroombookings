"""Roadmap SSO follow-ups: the Entra client signs in with a certificate (``private_key_jwt``) instead of a secret,
and sessions that began at the identity provider may end sooner (``SSO_SESSION_MINUTES``)."""

from __future__ import annotations

import base64
from urllib.parse import parse_qs

import pytest
from app.core import db as dbmod
from app.core.config import get_settings
from app.core.security import decode_access_token
from app.models import AuditEvent
from app.models.sso import SsoProvider
from app.services import sso as sso_service
from cryptography import x509
from cryptography.hazmat.primitives import hashes
from joserfc import jwt
from joserfc.jwk import RSAKey
from sqlalchemy import select

from tests.test_sso_fake_idp import CLIENT_ID, FAKE_SECRET, LOGIN, TENANT, error_of, sso  # noqa: F401

TOKEN = f"{LOGIN}/{TENANT}/oauth2/v2.0/token"


async def _provider(sso) -> dict:  # type: ignore[no-untyped-def,type-arg]  # noqa: F811
    r = await sso.client.get("/api/v1/auth/sso/admin/providers", headers=sso.admin)
    assert r.status_code == 200, r.text
    rows = r.json()["providers"] if isinstance(r.json(), dict) else r.json()
    return next(p for p in rows if p["kind"] == "entra")


async def _put(sso, pid: int, **values):  # type: ignore[no-untyped-def]  # noqa: F811
    return await sso.client.put(f"/api/v1/auth/sso/admin/providers/{pid}", json=values, headers=sso.admin)


def _certificate_entra(sso, pem: str, monkeypatch) -> list[dict[str, str]]:  # type: ignore[no-untyped-def]  # noqa: F811
    """Entra with the certificate uploaded: the assertion is checked with its public key, then the grant is served."""
    seen: list[dict[str, str]] = []
    cert = x509.load_pem_x509_certificate(pem.encode())
    fake, http = sso.fake, sso_service.http

    async def entra(req):  # type: ignore[no-untyped-def]
        if req.method != "POST" or str(req.url) != TOKEN:
            return await fake(req)
        form = {k: v[0] for k, v in parse_qs(req.content.decode()).items()}
        seen.append(form)
        assert form["client_id"] == CLIENT_ID and "client_secret" not in form and "authorization" not in req.headers
        assert form["client_assertion_type"] == "urn:ietf:params:oauth:client-assertion-type:jwt-bearer"
        from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

        pub = cert.public_key().public_bytes(Encoding.PEM, PublicFormat.SubjectPublicKeyInfo)
        token = jwt.decode(form["client_assertion"], RSAKey.import_key(pub), algorithms=["PS256"])
        thumb = base64.urlsafe_b64encode(cert.fingerprint(hashes.SHA256())).rstrip(b"=").decode()
        assert token.header["x5t#S256"] == thumb
        c = token.claims
        assert c["aud"] == TOKEN and c["iss"] == c["sub"] == CLIENT_ID and 0 < c["exp"] - c["iat"] <= 600 and c["jti"]
        body = req.content.decode() + f"&client_secret={FAKE_SECRET}"  # the fake checks everything else
        return await fake(http.Request("POST", str(req.url), content=body.encode()))

    monkeypatch.setattr(sso_service, "transport", http.MockTransport(entra))
    return seen


async def test_certificate_replaces_the_secret_only_after_the_switch(sso, monkeypatch):  # noqa: F811
    p = await _provider(sso)
    assert p["client_auth"] == "secret" and p["client_certificate"] is None
    r = await _put(sso, p["id"], client_auth="certificate")
    assert r.status_code == 422 and "client_cert_required" in r.text
    r = await _put(sso, p["id"], client_key_generate=True)
    assert r.status_code == 200, r.text
    p = await _provider(sso)
    cert = p["client_certificate"]
    assert p["client_auth"] == "secret" and cert["pem"].startswith("-----BEGIN CERTIFICATE-----")
    assert "PRIVATE" not in r.text and "client_key_enc" not in r.text
    assert (await sso.sign_in()).status_code == 200  # the secret still signs in
    assert (await _put(sso, p["id"], client_auth="certificate")).status_code == 200
    seen = _certificate_entra(sso, cert["pem"], monkeypatch)
    assert (await sso.sign_in()).status_code == 200
    assert (await sso.sign_in()).status_code == 200
    assert len(seen) == 2 and seen[0]["client_assertion"] != seen[1]["client_assertion"]
    # the certificate in use is neither replaced nor removed under the sign-ins
    for change in ({"client_key_generate": True}, {"client_key_remove": True}):
        r = await _put(sso, p["id"], **change)
        assert r.status_code == 409 and "client_cert_in_use" in r.text
    r = await _put(sso, p["id"], client_auth="secret")
    assert r.status_code == 200, r.text
    assert (await _put(sso, p["id"], client_key_remove=True)).status_code == 200
    assert (await _provider(sso))["client_certificate"] is None


async def test_certificate_alone_is_enough_and_the_key_stays_out_of_the_audit_log(sso):  # noqa: F811
    p = await _provider(sso)
    await _put(sso, p["id"], client_key_generate=True)
    assert (await _put(sso, p["id"], client_auth="certificate")).status_code == 200
    async with dbmod.get_session_factory()() as s:
        row = (await s.execute(select(SsoProvider).where(SsoProvider.name == "entra"))).scalar_one()
        row.client_secret_enc = None
        await s.commit()
        enc = str((row.options or {})["client_key_enc"])
        assert "PRIVATE" not in enc
        events = (await s.execute(select(AuditEvent).where(AuditEvent.entity_type == "sso_provider"))).scalars()
        assert all(enc not in str(e.after) and enc not in str(e.before) for e in events)
    p = await _provider(sso)
    assert p["configured"] is True and p["status"] == "connected"
    old = (await sso.client.get("/api/v1/auth/sso/admin/entra", headers=sso.admin)).json()
    assert old["configured"] is True and old["client_secret_set"] is False
    r = await _put(sso, p["id"], client_auth="secret")  # no secret is stored: that would lock everyone out
    assert r.status_code == 422 and "incomplete" in r.text


async def test_expiry_warning_follows_the_certificate_in_use(sso):  # noqa: F811
    from app.services.identity.status import integration_status

    p = await _provider(sso)
    await _put(sso, p["id"], secret_expires="2027-01-15", client_key_generate=True)

    async def expires() -> str:
        async with dbmod.get_session_factory()() as s:
            return next(c for c in await integration_status(s) if c["key"] == "identity.entra")["secret_expires_at"]

    assert await expires() == "2027-01-15"
    await _put(sso, p["id"], client_auth="certificate")
    assert await expires() == (await _provider(sso))["client_certificate"]["not_after"][:10]


@pytest.mark.parametrize(("minutes", "expected"), [(0, 720), (240, 240), (9999, 720)])
async def test_sso_sessions_may_end_sooner_password_sessions_do_not(sso, monkeypatch, minutes, expected):  # noqa: F811
    monkeypatch.setattr(get_settings(), "sso_session_minutes", minutes)
    monkeypatch.setattr(get_settings(), "jwt_expire_minutes", 720)
    out = (await sso.sign_in()).json()
    claims = decode_access_token(out["access_token"])
    assert out["expires_in"] == expected * 60 == claims["exp"] - claims["iat"]
    from tests.api_fixtures import login

    local = decode_access_token((await login(sso.client))["Authorization"].split()[1])
    assert local["exp"] - local["iat"] == 720 * 60


async def test_a_wrong_certificate_is_a_failed_exchange(sso):  # noqa: F811
    p = await _provider(sso)
    await _put(sso, p["id"], client_key_generate=True)
    await _put(sso, p["id"], client_auth="certificate")
    assert error_of(await sso.callback(await sso.start())) is not None  # the fake knows no certificate: refused
