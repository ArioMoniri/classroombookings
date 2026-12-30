"""The importers write the imported values of a class or exam at import time (L99), and the studio class list shows what
differs from the file, whoever changed it."""

from __future__ import annotations

from pathlib import Path

import pytest
from app.core import db as dbmod
from app.importers.exam_list import import_exam_list
from app.importers.identity import source_ref
from app.importers.planning_list import import_planning_list
from app.models import Base, ExamRequest, ImportedSnapshot, MeetingRequest, Section, Term, User
from app.services import studio as st
from app.services import studio_classes as sc
from app.services.calendar_views import classes
from openpyxl import Workbook
from sqlalchemy import select

PLAN = [
    "Fakülte",
    "Bölüm/Program",
    "Sınıf",
    "Ders Kodu",
    "Ders Adı",
    "Şube",
    "Öğrenci Sayısı",
    "Dersin Günü",
    "Başlangıç",
    "Bitiş",
    "Derslik Talebi",
    "Kesinleşen Derslik",
    "1. Öğretim Elemanı",
]
EXAM = [
    "Fakülte",
    "Bölüm/Program",
    "Sınıf",
    "Ders Kodu",
    "Ders Adı",
    "Öğrenci Sayısı",
    "Sınav Tarihi",
    "Başlangıç",
    "Bitiş",
    "Sınavın Yapılacağı Yer",
    "Kesinleşen Derslik",
    "Öğretim Elemanı",
]


def book(path: Path, header: list[str], *rows: list[object]) -> Path:
    wb = Workbook()
    ws = wb.active
    ws.title = "Liste"
    for r in (header, *rows):
        ws.append(r)
    wb.save(path)
    return path


def lesson(code: str, size: int, day: str = "Salı") -> list[object]:
    return ["Fen", "Biyoloji", 1, code, "Ders", "1", size, day, "09:00", "10:40", "Derslik", "A 101", "Zerdali Örnek"]


def sitting(code: str, size: int) -> list[object]:
    row = ["Fen", "Biyoloji", 1, code, "Ders", size, "02.06.2026", "09:00", "10:40", "2 derslik", None, "Zerdali Örnek"]
    return list(row)


@pytest.fixture
async def session(tmp_path):
    eng = dbmod.configure_engine(f"sqlite+aiosqlite:///{tmp_path}/s.db")
    async with eng.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with dbmod.get_session_factory()() as s:
        s.add(User(email="p@example.com", full_name="P", password_hash="x", role="PLANNER"))
        await s.commit()
        yield s
    await dbmod.dispose_engine()


async def _list(s, kind: str) -> dict:
    s.expire_all()
    term = (await s.execute(select(Term))).scalar_one()
    user = (await s.execute(select(User))).scalar_one()
    return await sc.class_page(s, await st.get_draft(s, term.id, user.id, kind), sc.ClassFilters())


async def test_a_planning_list_import_keeps_the_imported_values(session, tmp_path):
    s = session
    path = book(tmp_path / "liste.xlsx", PLAN, lesson("TST 101", 30), lesson("TST 102", 40))
    await import_planning_list(s, path, "T1")
    snaps = (await s.execute(select(ImportedSnapshot))).scalars().all()
    assert sorted(x.entity for x in snaps) == ["meeting", "meeting", "section", "section"]
    assert (await _list(s, "COURSE"))["counts"]["changed"] == 0

    # an edit made elsewhere (chat, data issues) is an edit, not an imported value
    mr = (await s.execute(select(MeetingRequest).order_by(MeetingRequest.id))).scalars().first()
    sec = await s.get(Section, mr.section_id)
    mr.start_period, sec.enrolment = mr.start_period + 1, 35
    sec_id = sec.id
    await s.commit()
    page = await _list(s, "COURSE")
    assert page["counts"]["changed"] == 1
    assert {c["field"] for c in page["items"][0]["changed_fields"]} == {"enrolment", "start_period"}

    # the next import keeps it and keeps comparing with the file
    rep = await import_planning_list(s, path, "T1")
    assert rep.extra["conflicts_count"] == 0
    assert (await _list(s, "COURSE"))["counts"]["changed"] == 1
    assert len((await s.execute(select(ImportedSnapshot))).scalars().all()) == 4
    assert (await s.get(Section, sec_id, populate_existing=True)).enrolment == 35


async def test_a_class_and_an_exam_know_the_file_sheet_and_row_they_came_from(session, tmp_path):
    """L450: ``source_ref`` follows the last import and is what the class panel shows."""
    s = session
    path = book(tmp_path / "liste.xlsx", PLAN, lesson("TST 101", 30), lesson("TST 102", 40))
    await import_planning_list(s, path, "T1")
    await import_planning_list(s, path, "T1", filename="yeni/liste-2.xlsx")
    rows = (await s.execute(select(MeetingRequest.source_ref).order_by(MeetingRequest.id))).scalars().all()
    assert rows == [{"file": "liste-2.xlsx", "sheet": "Liste", "row": r} for r in (2, 3)]
    out = await classes(s, (await s.execute(select(Term))).scalar_one())
    shown = [(c.provenance.file_name, c.provenance.sheet, c.provenance.row) for c in out.items]
    assert sorted(shown) == [("liste-2.xlsx", "Liste", 2), ("liste-2.xlsx", "Liste", 3)]

    await import_exam_list(s, book(tmp_path / "sinav.xlsx", EXAM, sitting("TST 101", 60)), "F1")
    ref = (await s.execute(select(ExamRequest.source_ref))).scalar_one()
    assert ref == {"file": "sinav.xlsx", "sheet": "Liste", "row": 2}
    assert source_ref("a/b.CSV", "Sayfa1", 4) == {"file": "b.CSV", "sheet": None, "row": 4}


async def test_the_class_list_shows_and_reverts_a_changed_exam(session, tmp_path):
    s = session
    await import_exam_list(s, book(tmp_path / "sinav.xlsx", EXAM, sitting("TST 101", 60), sitting("TST 102", 70)), "F1")
    page = await _list(s, "EXAM")
    assert page["total"] == 2 and page["counts"]["changed"] == 0
    ex = (await s.execute(select(ExamRequest).order_by(ExamRequest.id))).scalars().first()
    rooms = ex.requested_room_count
    ex.enrolment, ex.requested_room_count = 90, 3
    await s.commit()
    page = await _list(s, "EXAM")
    assert page["counts"]["changed"] == 1
    row = next(r for r in page["items"] if r["id"] == ex.id)
    assert {c["field"]: c["imported"] for c in row["changed_fields"]} == {
        "enrolment": 60,
        "requested_room_count": rooms,
    }
    user = (await s.execute(select(User))).scalar_one()
    (out,) = await sc.revert_exams(s, [ex.id], ["enrolment"], user)
    assert out["enrolment"] == 60 and [c["field"] for c in out["changed_fields"]] == ["requested_room_count"]
    (out,) = await sc.revert_exams(s, [ex.id], None, user)
    assert out["changed_fields"] == [] and out["requested_room_count"] == rooms
    with pytest.raises(st.StudioError):
        await sc.revert_exams(s, [ex.id], ["date"], user)
