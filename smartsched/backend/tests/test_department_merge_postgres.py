"""The merge of two departments on PostgreSQL (#359): foreign keys are enforced, values are typed and row-level
security is on, so the seeded move of ``test_department_merge.py`` runs there too, by somebody with ``setup.departments``
only (what the merge moves is not limited to what that person may see)."""

from __future__ import annotations

from app.core import db as dbmod
from app.models import Program

from tests.api_fixtures import login
from tests.crbs_support import make_user
from tests.department_merge_support import COUNTS, seed
from tests.pg_support import pg_server  # noqa: F401
from tests.test_department_merge import API, check_merged
from tests.test_w3_sec_rls_postgres_api import client, pg_db, pg_template  # noqa: F401


async def test_the_whole_move_on_postgres(client) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    async with dbmod.get_session_factory()() as s:
        ids = await seed(s)
    h = await login(client)
    r = await client.post(
        "/api/v1/roles", json={"name": "Bölüm sorumlusu", "permissions": ["setup.departments"]}, headers=h
    )
    assert r.status_code == 201, r.text
    _uid, office = await make_user(client, h, "bolum@example.edu.tr", role="VIEWER", role_id=r.json()["id"])

    r = await client.get(f"{API}/{ids.keep}/merge-preview", params={"other_id": ids.gone}, headers=office)
    assert r.status_code == 200, r.text
    assert r.json()["counts"] == COUNTS
    stale = {"other_id": ids.gone, "expected": {**COUNTS, "classes": 1}}
    r = await client.post(f"{API}/{ids.keep}/merge", json=stale, headers=office)
    assert (r.status_code, r.json()["detail"]["code"]) == (409, "counts_changed")
    async with dbmod.get_session_factory()() as s:
        assert await s.get(Program, ids.gone) is not None
    r = await client.post(f"{API}/{ids.keep}/merge", json={"other_id": ids.gone, "expected": COUNTS}, headers=office)
    assert r.status_code == 200, r.text
    await check_merged(ids)
