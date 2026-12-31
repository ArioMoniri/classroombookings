"""The chat reads a run's placements from the solver's own (``solver_bridge.solver_assignments_of``), not only from the
stored rows: a joint lecture whose requests have their own periods and a class that changes room in a blocked week
read back from the rows as clashes the run does not have (roadmap: "false clashes")."""

from __future__ import annotations

from app.ai.chat import (
    LockOp,
    MoveOp,
    ProposedDiff,
    _current_placements,
    _evaluation,
    _event_map,
    _run_input,
    apply_diff,
    load_run_state,
)
from app.core.db import get_session_factory
from app.models import Assignment, Block, MeetingRequest, Room, ScheduleRun
from app.services.solver_bridge import run_schedule, solver_assignments_of
from sqlalchemy import select


async def _solved(session, seed, **params) -> int:
    """PHAR 240 locked to A 206, which the grid blocks in week 5; NRS 450 and PSI 101 one joint lecture in C 301 +
    a studio outside the pool, with their own periods."""
    studio = Room(code="S001", display_name="S 001", capacity=0, exam_capacity=0, is_bookable=False)
    session.add(studio)
    await session.flush()
    phar = await session.get(MeetingRequest, seed.mr["PHAR240"])
    phar.status, phar.definitive_room_ids = "LOCKED", [seed.rooms["A206"]]
    for code, end in (("NRS450", 6), ("PSI101", 7)):
        mr = await session.get(MeetingRequest, seed.mr[code])
        mr.status, mr.definitive_room_ids = "LOCKED", [seed.rooms["C301"], studio.id]
        mr.day, mr.days, mr.start_period, mr.end_period = 3, [3], 5, end
    session.add(
        Block(
            term_id=seed.term_id,
            room_id=seed.rooms["A206"],
            day=1,
            start_period=1,
            end_period=6,
            weeks=[5],
            label="ETKİNLİK",
            source="GRID_IMPORT",
        )
    )
    run = ScheduleRun(
        term_id=seed.term_id,
        kind="COURSE",
        horizon="TERM",
        params={"time_limit_s": 10, "workers": 1, "solver": "cpsat", **params},
    )
    session.add(run)
    await session.commit()
    rid = run.id
    await run_schedule(get_session_factory(), rid)
    session.expire_all()
    return rid


async def test_a_clean_run_has_no_clashes_in_the_chat(session, seed):
    rid = await _solved(session, seed)
    run = await session.get(ScheduleRun, rid)
    assert run.status in ("OPTIMAL", "FEASIBLE") and run.hard_score == 100, run.diagnosis
    rows = list((await session.execute(select(Assignment).where(Assignment.run_id == rid))).scalars())
    assert len([a for a in rows if a.meeting_request_id == seed.mr["PHAR240"]]) == 2  # week 5 in another room
    aid = next(a.id for a in rows if a.meeting_request_id == seed.mr["NRS450"])
    state = await load_run_state(session, rid)
    inp, _event_of, ev = await _evaluation(session, state)
    assert [v.message for v in ev.violations if v.hard] == []
    assert ev.hard_score() == 100

    # an edit that changes no placement is a patch: no baseline clash, own periods and the split week kept
    diff = ProposedDiff(id="d1", run_id=rid, operations=[LockOp(op="lock", assignment_id=aid, reason="t")])
    res = await apply_diff(session, rid, diff=diff, enqueue=False)
    assert not res.rejected and res.mode == "patch" and res.hard_score == 100, res
    child = await session.get(ScheduleRun, res.child_run_id)
    assert child.stats["ai"]["verifier"]["baseline_hard_violations"] == 0 and child.diagnosis == []
    after = list((await session.execute(select(Assignment).where(Assignment.run_id == child.id))).scalars())
    assert sorted(len(a.weeks) for a in after if a.meeting_request_id == seed.mr["PHAR240"]) == [1, 13]
    stored = solver_assignments_of(child)
    assert stored is not None and len(stored) == 3  # the next edit starts from the child's own placements


async def test_a_moved_joint_lecture_keeps_each_requests_periods(session, seed):
    rid = await _solved(session, seed, definitive_rooms="prefer")
    rows = list((await session.execute(select(Assignment).where(Assignment.run_id == rid))).scalars())
    nrs = next(a for a in rows if a.meeting_request_id == seed.mr["NRS450"])
    to = "A204" if seed.rooms["A204"] not in nrs.room_ids else "C301"
    diff = ProposedDiff(
        id="d1", run_id=rid, operations=[MoveOp(assignment_id=nrs.id, room_ids=[seed.rooms[to]], reason="t")]
    )
    res = await apply_diff(session, rid, diff=diff, enqueue=False)
    assert not res.rejected and res.mode == "patch" and res.hard_score == 100, res
    after = list((await session.execute(select(Assignment).where(Assignment.run_id == res.child_run_id))).scalars())
    by_req = {a.meeting_request_id: a for a in after}
    assert (by_req[seed.mr["NRS450"]].start_period, by_req[seed.mr["NRS450"]].end_period) == (5, 6)
    assert (by_req[seed.mr["PSI101"]].start_period, by_req[seed.mr["PSI101"]].end_period) == (5, 7)
    assert by_req[seed.mr["PSI101"]].room_ids == by_req[seed.mr["NRS450"]].room_ids == [seed.rooms[to]]


async def test_a_class_moved_by_hand_is_read_from_its_row(session, seed):
    rid = await _solved(session, seed)
    rows = list((await session.execute(select(Assignment).where(Assignment.run_id == rid))).scalars())
    phar = [a for a in rows if a.meeting_request_id == seed.mr["PHAR240"]]
    for a in phar:
        a.room_ids, a.origin, a.is_locked = [seed.rooms["A204"]], "MANUAL", True
    await session.commit()
    run = await session.get(ScheduleRun, rid)
    inp, members = await _run_input(session, run)
    placed = _current_placements(run, inp, rows, _event_map(run, rows, members))
    assert {a.room_ids for a in placed.rows() if a.event_id == seed.mr["PHAR240"]} == {(seed.rooms["A204"],)}
    joint = next(a for eid, a in placed.main.items() if eid != seed.mr["PHAR240"])
    assert (joint.start, joint.end, joint.room_ids) == (5, 7, (seed.rooms["C301"],))  # the solver's own placement

    # a run stored before the solver placements were kept: the joint lecture is put together from its rows
    run.stats = {k: v for k, v in run.stats.items() if k != "solver_assignments"}
    old = _current_placements(run, inp, rows, _event_map(run, rows, members))
    joint = next(a for eid, a in old.main.items() if eid != seed.mr["PHAR240"])
    assert (joint.start, joint.end, joint.room_ids) == (5, 7, (seed.rooms["C301"],))
