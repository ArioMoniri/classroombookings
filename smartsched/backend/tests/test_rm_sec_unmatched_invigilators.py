"""Exam instructors without an instructor record (ROADMAP: 63 of the Final list's names): linked to a record or added
to the invigilator pool from the plan. On the real 2026 Final run (tests/test_invigilation_api.py)."""

from __future__ import annotations

from typing import Any

import pytest
from app.core import db as dbmod
from app.models import CatalogAlias, ExamRequest, Instructor, ScheduleRun
from app.services import invigilation as svc
from app.services.calendar_duties import _owners
from sqlalchemy import select

from tests.crbs_support import make_user
from tests.test_invigilation_api import P, invig_dir, real  # noqa: F401


@pytest.fixture
async def two_strangers(real) -> set[str]:  # type: ignore[no-untyped-def]  # noqa: F811
    """Two people of the exam list whose instructor record carries another (invented) name, e.g. after a marriage."""
    _pool_info, built = await _pool(real["exam_run"])
    named = {k for post in built.inp.posts for k in post.owner_keys}
    keys = sorted(p.key for p in built.inp.people if p.key in named)[:2]
    async with dbmod.get_session_factory()() as s:
        rows = (await s.execute(select(Instructor).where(Instructor.canonical_name.in_(keys)))).scalars().all()
        assert len(rows) == 2
        for ins, name in zip(rows, ("Deneme Birinci", "Örnek İkinci"), strict=True):
            ins.full_name, ins.canonical_name = name, name.replace("İ", "i").lower()
        await s.commit()
    return set(keys)


async def _pool(run_id: int) -> tuple[dict[str, Any], svc.Built]:
    async with dbmod.get_session_factory()() as s:
        run = await s.get(ScheduleRun, run_id)
        assert run is not None
        built = await svc.build_input(s, run, {})
        return built.pool, built


async def test_an_unmatched_name_is_linked_or_added_to_the_pool(real, two_strangers):  # type: ignore[no-untyped-def]  # noqa: F811
    c, run_id = real["client"], real["exam_run"]
    before, _built = await _pool(run_id)
    r = await c.get(f"{P}/unmatched", params={"exam_run_id": run_id})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["total"] == before["unmatched"] + before["ambiguous"] == before["missing"] > 1
    assert all(i["exams"] >= 1 and i["name"] and i["reason"] in ("unmatched", "ambiguous") for i in body["items"])
    assert two_strangers <= {i["key"] for i in body["items"]}
    first, second = body["items"][0], body["items"][1]

    async with dbmod.get_session_factory()() as s:
        ins = (await s.execute(select(Instructor).where(Instructor.full_name == "Deneme Birinci"))).scalar_one()
        ins_id, canonical = ins.id, ins.canonical_name

    # link: typed with a title and an NBSP, the record answers to the exam list's name from now on
    r = await c.post(f"{P}/unmatched/link", json={"name": f"Dr.\xa0{first['name']}", "instructor_id": ins_id})
    assert r.status_code == 200, r.text
    assert (r.json()["key"], r.json()["instructor_id"]) == (first["key"], ins_id)
    after, built = await _pool(run_id)
    assert after["missing"] == before["missing"] - 1
    person = next(p for p in built.inp.people if p.id == f"INS:{ins_id}")
    assert person.key == canonical and any(canonical in post.owner_keys for post in built.inp.posts)
    async with dbmod.get_session_factory()() as s:
        alias = (await s.execute(select(CatalogAlias).where(CatalogAlias.alias == first["key"]))).scalar_one()
        assert (alias.entity, alias.target_id) == ("instructor", ins_id)  # the importers read the same row
        run = await s.get(ScheduleRun, run_id)
        rows = (await s.execute(select(ExamRequest).where(ExamRequest.term_id == run.term_id))).scalars()
        assert (await _owners(s, {e.id: e for e in rows}))[first["key"]] == ins_id  # the duty calendar too

    # pool: the person is in it by name, their own exams are known, and the list gets shorter
    r = await c.post(f"{P}/pool", json={"full_name": second["name"], "kind": "INSTRUCTOR", "term_id": body["term_id"]})
    assert r.status_code == 201, r.text
    after, built = await _pool(run_id)
    assert (after["missing"], after["pooled"]) == (before["missing"] - 2, 1)
    staff = next(p for p in built.inp.people if p.id == f"STAFF:{r.json()['id']}")
    assert staff.key == second["key"] and any(second["key"] in post.owner_keys for post in built.inp.posts)
    left = {i["key"] for i in (await c.get(f"{P}/unmatched", params={"exam_run_id": run_id})).json()["items"]}
    assert not left & {first["key"], second["key"]} and len(left) == body["total"] - 2

    events = (await c.get("/api/v1/audit", params={"action": "invigilator.link"})).json()
    assert len(events["items"] if isinstance(events, dict) else events) == 1


async def test_link_refusals(real, two_strangers):  # type: ignore[no-untyped-def]  # noqa: F811
    c, run_id = real["client"], real["exam_run"]
    admin = {"Authorization": c.headers["Authorization"]}
    name = (await c.get(f"{P}/unmatched", params={"exam_run_id": run_id})).json()["items"][0]["name"]
    assert (await c.post(f"{P}/unmatched/link", json={"name": name, "instructor_id": 999999})).status_code == 404
    async with dbmod.get_session_factory()() as s:
        a, b = (await s.execute(select(Instructor).order_by(Instructor.id).limit(2))).scalars()
    r = await c.post(f"{P}/unmatched/link", json={"name": a.full_name, "instructor_id": b.id})
    assert r.status_code == 409 and r.json()["detail"]["tr"] and r.json()["detail"]["en"]
    _uid, viewer = await make_user(c, admin, "izleyici.g@example.edu.tr", role="VIEWER")
    r = await c.post(f"{P}/unmatched/link", json={"name": name, "instructor_id": a.id}, headers=viewer)
    assert r.status_code == 403
