"""A class typed by hand that may be a class of the file, where the import does not join them by itself: the review
asks, and only a yes joins them. One real Bahar planning-list row (189: MBG 534 §1, Friday 10:10-12:30)."""

from __future__ import annotations

from typing import Any

import pytest
from app.core import db as dbmod
from app.importers.adopt import HandMadeSections, class_key
from app.importers.planning_list import import_planning_list
from app.models import MeetingRequest, Program, Section
from sqlalchemy import select

from tests.api_fixtures import login
from tests.conftest import BAHAR_LIST
from tests.council.test_formats_api import upload
from tests.test_import_adopts_hand_made import TERM, _list_of, _rows, _typed_class

BODY = {"files": [0], "term": {"code": TERM, "name": "2026 Bahar", "week_count": 14}}


async def test_only_the_same_or_a_missing_label_is_near(session: Any, parsed_bahar_list: Any, tmp_path: Any) -> None:
    sec, _ = await _typed_class(session, tmp_path, parsed_bahar_list, label="2")
    found = await HandMadeSections.load(session, sec.term_id)
    assert found.near("MBG534", "1") == [] and found.near("MBG 534", None) == [sec] and found.near("MBG 535", "2") == []


async def test_the_direct_import_reports_it_and_joins_nothing(
    session: Any, parsed_bahar_list: Any, tmp_path: Any
) -> None:
    sec, _ = await _typed_class(session, tmp_path, parsed_bahar_list, label=None)
    path = _list_of(parsed_bahar_list, 189, tmp_path / "l.xlsx")
    report = await import_planning_list(session, path, TERM)
    assert [a["section_id"] for a in report.extra["adoption_candidates"]] == [sec.id]
    assert any("may be in the file too" in w for w in report.warnings)
    assert len(await _rows(session, Section)) == 2
    again = await import_planning_list(session, path, TERM)
    assert "adoption_candidates" not in again.extra  # said once, when the file's class was new


async def _setup(client: Any, parsed: Any, tmp_path: Any, **section: Any):
    h = await login(client)
    async with dbmod.get_session_factory()() as s:
        sec, mr = await _typed_class(s, tmp_path, parsed, **section)
    path = _list_of(parsed, 189, tmp_path / "liste.xlsx")
    job = await upload(client, h, (BAHAR_LIST.name, path.read_bytes()), ai="false")
    return h, sec, mr, job


async def _asked(client: Any, h: dict[str, str], job: dict[str, Any]) -> list[dict[str, Any]]:
    r = await client.get(f"/api/v1/council/jobs/{job['id']}/review", headers=h)
    assert r.status_code == 200, r.text
    return [it for it in r.json()["items"] if it["kind"] == "class_match"]


async def _commit(client: Any, h: dict[str, str], job: dict[str, Any], **extra: Any) -> None:
    r = await client.post(
        f"/api/v1/council/jobs/{job['id']}/commit", headers=h, json={**BODY, "allow_pending": True, **extra}
    )
    assert r.status_code == 200, r.text


async def _state() -> tuple[list[Section], list[MeetingRequest]]:
    async with dbmod.get_session_factory()() as s:
        return await _rows(s, Section), await _rows(s, MeetingRequest)


@pytest.mark.parametrize("answer", ["accept", "reject", None])
async def test_the_review_asks_and_only_a_yes_joins_them(
    client: Any,
    parsed_bahar_list: Any,
    tmp_path: Any,
    answer: str | None,
) -> None:
    h, sec, mr, job = await _setup(client, parsed_bahar_list, tmp_path, label=None)
    (it,) = await _asked(client, h, job)
    assert it["blocking"] is False and it["section_id"] == sec.id
    assert it["title"].startswith("Aynı ders mi? Elle girilen: MBG 534") and "şube 1" in it["title"]
    if answer:
        r = await client.post(
            f"/api/v1/council/jobs/{job['id']}/review",
            headers=h,
            json={"decisions": [{"id": it["id"], "action": answer}]},
        )
        assert r.status_code == 200 and not r.json()["errors"], r.text
    await _commit(client, h, job, dry_run=True)
    assert [s.id for s in (await _state())[0]] == [sec.id]  # a dry run joins nothing
    await _commit(client, h, job)
    sections, meetings = await _state()
    if answer == "accept":
        assert [(s.id, s.label) for s in sections] == [(sec.id, "1")] and not sections[0].source_key.startswith("MAN:")
        assert [m.id for m in meetings] == [mr.id]
    else:
        assert len(sections) == 2 and sections[0].source_key == "MAN:sec" and len(meetings) == 2
    assert await _asked(client, h, job) == []


async def test_an_exact_match_is_not_asked_and_two_are(client: Any, parsed_bahar_list: Any, tmp_path: Any) -> None:
    h, sec, _, job = await _setup(client, parsed_bahar_list, tmp_path)
    assert await _asked(client, h, job) == []
    async with dbmod.get_session_factory()() as s:
        s.add(
            Section(
                term_id=sec.term_id, course_id=sec.course_id, program_id=sec.program_id, label="1", source_key="MAN:t"
            )
        )
        await s.commit()
    asked = await _asked(client, h, job)
    assert len(asked) == 2 and {it["section_id"] for it in asked} >= {sec.id}
    pick = next(it for it in asked if it["section_id"] == sec.id)
    await client.post(
        f"/api/v1/council/jobs/{job['id']}/review",
        headers=h,
        json={"decisions": [{"id": pick["id"], "action": "accept"}]},
    )
    await _commit(client, h, job)
    sections, _ = await _state()
    assert [s.source_key.startswith("MAN:") for s in sections] == [False, True]


async def test_the_general_writer_follows_the_answer_too(session: Any, parsed_bahar_list: Any, tmp_path: Any) -> None:
    from app.council.commit import Writer
    from app.importers.normalize import PERIODS
    from app.models import Term

    other = Program(name="Başka Bölüm", canonical_name="baska bolum")
    session.add(other)
    await session.flush()
    sec, mr = await _typed_class(session, tmp_path, parsed_bahar_list, program_id=other.id)
    row = next(r for r in parsed_bahar_list.rows if r.row == 189)
    record = {
        "type": "meeting", "course_code": row.course_code, "program": row.program, "faculty": row.faculty,
        "section": "1", "class_years": [1], "days": [5], "start": "10:10", "end": "12:30",
        "source": {"file": "l.csv", "row": 2},
    }  # fmt: skip
    periods = [{"index": p.index, "start": f"{p.start:%H:%M}", "end": f"{p.end:%H:%M}"} for p in PERIODS]
    joins = {class_key(row.course_code, row.program, "1"): sec.id}
    writer = Writer(session, await session.get(Term, sec.term_id), 1, periods, joins=joins)
    planned = await writer.plan_meetings([(0, 0, record)])
    await writer.meeting(0, 0, record, planned[(0, 0)])
    await session.commit()
    assert [s.id for s in await _rows(session, Section)] == [sec.id]
    assert [m.id for m in await _rows(session, MeetingRequest)] == [mr.id]
    program = (await session.execute(select(Program).where(Program.id == sec.program_id))).scalar_one()
    assert program.id != other.id
