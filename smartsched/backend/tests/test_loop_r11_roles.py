"""Flow loop round 11 (#285): a user administrator without ``setup.roles`` sees which roles are out of reach, and a
refusal names the permissions in words. The rule itself (no escalation) is unchanged."""

from __future__ import annotations

import re

from tests.test_crbs_fixes_org import env  # noqa: F401

#: a permission code (``book_recur.view_other_notes``) in a text for people
CODE = re.compile(r"\b[a-z_]+\.[a-z_]+\b")


async def test_the_role_list_and_the_refusals_speak_to_a_limited_user_administrator(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    c = env.client
    own = (
        await c.post(
            "/api/v1/roles",
            json={"name": "Kullanıcı sorumlusu", "permissions": ["setup.users", "book_single.request"]},
            headers=env.admin,
        )
    ).json()
    _, limited = await env.user("sinirli@uni.edu.tr", role=None, role_id=own["id"])
    roles = (await c.get("/api/v1/roles", headers=limited)).json()
    assert {"TEACHER", "ADMIN"} <= {r["code"] for r in roles} and own["id"] in {r["id"] for r in roles}

    body = {"email": "yeni.kisi@uni.edu.tr", "role": "TEACHER"}
    r = await c.post("/api/v1/users", json=body, headers=limited)
    assert r.status_code == 403, r.text
    out = r.json()
    assert "Öğretim elemanı rolünü veremezsiniz" in out["message_tr"] and "başkalarının notları" in out["message_tr"]
    assert "You cannot give the role Teacher" in out["detail"]
    assert not CODE.search(out["message_tr"]) and not CODE.search(out["detail"])

    r = await c.post("/api/v1/auth/sso/admin/invites", json={**body, "provider": "local"}, headers=limited)
    assert r.status_code == 403, r.text
    assert "Öğretim elemanı rolünü veremezsiniz" in r.json()["detail"]["tr"]

    csv = "e-posta,parola,rol\ntoplu@uni.edu.tr,kirmizi-elma-agaci,Teacher\n"
    r = await c.post("/api/v1/users/import", files={"file": ("u.csv", csv.encode(), "text/csv")}, headers=limited)
    (row,) = r.json()["results"]
    assert row["status"] == "forbidden" and not CODE.search(row["error"])
    # the own role can still be given
    r = await c.post("/api/v1/users", json={"email": "ayni@uni.edu.tr", "role_id": own["id"]}, headers=limited)
    assert r.status_code == 201, r.text
