"""Round 18 (docs/testing/flows/rounds/r18-admin.md): the check of a move is the check of the whole class.

* FL-R18-ADM-001  a class or an exam held in several rooms keeps them all when only its day, hour or weeks change, from
  every one-room picker (dialog, drag, keyboard, phone); preview and write give the same verdict; a cell of an imported
  exam board still moves alone, and seats the students together with the cells that stay.
"""

from __future__ import annotations

import re
from datetime import date, time
from typing import Any

import pytest
from app.core.db import get_session_factory
from app.models import Assignment, Course, ExamRequest, MeetingRequest, Program, ScheduleRun, Section
from app.services import run_truth
from sqlalchemy import select

from tests.api_fixtures import login
from tests.crbs_env import env  # noqa: F401
from tests.test_api_calendar import ALL, _seed

MONDAY = date(2026, 4, 20)  # week 12 of the seeded term


async def _class_in_two_rooms(ids: dict[str, int], *, size: int = 90, day: int = 1) -> dict[str, int]:
    """ING 301: 90 students in A 101 (58) + C 202 (72), Monday P3-P4, all weeks."""
    async with get_session_factory()() as s:
        prog = (await s.execute(select(Program.id))).scalars().first()
        course = Course(code="ING301", display_code="ING 301", name="İngilizce")
        s.add(course)
        await s.flush()
        sec = Section(
            term_id=ids["term"], course_id=course.id, program_id=prog, label="1", class_year=3, enrolment=size,
            source_key="ING 301|bm|1",
        )  # fmt: skip
        s.add(sec)
        await s.flush()
        mr = MeetingRequest(
            section_id=sec.id, day=day, start_period=3, end_period=4, weeks=ALL, status="PARSED",
            source_key="PL:2026-TEST:ING 301#0",
        )  # fmt: skip
        s.add(mr)
        await s.flush()
        a = Assignment(
            run_id=ids["run"], meeting_request_id=mr.id, weeks=ALL, day=day, start_period=3, end_period=4,
            room_ids=[ids["A101"], ids["C202"]],
        )  # fmt: skip
        s.add(a)
        await s.commit()
        return {**ids, "ing": a.id}


async def _exam(ids: dict[str, int], rows: list[tuple[list[str], int, int]], *, size: int, origin: str) -> list[int]:
    """One exam on Monday P3-P4 of an exam run (exam seats: A 101 30, C 202 35, A 104 41, C 201 60, A 204 74)."""
    async with get_session_factory()() as s:
        ex = ExamRequest(
            term_id=ids["term"], course_code="FZT264", course_name="Sinav", enrolment=size, date=MONDAY, start_period=3,
            end_period=4, needs_room=True, status="PARSED",
        )  # fmt: skip
        params = {"source": "GRID_IMPORT"} if origin == "IMPORT" else {}
        run = ScheduleRun(
            term_id=ids["term"], kind="EXAM", horizon="TERM", status="FEASIBLE", hard_score=100, params=params, stats={}
        )  # fmt: skip
        s.add_all([ex, run])
        await s.flush()
        out = [
            Assignment(
                run_id=run.id, exam_request_id=ex.id, week=12, weeks=[12], day=1, date=MONDAY, start_period=sp,
                end_period=ep, room_ids=[ids[c] for c in codes], origin=origin,
            )
            for codes, sp, ep in rows
        ]  # fmt: skip
        s.add_all(out)
        await s.commit()
        return [run.id, *(a.id for a in out)]


def _hard(out: dict[str, Any]) -> list[str]:
    return sorted(i["code"] for it in out["items"] for i in it["hard"])


async def _both(client: Any, h: dict[str, str], run: int, aid: int, body: dict[str, Any]) -> tuple[Any, Any]:
    base = f"/api/v1/runs/{run}/assignments"
    pre = await client.post(f"{base}/{aid}/move-preview", json=body, headers=h)
    assert pre.status_code == 200, pre.text
    out = await client.post(f"{base}/bulk-move", json={"moves": [{"aid": aid, **body}]}, headers=h)
    assert out.status_code == 200, out.text
    return pre.json(), out.json()


@pytest.mark.parametrize("scope", [{"scope": "all"}, {"scope": "week", "week": 6}, {"scope": "from", "week": 6}])
@pytest.mark.parametrize("room", ["A101", "C202"])
async def test_a_class_in_two_rooms_keeps_both_when_its_day_changes(client, scope, room):
    h = await login(client)
    ids = await _class_in_two_rooms(await _seed())
    body = {"day": 5, "start_period": 3, "end_period": 4, "room_ids": [ids[room]], "keep_rooms": True, **scope}
    pre, out = await _both(client, h, ids["run"], ids["ing"], body)
    assert _hard(pre) == _hard(out) == [] and pre["ok"] and out["applied"]
    assert pre["items"][0]["room_codes"] == out["items"][0]["room_codes"] == ["A 101", "C 202"]
    moved = [a for a in out["assignments"] if a["day"] == 5]
    assert [a["rooms"] for a in moved] == [[ids["A101"], ids["C202"]]]


async def test_the_check_reads_every_room_the_class_keeps(client):
    """C 202 is blocked on Wednesday P7-P9: the class picked up in A 101 meets that block too."""
    h = await login(client)
    ids = await _class_in_two_rooms(await _seed())
    body = {"day": 3, "start_period": 7, "end_period": 8, "room_ids": [ids["A101"]], "keep_rooms": True}
    pre, out = await _both(client, h, ids["run"], ids["ing"], body)
    assert _hard(pre) == _hard(out) and "block" in _hard(pre) and not out["applied"]
    assert not {"capacity", "planner:capacity"} & set(_hard(pre))


async def test_another_room_takes_the_whole_class_and_one_room_named_on_purpose_is_one_room(client):
    h = await login(client)
    ids = await _class_in_two_rooms(await _seed())
    to = {"day": 5, "start_period": 3, "end_period": 4}
    pre, _ = await _both(client, h, ids["run"], ids["ing"], {**to, "room_ids": [ids["A101"]]})
    texts = [i["text"]["tr"] for it in pre["items"] for i in [*it["hard"], *it["soft"]] if "capacity" in i["code"]]
    assert texts == ["90 öğrenci 58 kişilik A 101'e sığmaz"]  # one sentence, a hard one
    assert _hard(pre) == ["capacity"]
    pre, out = await _both(
        client, h, ids["run"], ids["ing"], {**to, "room_ids": [ids["C201"]], "keep_rooms": True}
    )  # fmt: skip
    assert pre["ok"] and out["applied"] and pre["items"][0]["room_codes"] == ["C 201"]


async def test_the_room_list_of_the_dialog_seats_the_class_in_all_its_rooms(client):
    h = await login(client)
    ids = await _class_in_two_rooms(await _seed())
    q = {"day": 5, "start_period": 3, "end_period": 4, "exclude_assignment_id": ids["ing"]}
    out = (await client.get(f"/api/v1/runs/{ids['run']}/free-rooms", params=q, headers=h)).json()
    status = {r["code"]: r["status"] for r in out["rooms"]}
    assert status == {"A 101": "free", "C 202": "free", "C 201": "free", "A 204": "free", "A 104": "too_small"}


async def test_an_exam_in_two_rooms_keeps_both(client):
    """58 students in 30 + 35 exam seats: only the university's time stands against another day, never the seats."""
    h = await login(client)
    ids = await _seed()
    run, aid = await _exam(ids, [(["A101", "C202"], 3, 4)], size=58, origin="SOLVER")
    to = {"start_period": 3, "end_period": 4, "room_ids": [ids["A101"]], "keep_rooms": True}
    pre, out = await _both(client, h, run, aid, {**to, "day": 2})
    assert _hard(pre) == _hard(out) == ["exam_time"]


async def test_a_cell_of_an_exam_board_moves_alone_and_counts_the_cells_that_stay(client):
    h = await login(client)
    ids = await _seed()
    cells = [(["A101"], 3, 4), (["C202"], 3, 4)]
    run, first, second = await _exam(ids, cells, size=64, origin="IMPORT")
    to = {"day": 1, "start_period": 3, "end_period": 4, "keep_rooms": True}
    for aid in (first, second):  # 35 or 30 seats stay, 41 come: 64 fit
        other = second if aid == first else first
        pre = (
            await client.post(
                f"/api/v1/runs/{run}/assignments/{aid}/move-preview",
                json={**to, "room_ids": [ids["A104"]]},
                headers=h,
            )
        ).json()
        assert pre["ok"], (aid, pre["items"][0]["hard"])
        assert other not in pre["items"][0]["moved_ids"]
    # 30 seats next to 30 are too few
    async with get_session_factory()() as s:
        from app.models import Room

        small = Room(code="B101", display_name="B 101", capacity=60, exam_capacity=30, is_bookable=True)
        s.add(small)
        await s.commit()
        b101 = small.id
    pre, out = await _both(client, h, run, second, {**to, "room_ids": [b101]})
    assert _hard(pre) == _hard(out) == ["capacity"]
    assert pre["items"][0]["hard"][0]["text"]["tr"] == "64 öğrenci 60 sınav koltuklu B 101 + A 101'e sığmaz"
    # the room list says the same
    q = {"day": 1, "start_period": 3, "end_period": 4, "exclude_assignment_id": second}
    rooms = (await client.get(f"/api/v1/runs/{run}/free-rooms", params=q, headers=h)).json()["rooms"]
    status = {r["code"]: r["status"] for r in rooms}
    assert status["A 104"] == "free" and status["B 101"] == "too_small"
    pre, out = await _both(client, h, run, first, {**to, "room_ids": [ids["A104"]]})
    assert out["applied"] and _hard(pre) == _hard(out) == []
    async with get_session_factory()() as s:
        rows = {
            a.id: a.room_ids for a in (await s.execute(select(Assignment).where(Assignment.run_id == run))).scalars()
        }
    assert rows == {first: [ids["A104"]], second: [ids["C202"]]}


async def test_preview_and_write_agree_on_every_slot(client):
    """The same body gets the same reasons from the dry run and from the write, slot by slot, clash or no clash."""
    h = await login(client)
    ids = await _class_in_two_rooms(await _seed())
    seen = set()
    for day in (1, 2, 3, 5):
        for sp in (3, 8):
            for room in ("A101", "C201", "A104"):
                body = {
                    "day": day,
                    "start_period": sp,
                    "end_period": sp + 1,
                    "room_ids": [ids[room]],
                    "keep_rooms": True,
                }
                base = f"/api/v1/runs/{ids['run']}/assignments"
                pre = (await client.post(f"{base}/{ids['ing']}/move-preview", json=body, headers=h)).json()
                out = (
                    await client.post(f"{base}/bulk-move", json={"moves": [{"aid": ids["ing"], **body}]}, headers=h)
                ).json()
                assert _hard(pre) == _hard(out) and pre["ok"] == out["applied"], body
                seen.add(pre["ok"])
                if out["applied"]:
                    r = await client.post(f"{base}/restore", json=out["undo"], headers=h)
                    assert r.status_code == 200
    assert seen == {True, False}


# ---- FL-R18-ADM-002: plain words in both languages ------------------------------------------------------------------


def test_a_planner_sentence_has_no_english_word_and_no_key_in_turkish() -> None:
    tr, en = run_truth.message_tr, run_truth.message_en
    seats = "FZT264: 58 students for 30 exam seats in A 101"
    assert "koltuk" not in tr(seats) and "students" not in tr(seats)
    clash = "cohort 'fizyoterapi ve rehabilitasyon:Y2': FZT 264 day 1 P3-P4 vs FZT 266 day 1 P4-P5"
    assert tr(clash) == "Fizyoterapi ve Rehabilitasyon 2. sınıf: FZT 264 Pzt P3-P4 ↔ FZT 266 Pzt P4-P5"
    assert en(clash) == "Fizyoterapi ve Rehabilitasyon year 2: FZT 264 Mon P3-P4 vs FZT 266 Mon P4-P5"
    assert tr("cohort 'Hukuk:Y1': A day 1 P1-P2 vs B day 1 P2-P3").startswith("Hukuk 1. sınıf: A Pzt")
    assert tr("instructor '42': A day 1 P1-P2 vs B day 1 P2-P3").startswith("aynı öğretim elemanı: A")
    assert en("instructor '42': A day 1 P1-P2 vs B day 1 P2-P3").startswith("the same instructor: A Mon")
    assert en("ING 101: not placed in week(s) [3, 4]") == "ING 101: not placed in weeks 3 and 4"


# ---- FL-R18-ADM-004: a booking that waits for approval --------------------------------------------------------------


async def test_cancelling_a_booking_that_waits_for_approval_says_so(env):  # noqa: F811
    from tests.test_approval_first_bookings import THU, _mode, _people

    _, _, _, ayse = await _people(env)
    await _mode(env, "all")
    r = await env.book(ayse, "A102", THU, "P1")
    assert r.status_code == 202, r.text
    bid = r.json()["id"] if "id" in r.json() else r.json()["booking"]["id"]
    out = await env.client.post(f"/api/v1/bookings/{bid}/cancel", json={}, headers=ayse)
    assert out.status_code == 409 and out.json()["detail"]["code"] == "pending_approval", out.text
    d = out.json()["detail"]
    assert "onay bekliyor" in d["message_tr"] and "geri çek" in d["message_tr"] and "withdraw" in d["message_en"]
    many = await env.client.post("/api/v1/bookings/cancel-multi", json={"booking_ids": [bid]}, headers=ayse)
    assert many.json()["skipped"] == [{"id": bid, "reason": "pending_approval"}], many.text
    # a stranger learns nothing about the state of someone else's request
    _, other = await env.user("can.demir@uni.edu.tr", firstname="C", lastname="D")
    out = await env.client.post(f"/api/v1/bookings/{bid}/cancel", json={}, headers=other)
    assert out.status_code == 403, out.text


# ---- FL-R19-NAI-003: null in a room field that always has a value ---------------------------------------------------


@pytest.mark.parametrize("field", ["capacity", "exam_capacity", "tags", "is_bookable", "custom_fields"])
async def test_a_null_room_field_is_refused_in_words(client, field):
    h = await login(client)
    ids = await _seed()
    url = f"/api/v1/rooms/{ids['A101']}"
    before = (await client.get(url, headers=h)).json()
    r = await client.put(url, json={field: None}, headers=h)
    assert r.status_code == 422, r.text
    ctx = r.json()["detail"][0]["ctx"]
    assert "boş bırakılamaz" in ctx["message_tr"] and "cannot be empty" in ctx["message_en"]
    assert field not in ctx["message_tr"]
    assert (await client.get(url, headers=h)).json() == before
    assert (await client.put(url, json={"floor": None, "notes": None}, headers=h)).status_code == 200


async def test_the_room_editor_refuses_an_empty_capacity_too(client):
    h = await login(client)
    ids = await _seed()
    url = f"/api/v1/room-admin/rooms/{ids['A101']}"
    assert (await client.put(url, json={"capacity": None}, headers=h)).status_code == 422
    assert (await client.put(url, json={"exam_capacity": None}, headers=h)).status_code == 200


async def test_the_note_on_an_exams_hour_speaks_of_the_exam(client):
    """FL-R19-ACA-005: the group "Periyotları kısmen kapsayan sınavlar" said "ders, en az yarısını kapsadığı …"."""
    h = await login(client)
    ids = await _seed()
    run, _ = await _exam(ids, [(["A101"], 3, 4)], size=20, origin="SOLVER")
    async with get_session_factory()() as s:
        ex = (await s.execute(select(ExamRequest))).scalars().one()
        ex.start_time, ex.end_time = time(10, 0), time(12, 0)
        await s.commit()
    out = (await client.get(f"/api/v1/runs/{run}/data-issues", headers=h)).json()
    (g,) = [g for g in out["groups"] if g["code"] == "time_snapped"]
    assert "ınav" in g["hint"]["tr"] and not re.search(r"\bders", g["hint"]["tr"]) and "class" not in g["hint"]["en"]


# ---- round 20 re-test: #398 and #400 for exams -----------------------------------------------------------------------


async def test_an_exam_that_keeps_its_small_room_on_another_day_hears_about_the_seats_once(client):
    """FL-R20-RTB-001: the planner's hard rule and the cell check's warning both named the room's seats."""
    h = await login(client)
    ids = await _seed()
    run, aid = await _exam(ids, [(["A101"], 3, 4)], size=58, origin="SOLVER")  # 30 exam seats
    to = {"day": 2, "start_period": 3, "end_period": 4, "room_ids": [ids["A101"]], "keep_rooms": True}
    pre, out = await _both(client, h, run, aid, to)
    for answer in (pre, out):
        said = [i["code"] for it in answer["items"] for i in [*it["hard"], *it["soft"]] if "capacity" in i["code"]]
        assert said == ["planner:capacity"]


def test_the_groups_of_an_exam_run_speak_of_exams():
    """FL-R20-RTB-002: seven groups said "ders"; a course's code, the period words and a file's column stay."""
    from app.services.data_issues import GROUPS
    from app.services.tr_grammar import exam_words

    left = {}
    for g in GROUPS:
        said = exam_words({"tr": f"{g.title_tr} {g.hint_tr}", "en": f"{g.title_en} {g.hint_en}"})
        assert not re.search(r"\bclass(es)?\b", said["en"], re.I), g.code
        for m in re.finditer(r"\b[Dd]ers(?!li[kğ])\w* \w+", said["tr"]):
            left.setdefault(m[0].lower(), g.code)
    assert set(left) <= {"ders kodu", "ders kodları", "derse özel"}, left


async def test_the_data_notes_of_an_exam_run_say_exam(client):
    h = await login(client)
    ids = await _seed()
    run, _ = await _exam(ids, [(["A101"], 3, 4)], size=20, origin="SOLVER")
    groups = (await client.get(f"/api/v1/runs/{run}/data-issues", headers=h)).json()["groups"]
    by = {g["code"]: g for g in groups}
    assert by["missing_enrolment"]["title"] == {
        "tr": "Öğrenci sayısı girilmemiş sınavlar",
        "en": "Exams without an enrolment",
    }
