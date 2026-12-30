"""An exam room over its exam seats is said in words, in both languages, on every surface.

The grid's flag ("seats: A204 90 > 74") is a code for the program. The class list and a refused move showed it as it
is, and the Turkish run report kept "exam seats" in the middle of the sentence."""

from __future__ import annotations

import re

from app.core import db as dbmod
from app.models import Assignment, ExamRequest, Room
from app.services import exam_seats, run_truth

from tests.crbs_env import env  # noqa: F401
from tests.test_r14_exams import DAY, _exam_run

RAW = re.compile(r"seats:|\d+ > \d+")


async def _second_exam(env, run: int, room: str, students: int) -> int:  # noqa: F811
    """Another exam at the same time in ``room`` on the same run."""
    async with dbmod.get_session_factory()() as s:
        same = {"date": DAY, "start_period": 3, "end_period": 4}
        ex = ExamRequest(
            term_id=env.term_id, course_code="FIZ101", course_name="Fizik", enrolment=students, needs_room=True, **same
        )
        s.add(ex)
        await s.flush()
        s.add(
            Assignment(
                run_id=run,
                exam_request_id=ex.id,
                week=10,
                weeks=[10],
                day=1,
                room_ids=[env.rooms[room]],
                origin="SOLVER",
                **same,
            )
        )
        r = await s.get(Room, env.rooms[room])
        assert r is not None
        r.exam_capacity = 40
        await s.commit()
        return ex.id


async def test_the_class_list_says_the_seat_conflict_in_words(env):  # noqa: F811
    x = await _exam_run(env.term_id, ["A204"], enrolment=30)
    await _second_exam(env, x["run"], "A204", 35)
    url = f"/api/v1/terms/{env.term_id}/classes"
    r = await env.client.get(url, params={"kind": "exams", "run_id": x["run"]}, headers=env.planner)
    assert r.status_code == 200, r.text
    row = next(c for c in r.json()["items"] if c["course_code"] == "DYZ292")
    said = next(i["text"] for i in row["issues"] if i["code"] == "seats")
    assert re.fullmatch(r"A ?204 dersliğinde bu saatteki sınavlar 65 öğrenci, sınav kapasitesi 40 yer", said["tr"]), (
        said
    )
    assert re.fullmatch(r"The exams in A ?204 at this time have 65 students, for 40 exam seats", said["en"]), said


async def test_a_refused_move_says_the_seat_conflict_in_words(env):  # noqa: F811
    x = await _exam_run(env.term_id, ["A204"], enrolment=30)
    await _second_exam(env, x["run"], "A101", 35)
    url = f"/api/v1/runs/{x['run']}/assignments/{x['aid']}/move"
    r = await env.client.post(url, json={"room_ids": [env.rooms["A101"]]}, headers=env.planner)
    assert r.status_code == 200 and r.json()["ok"] is False, r.text
    seat = next(c for c in r.json()["conflicts"] if c["kind"] == "seats")
    assert "65 öğrenci" in seat["message_tr"] and "65 students" in seat["message_en"]
    assert not any(RAW.search(str(v)) for c in r.json()["conflicts"] for v in c.values())


def test_the_run_report_has_no_english_left_in_the_seat_sentence():
    said = run_truth.message_tr("A204 week 10 day 1 P3: 65 students for 40 exam seats (DYZ292, FIZ101)")
    assert said == "A204 · 10. hafta Pzt P3: 65 öğrenci, 40 sınav yeri (DYZ292, FIZ101)"
    said = run_truth.message_tr("DYZ292: 65 students in the planner's A204 (40 exam seats)")
    assert said == "DYZ292: 65 öğrenci, planlayıcının seçtiği A204 (40 sınav yeri)"


def test_only_seat_flags_are_translated():
    assert exam_seats.reason_sentence("block: A204 ETKİNLİK") is None
    assert exam_seats.reason_sentence("capacity: 90 > 74") == exam_seats.sentence("74", "90", planner=False)
