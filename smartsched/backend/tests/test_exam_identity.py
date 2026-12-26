"""L327: an exam is course + programme + date + occurrence. The office changes the hour, the class year or the
instructor of a row; the exam keeps its id and the planner's edits. Real rows of the Final list (BME 419, rows 2-4)."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import openpyxl
from app.importers.exam_list import import_exam_list
from app.models import ConstraintRow, ExamRequest
from sqlalchemy import select

from tests.conftest import EXAM_LIST

TERM = "2026-FINAL"
STABLE = re.compile(rf"^EX:{TERM}:id:[0-9a-f]{{20}}#\d+$")
_CACHE: list[list[Any]] = []


def _list(path: Path, *edits: tuple[int, str, Any], rows: tuple[int, ...] = (2, 3, 4), repeat: int = 0) -> Path:
    """The header and a few rows of the real list; ``edits``: (row, header part, new value). ``repeat``: that row once
    more at the end (the row the last edits of row number -1 apply to)."""
    if not _CACHE:
        wb = openpyxl.load_workbook(EXAM_LIST, read_only=True, data_only=True)
        _CACHE.extend([list(r) for r in wb.worksheets[0].iter_rows(min_row=1, max_row=8, values_only=True)])
        wb.close()
    header = _CACHE[0]
    picked = {n: list(_CACHE[n - 1]) for n in rows}
    if repeat:
        picked[-1] = list(_CACHE[repeat - 1])
    for row, part, value in edits:
        picked[row][next(i for i, h in enumerate(header) if h and part in str(h))] = value
    out = openpyxl.Workbook()
    ws = out.active
    assert ws is not None
    ws.append(header)
    for r in picked.values():
        ws.append(r)
    out.save(path)
    return path


async def _exams(session: Any, archived: bool | None = False) -> list[ExamRequest]:
    q = select(ExamRequest).order_by(ExamRequest.id)
    if archived is not None:
        q = q.where(ExamRequest.archived.is_(archived))
    return list((await session.execute(q)).scalars())


async def test_a_changed_hour_class_year_or_instructor_keeps_the_exam_and_its_edits(
    session: Any, tmp_path: Path
) -> None:
    await import_exam_list(session, _list(tmp_path / "a.xlsx"), TERM)
    before = await _exams(session)
    assert len(before) == 3 and all(STABLE.match(e.source_key or "") for e in before)
    ids = [e.id for e in before]
    before[0].enrolment = 30  # the planner's edit
    await session.commit()

    v2 = _list(
        tmp_path / "b.xlsx",
        (2, "Başlangıç", "13.30"),
        (2, "Bitiş", "15.30"),
        (3, "Sınıf", "3"),
        (4, "Öğretim", "Ö. Ü."),
    )
    report = await import_exam_list(session, v2, TERM)
    after = await _exams(session, None)
    assert [e.id for e in after] == ids and not any(e.archived for e in after)
    assert after[0].enrolment == 30 and f"{after[0].start_time:%H:%M}" == "13:30"
    assert after[1].class_years == [3] and after[2].instructor_text == "Ö. Ü."
    assert not report.created.get("exam_requests") and not report.extra["conflicts"]


async def test_another_date_is_another_exam(session: Any, tmp_path: Path) -> None:
    await import_exam_list(session, _list(tmp_path / "a.xlsx", rows=(2,)), TERM)
    old = (await _exams(session))[0]
    await import_exam_list(session, _list(tmp_path / "b.xlsx", (2, "Tarih", "20.06.2026"), rows=(2,)), TERM)
    new = await _exams(session)
    await session.refresh(old)
    assert old.archived and len(new) == 1 and new[0].id != old.id and new[0].source_key != old.source_key


async def test_a_date_filled_in_later_is_the_same_exam(session: Any, tmp_path: Path) -> None:
    await import_exam_list(session, _list(tmp_path / "a.xlsx", (2, "Tarih", None), rows=(2,)), TERM)
    first = (await _exams(session))[0]
    assert first.date is None
    await import_exam_list(session, _list(tmp_path / "b.xlsx", rows=(2,)), TERM)
    assert [e.id for e in await _exams(session, None)] == [first.id] and first.date is not None


async def test_two_exams_of_one_day_do_not_swap(session: Any, tmp_path: Path) -> None:
    """The morning and the afternoon group: dropping the morning one never gives its edits to the other."""
    two = [(-1, "Başlangıç", "15.00"), (-1, "Bitiş", "16.30")]
    await import_exam_list(session, _list(tmp_path / "a.xlsx", *two, rows=(2,), repeat=2), TERM)
    exams = sorted(await _exams(session), key=lambda e: e.start_time or 0)  # type: ignore[arg-type, return-value]
    assert len(exams) == 2 and exams[0].source_key[:-1] == exams[1].source_key[:-1]  # one identity, #0 and #1
    morning, afternoon = exams
    assert f"{afternoon.start_time:%H:%M}" == "15:00"
    afternoon.enrolment = 11
    await session.commit()
    only = [(2, "Başlangıç", "15.00"), (2, "Bitiş", "16.30")]
    await import_exam_list(session, _list(tmp_path / "b.xlsx", *only, rows=(2,)), TERM)
    await session.refresh(morning)
    await session.refresh(afternoon)
    assert morning.archived and not afternoon.archived and afternoon.enrolment == 11


async def test_rows_under_the_old_content_key_are_found_and_rekeyed(session: Any, tmp_path: Path) -> None:
    path = _list(tmp_path / "a.xlsx")
    await import_exam_list(session, path, TERM)
    exams = await _exams(session)
    ids = [e.id for e in exams]
    for i, e in enumerate(exams):
        e.source_key = f"EX:{TERM}:{i:016x}#0"
    exams[1].enrolment = 41
    old_key = exams[0].source_key
    rule = ConstraintRow(
        term_id=exams[0].term_id, kind="building_preference", params={"event_ids": [ids[0]]}, hardness="hard",
        weight=1, source="FILE", enabled=True, source_ref={"key": f"exam-list|{old_key}|Yer|0", "imported": {}},
    )  # fmt: skip
    session.add(rule)
    await session.commit()
    await import_exam_list(session, path, TERM)
    after = await _exams(session, None)
    assert [e.id for e in after] == ids and all(STABLE.match(e.source_key or "") for e in after)
    assert after[1].enrolment == 41
    await session.refresh(rule)
    assert rule.source_ref["key"] == f"exam-list|{after[0].source_key}|Yer|0"


async def test_an_exam_typed_by_hand_is_joined_or_kept(session: Any, tmp_path: Path) -> None:
    path = _list(tmp_path / "a.xlsx", rows=(2,))
    await import_exam_list(session, path, TERM)
    ex = (await _exams(session))[0]
    typed = ExamRequest(
        term_id=ex.term_id, course_code=ex.course_code, program_id=ex.program_id, date=ex.date, start_time=ex.start_time,
        end_time=ex.end_time, start_period=ex.start_period, end_period=ex.end_period, enrolment=99, source_key="MAN:a",
    )  # fmt: skip
    other = ExamRequest(term_id=ex.term_id, course_code="ZZZ901", date=ex.date, source_key="MAN:b")
    await session.delete(ex)
    await session.flush()
    session.add_all([typed, other])
    await session.commit()
    file_enrolment = _CACHE[1][next(i for i, h in enumerate(_CACHE[0]) if h and "Öğr. Sayısı" in str(h))]
    report = await import_exam_list(session, path, TERM)
    active = await _exams(session)
    assert {e.id for e in active} == {typed.id, other.id}  # no twin, and the exam no file knows is kept
    await session.refresh(typed)
    assert typed.enrolment == 99 and STABLE.match(typed.source_key or "")
    assert typed.course_name  # a blank is filled from the file
    mine = [c for c in report.extra["conflicts"] if c["field"] == "enrolment"]
    assert [(c["planner"], c["file"], c["previous_import"]) for c in mine] == [(99, int(file_enrolment), None)]
