"""Round 14 (docs/testing/flows/rounds/r14-admin.md): the time of an exam is the university's.

* FL-R14-ADM-001  another day or hour of an exam is refused with ``exam_time`` on every way of moving (bulk move, single
  move, assistant, fix button, exam advisor) unless an administrator forces it with a written reason, which the audit
  keeps; another room needs neither; an exam the run had to date itself moves freely until it is published.
* FL-R14-ADM-002  an exam larger than the planner's own room is named as such in the class list, the inspector and the
  run report.
* FL-R14-ADM-004  the inspector reads the rooms an exam asks for.
"""

from __future__ import annotations

from datetime import date
from typing import Any

import pytest
from app.core import db as dbmod
from app.models import Assignment, AuditEvent, ExamRequest, Room, ScheduleRun
from app.services import exam_time
from sqlalchemy import select

from tests.crbs_env import env  # noqa: F401

DAY = date(2026, 4, 20)  # a Monday of the term


async def _exam_run(
    term_id: int, rooms: list[str], *, stats: dict[str, Any] | None = None, **kw: Any
) -> dict[str, int]:
    """One exam (a Monday, P3-P4) placed in ``rooms`` on a finished exam run."""
    async with dbmod.get_session_factory()() as s:
        by_code = {r.code: r for r in (await s.execute(select(Room))).scalars()}
        for r in by_code.values():  # the weekly grid gives no exam capacity
            r.exam_capacity = r.exam_capacity or 40
        ex = ExamRequest(
            term_id=term_id,
            course_code="DYZ292",
            course_name="Tasarım",
            enrolment=kw.pop("enrolment", 20),
            date=kw.pop("date", DAY),
            start_period=3,
            end_period=4,
            needs_room=True,
            status=kw.pop("status", "PARSED"),
            **{k: ([by_code[c].id for c in v] if k.endswith("room_ids") else v) for k, v in kw.items()},
        )
        run = ScheduleRun(
            term_id=term_id, kind="EXAM", horizon="TERM", status="FEASIBLE", hard_score=100, params={}, stats={}
        )
        s.add_all([ex, run])
        await s.flush()
        if stats:
            run.stats = {k: {str(ex.id): v} for k, v in stats.items()}
        a = Assignment(
            run_id=run.id,
            exam_request_id=ex.id,
            week=10,
            weeks=[10],
            day=1,
            date=DAY,
            start_period=3,
            end_period=4,
            room_ids=[by_code[c].id for c in rooms],
            origin="SOLVER",
        )
        s.add(a)
        await s.commit()
        return {"run": run.id, "ex": ex.id, "aid": a.id}


def _codes(out: dict[str, Any]) -> list[str]:
    return [i["code"] for it in out["items"] for i in it["hard"]]


# ------------------------------------------------------------------------------------------------ ADM-001


async def test_another_hour_or_day_of_an_exam_needs_force_and_a_reason(env):  # noqa: F811
    x = await _exam_run(env.term_id, ["A204"])
    url = f"/api/v1/runs/{x['run']}/assignments"
    # another room at the same time is free
    pre = {"day": 1, "start_period": 3, "end_period": 4, "room_ids": [env.rooms["A101"]]}
    r = await env.client.post(f"{url}/{x['aid']}/move-preview", json=pre, headers=env.planner)
    assert r.status_code == 200 and r.json()["ok"], r.json()
    for change in ({"start_period": 13, "end_period": 14}, {"day": 4}, {"end_period": 5}):
        r = await env.client.post(f"{url}/{x['aid']}/move-preview", json={**pre, **change}, headers=env.planner)
        assert not r.json()["ok"] and "exam_time" in _codes(r.json()), (change, r.json())
        r = await env.client.post(f"{url}/{x['aid']}/move", json={**pre, **change}, headers=env.planner)
        assert r.status_code == 200 and r.json()["ok"] is False, r.text
        first = r.json()["conflicts"][0]
        assert first["kind"] == "exam_time" and "üniversite belirledi" in first["message_tr"]
    move = {"moves": [{"aid": x["aid"], **pre, "day": 4}]}
    r = await env.client.post(f"{url}/bulk-move", json=move, headers=env.planner)
    assert r.status_code == 200 and r.json()["applied"] is False and "exam_time" in _codes(r.json())
    # forcing: an administrator, and only with a reason
    forced = {**move, "force": True}
    assert (
        await env.client.post(f"{url}/bulk-move", json={**forced, "reason": "xyz"}, headers=env.planner)
    ).status_code == 403
    r = await env.client.post(f"{url}/bulk-move", json=forced, headers=env.admin)
    assert r.status_code == 422 and "exam_time" in r.json()["detail"]["rules"]
    why = "Rektörlük yazısı, sınav perşembeye alındı"
    r = await env.client.post(f"{url}/bulk-move", json={**forced, "reason": why}, headers=env.admin)
    assert r.status_code == 200 and r.json()["applied"] is True, r.text
    async with dbmod.get_session_factory()() as s:
        a = await s.get(Assignment, x["aid"])
        assert a is not None and (a.day, a.start_period) == (4, 3)
        said = [
            str(e.reason or "")
            for e in (await s.execute(select(AuditEvent).where(AuditEvent.action == "assignment.bulk_move"))).scalars()
        ]
        assert any(why in t for t in said), said
        run = await s.get(ScheduleRun, x["run"])
        assert run is not None and "exam_time" in run.stats["forced_overrides"][0]["rules"]


async def test_a_room_only_move_of_an_exam_needs_nothing(env):  # noqa: F811
    x = await _exam_run(env.term_id, ["A204"])
    body = {"moves": [{"aid": x["aid"], "room_ids": [env.rooms["A101"]]}]}
    r = await env.client.post(f"/api/v1/runs/{x['run']}/assignments/bulk-move", json=body, headers=env.planner)
    assert r.status_code == 200 and r.json()["applied"] is True, r.text


async def test_an_exam_the_run_dated_itself_moves_until_it_is_published(env):  # noqa: F811
    x = await _exam_run(env.term_id, ["A204"], stats={"exam_windows": {"dates": []}}, date=None)
    async with dbmod.get_session_factory()() as s:
        run, a = await s.get(ScheduleRun, x["run"]), await s.get(Assignment, x["aid"])
        assert run is not None and a is not None
        assert not exam_time.changes(run, a, 4, 3, 4)
        run.is_active = True
        assert exam_time.changes(run, a, 4, 3, 4)
        run.kind = "COURSE"
        assert not exam_time.changes(run, a, 4, 3, 4)


async def test_the_fix_button_never_retimes_an_exam(env):  # noqa: F811
    from app.services.diagnosis_fixes import FixError, _place

    x = await _exam_run(env.term_id, ["A204"])
    async with dbmod.get_session_factory()() as s:
        run = await s.get(ScheduleRun, x["run"])
        room = await s.get(Room, env.rooms["A101"])
        assert run is not None and room is not None
        with pytest.raises(FixError, match="sets the day and hour"):
            await _place(s, run, x["ex"], room, 1, 7, 8)
        assert await _place(s, run, x["ex"], room, 1, 3, 4)


# ------------------------------------------------------------------------------------- ADM-002 and ADM-004


async def _exam_row(env, x: dict[str, int]) -> dict[str, Any]:  # noqa: F811
    q = {"kind": "exams", "run_id": x["run"]}
    r = await env.client.get(f"/api/v1/terms/{env.term_id}/classes", params=q, headers=env.planner)
    assert r.status_code == 200, r.text
    return next(i for i in r.json()["items"] if i["id"] == x["ex"])


async def _exam_checks(env, x: dict[str, int]) -> dict[str, dict[str, Any]]:  # noqa: F811
    q = {"kind": "exams", "run_id": x["run"]}
    r = await env.client.get(f"/api/v1/terms/{env.term_id}/classes/{x['ex']}", params=q, headers=env.planner)
    assert r.status_code == 200, r.text
    return {c["key"]: c for c in r.json()["checks"]}


async def test_an_exam_over_the_planners_room_is_named_everywhere(env):  # noqa: F811
    async with dbmod.get_session_factory()() as s:
        room = (await s.execute(select(Room).where(Room.code == "A204"))).scalar_one()
        room.exam_capacity = 25
        await s.commit()
    x = await _exam_run(env.term_id, ["A204"], enrolment=51, status="LOCKED", definitive_room_ids=["A204"])
    said = "Sınav kapasitesi aşılıyor: 25 yer, 51 öğrenci; dersliği planlayıcı seçti"
    row = await _exam_row(env, x)
    assert [i["text"]["tr"] for i in row["issues"]] == [said]
    assert row["placement_status"] == "placed"  # the planner's room stays; nothing refuses it
    assert (await _exam_checks(env, x))["capacity"] == {
        "key": "capacity",
        "state": "fail",
        "text": {"tr": said, "en": "Over the exam capacity: 25 seats, 51 students; the planner chose the room"},
    }
    from app.services.data_issues import TextContext, planner_text

    d = {
        "code": "trusted_lock_capacity",
        "event_ids": [1],
        "params": {"seats": 25, "size": 51, "room_codes": ["A 204"], "fitting_rooms": []},
    }
    text = planner_text(d, TextContext(labels={1: "DYZ292"}, exam=True))
    assert text["tr"].startswith("DYZ292 (A 204): sınav kapasitesi aşılıyor: 25 yer, 51 öğrenci; dersliği planlayıcı")
    # a room the planner did not choose is not blamed on the planner
    y = await _exam_run(env.term_id, ["A204"], enrolment=51)
    tr = [i["text"]["tr"] for i in (await _exam_row(env, y))["issues"] if i["code"] == "capacity"]
    assert tr == ["Sınav kapasitesi aşılıyor: 25 yer, 51 öğrenci"]


async def test_the_inspector_reads_the_rooms_an_exam_asks_for(env):  # noqa: F811
    x = await _exam_run(
        env.term_id, ["A204"], requested_room_ids=["A101"], definitive_room_ids=["A204"], requested_building="A"
    )
    checks = await _exam_checks(env, x)
    assert checks["requested_room"]["state"] == "fail" and "A 101" in checks["requested_room"]["text"]["tr"]
    assert checks["definitive_room"]["state"] == "ok" and "A 204" in checks["definitive_room"]["text"]["tr"]
    assert "building" in checks
    for venue, state in (("Konferans salonu", "na"), ("Lab (A-204)", "ok"), ("A 206 veya C 403-404", "fail")):
        y = await _exam_run(env.term_id, ["A204"], requested_venue_text=venue)
        check = (await _exam_checks(env, y))["requested_room"]
        assert check["state"] == state and venue in check["text"]["tr"] and "istenmedi" not in check["text"]["tr"]


# ------------------------------------------------------------------------------------------------ ADM-006


async def test_the_profile_list_names_the_rooms_a_booking_limit_can_cover(env):  # noqa: F811
    r = await env.client.get("/api/v1/seasons/profiles", headers=env.planner)
    assert r.status_code == 200, r.text
    scopes = {s["key"]: s["label"]["tr"] for s in r.json()["scopes"]}
    assert scopes["all"] == "Bütün derslikler"
    assert any(k.startswith("tag:") for k in scopes) and "building:A" in scopes
    from app.services.seasons import validate_overlays

    for key in scopes:  # every offered choice is one the server accepts
        assert validate_overlays([{"scope": key, "max_active_bookings": 2}])[0]["scope"] == key


# --------------------------------------------------------------------------------- ADM friction, ADM-009, academician


def test_a_run_of_exams_counts_exams_not_classes():
    from app.services import run_truth
    from app.services.tr_grammar import exam_words

    truth = {"verdict": "clean", "placed": 9, "total": 12, "unplaced": 3, "unplaced_count": 3, "hard_score": 100}
    plain, exam = run_truth.headline(dict(truth)), run_truth.headline({**truth, "exam": True})
    assert "ders" in plain["tr"] and "class" in plain["en"]
    assert "sınav" in exam["tr"] and "ders" not in exam["tr"]
    assert "exam" in exam["en"] and "class" not in exam["en"]
    said = exam_words(
        {"tr": "3 dersin dersliği yok, 2. ders saati; Dersler ders programında", "en": "Classes of a class"}
    )
    assert said == {"tr": "3 sınavın dersliği yok, 2. ders saati; Sınavlar ders programında", "en": "Exams of an exam"}


def test_the_accepted_exceptions_of_an_exam_run_speak_of_exams():
    from app.services.run_truth import CAUSE_LABELS, _cause_label

    for cause in CAUSE_LABELS:
        assert " ders " not in f" {_cause_label(cause, exam=True)['tr']} "
        assert _cause_label(cause, exam=False) == CAUSE_LABELS[cause]
    assert "sınav kapasitesi yetmiyor" in _cause_label("D1", exam=True)["tr"]
    assert "iki sınavın çakışması" in _cause_label("D2", exam=True)["tr"]


def test_the_first_phase_of_an_import_is_said_in_turkish():
    from app.council.i18n import localize

    assert localize("starting", "tr") == "başlıyor" and localize("queued", "tr") == "sırada"
    assert localize("starting", "en") == "starting"


async def test_an_exam_search_counts_the_rooms_it_leaves_out(env):  # noqa: F811
    from app.api.v1 import find_room as find_api

    find_api.FIND_LIMIT.reset()
    async with dbmod.get_session_factory()() as s:
        rooms = list((await s.execute(select(Room).order_by(Room.id))).scalars())
        for i, r in enumerate(rooms):
            r.exam_capacity = 0 if i % 3 == 0 else 20 if i % 3 == 1 else 80
        await s.commit()
    body = {"date": "2026-02-18", "start": 3, "end": 4, "headcount": 60, "purpose": "exam"}
    body |= {"limit": 200, "include_busy": False}
    r = await env.client.post("/api/v1/rooms/find", json=body, headers=env.planner)
    assert r.status_code == 200, r.text
    shown = {x["status"] for x in r.json()["results"]}
    assert "capacity_unknown" not in shown
    full = await env.client.post("/api/v1/rooms/find", json={**body, "include_busy": True}, headers=env.planner)
    rows = [x["status"] for x in full.json()["results"]]
    left = r.json()["summary"]["left_out"]
    assert left == {"too_small": rows.count("too_small"), "no_exam_capacity": rows.count("capacity_unknown")}
    assert left["too_small"] > 0 and left["no_exam_capacity"] > 0
    teaching = await env.client.post("/api/v1/rooms/find", json={**body, "purpose": "teaching"}, headers=env.planner)
    assert teaching.json()["summary"]["left_out"] is None
