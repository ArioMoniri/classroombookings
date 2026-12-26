"""L785: a forced placement keeps its written reason in a re-solve of the run (the child run holds it as a lock)."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import pytest
from app.models import Assignment, Course, MeetingRequest, Room, ScheduleRun, Section, Term
from app.services import publish_guard
from app.solver import model as sm
from sqlalchemy import select

REASON = "Bölüm başkanı onayı, tek seferlik"


async def _forced_parent(session: Any) -> tuple[ScheduleRun, ScheduleRun, MeetingRequest, Room]:
    """A class of 100 forced into a 40-seat room on the parent run, and an empty child of that run."""
    term = Term(code="2026-BAHAR", name="2026 Bahar", week_count=14)
    course = Course(code="ZZZ901", display_code="ZZZ 901", name="Deneme Dersi")
    room = Room(code="A101", display_name="A 101", capacity=40, exam_capacity=0, tags=[], is_bookable=True)
    session.add_all([term, course, room])
    await session.flush()
    sec = Section(term_id=term.id, course_id=course.id, enrolment=100, source_key="ZZZ901||")
    session.add(sec)
    await session.flush()
    mr = MeetingRequest(
        section_id=sec.id, day=2, days=[2], start_period=3, end_period=4, weeks=[3], needs_room=True, status="PARSED",
        source_key="PL:x:id:1#0",
    )  # fmt: skip
    week = {"kind": "COURSE", "horizon": "WEEK", "horizon_params": {"weeks": [3]}}
    parent = ScheduleRun(term_id=term.id, status="FEASIBLE", hard_score=99, stats={}, params={}, **week)
    session.add_all([mr, parent])
    await session.flush()
    a = Assignment(
        run_id=parent.id, meeting_request_id=mr.id, week=3, weeks=[3], day=2, start_period=3, end_period=4,
        room_ids=[room.id], origin="MANUAL", is_locked=True,
    )  # fmt: skip
    child = ScheduleRun(term_id=term.id, status="RUNNING", parent_run_id=parent.id, stats={}, params={}, **week)
    session.add_all([a, child])
    await session.flush()
    publish_guard.record_override(
        parent, assignment_ids=[a.id], request_ids=[mr.id], rules=["capacity"], conflicts=["100 > 40"], reason=REASON,
        actor=None, findings=[{"rule": "capacity", "request_ids": [mr.id]}], rows=[a],
    )  # fmt: skip
    await session.commit()
    return parent, child, mr, room


def _check(*findings: tuple[str, int]) -> Any:
    return SimpleNamespace(findings=[SimpleNamespace(rule=r, request_ids=[i]) for r, i in findings])


async def _place(session: Any, run: ScheduleRun, mr: MeetingRequest, room: Room, day: int) -> Assignment:
    a = Assignment(
        run_id=run.id, meeting_request_id=mr.id, week=3, weeks=[3], day=day, start_period=3, end_period=4,
        room_ids=[room.id], origin="SOLVER",
    )  # fmt: skip
    session.add(a)
    await session.flush()
    return a


async def test_the_reason_follows_the_forced_placement(session: Any) -> None:
    parent, child, mr, room = await _forced_parent(session)
    a = await _place(session, child, mr, room, day=2)
    check = _check(("capacity", mr.id))
    assert await publish_guard.inherit_overrides(session, child, check) == 1
    got = publish_guard.active_overrides(child)
    assert [(o["reason"], o["assignment_ids"], o["inherited_from"]) for o in got] == [(REASON, [a.id], parent.id)]
    assert await publish_guard.refresh_overrides(session, child) == 0  # it names the child's own row
    # solving the same run again does not list it twice
    assert await publish_guard.inherit_overrides(session, child, check) == 1
    assert len(publish_guard.overrides(child)) == 1


@pytest.mark.parametrize(("day", "still_broken"), [(4, True), (2, False)])
async def test_a_moved_class_or_a_solved_break_carries_nothing(session: Any, day: int, still_broken: bool) -> None:
    _, child, mr, room = await _forced_parent(session)
    await _place(session, child, mr, room, day=day)
    check = _check(("capacity", mr.id)) if still_broken else _check()
    assert await publish_guard.inherit_overrides(session, child, check) == 0
    assert publish_guard.overrides(child) == []


async def test_an_undone_override_is_not_carried(session: Any) -> None:
    parent, child, mr, room = await _forced_parent(session)
    moved = (await session.execute(select(Assignment).where(Assignment.run_id == parent.id))).scalar_one()
    moved.day = 5
    await session.flush()
    assert await publish_guard.refresh_overrides(session, parent) == 1
    await _place(session, child, mr, room, day=2)
    assert await publish_guard.inherit_overrides(session, child, _check(("capacity", mr.id))) == 0


async def test_the_stored_re_solve_names_the_break_with_its_reason(session: Any) -> None:
    """Through ``persist_result``: the child's truth lists the broken rule as explained, so it can be published."""
    from app.services.solver_bridge import persist_result

    _, child, mr, room = await _forced_parent(session)
    child.stats = {"carried_locks": {str(mr.id): "MANUAL"}}
    await session.commit()
    result = sm.SolverResult(
        "FEASIBLE", [sm.Assignment(mr.id, 2, 3, 4, (room.id,), frozenset({3}), None)], 100, 100, {}, [],
        {"placed": 1, "events_total": 1},
    )  # fmt: skip
    assert await persist_result(session, child, result, {}) == 1
    await session.refresh(child)
    truth = child.stats["truth"]
    assert truth["forced_overrides"] == 1 and truth["verdict"] == "broken"
    assert [(b["rule"], b["explained"], b["reason"]) for b in truth["broken"]] == [("capacity", True, REASON)]
