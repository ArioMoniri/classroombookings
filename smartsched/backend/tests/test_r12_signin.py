"""Flow-loop round 12, sign-in lane: a password change keeps this device signed in when two-step login is on (#298),
the department calendar picker offers only what the feed serves (#300), a reset code is wrong or spent (#302), and the
page can know when its session ends (#303)."""

from __future__ import annotations

from datetime import timedelta

import pytest
from app.core import security_http
from app.core.db import get_session_factory
from app.core.security import create_access_token, decode_access_token
from app.core.security_http import LIMITS
from app.models.base import utcnow
from app.models.booking import PasswordResetToken
from sqlalchemy import update

from tests.api_fixtures import client, login  # noqa: F401
from tests.au_b_support import API, PASSWORD, bearer, enrol_totp, make_user, next_code, password_step, totp_clock  # noqa: F401
from tests.test_calendar_feeds import env, new_token  # noqa: F401

EMAIL = "a.y@uni.edu.tr"
NEW = "yeni-parola-2026"


@pytest.fixture
async def setup(client):  # type: ignore[no-untyped-def]  # noqa: F811
    admin = await login(client)
    uid, headers = await make_user(client, admin, EMAIL, firstname="A.", lastname="Y.")
    return client, admin, uid, headers


async def two_step(c, secret: str, password: str = PASSWORD) -> dict[str, str]:  # type: ignore[no-untyped-def]
    step = await password_step(c, EMAIL, password)
    r = await c.post(
        f"{API}/auth/mfa/verify", json={"challenge_token": step["challenge_token"], "code": next_code(secret)}
    )
    return bearer(r.json()["access_token"])


async def test_password_change_with_2fa_keeps_this_device_and_ends_the_others(setup) -> None:  # type: ignore[no-untyped-def]
    c, _admin, uid, headers = setup
    secret, _ = await enrol_totp(c, headers)
    here, other = await two_step(c, secret), await two_step(c, secret)
    r = await c.post(
        f"{API}/auth/change-password", json={"current_password": PASSWORD, "new_password": NEW}, headers=here
    )
    assert r.status_code == 200, r.text
    fresh = bearer(r.json()["session"]["access_token"])
    me = await c.get(f"{API}/auth/me", headers=fresh)
    assert me.status_code == 200 and me.json()["id"] == uid
    # the security rule stands: every token issued before is dead, on this device and on the others
    assert [(await c.get(f"{API}/auth/me", headers=h)).status_code for h in (here, other, headers)] == [401] * 3
    # and the next sign-in still asks for the second step
    assert (await password_step(c, EMAIL, NEW))["mfa_required"] is True
    rows = (await c.get(f"{API}/auth/sessions", headers=fresh)).json()
    assert [s["current"] for s in rows] == [True]


async def test_the_continued_session_is_not_longer_than_the_old_one(setup) -> None:  # type: ignore[no-untyped-def]
    c, _admin, uid, headers = setup
    old = decode_access_token(headers["Authorization"].split()[1])
    short = bearer(create_access_token("x", {**old, "iat": old["iat"] - 3600, "exp": old["iat"] + 300}))
    r = await c.post(
        f"{API}/auth/change-password", json={"current_password": PASSWORD, "new_password": NEW}, headers=short
    )
    out = r.json()["session"]
    new = decode_access_token(out["access_token"])
    assert abs(new["exp"] - (old["iat"] + 300)) <= 2 and out["expires_in"] <= 300
    assert new["jti"] != old["jti"] and new["iat"] >= old["iat"]  # the current password was typed: a recent sign-in


async def test_a_forced_change_without_the_current_password_is_no_recent_sign_in(setup) -> None:  # type: ignore[no-untyped-def]
    c, admin, uid, headers = setup
    old = decode_access_token(headers["Authorization"].split()[1])
    aged = bearer(create_access_token("x", {**old, "iat": old["iat"] - 3600}))
    from app.models import User

    async with get_session_factory()() as s:
        await s.execute(update(User).where(User.id == uid).values(force_password_reset=True))
        await s.commit()
    r = await c.post(f"{API}/auth/change-password", json={"new_password": NEW}, headers=aged)
    assert r.status_code == 200, r.text
    fresh = r.json()["session"]["access_token"]
    assert decode_access_token(fresh)["iat"] == old["iat"] - 3600
    assert (await c.get(f"{API}/auth/me", headers=bearer(fresh))).json()["force_password_reset"] is False
    # a protected change asks for the password
    r = await c.post(f"{API}/auth/mfa/totp/start", json={}, headers=bearer(fresh))
    assert r.status_code == 403 and r.json()["detail"]["code"] == "reauth_failed"


async def test_me_says_when_the_session_ends(setup) -> None:  # type: ignore[no-untyped-def]
    c, _admin, _uid, headers = setup
    old = decode_access_token(headers["Authorization"].split()[1])
    short = bearer(create_access_token("x", {**old, "exp": old["iat"] + 120}))
    left = (await c.get(f"{API}/auth/me", headers=short)).json()["session_ends_in"]
    assert 60 < left <= 120


async def test_a_reset_code_is_wrong_or_spent(setup) -> None:  # type: ignore[no-untyped-def]
    c, admin, uid, _headers = setup

    async def confirm(token: str) -> tuple[int, dict]:  # type: ignore[type-arg]
        r = await c.post(f"{API}/auth/password-reset/confirm", json={"token": token, "password": NEW})
        return r.status_code, r.json().get("detail", {})

    async def issue() -> str:
        return (await c.post(f"{API}/users/{uid}/reset-token", headers=admin)).json()["token"]

    status, wrong = await confirm("yanlis-yanlis-yanlis")
    assert status == 400 and wrong["code"] == "invalid_code" and "süresi" not in wrong["message_tr"]
    code = await issue()
    assert (await confirm(code))[0] == 200
    status, used = await confirm(code)
    assert status == 400 and used["code"] == "code_expired"
    old = await issue()
    async with get_session_factory()() as s:
        await s.execute(update(PasswordResetToken).values(expires_at=utcnow() - timedelta(minutes=1), used_at=None))
        await s.commit()
    status, late = await confirm(old)
    assert status == 400 and late == used and "bağlantı" not in late["message_tr"]
    # neither answer names or hints at an account
    assert EMAIL not in str(wrong) + str(late)


async def test_reset_codes_are_not_guessed_without_limit(setup, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    c, *_ = setup
    rule = next(r for r in LIMITS.rules if r.name == "reset_confirm")
    assert rule.per_address is not None
    monkeypatch.setattr(LIMITS, "enforce_in_tests", True)
    monkeypatch.setattr(security_http, "is_proxy_hop", lambda _a: False)
    LIMITS.reset()
    codes = [
        (
            await c.post(f"{API}/auth/password-reset/confirm", json={"token": f"yanlis-{i:08}", "password": NEW})
        ).status_code
        for i in range(21)
    ]
    LIMITS.reset()
    assert codes[:20] == [400] * 20 and codes[20] == 429


async def test_department_options_are_the_ones_whose_feed_answers(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    c = env.client
    _uid, person = await env.user("bolumsuz@uni.edu.tr")
    planner = (await c.get(f"{API}/calendar/feeds/options", headers=env.planner)).json()["departments"]
    mine = (await c.get(f"{API}/calendar/feeds/options", headers=person)).json()["departments"]
    token = (await new_token(env, person))["token"]
    served = [
        d["id"]
        for d in planner
        if (await c.get(f"{API}/calendar/feeds/{token}/department/{d['id']}.ics")).status_code == 200
    ]
    assert len(planner) > len(served) and [d["id"] for d in mine] == served
