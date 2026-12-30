"""FL-R13-ADM-002: an imported board places every programme of a joint lecture, and names the reason for each class of
the planning list it has no cell for. Real masked Güz 2026-27 fixtures and two hand-made rows of BME 102 §1."""

from __future__ import annotations

from collections import defaultdict
from typing import Any

from app.importers.planning_list import import_planning_list
from app.importers.weekly_grid import import_weekly_grid
from app.models import Assignment, Course, MeetingRequest, Program, Room, ScheduleRun, Section, Term, Week
from app.services import board_requests, planner_check, run_truth
from app.services.assignment_links import relink_assignments
from app.services.calendar_views import calendar_index, class_detail, load_run_context
from app.services.grid import enrich_assignments
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from tests.conftest import GUZ_GRID, GUZ_LIST


async def _board_run(s: AsyncSession, code: str = "2026-GUZ") -> ScheduleRun:
    q = (
        select(ScheduleRun)
        .join(Term, Term.id == ScheduleRun.term_id)
        .where(Term.code == code, ScheduleRun.kind == "COURSE")
    )
    return (await s.execute(q)).scalars().one()


async def _rows(s: AsyncSession, run: ScheduleRun) -> list[Assignment]:
    q = select(Assignment).where(Assignment.run_id == run.id, Assignment.archived.is_(False))
    return list((await s.execute(q.order_by(Assignment.id))).scalars())


async def _joint_board(s: AsyncSession, *, partner_end: int = 9, extra: bool = False) -> dict[str, Any]:
    """BME 102 §1 on Tuesday P7-P9 in A 204 (156 seats): computer engineering (150) and biomedical (25), one board
    cell per period and week, two weeks."""
    term = Term(code="T-JOINT", name="Bahar", kind="BAHAR", week_count=2)
    room = Room(code="A204", display_name="A 204", capacity=156, is_bookable=True)
    bme = Course(code="BME102", display_code="BME 102", name="Biyomedikal Mühendisliğine Giriş")
    progs = [Program(name=n, canonical_name=n.lower()) for n in ("Bilgisayar Müh.", "Biyomedikal Müh.")]
    s.add_all([term, room, bme, *progs])
    await s.flush()
    s.add_all([Week(term_id=term.id, index=i, kind="LECTURE", label=str(i)) for i in (1, 2)])
    reqs = []
    for prog, size, end in ((progs[0], 150, 9), (progs[1], 25, partner_end)):
        sec = Section(term_id=term.id, course_id=bme.id, program_id=prog.id, label="1", class_year=1, enrolment=size,
                      source_key=f"T:{size}")  # fmt: skip
        s.add(sec)
        await s.flush()
        reqs.append(
            MeetingRequest(
                section_id=sec.id, day=2, days=[2], start_period=7, end_period=end, weeks=[1, 2], status="LOCKED",
                definitive_room_ids=[room.id], needs_room=True, requested_capacity=size,
            )
        )  # fmt: skip
    if extra:  # a class the board has no cell for
        phy = Course(code="PHY102", display_code="PHY 102", name="Fizik II")
        s.add(phy)
        await s.flush()
        sec = Section(term_id=term.id, course_id=phy.id, label="1", enrolment=40, source_key="T:P")
        s.add(sec)
        await s.flush()
        reqs.append(MeetingRequest(section_id=sec.id, day=3, days=[3], start_period=1, end_period=2, weeks=[1, 2]))
    s.add_all(reqs)
    run = ScheduleRun(
        term_id=term.id, kind="COURSE", horizon="TERM", status="FEASIBLE", params={"source": "GRID_IMPORT"}
    )
    s.add(run)
    await s.flush()
    for w in (1, 2):
        for p in (7, 8, 9):
            s.add(
                Assignment(
                    run_id=run.id, week=w, weeks=[w], day=2, start_period=p, end_period=p, room_ids=[room.id],
                    label="BME 102", course_codes=["BME102"], origin="IMPORT", source_key=f"GRID:T:b.xlsx:{w}:C{p}:1",
                )
            )  # fmt: skip
    await s.flush()
    await relink_assignments(s, term.id)
    return {"term": term, "run": run, "reqs": reqs, "room": room}


async def test_both_programmes_of_a_joint_lecture_are_on_the_board(session: AsyncSession) -> None:
    b = await _joint_board(session)
    rows = await _rows(session, b["run"])
    per = defaultdict(set)
    for a in rows:
        per[a.meeting_request_id].add((a.week, a.start_period))
    cells = {(w, p) for w in (1, 2) for p in (7, 8, 9)}
    assert per == {b["reqs"][0].id: cells, b["reqs"][1].id: cells}
    # one class: no room overlap between the two, and all 175 students against the 156 seats
    enrich = await enrich_assignments(session, b["run"], rows, all_rows=rows)
    reasons = {r for e in enrich.values() for r in e.conflict_reasons}
    assert reasons == {"capacity: 175 > 156"}
    # the board offers to move them together
    ctx = await load_run_context(session, b["run"])
    index = await calendar_index(session, b["run"])
    assert index.unplaced == []
    assert all(len(a.joint) == 1 for a in index.assignments) and len(ctx.rows) == 12
    assert {a.joint_size for a in index.assignments} == {175}
    check = await planner_check.check_run(session, b["run"])
    assert check.requests_placed == check.requests_total == 2


async def test_the_inspector_checks_the_selected_placement(session: AsyncSession) -> None:
    """FL-R13-ADM-003: week 1 was forced onto another class; the checks described week 2 and said everything is free."""
    b = await _joint_board(session)
    first = b["reqs"][0]
    rows = [a for a in await _rows(session, b["run"]) if a.meeting_request_id == first.id]
    detail = await class_detail(session, b["term"], first.id, kind="meetings", run=b["run"])
    state = {c["key"]: c for c in detail.checks}
    assert state["room_free"]["state"] == "ok"  # the other programme of the lecture is no clash
    assert state["capacity"]["state"] == "fail" and "175/156" in state["capacity"]["text"]["tr"]
    session.add(
        Assignment(run_id=b["run"].id, week=1, weeks=[1], day=4, start_period=7, end_period=7, label="SYS 18",
                   room_ids=[b["room"].id], origin="MANUAL")
    )  # fmt: skip
    moved = next(a for a in rows if (a.week, a.start_period) == (1, 7))
    moved.day, moved.origin = 4, "MANUAL"
    await session.flush()
    detail = await class_detail(
        session, b["term"], first.id, kind="meetings", run=b["run"], assignment_id=moved.id
    )  # fmt: skip
    room = next(c for c in detail.checks if c["key"] == "room_free")
    assert room["state"] == "fail" and "SYS 18" in room["text"]["tr"]


async def test_a_partner_takes_only_the_periods_of_its_own_row(session: AsyncSession) -> None:
    b = await _joint_board(session, partner_end=8)
    rows = [a for a in await _rows(session, b["run"]) if a.meeting_request_id == b["reqs"][1].id]
    assert {a.start_period for a in rows} == {7, 8}


async def test_a_second_pass_changes_nothing_and_a_moved_row_is_kept(session: AsyncSession) -> None:
    b = await _joint_board(session)
    before = [(a.id, a.start_period) for a in await _rows(session, b["run"])]
    await relink_assignments(session, b["term"].id)
    assert [(a.id, a.start_period) for a in await _rows(session, b["run"])] == before
    # somebody moves one programme's row: the next import of the list leaves it there
    moved = next(a for a in await _rows(session, b["run"]) if a.meeting_request_id == b["reqs"][1].id)
    moved.day, moved.origin = 4, "MANUAL"
    await session.flush()
    await relink_assignments(session, b["term"].id)
    assert moved.day == 4 and not moved.archived
    assert len(await _rows(session, b["run"])) == len(before)


async def test_a_class_without_a_cell_is_named_with_its_reason(session: AsyncSession) -> None:
    b = await _joint_board(session, extra=True)
    phy = b["reqs"][2].id
    d = next(d for d in b["run"].diagnosis if phy in d["event_ids"])
    assert d["code"] == "board_no_cell" and d["severity"] == "error"
    truth = await run_truth.run_truth(session, b["run"])
    assert truth["unplaced_count"] == 1 and truth["unexplained"] == 0
    # the reason goes: the report says so in its own sentence, it never reads as a clean run
    b["run"].diagnosis = []
    truth = await run_truth.run_truth(session, b["run"])
    assert truth["unexplained"] == 1
    assert "1 dersin yerleşmeme nedeni yazılmamış" in truth["headline"]["tr"]
    assert "no reason recorded for 1 class" in truth["headline"]["en"]


async def _assert_every_request_placed_or_named(s: AsyncSession, run: ScheduleRun) -> None:
    check = await planner_check.check_run(s, run)
    silent = [f.message for f in check.findings if f.rule == "unplaced" and not f.reported]
    assert silent == [], f"{len(silent)} requests neither placed nor named: {silent[:5]}"


async def test_real_board_no_request_is_silent_and_no_joint_lecture_is_half_shown(session: AsyncSession) -> None:
    await import_weekly_grid(session, GUZ_GRID, "2026-GUZ", year=2026)
    await import_planning_list(session, GUZ_LIST, "2026-GUZ")
    run = await _board_run(session)
    await _assert_every_request_placed_or_named(session, run)
    audit = await board_requests.half_shown_joint_lectures(session, run)
    assert audit == [], audit[:5]
    # stats of the import tell the same as the report (they were taken before the list was there: "0 of 0")
    assert run.stats["planner_check"]["requests_total"] == 630
    # the other order gives the same placements
    placed = {(a.meeting_request_id, a.week, a.day, a.start_period, *a.room_ids) for a in await _rows(session, run)}
    n = len(await _rows(session, run))
    await import_weekly_grid(session, GUZ_GRID, "2026-GUZ", year=2026)
    again = await _rows(session, run)
    assert {(a.meeting_request_id, a.week, a.day, a.start_period, *a.room_ids) for a in again} == placed
    assert len(again) == n


async def test_a_board_imported_before_is_completed_once_at_start_up(session: AsyncSession) -> None:
    b = await _joint_board(session)
    # as an earlier version left it: one row per cell, nothing about the other programme
    for a in await _rows(session, b["run"]):
        if board_requests.is_partner(a):
            await session.delete(a)
    b["run"].stats, b["run"].diagnosis = {}, []
    await session.commit()
    assert await board_requests.complete_boards(session) == 6
    assert {a.meeting_request_id for a in await _rows(session, b["run"])} == {r.id for r in b["reqs"]}
    assert await board_requests.complete_boards(session) == 0


async def test_link_of_a_cell_takes_its_partners_along(session: AsyncSession) -> None:
    b = await _joint_board(session)
    first, second = b["reqs"][0].id, b["reqs"][1].id
    base = [a for a in await _rows(session, b["run"]) if not board_requests.is_partner(a)]
    await session.execute(update(Assignment).where(Assignment.id == base[0].id).values(meeting_request_id=second))
    await session.refresh(base[0])
    await relink_assignments(session, b["term"].id)
    here = [a for a in await _rows(session, b["run"]) if (a.week, a.start_period) == (1, 7)]
    assert sorted(a.meeting_request_id for a in here) == [first, second]
    assert len(await _rows(session, b["run"])) == 12
