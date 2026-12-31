"""Undo of the last workbook import (ROADMAP RF-13; app/services/import_undo.py), on the real Final exam list, the
Güz board and the room master: the database is row for row what it was before the import, and a later edit that would
be lost refuses the undo and is named."""

from __future__ import annotations

from typing import Any

from app.core import db as dbmod
from app.models import Assignment, ExamRequest, ImportUndo, Program, Room, ScheduleRun, Term
from app.models.base import Base
from app.services.import_undo import IGNORED
from sqlalchemy import func, select

from tests.api_fixtures import client, login  # noqa: F401
from tests.conftest import EXAM_LIST, FINAL_GRID, GUZ_GRID, GUZ_LIST
from tests.crbs_support import make_user
from tests.test_rf06_reimport import API, FINAL, GUZ, _edited_exam_list, _exam, _exam_by_row, _upload

#: written by signing in and by the test's own requests, not by the import
_NOISE = IGNORED | {"users", "user_sessions", "known_devices"}


async def _dump() -> dict[str, Any]:
    """Every row of every table the import may write."""
    out: dict[str, Any] = {}
    async with dbmod.get_session_factory()() as s:
        for t in Base.metadata.sorted_tables:
            if t.name in _NOISE:
                continue
            rows = (await s.execute(select(t))).mappings()
            out[t.name] = sorted(({k: v for k, v in r.items() if k != "updated_at"} for r in rows), key=repr)
    return out


async def test_undo_puts_back_values_archived_rows_and_removes_new_rows(client, tmp_path) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    h = await login(client)
    await _upload(client, h, "exam-list", EXAM_LIST, term_code=FINAL)
    ex2, ex4 = await _exam_by_row(2), await _exam_by_row(4)
    before = await _dump()
    job = await _upload(
        client, h, "exam-list", _edited_exam_list(tmp_path, enrolment_row2=28, drop_row=4), term_code=FINAL
    )
    assert (await _exam(ex2.id)).enrolment == 28 and (await _exam(ex4.id)).archived is True
    assert job["undo"]["updated"] >= 2
    listed = (await client.get(f"{API}/imports", headers=h)).json()
    assert [bool(j["undo"]) for j in listed] == [True, False]  # only the last one

    r = await client.post(f"{API}/imports/{job['id']}/undo", headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["summary"]["undone"]["restored"] == job["undo"]["updated"] + job["undo"]["deleted"]
    assert r.json()["summary"]["undone_at"] and r.json()["undo"] is None
    assert (await _exam(ex2.id)).enrolment == 26 and (await _exam(ex4.id)).archived is False
    assert await _dump() == before
    events = (await client.get(f"{API}/audit", params={"action": "import.undo"}, headers=h)).json()
    assert len(events["items"] if isinstance(events, dict) else events) == 1

    # once: the import before it has no journal any more
    for j in listed:
        r = await client.post(f"{API}/imports/{j['id']}/undo", headers=h)
        assert r.status_code == 409 and r.json()["detail"]["code"] == "not_last_import", r.text


async def test_undo_of_a_first_import_leaves_nothing_behind(client) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    h = await login(client)
    before = await _dump()
    job = await _upload(client, h, "exam-list", EXAM_LIST, term_code=FINAL)
    r = await client.post(f"{API}/imports/{job['id']}/undo", headers=h)
    assert r.status_code == 200, r.text
    assert await _dump() == before


async def test_undo_of_a_planning_list_over_a_board(client) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    """The Güz list on top of the Güz board: rooms get tags, courses, sections and rules are new."""
    h = await login(client)
    grid = await _upload(client, h, "weekly-grid", GUZ_GRID, term_code=GUZ, year=2026)
    before = await _dump()
    job = await _upload(client, h, "planning-list", GUZ_LIST, term_code=GUZ)
    assert grid["undo"] and job["undo"]["created"] > 100
    r = await client.post(f"{API}/imports/{job['id']}/undo", headers=h)
    assert r.status_code == 200, r.text
    assert await _dump() == before


async def test_a_later_edit_refuses_the_undo_and_is_named(client, tmp_path) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    h = await login(client)
    await _upload(client, h, "exam-list", EXAM_LIST, term_code=FINAL)
    ex2 = await _exam_by_row(2)
    job = await _upload(client, h, "exam-list", _edited_exam_list(tmp_path, enrolment_row2=28), term_code=FINAL)
    r = await client.put(f"{API}/requests/exams/{ex2.id}", json={"enrolment": 31}, headers=h)
    assert r.status_code == 200, r.text
    before = await _dump()
    r = await client.post(f"{API}/imports/{job['id']}/undo", headers=h)
    assert r.status_code == 409, r.text
    d = r.json()["detail"]
    assert d["code"] == "later_edits" and d["message_tr"] and d["message_en"]
    hit = next(b for b in d["blocked"] if b["entity"] == "exam_requests")
    assert (hit["id"], hit["label"], hit["reason"], hit["fields"]) == (ex2.id, "BME419", "changed", ["enrolment"])
    assert await _dump() == before  # nothing was touched
    assert (await client.get(f"{API}/imports/{job['id']}", headers=h)).json()["undo"]  # still offered


async def test_rows_used_since_the_import_refuse_the_undo(client) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    h = await login(client)
    job = await _upload(client, h, "exam-list", EXAM_LIST, term_code=FINAL)
    async with dbmod.get_session_factory()() as s:
        term = (await s.execute(select(Term).where(Term.code == FINAL))).scalar_one()
        room = (await s.execute(select(Room).order_by(Room.id).limit(1))).scalar_one()
        exam = (await s.execute(select(ExamRequest).order_by(ExamRequest.id).limit(1))).scalar_one()
        run = ScheduleRun(term_id=term.id, kind="EXAM", horizon="TERM", status="FEASIBLE")
        s.add(run)
        await s.flush()
        s.add(
            Assignment(run_id=run.id, exam_request_id=exam.id, day=1, start_period=1, end_period=2, room_ids=[room.id])
        )
        await s.commit()
        exam_id, room_id, term_id = exam.id, room.id, term.id
    r = await client.post(f"{API}/imports/{job['id']}/undo", headers=h)
    assert r.status_code == 409, r.text
    uses = {(b["entity"], b["id"], b.get("used_by")) for b in r.json()["detail"]["blocked"] if b["reason"] == "in_use"}
    assert uses >= {
        ("exam_requests", exam_id, "assignments"),
        ("rooms", room_id, "assignments"),
        ("terms", term_id, "schedule_runs"),
    }


async def test_undo_needs_the_import_right_and_a_preview_has_none(client) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    h = await login(client)
    preview = await _upload(client, h, "exam-list", EXAM_LIST, term_code=FINAL, dry_run=True)
    assert preview["undo"] is None
    r = await client.post(f"{API}/imports/{preview['id']}/undo", headers=h)
    assert r.status_code == 409
    job = await _upload(client, h, "exam-list", EXAM_LIST, term_code=FINAL)
    _uid, v = await make_user(client, h, "izleyici@example.edu.tr", role="VIEWER")
    assert (await client.post(f"{API}/imports/{job['id']}/undo", headers=v)).status_code == 403
    seen = await client.get(f"{API}/imports", headers=v)
    if seen.status_code == 200:
        assert all(j["undo"] is None for j in seen.json())
    async with dbmod.get_session_factory()() as s:
        assert (await s.execute(select(func.count()).select_from(ImportUndo))).scalar_one() == 1
        assert (await s.execute(select(func.count()).select_from(Program))).scalar_one() > 0


async def test_undo_takes_the_exam_links_of_a_board_back(client) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    """#329: the list links the cells of the board imported before it, and the board brings its own rows and links."""
    h = await login(client)
    await _upload(client, h, "weekly-grid", FINAL_GRID, term_code=FINAL, year=2026)
    before = await _dump()
    job = await _upload(client, h, "exam-list", EXAM_LIST, term_code=FINAL)
    cells = [a for a in (await _dump())["assignments"] if a["exam_request_id"]]
    assert [a for a in cells if a["source_key"].startswith("GRID+:")]
    r = await client.post(f"{API}/imports/{job['id']}/undo", headers=h)
    assert r.status_code == 200, r.text
    assert await _dump() == before

    await _upload(client, h, "exam-list", EXAM_LIST, term_code=FINAL)
    linked = await _dump()
    job = await _upload(client, h, "weekly-grid", FINAL_GRID, term_code=FINAL, year=2026)  # the same board once more
    r = await client.post(f"{API}/imports/{job['id']}/undo", headers=h)
    assert r.status_code == 200, r.text
    assert await _dump() == linked
