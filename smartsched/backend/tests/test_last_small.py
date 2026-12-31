"""The last check's small findings (#442, #443, #445) on small, fully known data."""

from __future__ import annotations

from app.core.db import get_session_factory
from app.models import Assignment, MeetingRequest, Room, ScheduleRun, Section

from tests.api_fixtures import login
from tests.test_api_calendar import ALL, _seed


async def _second_section(ids: dict[str, int], *, linked: bool = True, joint: bool = False) -> int:
    """BME 419 §2 for the same class (Bilgisayar Müh. 2. sınıf), Wednesday P7-P9 in C 201: both at their fixed time."""
    async with get_session_factory()() as s:
        mr1 = await s.get(MeetingRequest, ids["mr_bme"])
        assert mr1 is not None
        s1 = await s.get(Section, mr1.section_id)
        assert s1 is not None
        s2 = Section(
            term_id=s1.term_id,
            course_id=s1.course_id,
            program_id=s1.program_id,
            label="2",
            class_year=2,
            enrolment=30,
            source_key="BME 419|bm|2",
        )
        s.add(s2)
        await s.flush()
        mr2 = MeetingRequest(
            section_id=s2.id, day=3, start_period=7, end_period=9, weeks=ALL, status="LOCKED",
            definitive_room_ids=[ids["C201"]], source_key="PL:2026-TEST:BME 419#1",
        )  # fmt: skip
        s.add(mr2)
        await s.flush()
        if joint:
            run = await s.get(ScheduleRun, ids["run"])
            assert run is not None
            run.stats = {"event_members": {str(mr1.id): [mr1.id, mr2.id]}}
        a = Assignment(
            run_id=ids["run"], meeting_request_id=mr2.id if linked else None, label="BME 419 §2", weeks=ALL, day=3,
            course_codes=["BME 419"], start_period=7, end_period=9, room_ids=[ids["C201"]],
        )  # fmt: skip
        s.add(a)
        s.add(Room(building_id=(await s.get(Room, ids["A204"])).building_id, code="A300", display_name="A 300",
                   capacity=200, exam_capacity=90))  # type: ignore[union-attr]  # fmt: skip
        await s.commit()
        return int(a.id)


async def _preview(client, h, ids, **target):  # type: ignore[no-untyped-def]
    url = f"/api/v1/runs/{ids['run']}/assignments/{ids['bme']}/move-preview"
    r = await client.post(url, json=target, headers=h)
    assert r.status_code == 200, r.text
    return r.json()["items"][0]


async def _index(client, h, ids):  # type: ignore[no-untyped-def]
    r = await client.get(f"/api/v1/runs/{ids['run']}/calendar-index", headers=h)
    assert r.status_code == 200, r.text
    return r.json()


async def test_442_another_section_of_the_class_is_named_by_the_check_the_index_and_the_inspector(client):
    h = await login(client)
    ids = await _seed()
    other = await _second_section(ids)
    idx = await _index(client, h, ids)
    a300 = next(r["id"] for r in idx["rooms"] if r["code"] == "A300")
    # the move the server refuses is refused in the words of the grid's own check, once
    item = await _preview(client, h, ids, room_ids=[a300])
    assert [(i["code"], i["text"]["tr"]) for i in item["hard"]] == [
        ("cohort", "Bilgisayar Mühendisliği 2. sınıf aynı saatte BME 419 §2 dersinde")
    ]
    # the grid gets what it needs to say the same: both rows have a request of their own
    rows = {a["id"]: a for a in idx["assignments"]}
    assert rows[ids["bme"]]["own_request"] and rows[other]["own_request"]
    # and the inspector no longer says that the class is free
    r = await client.post(f"/api/v1/runs/{ids['run']}/assignments/{ids['bme']}/explain", json={"lang": "tr"}, headers=h)
    assert r.status_code == 200, r.text
    checks = {c["key"]: c for c in r.json()["checks"]}
    assert checks["cohort"]["state"] == "fail" and "BME 419 §2" in checks["cohort"]["text"]["tr"]


async def test_442_a_joint_lecture_is_no_clash(client):
    h = await login(client)
    ids = await _seed()
    await _second_section(ids, joint=True)
    a300 = next(r["id"] for r in (await _index(client, h, ids))["rooms"] if r["code"] == "A300")
    assert (await _preview(client, h, ids, room_ids=[a300]))["hard"] == []


async def test_442_a_board_cell_without_a_request_says_nothing(client):
    h = await login(client)
    ids = await _seed()
    other = await _second_section(ids, linked=False)
    idx = await _index(client, h, ids)
    a300 = next(r["id"] for r in idx["rooms"] if r["code"] == "A300")
    assert not next(a for a in idx["assignments"] if a["id"] == other)["own_request"]
    assert (await _preview(client, h, ids, room_ids=[a300]))["hard"] == []


# --------------------------------------------------------------------------------------------------
# #443: a booking in the way is a reservation; a published run is no draft
# --------------------------------------------------------------------------------------------------


def test_443_a_booking_in_the_way_is_a_reservation_in_both_languages() -> None:
    from app.services import run_truth

    found = "HEM 432 in A108 week(s) [1] day 1 P1-P2 vs block 'booking'"
    assert run_truth.message_tr(found) == "HEM 432, A108 · 1. hafta Pzt P1-P2 · derslikte rezervasyon var"
    en = run_truth.message_en(found)
    assert en.startswith("HEM 432 in A108 week") and en.endswith("Mon P1-P2 · the room has a reservation")
    # a block somebody named keeps its name
    assert run_truth.message_tr(found.replace("booking", "Bakım")).endswith("· dolu derslik: 'Bakım'")
