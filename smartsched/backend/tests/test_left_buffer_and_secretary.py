"""Roadmap: the reservation buffer also counts the published timetable's classes, and the notices about clashing
bookings without an owner reach the department's secretary (``planning.department``)."""

from __future__ import annotations

from datetime import date

from app.core import db as dbmod
from app.models import (
    Assignment,
    Booking,
    InAppNotification,
    Instructor,
    MeetingRequest,
    Program,
    SectionInstructor,
    User,
)
from app.services.bookings import timetable_occupancy
from sqlalchemy import select, update

from tests.crbs_env import env  # noqa: F401
from tests.test_wave2_conflicts import C, _board_slots, _unpublish

POL = "/api/v1/booking-policies"


async def _after_a_class(run_id: int) -> tuple[int, date, int, int]:
    """(room id, date, first free period after a class, the class's assignment id): the 10-minute break between."""
    days = [date(2026, 2, d) for d in (17, 18, 19, 20)]
    async with dbmod.get_session_factory()() as s:
        occ = await timetable_occupancy(s, None, days[0], days[-1])
        q = select(Assignment.id, Assignment.meeting_request_id).where(Assignment.run_id == run_id)
        requests = {a: m for a, m in (await s.execute(q)).all()}
    for (rid, d), held in sorted(occ.items()):
        for h in held:
            p = h.end + 1
            free = p <= 12 and not any(x.overlaps(p, p + 1) for x in held)
            if h.kind == "timetable" and h.run_id == run_id and requests.get(h.ref_id) and free:
                return rid, d, p, h.ref_id
    raise AssertionError("no class with a free period after it")


async def test_buffer_counts_the_classes_of_the_published_timetable(env):  # noqa: F811
    c = env.client
    rid, day, p, assignment_id = await _after_a_class(env.run_id)
    code = next(k for k, v in env.rooms.items() if v == rid)
    r = await c.post(POL, json={"name": "Hazırlık", "buffer_minutes": 20}, headers=env.admin)
    assert r.status_code == 201, r.text
    assert r.json()["summary"]["tr"] == ["Başka bir rezervasyon ya da dersle arasında en az 20 dakika"]
    uid, teacher = await env.user("ogretmen@uni.edu.tr", firstname="Ö", lastname="Ö")
    r = await env.book(teacher, code, day, f"P{p}")
    assert r.status_code == 409, r.text
    d = r.json()["detail"]
    assert d["code"] == "policy_buffer" and "dersine" in d["message_tr"] and "class" in d["message_en"]
    # their own class right before is no reason to keep a distance (as with their own bookings)
    async with dbmod.get_session_factory()() as s:
        a = await s.get(Assignment, assignment_id)
        assert a is not None
        mr = await s.get(MeetingRequest, a.meeting_request_id)
        assert mr is not None
        ins = Instructor(full_name="Ö Ö", canonical_name="o o test", user_id=uid)
        s.add(ins)
        await s.flush()
        s.add(SectionInstructor(section_id=mr.section_id, instructor_id=ins.id))
        await s.commit()
    r = await env.book(teacher, code, day, f"P{p}")
    assert r.status_code == 201, r.text


async def _secretary(env, email: str, dept: int) -> int:  # type: ignore[no-untyped-def]  # noqa: F811
    r = await env.client.post(
        "/api/v1/roles",
        json={"name": f"Sekreter {email[:3]}", "permissions": ["planning.department", "room.view"]},
        headers=env.admin,
    )
    assert r.status_code == 201, r.text
    role_id = r.json()["id"]
    uid, _ = await env.user(email, firstname="S", lastname="S", department_id=dept)
    async with dbmod.get_session_factory()() as s:
        await s.execute(update(User).where(User.id == uid).values(role_id=role_id))
        await s.commit()
    return uid


async def test_ownerless_clashes_are_told_to_the_departments_secretary(env):  # noqa: F811
    c = env.client
    async with dbmod.get_session_factory()() as s:
        dept, other = [p.id for p in (await s.execute(select(Program).order_by(Program.id).limit(2))).scalars()]
    sec = await _secretary(env, "bir@uni.edu.tr", dept)
    stranger = await _secretary(env, "iki@uni.edu.tr", other)
    plain, _ = await env.user("uye@uni.edu.tr", firstname="U", lastname="U", department_id=dept)
    gone, teacher = await env.user("ayrilan@uni.edu.tr", firstname="A", lastname="A", department_id=dept)
    await _unpublish(env.run_id)
    by_id = {v: k for k, v in env.rooms.items()}
    ids: list[int] = []
    for rid, d, p in await _board_slots(env.run_id, date(2026, 2, 17), date(2026, 3, 6)):
        if len(ids) == 3:
            break
        r = await env.book(teacher, by_id[rid], d, f"P{p}", confirm_unpublished=True)
        if r.status_code == 201:
            ids.append(r.json()["id"])
    async with dbmod.get_session_factory()() as s:
        await s.execute(update(User).where(User.id == gone).values(is_active=False))
        await s.execute(update(Booking).where(Booking.id.in_(ids[:2])).values(department_id=dept))
        await s.execute(update(Booking).where(Booking.id == ids[2]).values(department_id=None))
        await s.commit()

    async def notes(kind: str) -> dict[int, InAppNotification]:
        async with dbmod.get_session_factory()() as s:
            q = select(InAppNotification).where(InAppNotification.kind == kind)
            return {n.user_id: n for n in (await s.execute(q)).scalars()}

    assert (await c.post(f"/api/v1/runs/{env.run_id}/activate", headers=env.planner)).status_code == 200
    told = await notes("booking.displaced")
    assert set(told) == {sec} and stranger not in told and plain not in told
    assert told[sec].title == "Bölümünüzün sahipsiz 2 rezervasyonu yayımlanan programla çakışıyor"
    assert told[sec].link == "/bookings" and "ayrilan" not in told[sec].body

    plan = (await c.get(f"{C}/{env.run_id}/plan", headers=env.planner)).json()
    items = [
        {"conflict_id": x["conflict_id"], "action": "cancel", "reason": "Uygun derslik yok"}
        for g in plan["groups"]
        for x in g["conflicts"]
    ]
    assert len(items) == 3
    r = await c.post(f"{C}/{env.run_id}/apply", json={"items": items}, headers=env.planner)
    assert r.status_code == 200, r.text
    # one digest for the secretary; the booking without owner and department is still counted as told to nobody
    assert r.json()["notified"] == 1 and r.json()["unnotified"] == 1
    done = await notes("booking.conflict_resolved")
    assert set(done) == {sec}
    assert done[sec].title.startswith("Bölümünüzün sahipsiz rezervasyonları yeni programa göre güncellendi: 2")
