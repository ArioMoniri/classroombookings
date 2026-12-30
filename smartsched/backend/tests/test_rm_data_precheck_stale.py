"""ROADMAP MINOR 9: a stored pre-check (readiness, fixes) does not outlive an edit made anywhere else."""

from __future__ import annotations

from app.core.db import get_session_factory
from app.models import Holiday, MeetingRequest, Room, Section, Term
from sqlalchemy import select

from tests import studio_support
from tests.studio_support import meeting_id, room
from tests.test_studio_precheck import _fix, _items_for, _precheck

bahar = studio_support.bahar


async def _summary(b):
    r = await b.client.get(f"/api/v1/terms/{b.term_id}/studio/summary", headers=b.planner)
    assert r.status_code == 200, r.text
    return r.json()


async def test_readiness_is_unknown_after_any_edit_outside_the_draft(bahar):
    pre = await _precheck(bahar)
    fresh = await _summary(bahar)
    assert pre["data_version"] and fresh["data_version"] == pre["data_version"]
    assert fresh["readiness"] == pre["readiness"] == "blocked"

    # a room edited on the rooms page: the draft's version does not move, the readiness must
    async with get_session_factory()() as s:
        a206 = (await s.execute(select(Room).where(Room.code == "A206"))).scalar_one()
        a206.capacity += 1
        await s.commit()
    after = await _summary(bahar)
    assert after["version"] == pre["version"] and after["readiness"] == "unknown"
    assert after["data_version"] != pre["data_version"]
    pre = await _precheck(bahar)
    assert (await _summary(bahar))["readiness"] == pre["readiness"]

    # a holiday added in the calendar
    async with get_session_factory()() as s:
        term = await s.get(Term, bahar.term_id)
        s.add(Holiday(term_id=term.id, name="Tatil", date_start=term.start_date, date_end=term.start_date))
        await s.commit()
    assert (await _summary(bahar))["readiness"] == "unknown"

    # putting the value back brings the same data back: the pre-check of that data counts again
    pre = await _precheck(bahar)
    phar = await meeting_id("PHAR 240", day=1, start=1)
    for enrolment in (17, None):
        body = {"ids": [phar], "patch": {"enrolment": enrolment}} if enrolment else None
        if body:
            r = await bahar.client.put("/api/v1/studio/meetings/bulk", json=body, headers=bahar.planner)
            assert r.status_code == 200 and (await _summary(bahar))["readiness"] == "unknown"
        else:
            r = await bahar.client.post(f"/api/v1/studio/meetings/{phar}/revert", json={}, headers=bahar.planner)
            assert r.status_code == 200, r.text


async def test_a_stored_fix_is_not_applied_after_the_rooms_changed(bahar):
    phar = await meeting_id("PHAR 240", day=1, start=1)  # locked in A 206 (92 seats)
    a206 = await room("A206")
    r = await bahar.client.put(
        "/api/v1/studio/meetings/bulk",
        json={"ids": [phar], "patch": {"enrolment": a206.capacity + 20}},
        headers=bahar.planner,
    )
    assert r.status_code == 200
    item = next(it for it in _items_for(await _precheck(bahar), phar) if it["group"] == "locked_small")
    offered = next(f for f in item["fixes"] if f["option"] == "rooms")["action"]["payload"]["patch"]

    # someone takes the first offered room out of use: the stored fix would still pin it
    async with get_session_factory()() as s:
        gone = await s.get(Room, offered["requested_room_ids"][0])
        gone.is_bookable = False
        await s.commit()
    r = await _fix(bahar, item["id"], "rooms")
    assert r.status_code == 409, r.text
    # the pre-check that ran for the answer offers other rooms, and those can be applied
    item = next(it for it in _items_for(await _precheck(bahar), phar) if it["group"] == "locked_small")
    now = next(f for f in item["fixes"] if f["option"] == "rooms")["action"]["payload"]["patch"]
    assert gone.id not in now["requested_room_ids"]
    assert (await _fix(bahar, item["id"], "rooms")).status_code == 200


async def test_a_fix_for_a_problem_solved_elsewhere_is_not_applied(bahar):
    pre = await _precheck(bahar)
    known = {e for it in pre["items"] for e in it["event_ids"]}
    async with get_session_factory()() as s:
        free = (
            select(MeetingRequest.id)
            .join(Section, Section.id == MeetingRequest.section_id)
            .where(Section.term_id == bahar.term_id, MeetingRequest.status != "LOCKED")
            .where(MeetingRequest.needs_room.is_(True), MeetingRequest.day.is_not(None), Section.enrolment < 40)
            .where(MeetingRequest.start_period.is_not(None), MeetingRequest.id.not_in(known))
            .order_by(MeetingRequest.id)
        )
        mid = (await s.execute(free)).scalars().first()

    async def seats(n):
        body = {"ids": [mid], "patch": {"enrolment": n}}
        r = await bahar.client.put("/api/v1/studio/meetings/bulk", json=body, headers=bahar.planner)
        assert r.status_code == 200 and r.json()["updated"] == 1, r.text

    await seats(400)
    pre = await _precheck(bahar)
    item = next(it for it in pre["items"] if any(mid in c["request_ids"] for c in it["classes"]))
    assert any(f["option"] == "exclude" for f in item["fixes"])
    await seats(20)
    assert (await _fix(bahar, item["id"], "exclude")).status_code == 404
    draft = (await bahar.client.get(f"/api/v1/terms/{bahar.term_id}/studio", headers=bahar.planner)).json()
    assert draft["excluded_event_ids"] == []


async def test_an_unrelated_edit_does_not_block_a_fix(bahar):
    pre = await _precheck(bahar)
    item = next(it for it in pre["items"] if any(f["option"] == "exclude" for f in it["fixes"]))
    async with get_session_factory()() as s:  # another class entirely: same item, same fix
        c = (await s.execute(select(Room).where(Room.is_bookable.is_(True)).order_by(Room.capacity))).scalars().first()
        c.notes = "boyandı"
        await s.commit()
    r = await _fix(bahar, item["id"], "exclude")
    assert r.status_code == 200, r.text
