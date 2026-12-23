"""FLT R1 (#26): grid-import assignments are re-linked to the planning list's meeting requests whichever file
arrives first, and "Derslerim" (``GET /me/classes/week``) lists an instructor's classes even when a link is
missing (course-code fallback, flagged ``linked_by: "course_code"``). Real masked Güz 2026-27 fixtures."""

from __future__ import annotations

from app.core import db as dbmod
from app.importers.planning_list import import_planning_list
from app.importers.weekly_grid import import_weekly_grid
from app.models import Assignment, Course, Instructor, MeetingRequest, ScheduleRun, Section, SectionInstructor, Term
from app.services.assignment_links import relink_assignments
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from tests.api_fixtures import login
from tests.conftest import GUZ_GRID, GUZ_LIST
from tests.crbs_support import make_user

PSY277_CELLS = 10  # 5 single-period board cells (D1 P3–P5, P7–P8) on each of the 2 Güz board weeks


async def _linked_count(s: AsyncSession) -> int:
    q = select(func.count(Assignment.id)).where(
        Assignment.meeting_request_id.is_not(None), Assignment.archived.is_(False)
    )
    return int((await s.execute(q)).scalar_one())


async def _psy277(s: AsyncSession) -> list[Assignment]:
    q = select(Assignment).where(Assignment.label == "PSY 277").order_by(Assignment.week, Assignment.start_period)
    return list((await s.execute(q)).scalars())


async def test_relink_grid_first_then_planning_list(session: AsyncSession) -> None:
    rep_grid = await import_weekly_grid(session, GUZ_GRID, "2026-GUZ", year=2026)
    assert rep_grid.created["assignments"] == 3150 and rep_grid.extra["linked_assignments"] == 0
    assert await _linked_count(session) == 0
    rep_list = await import_planning_list(session, GUZ_LIST, "2026-GUZ")
    relink = rep_list.extra["relinked_assignments"]
    assert relink["linked"] > 1500, relink
    linked = await _linked_count(session)
    assert linked == relink["linked"]
    # PSY 277: D1 P3–P5 and P7–P8 on the board, two requests (P3–P5, P7–P8) in the list; every cell of a span
    # points at the request that spans it (not only the cell at the request's start period)
    cells = await _psy277(session)
    assert len(cells) == PSY277_CELLS
    reqs = {
        r.id: r
        for r in (
            await session.execute(
                select(MeetingRequest)
                .join(Section, Section.id == MeetingRequest.section_id)
                .join(Course, Course.id == Section.course_id)
                .where(Course.code == "PSY277")
            )
        ).scalars()
    }
    for a in cells:
        assert a.meeting_request_id in reqs, (a.start_period, a.week)
        r = reqs[a.meeting_request_id]
        assert r.day == a.day and r.start_period <= a.start_period <= r.end_period
    # idempotent: a second pass changes nothing
    term_id = (await session.execute(select(Term.id).where(Term.code == "2026-GUZ"))).scalar_one()
    again = await relink_assignments(session, term_id)
    assert again.linked == 0 and again.already == linked
    assert await _linked_count(session) == linked
    # a grid re-import keeps the links
    rep_grid2 = await import_weekly_grid(session, GUZ_GRID, "2026-GUZ", year=2026)
    assert rep_grid2.extra["linked_assignments"] == linked
    assert await _linked_count(session) == linked


async def test_relink_planning_list_first_then_grid_agrees(session: AsyncSession) -> None:
    await import_planning_list(session, GUZ_LIST, "2026-GUZ")
    rep_grid = await import_weekly_grid(session, GUZ_GRID, "2026-GUZ", year=2026)
    linked = await _linked_count(session)
    assert linked > 1500 and rep_grid.extra["linked_assignments"] == linked
    cells = await _psy277(session)
    assert len(cells) == PSY277_CELLS and all(a.meeting_request_id for a in cells)


async def test_my_classes_week_lists_the_board_with_and_without_links(client, tmp_path) -> None:  # type: ignore[no-untyped-def]
    factory = dbmod.get_session_factory()
    async with factory() as s:
        await import_weekly_grid(s, GUZ_GRID, "2026-GUZ", year=2026)  # the stack's order: board first
        await import_planning_list(s, GUZ_LIST, "2026-GUZ")
        term_id = (await s.execute(select(Term.id).where(Term.code == "2026-GUZ"))).scalar_one()
        run = (
            await s.execute(
                select(ScheduleRun).where(
                    ScheduleRun.term_id == term_id,
                    ScheduleRun.kind == "COURSE",
                    ScheduleRun.label.like("Grid import:%"),
                )
            )
        ).scalar_one()
        run.is_active = True
        instructor_id = (
            await s.execute(
                select(Instructor.id)
                .join(SectionInstructor, SectionInstructor.instructor_id == Instructor.id)
                .join(Section, Section.id == SectionInstructor.section_id)
                .join(Course, Course.id == Section.course_id)
                .where(Course.code == "PSY277", Section.term_id == term_id)
            )
        ).scalar_one()
        await s.commit()
    admin = await login(client)
    uid, teacher = await make_user(client, admin, "aca.psy277@example.com", full_name="A. B.")
    async with factory() as s:
        await s.execute(update(Instructor).where(Instructor.id == instructor_id).values(user_id=uid))
        await s.commit()

    async def week() -> dict:  # type: ignore[type-arg]
        r = await client.get("/api/v1/me/classes/week", params={"date": "2026-09-23"}, headers=teacher)
        assert r.status_code == 200, r.text
        return r.json()

    out = await week()
    assert out["linked"] is True and out["week_start"] == "2026-09-21"
    mine = [c for c in out["classes"] if "PSY 277" in c["codes"]]
    assert len(mine) == 5, out["classes"][:3]
    assert {c["date"] for c in mine} == {"2026-09-21"}
    assert [c["start"] for c in mine] == ["10:10", "11:00", "11:50", "13:30", "14:20"]
    assert all(c["rooms"] and c["linked_by"] == "request" for c in mine)
    # the links gone (a board imported alone): the same classes, resolved by course code and flagged so
    async with factory() as s:
        await s.execute(update(Assignment).where(Assignment.label == "PSY 277").values(meeting_request_id=None))
        await s.commit()
    out2 = await week()
    mine2 = [c for c in out2["classes"] if "PSY 277" in c["codes"]]
    assert len(mine2) == 5 and all(c["linked_by"] == "course_code" for c in mine2)
    assert [c["start"] for c in mine2] == [c["start"] for c in mine]
    # a Güz week the two-week board does not cover stays empty (the board is weeks 1–2 only)
    r = await client.get("/api/v1/me/classes/week", params={"date": "2026-11-09"}, headers=teacher)
    assert r.status_code == 200 and r.json()["classes"] == []
