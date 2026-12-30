"""Flow loop round 11 (#293): one rule for every way a password is set; no composition rules; passwords that are in use
keep working."""

from __future__ import annotations

import pytest
from app.core import db as dbmod
from app.core.security import hash_password
from app.models import User
from app.services.password_policy import MESSAGES, problem

from tests.test_au_b_admin import API
from tests.test_crbs_fixes_org import env  # noqa: F401


@pytest.mark.parametrize(
    ("password", "code"),
    [
        ("123456789012", "password_pattern"),
        ("aaaaaaaaaaaa", "password_pattern"),
        ("abcabcabcabc", "password_pattern"),
        ("987654321098", "password_pattern"),
        ("qwertyuiop12", "password_pattern"),
        ("parola123456", "password_common"),
        ("Şifre2026!", "password_common"),
        ("galatasaray1905", "password_common"),
        ("Password1234", "password_common"),
        ("ayse-ornek-2026", "password_personal"),
        ("ornek.kisi.77x", "password_personal"),
        ("bahce-ayse-kapi-26", None),
        ("kirmizi elma agaci", None),
        ("mavi-kapi-2026", None),
        ("aaaa kestane dali", None),
    ],
)
def test_the_rule(password: str, code: str | None) -> None:
    assert problem(password, ("ornek.kisi@uni.edu.tr", None, "Ayşe K.")) == code


def _refused(r, code: str) -> None:  # type: ignore[no-untyped-def]
    assert r.status_code == 422, r.text
    detail = r.json()["detail"]
    assert detail["code"] == code and detail["message_tr"] == MESSAGES[code][0] and detail["message"], r.text


async def test_every_way_a_password_is_set_follows_it(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    c, admin = env.client, env.admin
    weak, code = "123456789012", "password_pattern"
    # an administrator creates, edits, sets
    _refused(
        await c.post(
            f"{API}/users", json={"email": "bir@uni.edu.tr", "password": weak, "role": "TEACHER"}, headers=admin
        ),
        code,
    )
    good = {"email": "bir.kisi@uni.edu.tr", "password": "mavi-kapi-2026", "role": "TEACHER"}
    r = await c.post(f"{API}/users", json=good, headers=admin)
    assert r.status_code == 201, r.text
    uid = r.json()["id"]
    _refused(await c.put(f"{API}/users/{uid}", json={"password": weak}, headers=admin), code)
    _refused(await c.post(f"{API}/users/{uid}/password", json={"password": weak}, headers=admin), code)
    # the person: profile and forced change are one route
    token = (await c.post(f"{API}/auth/login", json={"email": good["email"], "password": good["password"]})).json()
    own = {"Authorization": f"Bearer {token['access_token']}"}
    body = {"current_password": good["password"], "new_password": weak}
    _refused(await c.post(f"{API}/auth/change-password", json=body, headers=own), code)
    _refused(
        await c.post(f"{API}/auth/change-password", json={**body, "new_password": "bir.kisi-2026-x"}, headers=own),
        "password_personal",
    )
    # a reset code stays usable after a refusal
    code_out = (await c.post(f"{API}/users/{uid}/reset-token", headers=admin)).json()["token"]
    confirm = f"{API}/auth/password-reset/confirm"
    _refused(await c.post(confirm, json={"token": code_out, "password": weak}), code)
    assert (await c.post(confirm, json={"token": code_out, "password": "yesil-kapi-2026"})).status_code == 200
    # an invitation
    inv = {"email": "davetli.kisi@uni.edu.tr", "provider": "local", "role": "TEACHER"}
    link = (await c.post(f"{API}/auth/sso/admin/invites", json=inv, headers=admin)).json()["link"]
    accept = f"{API}/auth/sso/invites/{link.split('invite=')[1]}/password"
    _refused(await c.post(accept, json={"password": "aaaaaaaaaaaa"}), code)
    _refused(await c.post(accept, json={"password": "davetli-2026"}), "password_personal")
    assert (await c.post(accept, json={"password": "yesil-kapi-2026"})).status_code == 200
    # a CSV file: only that row
    csv = f"e-posta,parola,rol\nuc@uni.edu.tr,{weak},Teacher\ndort@uni.edu.tr,mavi-kapi-2026,Teacher\n"
    r = await c.post(f"{API}/users/import", files={"file": ("u.csv", csv.encode(), "text/csv")}, headers=admin)
    assert [x["status"] for x in r.json()["results"]] == ["invalid", "success"], r.text
    assert r.json()["results"][0]["error"]


async def test_a_weak_password_in_use_keeps_working(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    uid, _ = await env.user("eski@uni.edu.tr")
    async with dbmod.get_session_factory()() as s:
        user = await s.get(User, uid)
        assert user is not None
        user.password_hash = hash_password("123456789012")
        await s.commit()
    r = await env.client.post(f"{API}/auth/login", json={"email": "eski@uni.edu.tr", "password": "123456789012"})
    assert r.status_code == 200 and "access_token" in r.json(), r.text
