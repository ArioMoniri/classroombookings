"""The exam solver's limit on invigilators needed at once comes from the term's last invigilator plan (L73)."""

from __future__ import annotations

from datetime import date

import pytest
from app.core import db as dbmod
from app.models import Base, Building, ExamRequest, InvigilationPlan, Room, ScheduleRun, Term
from app.services.invigilation import known_staffing
from app.services.solver_bridge import build_solver_input


@pytest.fixture
async def session(tmp_path):
    eng = dbmod.configure_engine(f"sqlite+aiosqlite:///{tmp_path}/i.db")
    async with eng.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with dbmod.get_session_factory()() as s:
        yield s
    await dbmod.dispose_engine()


async def test_the_limit_is_the_pool_of_the_last_plan_and_nothing_without_one(session) -> None:
    s = session
    term = Term(code="F1", name="F1", kind="FINAL", start_date=date(2026, 6, 1), week_count=2)
    a = Building(code="A", name="A")
    s.add_all([term, a])
    await s.flush()
    s.add(Room(code="A101", display_name="A 101", building_id=a.id, capacity=60, exam_capacity=40, is_bookable=True))
    day = {"date": date(2026, 6, 2), "start_period": 1, "end_period": 2, "needs_room": True, "status": "PARSED"}
    exams = [
        ExamRequest(term_id=term.id, course_code=f"TST{i}", enrolment=30, invigilators_requested=k, **day)
        for i, k in ((1, 3), (2, None))
    ]
    run = ScheduleRun(term_id=term.id, kind="EXAM", horizon="TERM", params={})
    s.add_all([*exams, run])
    await s.flush()

    async def rules() -> list[dict]:
        inp, _members = await build_solver_input(s, run)
        return [dict(c.params) for c in inp.constraints if c.kind == "invigilator_peak"]

    def plan(size: int, status: str = "FEASIBLE") -> InvigilationPlan:
        stats = {"pool": {"size": size}}
        params = {"students_per_invigilator": 25}
        return InvigilationPlan(term_id=term.id, exam_run_id=run.id, status=status, params=params, stats=stats)

    assert await known_staffing(s, term.id) is None and await rules() == []
    s.add(plan(0))  # an empty pool is not a number of people
    await s.flush()
    assert await rules() == []
    s.add_all([plan(12), plan(99, "QUEUED")])
    await s.flush()
    want = {"limit": 12, "students_per_invigilator": 25, "min_per_room": 1, "requested": [[exams[0].id, 3]]}
    assert await rules() == [want]
