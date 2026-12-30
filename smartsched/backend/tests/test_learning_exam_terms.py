"""Exam terms learn from the rooms of earlier exam terms, never from lectures, and a class term never from exams."""

from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import date

import pytest
from app.core import db as dbmod
from app.models import Base, Building, ConstraintRow, Course, ExamRequest, MeetingRequest, Program, Room, Section, Term
from app.services import learning, learning_extract
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession


def _exam(term: Term, rooms: list[int], size: int = 40, **kw) -> ExamRequest:  # type: ignore[no-untyped-def]
    day = date(int(term.code[:4]), 6, 3)
    base = {"course_code": "DNY101", "program_id": 1, "class_year": 1, "date": day, "start_period": 3, "end_period": 4}
    return ExamRequest(term_id=term.id, enrolment=size, definitive_room_ids=rooms, **{**base, **kw})


@pytest.fixture
async def s(tmp_path) -> AsyncIterator[AsyncSession]:  # type: ignore[no-untyped-def]
    eng = dbmod.configure_engine(f"sqlite+aiosqlite:///{tmp_path / 'exam.db'}")
    async with eng.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with dbmod.get_session_factory()() as session:
        session.add_all([Building(id=1, code="A", name="A"), Building(id=2, code="C", name="C")])
        await session.flush()
        session.add_all(
            [
                Room(id=1, code="A101", display_name="A 101", capacity=90, exam_capacity=45, building_id=1),
                Room(id=2, code="C201", display_name="C 201", capacity=90, exam_capacity=45, building_id=2),
                Program(id=1, name="Deneme", canonical_name="deneme"),
                Course(id=1, code="DNY101", display_code="DNY 101", name="Deneme"),
            ]
        )
        terms = {
            c: Term(code=c, name=c) for c in ("2025-FINAL", "2026-FINAL", "2027-FINAL", "2026-BAHAR", "2027-BAHAR")
        }
        session.add_all(terms.values())
        await session.flush()
        # every exam so far sat in C 201, every lecture in A 101
        session.add_all([_exam(terms["2025-FINAL"], [2]), _exam(terms["2026-FINAL"], [2])])
        for code in ("2026-BAHAR", "2027-BAHAR"):
            sec = Section(course_id=1, term_id=terms[code].id, program_id=1, label="1", enrolment=40, source_key=code)
            session.add(sec)
            await session.flush()
            for d in (1, 2, 3):
                rooms = [1] if code == "2026-BAHAR" else []
                mr = MeetingRequest(section_id=sec.id, day=d, start_period=3, end_period=4, definitive_room_ids=rooms)
                session.add(mr)
        session.add_all([_exam(terms["2027-FINAL"], [], size=20), _exam(terms["2027-FINAL"], [], size=20)])
        await session.commit()
        await learning_extract.extract(session)
        await session.commit()
        yield session
    await dbmod.dispose_engine()


async def _cards(s: AsyncSession, code: str, state: str = "open") -> dict[tuple[str, str, str], dict]:  # type: ignore[type-arg]
    tid = (await s.execute(select(Term.id).where(Term.code == code))).scalar_one()
    items = await learning.suggestions(s, tid, state=state)
    return {(x["subject"]["type"], x["attribute"], x["value"]): x for x in items}


async def test_an_exam_term_is_offered_the_rooms_of_earlier_exam_terms(s: AsyncSession) -> None:
    cards = await _cards(s, "2027-FINAL")
    room = cards[("course", "room", "2")]
    exams = select(ExamRequest.id).join(Term, Term.id == ExamRequest.term_id).where(Term.code == "2027-FINAL")
    ids = sorted((await s.execute(exams)).scalars())
    assert room["proposal"]["params"] == {"room_ids": [2], "event_ids": ids}
    assert (room["proposal"]["kind"], room["proposal"]["hardness"]) == ("room_preference", "soft")
    assert "2025-FINAL: 1/1, 2026-FINAL: 1/1" in room["explanation"]["tr"]
    assert ("course", "building", "C") in cards and ("program", "building", "C") in cards
    assert not [k for k in cards if k[2] in ("1", "A")]  # the lecture room is no evidence for an exam
    assert (await s.execute(select(func.count()).select_from(ConstraintRow))).scalar_one() == 0


async def test_a_class_term_does_not_learn_from_exams(s: AsyncSession) -> None:
    cards = await _cards(s, "2027-BAHAR")
    assert ("course", "room", "1") in cards and not [k for k in cards if k[2] in ("2", "C")]


async def test_exam_seats_decide_and_an_overfull_exam_is_not_learned(s: AsyncSession) -> None:
    rows = list((await s.execute(select(ExamRequest).order_by(ExamRequest.id.desc()).limit(2))).scalars())
    rows[0].enrolment = 60  # with the other row 80 students: C 201 has 90 seats but 45 in an exam
    await s.commit()
    hidden = await _cards(s, "2027-FINAL", "hidden")
    assert hidden[("course", "room", "2")]["hidden_reason"] == "room_too_small"
    term = (await s.execute(select(Term).where(Term.code == "2026-FINAL"))).scalar_one()
    s.add(_exam(term, [1], size=46, date=date(2026, 6, 5)))
    await s.flush()
    rep = await learning_extract.extract(s)
    assert rep.skipped["exam_room_over_capacity"] == 1 and not rep.added
