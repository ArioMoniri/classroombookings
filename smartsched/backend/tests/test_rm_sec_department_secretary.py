"""The department secretary (academician needs Q11; ``planning.department``, app/services/department_scope.py).

Real Bahar rows of the shared published week-3 database (tests/test_p19_moderation.py). The secretary's department is
the programme of R601 PTL 102 §1. The tests pin: sees and proposes for the own departments only, no drafts, no other
planning route, and every route the permission opens is on the list below (a new route is closed until it is added)."""

from __future__ import annotations

import re
from typing import Any

from app.core import db as dbmod
from app.models import ConstraintRow, Instructor, MeetingRequest, Permission, Program, Role, ScheduleRun, Section, User
from app.services.bookings_perms import ensure_permissions_and_roles
from sqlalchemy import func, select

from tests.api_fixtures import client, login  # noqa: F401
from tests.crbs_support import make_user
from tests.test_p19_moderation import real, workdir  # noqa: F401  (shared real-data fixture)
from tests.test_p19_t2_teacher_preferences import API, ROW, _row

#: what ``planning.department`` opens, beyond what any signed-in user with ``room.view`` reaches
OPENED = {
    ("GET", "/moderation/me/matchings"),
    ("GET", "/moderation/me/rooms"),
    ("GET", "/terms/{term_id}/moderation/matchings"),
    ("GET", "/terms/{term_id}/moderation/matchings/{request_id}"),
    ("GET", "/terms/{term_id}/moderation/teacher-preferences"),
    ("POST", "/moderation/me/preferences"),
}


async def _role(c: Any, h: dict[str, str], name: str, perms: list[str]) -> int:
    r = await c.post(f"{API}/roles", json={"name": name, "permissions": perms}, headers=h)
    assert r.status_code == 201, r.text
    return int(r.json()["id"])


async def _programs(term_id: int, rid: int) -> tuple[int, int, int]:
    """(the programme of ``rid``, another programme with classes, one of its requests)."""
    async with dbmod.get_session_factory()() as s:
        q = select(MeetingRequest.id, Section.program_id).join(Section, Section.id == MeetingRequest.section_id)
        own = (await s.execute(q.where(MeetingRequest.id == rid))).one()[1]
        other = (
            await s.execute(
                q.where(
                    Section.term_id == term_id,
                    Section.program_id.is_not(None),
                    Section.program_id != own,
                    MeetingRequest.archived.is_(False),
                ).order_by(MeetingRequest.id)
            )
        ).first()
        return int(own), int(other[1]), int(other[0])


async def _own_ids(term_id: int, programs: set[int]) -> set[int]:
    async with dbmod.get_session_factory()() as s:
        q = select(MeetingRequest.id).join(Section, Section.id == MeetingRequest.section_id)
        q = q.where(Section.term_id == term_id, Section.program_id.in_(programs), MeetingRequest.archived.is_(False))
        return set((await s.execute(q)).scalars())


async def test_sees_and_proposes_for_the_own_departments_only(real: dict[str, Any]) -> None:  # noqa: F811
    c, h, tid = real["client"], real["admin"], real["term_id"]
    rid, iid, _dept = await _row(tid, ROW)
    own, other, other_rid = await _programs(tid, rid)
    role = await role_id_by_name(c, h, "Bölüm sekreteri")
    uid, sec = await make_user(c, h, "sekreter@uni.edu.tr", role="VIEWER", role_id=role, department_id=own)
    base = f"{API}/terms/{tid}/moderation"

    me = (await c.get(f"{API}/moderation/me", headers=sec)).json()
    assert (me["visibility"], me["can_edit"], me["can_add_preference"]) == ("department", False, True)
    assert [d["id"] for d in me["departments"]] == [own]

    # the lists hold every class of the department and nothing else, without the term-wide checks
    expected = await _own_ids(tid, {own})
    for path in (f"{base}/matchings", f"{API}/moderation/me/matchings?term_id={tid}"):
        r = await c.get(path, headers=sec)
        assert r.status_code == 200, r.text
        body = r.json()
        got = {i["request_id"] for i in body["items"]}
        assert got and got <= expected and rid in got and other_rid not in got
        assert body["visibility"] == "department" and body["planner_check"] is None
        assert all(not i["issues"] and i["findings"] is None for i in body["items"])
    detail = await c.get(f"{base}/matchings/{rid}", headers=sec)
    assert detail.status_code == 200 and detail.json()["detail"]["checks"] == []
    assert detail.json()["detail"]["row"]["issues"] == [] and detail.json()["detail"]["history"] == []
    assert (await c.get(f"{base}/matchings/{other_rid}", headers=sec)).status_code == 403

    # a person's record spans departments: closed, also through the course search
    assert (await c.get(f"{base}/people", params={"q": "PTL 102"}, headers=sec)).status_code == 403
    assert (await c.get(f"{API}/moderation/people/{iid}/history", headers=sec)).status_code == 403

    # a draft timetable is the planning office's
    async with dbmod.get_session_factory()() as s:
        draft = ScheduleRun(term_id=tid, kind="COURSE", horizon="WEEK", status="FEASIBLE")
        s.add(draft)
        await s.commit()
        draft_id = draft.id
    for path in (f"{base}/matchings", f"{base}/matchings/{rid}"):
        assert (await c.get(path, params={"run_id": draft_id}, headers=sec)).status_code == 403

    # proposing: the own department's class waits for the coordinator, another department's is refused
    wish = {"kind": "room", "rooms": ["c\xa0301"]}
    refused = await c.post(
        f"{API}/moderation/me/preferences", json={**wish, "request_ids": [rid, other_rid]}, headers=sec
    )
    assert refused.status_code == 403 and refused.json()["detail"]["code"] == "not_your_department"
    assert refused.json()["detail"]["message_tr"] and refused.json()["detail"]["request_ids"] == [other_rid]
    sent = await c.post(f"{API}/moderation/me/preferences", json={**wish, "request_ids": [rid]}, headers=sec)
    assert sent.status_code == 201, sent.text
    item = sent.json()["items"][0]
    assert (item["status"], item["enabled"], item["by"], item["instructor"]["id"]) == (
        "pending",
        False,
        "department",
        iid,
    )
    # she sees what was sent for her department, decides nothing
    listed = (await c.get(f"{base}/teacher-preferences", headers=sec)).json()
    assert [i["id"] for i in listed["items"]] == [item["id"]]
    decide = await c.post(f"{API}/moderation/preferences/{item['id']}/decide", json={"decision": "accept"}, headers=sec)
    assert decide.status_code == 403
    # the planning office's answer reaches her
    ok = await c.post(f"{API}/moderation/preferences/{item['id']}/decide", json={"decision": "accept"}, headers=h)
    assert ok.status_code == 200, ok.text
    notes = (await c.get(f"{API}/me/notifications", headers=sec)).json()
    assert any(n["kind"] == "preference.accepted" for n in notes)

    # a wish for another department stays invisible; a second department opens it
    async with dbmod.get_session_factory()() as s:
        s.add(
            ConstraintRow(
                term_id=tid,
                kind="room_preference",
                source="TEACHER",
                enabled=False,
                params={"event_ids": [other_rid]},
                source_ref={"review": "pending", "request_ids": [other_rid]},
            )
        )
        await s.commit()
    assert (await c.get(f"{base}/teacher-preferences", headers=sec)).json()["total"] == 1
    r = await c.put(f"{API}/users/{uid}", json={"extra_department_ids": [other, own]}, headers=h)
    assert r.status_code == 200 and r.json()["extra_department_ids"] == [other]
    assert (await c.get(f"{base}/teacher-preferences", headers=sec)).json()["total"] == 2
    assert (await c.get(f"{base}/matchings/{other_rid}", headers=sec)).status_code == 200


async def role_id_by_name(c: Any, h: dict[str, str], name: str) -> int:
    roles = (await c.get(f"{API}/roles", headers=h)).json()
    return next(int(r["id"]) for r in roles if r["name"] == name)


async def test_without_a_department_the_permission_opens_nothing(real: dict[str, Any]) -> None:  # noqa: F811
    c, h, tid = real["client"], real["admin"], real["term_id"]
    role = await role_id_by_name(c, h, "Bölüm sekreteri")
    _uid, sec = await make_user(c, h, "bolumsuz@uni.edu.tr", role="VIEWER", role_id=role)
    rid, *_ = await _row(tid, ROW)
    assert (await c.get(f"{API}/moderation/me", headers=sec)).json()["visibility"] == "none"
    for path in (
        f"{API}/terms/{tid}/moderation/matchings",
        f"{API}/moderation/me/matchings",
        f"{API}/moderation/me/rooms",
    ):
        assert (await c.get(path, headers=sec)).status_code == 403, path
    r = await c.post(
        f"{API}/moderation/me/preferences", json={"kind": "room", "rooms": ["C 301"], "request_ids": [rid]}, headers=sec
    )
    assert r.status_code == 403


async def test_an_administrator_is_no_secretary(real: dict[str, Any]) -> None:  # noqa: F811
    """The administrator role holds every permission, ``planning.department`` too: the own page and the own wish must
    stay about the person, not about the department on the account."""
    c, h, tid = real["client"], real["admin"], real["term_id"]
    rid, iid, _dept = await _row(tid, ROW)
    own, *_ = await _programs(tid, rid)
    uid, adm = await make_user(c, h, "yonetici2@uni.edu.tr", role="ADMIN", department_id=own)
    mine = f"{API}/moderation/me/matchings?term_id={tid}"
    wish = {"kind": "room", "rooms": ["C 301"], "request_ids": [rid]}

    # not linked to an instructor: the same answers as before the secretary existed
    r = await c.get(mine, headers=adm)
    assert r.status_code == 403 and r.json()["detail"]["code"] == "not_linked"
    r = await c.post(f"{API}/moderation/me/preferences", json=wish, headers=adm)
    assert r.status_code == 403 and r.json()["detail"]["code"] == "not_linked"

    async with dbmod.get_session_factory()() as s:
        ins = await s.get(Instructor, iid)
        assert ins is not None
        ins.user_id = uid
        await s.commit()
    me = (await c.get(f"{API}/moderation/me", headers=adm)).json()
    assert me["visibility"] == "all" and me["departments"] == []
    body = (await c.get(mine, headers=adm)).json()
    got = {i["request_id"] for i in body["items"]}
    assert body["visibility"] == "own" and rid in got
    assert all(iid in {p["id"] for p in i["instructors"]} for i in body["items"])
    others = await _own_ids(tid, {own}) - got
    assert others  # the department has classes of other people
    r = await c.post(f"{API}/moderation/me/preferences", json={**wish, "request_ids": [min(others)]}, headers=adm)
    assert r.status_code == 403 and r.json()["detail"]["code"] == "not_yours"
    r = await c.post(f"{API}/moderation/me/preferences", json=wish, headers=adm)
    assert r.status_code == 201 and r.json()["items"][0]["by"] == "instructor", r.text


async def test_every_other_route_stays_closed(real: dict[str, Any]) -> None:  # noqa: F811
    """Deny by default, for the whole API: each route is called once by a secretary and once by the same account type
    without ``planning.department``; the answers may differ on :data:`OPENED` only, and no route whose name says
    planning lets the secretary in."""
    from app.main import app

    c, h, tid = real["client"], real["admin"], real["term_id"]
    rid, iid, _dept = await _row(tid, ROW)
    own, _other, _r = await _programs(tid, rid)
    secretary = await role_id_by_name(c, h, "Bölüm sekreteri")
    plain = await _role(c, h, "Salon görür", ["room.view"])
    _a, sec = await make_user(c, h, "sekreter2@uni.edu.tr", role="VIEWER", role_id=secretary, department_id=own)
    _b, base = await make_user(c, h, "sade@uni.edu.tr", role="VIEWER", role_id=plain, department_id=own)
    ids = {"term_id": tid, "request_id": rid, "run_id": real["run_id"], "instructor_id": iid}
    skip = ("/auth/", "/helper", "/health", "/metrics")  # signing in and out, the assistant (its own tests), probes
    opened: set[tuple[str, str]] = set()
    seen = 0
    for full, methods in app.openapi()["paths"].items():
        short = full.removeprefix(API)
        if short.startswith(skip):
            continue
        path = re.sub(r"\{(\w+)\}", lambda m: str(ids.get(m[1], 1)), full)
        for method in sorted(m.upper() for m in methods):
            kw: dict[str, Any] = {"json": {}} if method in ("POST", "PUT", "PATCH") else {}
            if short == "/moderation/me/preferences" and method == "POST":
                kw = {"json": {"kind": "room", "rooms": ["C 301"], "request_ids": [rid]}, "params": {"dry_run": "1"}}
            a = await c.request(method, path, headers=sec, **kw)
            b = await c.request(method, path, headers=base, **kw)
            seen += 1
            if a.status_code != b.status_code:
                assert b.status_code == 403, (method, short, a.status_code, b.status_code)
                opened.add((method, short))
    assert seen > 200
    assert opened == OPENED


async def test_planning_and_run_routes_refuse_the_secretary(real: dict[str, Any]) -> None:  # noqa: F811
    c, h, tid = real["client"], real["admin"], real["term_id"]
    rid, iid, _dept = await _row(tid, ROW)
    own, *_ = await _programs(tid, rid)
    role = await role_id_by_name(c, h, "Bölüm sekreteri")
    _uid, sec = await make_user(c, h, "sekreter3@uni.edu.tr", role="VIEWER", role_id=role, department_id=own)
    for path in ("/runs", "/requests/meetings", "/requests/exams", "/sections", "/constraints", "/imports", "/terms"):
        r = await c.get(f"{API}{path}", params={"term_id": tid}, headers=sec)
        assert r.status_code == 403, (path, r.status_code)


async def test_the_ready_made_role_is_created_once(client) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    async with dbmod.get_session_factory()() as s:
        role = (await s.execute(select(Role).where(Role.name == "Bölüm sekreteri"))).scalar_one()
        assert role.code is None and {p.name for p in role.permissions} == {"planning.department", "room.view"}
        await s.delete(role)
        await s.commit()
        await ensure_permissions_and_roles(s)
        await s.commit()
        n = (await s.execute(select(func.count()).select_from(Role).where(Role.name == "Bölüm sekreteri"))).scalar_one()
        assert n == 0
        assert (await s.execute(select(Permission.id).where(Permission.name == "planning.department"))).first()


async def test_a_secretary_cannot_change_the_own_departments(client) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    h = await login(client)
    async with dbmod.get_session_factory()() as s:
        p = Program(name="Sanat Tarihi", canonical_name="sanat tarihi")
        s.add(p)
        await s.commit()
        pid = p.id
    role = await role_id_by_name(client, h, "Bölüm sekreteri")
    uid, sec = await make_user(client, h, "sekreter4@uni.edu.tr", role="VIEWER", role_id=role)
    assert (await client.put(f"{API}/users/{uid}", json={"department_id": pid}, headers=sec)).status_code == 403
    await client.put(
        f"{API}/auth/profile", json={"department_id": pid, "extra_department_ids": [pid], "language": "tr"}, headers=sec
    )
    async with dbmod.get_session_factory()() as s:
        user = await s.get(User, uid)
        assert user is not None and user.department_id is None
    r = await client.put(f"{API}/users/{uid}", json={"extra_department_ids": [999999]}, headers=h)
    assert r.status_code == 422
