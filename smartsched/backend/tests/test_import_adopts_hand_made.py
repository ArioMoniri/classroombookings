"""L740 / P19-C3: a class typed by hand (``MAN:``) is joined with the file row that names it, never duplicated.

One real Bahar planning-list row (189: MBG 534 §1, Friday 10:10-12:30, 75 students, A 102 definitive)."""

from __future__ import annotations

from datetime import time
from typing import Any

import pytest
from app.importers.planning_list import import_planning_list
from app.models import Course, ImportedSnapshot, MeetingRequest, Program, Section
from openpyxl import Workbook
from sqlalchemy import select

TERM = "2026-BAHAR"


def _list_of(parsed: Any, number: int, path: Any, **edits: Any) -> Any:
    raw = dict(next(r for r in parsed.rows if r.row == number).raw)
    for header, value in edits.items():
        raw[next(h for h in raw if h and header in h)] = value
    wb = Workbook()
    ws = wb.active
    assert ws is not None
    ws.title = "Sayfa1"
    ws.append(list(raw))
    ws.append(list(raw.values()))
    wb.save(path)
    return path


async def _typed_class(session: Any, tmp_path: Any, parsed: Any, **section: Any) -> tuple[Section, MeetingRequest]:
    """The term as the planner left it: the course and programme exist, the class was typed by hand."""
    from app.importers.catalog import Catalog
    from app.importers.report import ImportReport

    row = next(r for r in parsed.rows if r.row == 189)
    cat = Catalog(session, ImportReport(kind="planning-list", filename="x", term_code=TERM))
    term = await cat.term(TERM, name=None, week_count=14)
    program = await cat.program(row.program, await cat.faculty(row.faculty))
    course = await cat.course(row.course_code, name=row.course_name)
    assert program is not None
    values: dict[str, Any] = {"program_id": program.id, "label": "1", "class_years": [1], "class_year": 1} | section
    sec = Section(term_id=term.id, course_id=course.id, source_key="MAN:sec", **values)
    session.add(sec)
    await session.flush()
    mr = MeetingRequest(
        section_id=sec.id, day=5, days=[5], start_period=3, end_period=5, weeks=list(range(1, 15)), needs_room=True,
        start_time=time(10, 10), end_time=time(12, 30), status="PARSED", source_key="MAN:mr",
        requested_room_ids=[], requested_tags=[], definitive_room_ids=[],
    )  # fmt: skip
    session.add(mr)
    await session.commit()
    return sec, mr


async def _rows(session: Any, model: Any) -> list[Any]:
    return list((await session.execute(select(model).order_by(model.id))).scalars())


async def test_the_file_row_joins_the_typed_class(session: Any, parsed_bahar_list: Any, tmp_path: Any) -> None:
    sec, mr = await _typed_class(session, tmp_path, parsed_bahar_list, enrolment=60, notes="projektör şart")
    ids = (sec.id, mr.id)
    path = _list_of(parsed_bahar_list, 189, tmp_path / "list.xlsx")
    report = await import_planning_list(session, path, TERM)

    sections, meetings = await _rows(session, Section), await _rows(session, MeetingRequest)
    assert [s.id for s in sections] == [ids[0]] and [m.id for m in meetings] == [ids[1]]
    assert sections[0].source_key.startswith("MBG534|") and meetings[0].source_key.startswith(f"PL:{TERM}:id:")
    # what the planner typed stays and the difference is reported; what was blank comes from the file
    assert sections[0].enrolment == 60 and sections[0].notes == "projektör şart" and sections[0].semester_no == 2
    assert {(c["entity"], c["field"]) for c in report.extra["conflicts"]} >= {("section", "enrolment")}
    assert meetings[0].status == "LOCKED" and len(meetings[0].definitive_room_ids) == 1
    assert report.extra["adopted_sections"][0]["section_id"] == ids[0] and report.extra["adopted_meetings"] == 1
    assert not report.created.get("sections") and not report.created.get("meeting_requests")

    again = await import_planning_list(session, path, TERM)  # the same file again changes nothing
    assert len(await _rows(session, Section)) == 1 and len(await _rows(session, MeetingRequest)) == 1
    assert "adopted_sections" not in again.extra and not again.extra["conflicts"]
    kept = (await _rows(session, Section))[0]
    assert kept.enrolment == 60 and kept.notes == "projektör şart"


async def test_take_uses_the_files_values(session: Any, parsed_bahar_list: Any, tmp_path: Any) -> None:
    sec, _ = await _typed_class(session, tmp_path, parsed_bahar_list, enrolment=60)
    path = _list_of(parsed_bahar_list, 189, tmp_path / "list.xlsx")
    await import_planning_list(session, path, TERM, on_conflict="take")
    await session.refresh(sec)
    assert sec.enrolment == 75


async def test_an_estimated_enrolment_gives_way_to_the_count(
    session: Any, parsed_bahar_list: Any, tmp_path: Any
) -> None:
    sec, _ = await _typed_class(session, tmp_path, parsed_bahar_list, enrolment=60, enrolment_estimated=True)
    report = await import_planning_list(session, _list_of(parsed_bahar_list, 189, tmp_path / "l.xlsx"), TERM)
    await session.refresh(sec)
    assert sec.enrolment == 75 and sec.enrolment_estimated is False
    assert not [c for c in report.extra["conflicts"] if c["field"] == "enrolment"]


async def test_a_changed_hour_is_an_edit_of_the_class(session: Any, parsed_bahar_list: Any, tmp_path: Any) -> None:
    """The typed hour (P3-P5) is kept when the file says another hour of the same day, and reported."""
    _, mr = await _typed_class(session, tmp_path, parsed_bahar_list)
    path = _list_of(parsed_bahar_list, 189, tmp_path / "l.xlsx", **{"Başlangıç": "13.30", "Bitiş": "15.50"})
    report = await import_planning_list(session, path, TERM)
    meetings = await _rows(session, MeetingRequest)
    assert [m.id for m in meetings] == [mr.id] and (meetings[0].start_period, meetings[0].end_period) == (3, 5)
    assert any(c["field"] == "start_period" and c["resolution"] == "kept" for c in report.extra["conflicts"])


@pytest.mark.parametrize("other", [{"label": "2"}, {"archived": True}])
async def test_another_class_is_not_joined(
    session: Any, parsed_bahar_list: Any, tmp_path: Any, other: dict[str, Any]
) -> None:
    sec, _ = await _typed_class(session, tmp_path, parsed_bahar_list, **other)
    await import_planning_list(session, _list_of(parsed_bahar_list, 189, tmp_path / "l.xlsx"), TERM)
    sections = await _rows(session, Section)
    assert len(sections) == 2 and sections[0].id == sec.id and sections[0].source_key == "MAN:sec"


async def test_a_class_without_a_programme_is_joined_and_two_candidates_are_not(
    session: Any, parsed_bahar_list: Any, tmp_path: Any
) -> None:
    from app.importers.adopt import HandMadeSections

    sec, _ = await _typed_class(session, tmp_path, parsed_bahar_list, program_id=None)
    found = await HandMadeSections.load(session, sec.term_id)
    program_id = (await session.execute(select(Program.id))).scalars().first()
    course = await session.get(Course, sec.course_id)
    assert found.take(f"{course.code[:3]} {course.code[3:]}", program_id, "1") is sec
    assert found.take(course.code, program_id, "1") is None  # handed out once
    twin = Section(term_id=sec.term_id, course_id=sec.course_id, label="1", source_key="MAN:twin")
    session.add(twin)
    await session.commit()
    assert (await HandMadeSections.load(session, sec.term_id)).take(course.code, program_id, "1") is None


async def test_a_meeting_typed_into_an_imported_section_is_joined(
    session: Any, parsed_bahar_list: Any, tmp_path: Any
) -> None:
    """The section came from the file, its second meeting was typed; the next file has it too."""
    path = _list_of(parsed_bahar_list, 189, tmp_path / "l.xlsx")
    await import_planning_list(session, path, TERM)
    first = (await _rows(session, MeetingRequest))[0]
    first.archived = True
    first.source_key = "gone"
    typed = MeetingRequest(
        section_id=first.section_id, day=5, days=[5], start_period=3, end_period=5, source_key="MAN:x"
    )
    session.add(typed)
    await session.commit()
    await import_planning_list(session, path, TERM)
    active = [m for m in await _rows(session, MeetingRequest) if not m.archived]
    assert [m.id for m in active] == [typed.id]
    snap = (
        await session.execute(
            select(ImportedSnapshot).where(ImportedSnapshot.entity == "meeting", ImportedSnapshot.entity_id == typed.id)
        )
    ).scalar_one()
    assert snap.values["start_period"] == 3 and snap.fingerprint


async def test_the_general_intake_joins_it_too(session: Any, parsed_bahar_list: Any, tmp_path: Any) -> None:
    """A csv / json upload of the same class (the council's writer, no planning-list importer)."""
    from app.council.commit import Writer
    from app.importers.normalize import PERIODS
    from app.models import Term

    sec, mr = await _typed_class(session, tmp_path, parsed_bahar_list, enrolment=60)
    row = next(r for r in parsed_bahar_list.rows if r.row == 189)
    term = await session.get(Term, sec.term_id)
    periods = [{"index": p.index, "start": f"{p.start:%H:%M}", "end": f"{p.end:%H:%M}"} for p in PERIODS]
    record = {
        "type": "meeting", "course_code": row.course_code, "program": row.program, "faculty": row.faculty,
        "section": "1", "class_years": [1], "enrolment": 75, "days": [5], "start": "10:10", "end": "12:30",
        "source": {"file": "l.csv", "row": 2},
    }  # fmt: skip
    writer = Writer(session, term, 1, periods)
    planned = await writer.plan_meetings([(0, 0, record)])
    await writer.meeting(0, 0, record, planned[(0, 0)])
    await session.commit()
    assert [s.id for s in await _rows(session, Section)] == [sec.id]
    assert [m.id for m in await _rows(session, MeetingRequest)] == [mr.id]
    await session.refresh(sec)
    await session.refresh(mr)
    assert sec.enrolment == 60 and sec.source_key == planned[(0, 0)].skey and mr.source_key == planned[(0, 0)].key
    assert writer.counts["sections_adopted"] == 1
