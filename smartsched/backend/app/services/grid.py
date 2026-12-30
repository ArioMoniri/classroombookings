"""Room x period matrix for a run (one week), used by the UI and the xlsx export, plus the
assignment enrichment shared by ``/runs/{id}/assignments``, ``/grid`` and the move/lock endpoints."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.importers.normalize import PERIODS
from app.models import (
    Assignment,
    Block,
    Course,
    ExamRequest,
    MeetingRequest,
    Room,
    ScheduleRun,
    Section,
    SectionInstructor,
    Term,
    Week,
)
from app.services import exam_seats
from app.services.calendar import date_for, day_label


async def assignment_labels(session: AsyncSession, assignments: list[Assignment]) -> dict[int, str]:
    labels: dict[int, str] = {}
    mr_ids = [a.meeting_request_id for a in assignments if a.meeting_request_id]
    ex_ids = [a.exam_request_id for a in assignments if a.exam_request_id]
    mr_labels: dict[int, str] = {}
    if mr_ids:
        rows = await session.execute(
            select(MeetingRequest.id, Section.label, Section.course_id)
            .join(Section, Section.id == MeetingRequest.section_id)
            .where(MeetingRequest.id.in_(mr_ids))
        )
        courses = {c.id: c.display_code for c in (await session.execute(select(Course))).scalars()}
        for mid, label, cid in rows:
            mr_labels[mid] = f"{courses.get(cid, '?')}{' §' + label if label else ''}"
    ex_labels: dict[int, str] = {}
    if ex_ids:
        for eid, code in await session.execute(
            select(ExamRequest.id, ExamRequest.course_code).where(ExamRequest.id.in_(ex_ids))
        ):
            ex_labels[eid] = code
    for a in assignments:
        labels[a.id] = (
            a.label
            or (mr_labels.get(a.meeting_request_id or -1) if a.meeting_request_id else None)
            or (ex_labels.get(a.exam_request_id or -1) if a.exam_request_id else None)
            or "?"
        )
    return labels


@dataclass
class Enrichment:
    """Per-assignment data the UI needs for tooltips, capacity checks and conflict highlighting."""

    display_label: str = "?"
    room_codes: list[str] = field(default_factory=list)
    course_code: str | None = None
    course_name: str | None = None
    section_label: str | None = None
    program_name: str | None = None
    class_year: int | None = None
    size: int = 0
    enrolment: int | None = None
    instructors: list[str] = field(default_factory=list)
    capacity: int | None = None
    week_set: list[int] = field(default_factory=list)
    is_conflict: bool = False
    conflict_reasons: list[str] = field(default_factory=list)
    #: round-1 R1-S-17: the planner's own lock (a LOCKED planning-list row placed in its definitive rooms; the
    #: row's ``origin`` stays SOLVER, ``is_locked`` is the manual lock); and the conflict reasons that are accepted
    #: exceptions the run reports (``D1`` the planner's too-small room, ``D2`` two rows the planner fixed at the same
    #: time, ``outside_pool``) - the run's verdict (``stats.truth``) counts them as exceptions, not as rule breaks
    planner_lock: bool = False
    exception_reasons: list[str] = field(default_factory=list)

    @property
    def instructor(self) -> str | None:
        return " / ".join(self.instructors) if self.instructors else None

    def as_dict(self) -> dict[str, Any]:
        return {
            "display_label": self.display_label,
            "room_codes": self.room_codes,
            "course_code": self.course_code,
            "course_name": self.course_name,
            "section_label": self.section_label,
            "program_name": self.program_name,
            "class_year": self.class_year,
            "size": self.size,
            "enrolment": self.enrolment,
            "instructors": self.instructors,
            "instructor": self.instructor,
            "capacity": self.capacity,
            "week_set": self.week_set,
            "is_conflict": self.is_conflict,
            "conflict_reasons": self.conflict_reasons,
            "planner_lock": self.planner_lock,
            "exception_reasons": self.exception_reasons,
        }


_CELL_SKIP = {"display_label", "room_codes", "week_set"}


def assignment_weeks(a: Assignment) -> set[int]:
    if a.weeks:
        return {int(w) for w in a.weeks}
    return {a.week} if a.week else set()


def _weeks_overlap(a: set[int], b: set[int]) -> bool:
    return not a or not b or bool(a & b)


def _overlap(a_start: int, a_end: int, b_start: int, b_end: int) -> bool:
    return a_start <= b_end and b_start <= a_end


async def enrich_assignments(
    session: AsyncSession,
    run: ScheduleRun,
    rows: list[Assignment],
    *,
    all_rows: list[Assignment] | None = None,
    rooms_by_id: dict[int, Room] | None = None,
    blocks: list[Block] | None = None,
    meetings: Iterable[MeetingRequest] = (),
) -> dict[int, Enrichment]:
    """Return ``assignment.id -> Enrichment`` for ``rows``.

    Conflicts are computed against *every* non-archived assignment of the run (``all_rows``; loaded
    when not given) and the term's blocks:

    * course runs: two assignments hold a room on the same day with overlapping periods and weeks,
      or the group does not fit the room(s) (lecture capacity);
    * exam runs: exams may share a room (the solver's ``share_room``), so a clash is reported only when
      the seats of the distinct cohorts in a room exceed its exam capacity; members of one merged
      cohort (same ``merge_key``) are one group;
    * any run: an assignment sits on a block (HAZIRLIK, UZEM, ...).

    ``meetings``: requests the caller has loaded with their section, course, program and instructors; only the others
    are read here.
    """
    exam = run.kind == "EXAM"
    if rooms_by_id is None:
        rooms_by_id = {r.id: r for r in (await session.execute(select(Room))).scalars()}
    if all_rows is None:
        all_rows = list(
            (
                await session.execute(
                    select(Assignment).where(Assignment.run_id == run.id, Assignment.archived.is_(False))
                )
            ).scalars()
        )
    if blocks is None:
        blocks = list(
            (
                await session.execute(select(Block).where(Block.term_id == run.term_id, Block.archived.is_(False)))
            ).scalars()
        )
    by_id = {a.id: a for a in all_rows}
    for a in rows:
        by_id[a.id] = a  # ``rows`` win: lets callers preview an unsaved move against the saved run
    every = list(by_id.values())
    labels = await assignment_labels(session, rows)

    mr_ids = {a.meeting_request_id for a in every if a.meeting_request_id}
    ex_ids = {a.exam_request_id for a in every if a.exam_request_id}
    by_request = {m.id: m for m in meetings if m.id in mr_ids}
    if missing := mr_ids - by_request.keys():
        q = (
            select(MeetingRequest)
            .where(MeetingRequest.id.in_(missing))
            .options(
                selectinload(MeetingRequest.section).selectinload(Section.course),
                selectinload(MeetingRequest.section).selectinload(Section.program),
                selectinload(MeetingRequest.section)
                .selectinload(Section.instructors)
                .selectinload(SectionInstructor.instructor),
            )
        )
        by_request |= {m.id: m for m in (await session.execute(q)).scalars()}
    exams: dict[int, ExamRequest] = {}
    if ex_ids:
        qe = select(ExamRequest).where(ExamRequest.id.in_(ex_ids)).options(selectinload(ExamRequest.program))
        exams = {e.id: e for e in (await session.execute(qe)).scalars()}
    # merged exam cohorts (same merge_key) sit together: size = every programme of the exam this run places (an
    # imported board may show one of them only)
    cohort_size: dict[str, int] = defaultdict(int)
    for ex in exams.values():
        if ex.merge_key and not ex.archived:
            cohort_size[ex.merge_key] += int(ex.enrolment or 0)

    def cohort_of(a: Assignment) -> str:
        ex = exams.get(a.exam_request_id or 0)
        if ex is None:
            return f"A:{a.id}"
        return f"MK:{ex.merge_key}" if ex.merge_key else f"E:{ex.id}"

    def size_of(a: Assignment) -> int:
        if a.meeting_request_id and a.meeting_request_id in by_request:
            mr = by_request[a.meeting_request_id]
            return int(mr.section.enrolment or mr.requested_capacity or 0)
        if a.exam_request_id and a.exam_request_id in exams:
            ex = exams[a.exam_request_id]
            if ex.merge_key and cohort_size.get(ex.merge_key):
                return cohort_size[ex.merge_key]
            return int(ex.enrolment or 0)
        return 0

    def room_cap(rid: int) -> int:
        r = rooms_by_id.get(rid)
        if r is None:
            return 0
        return int((r.exam_capacity or r.capacity or 0) if exam else (r.capacity or 0))

    def room_code(rid: int) -> str:
        r = rooms_by_id.get(rid)
        return r.display_name if r is not None else str(rid)

    #: the rows of every exam cohort per date: an imported board has one row per room, period and programme (#329)
    of_cohort: dict[tuple[str, Any, int], list[Assignment]] = defaultdict(list)
    for a in every if exam else []:
        if a.exam_request_id in exams:
            of_cohort[(cohort_of(a), a.date, a.day)].append(a)

    def rooms_of(a: Assignment) -> list[int]:
        """The rooms the students of ``a`` sit in: its own, and for an exam those of its other rows at this time."""
        rids = [int(r) for r in a.room_ids or []]
        for o in of_cohort.get((cohort_of(a), a.date, a.day), []) if exam else []:
            if rids and _overlap(a.start_period, a.end_period, o.start_period, o.end_period):
                rids += [int(r) for r in o.room_ids or [] if int(r) not in rids]
        return rids

    def seat_share(a: Assignment, rid: int) -> float:
        """Seats ``a`` uses in room ``rid`` when it is split across several rooms (pro rata capacity)."""
        rids = rooms_of(a)
        total = sum(room_cap(r) for r in rids)
        if len(rids) <= 1 or total <= 0:
            return float(size_of(a))
        return size_of(a) * room_cap(rid) / total

    by_room_day: dict[tuple[int, int], list[Assignment]] = defaultdict(list)
    for a in every:
        for r in a.room_ids or []:
            by_room_day[(int(r), a.day)].append(a)
    blocks_by_room_day: dict[tuple[int, int], list[Block]] = defaultdict(list)
    for b in blocks:
        bday = b.day or (b.date.isoweekday() if b.date else None)
        if bday is not None:
            blocks_by_room_day[(b.room_id, bday)].append(b)

    # joint lectures: the solver seats several requests as one class (``stats.event_members``); their rows share a
    # room on purpose and their students add up (the planner-level check's definition, round-1 R1-M-04)
    head_of: dict[int, int] = {}
    for h, ms in ((run.stats or {}).get("event_members") or {}).items():
        for m in ms or []:
            head_of[int(m)] = int(h)

    def head(a: Assignment) -> tuple[str, int]:
        if a.meeting_request_id:
            return ("m", head_of.get(int(a.meeting_request_id), int(a.meeting_request_id)))
        return ("a", int(a.id))

    def planner_lock(a: Assignment) -> bool:
        if a.exam_request_id:
            return exam_seats.planner_room(exams.get(a.exam_request_id), rooms_of(a))
        mr = by_request.get(a.meeting_request_id or 0)
        if mr is None or mr.status != "LOCKED" or not mr.definitive_room_ids:
            return False
        return {int(r) for r in a.room_ids or []} == {int(r) for r in mr.definitive_room_ids}

    def clashes(a: Assignment, other: Assignment) -> bool:
        if other.id == a.id or not _overlap(a.start_period, a.end_period, other.start_period, other.end_period):
            return False
        if not exam and a.meeting_request_id and other.meeting_request_id and head(a) == head(other):
            return False  # two requests of one joint lecture
        if a.date and other.date and a.date != other.date:
            return False
        return _weeks_overlap(assignment_weeks(a), assignment_weeks(other))

    def clashes_time(a: Assignment, other: Assignment) -> bool:
        if not _overlap(a.start_period, a.end_period, other.start_period, other.end_period):
            return False
        if a.date and other.date and a.date != other.date:
            return False
        return _weeks_overlap(assignment_weeks(a), assignment_weeks(other))

    out: dict[int, Enrichment] = {}
    for a in rows:
        e = Enrichment(display_label=labels[a.id])
        room_ids = [int(r) for r in a.room_ids or []]
        e.room_codes = [room_code(r) for r in room_ids]
        e.week_set = sorted(assignment_weeks(a))
        e.size = size_of(a)
        if a.meeting_request_id and a.meeting_request_id in by_request:
            mr = by_request[a.meeting_request_id]
            sec = mr.section
            e.course_code = sec.course.display_code
            e.course_name = sec.course.name
            e.section_label = sec.label
            e.program_name = sec.program.name if sec.program else None
            e.class_year = sec.class_year
            e.enrolment = sec.enrolment
            e.instructors = [si.instructor.full_name for si in sec.instructors]
        elif a.exam_request_id and a.exam_request_id in exams:
            ex = exams[a.exam_request_id]
            e.course_code = ex.course_code
            e.course_name = ex.course_name
            e.program_name = ex.program.name if ex.program else None
            e.class_year = ex.class_year
            e.enrolment = ex.enrolment
            e.instructors = [ex.instructor_text] if ex.instructor_text else []
        elif a.course_codes:
            e.course_code = str(a.course_codes[0])
        held = rooms_of(a)
        caps = [room_cap(r) for r in held if r in rooms_by_id]
        e.capacity = sum(caps) if caps else None
        e.planner_lock = planner_lock(a)
        reasons: list[str] = []
        exceptions: list[str] = []
        need = e.size
        if not exam and a.meeting_request_id:
            # the students of every request of the same joint lecture sitting in these rooms at this time
            mates = {
                o.meeting_request_id: o
                for r in room_ids
                for o in by_room_day[(r, a.day)]
                if o.meeting_request_id and head(o) == head(a) and clashes_time(a, o)
            }
            need = sum(size_of(o) for o in mates.values()) or e.size
        known = bool(caps) and all(c > 0 for c in caps) and len(caps) == len(held)
        if known and e.capacity is not None and need and need > e.capacity:
            # a room without a known capacity (outside the pool, 0 seats) is never "over capacity"
            reasons.append(f"capacity: {need} > {e.capacity}")
            if e.planner_lock:
                exceptions.append(reasons[-1])
        for r in room_ids:
            others = [o for o in by_room_day[(r, a.day)] if clashes(a, o)]
            if exam:
                mine = cohort_of(a)
                seats: dict[str, float] = {mine: seat_share(a, r)}
                for o in others:
                    seats.setdefault(cohort_of(o), seat_share(o, r))
                load = round(sum(seats.values()))
                if len(seats) > 1 and load > room_cap(r):
                    reasons.append(f"seats: {room_code(r)} {load} > {room_cap(r)}")
            elif others:
                reasons.append(f"room overlap: {room_code(r)} with #{others[0].id}")
                if room_cap(r) <= 0 or not (rooms_by_id.get(r) and rooms_by_id[r].is_bookable):
                    exceptions.append(reasons[-1])  # outside the pool: kept as the planner set it
                elif e.planner_lock and all(planner_lock(o) for o in others):
                    exceptions.append(reasons[-1])  # both fixed by the planner (D2, reported by the run)
            for b in blocks_by_room_day[(r, a.day)]:
                if not _overlap(a.start_period, a.end_period, b.start_period, b.end_period):
                    continue
                if a.date and b.date and a.date != b.date:
                    continue
                if not _weeks_overlap(assignment_weeks(a), {int(w) for w in (b.weeks or [])}):
                    continue
                reasons.append(f"block: {room_code(r)} {b.label}")
                break
        e.conflict_reasons = reasons
        e.exception_reasons = exceptions
        e.is_conflict = bool(reasons)
        out[a.id] = e
    return out


@dataclass
class GridSource:
    """What the weeks of a run's grid share: read once for an export of every week."""

    term: Term
    rows: list[Assignment]
    rooms: list[Room]
    blocks: list[Block]
    weeks: list[Week]
    #: of every row; ``None`` = :func:`build_grid` makes those of its week
    enrich: dict[int, Enrichment] | None = None


async def grid_source(session: AsyncSession, run: ScheduleRun, *, every_week: bool = False) -> GridSource:
    term = await session.get(Term, run.term_id)
    assert term is not None
    q = select(Assignment).where(Assignment.run_id == run.id, Assignment.archived.is_(False))
    rows = list((await session.execute(q)).scalars())
    rooms = list((await session.execute(select(Room).order_by(Room.code))).scalars())
    blocks = list(
        (await session.execute(select(Block).where(Block.term_id == term.id, Block.archived.is_(False)))).scalars()
    )
    weeks = list((await session.execute(select(Week).where(Week.term_id == term.id).order_by(Week.index))).scalars())
    src = GridSource(term, rows, rooms, blocks, weeks)
    if every_week:
        by_id = {r.id: r for r in rooms}
        src.enrich = await enrich_assignments(session, run, rows, all_rows=rows, rooms_by_id=by_id, blocks=blocks)
    return src


async def build_grid(
    session: AsyncSession,
    run: ScheduleRun,
    week: int | None,
    include_blocks: bool = True,
    *,
    source: GridSource | None = None,
) -> dict[str, Any]:
    src = source or await grid_source(session, run)
    term, all_rows, term_blocks = src.term, src.rows, src.blocks
    week = week or 1
    assignments = [
        a for a in all_rows if a.week == week or a.week is None and (not a.weeks or week in [int(w) for w in a.weeks])
    ]
    enrich = src.enrich
    if enrich is None:
        enrich = await enrich_assignments(
            session, run, assignments, all_rows=all_rows, rooms_by_id={r.id: r for r in src.rooms}, blocks=term_blocks
        )
    used_room_ids = {int(r) for a in assignments for r in (a.room_ids or [])}
    blocks: list[Block] = []
    if include_blocks:
        blocks = [b for b in term_blocks if not b.weeks or week in [int(w) for w in b.weeks]]
        used_room_ids |= {b.room_id for b in blocks}
    rooms = [r for r in src.rooms if r.is_bookable or r.id in used_room_ids]
    placed_in: dict[tuple[int, int], list[Assignment]] = defaultdict(list)
    for a in assignments:
        for x in {int(x) for x in a.room_ids or []}:
            placed_in[(a.day, x)].append(a)
    blocked_in: dict[tuple[int | None, int], list[Block]] = defaultdict(list)
    for b in blocks:
        blocked_in[(b.day or (b.date.isoweekday() if b.date else None), b.room_id)].append(b)
    days: list[dict[str, Any]] = []
    for day in range(1, 8):
        day_rooms = []
        for r in rooms:
            cells: list[dict[str, Any] | None] = [None] * len(PERIODS)
            for a in placed_in[(day, r.id)]:
                en = enrich[a.id]
                for p in range(a.start_period, a.end_period + 1):
                    cells[p - 1] = {
                        "kind": "assignment",
                        "id": a.id,
                        "label": en.display_label,
                        "start_period": a.start_period,
                        "end_period": a.end_period,
                        "head": p == a.start_period,
                        "locked": a.is_locked,
                        "origin": a.origin,
                        "tags": a.tags or [],
                        "notes": a.notes,
                        "meeting_request_id": a.meeting_request_id,
                        "exam_request_id": a.exam_request_id,
                        "room_ids": [int(x) for x in a.room_ids or []],
                        "week": a.week,
                        "weeks": en.week_set,
                        "date": a.date.isoformat() if a.date else None,
                        **{k: v for k, v in en.as_dict().items() if k not in _CELL_SKIP},
                        "room_codes": en.room_codes,
                    }
            for b in blocked_in[(day, r.id)]:
                for p in range(b.start_period, b.end_period + 1):
                    if cells[p - 1] is None:
                        cells[p - 1] = {
                            "kind": "block",
                            "id": b.id,
                            "label": b.label,
                            "start_period": b.start_period,
                            "end_period": b.end_period,
                            "head": p == b.start_period,
                            "tags": b.tags or [],
                            "notes": b.notes,
                            "source": b.source,
                            "weeks": [int(w) for w in (b.weeks or [])],
                        }
            day_rooms.append(
                {
                    "room_id": r.id,
                    "code": r.code,
                    "display_name": r.display_name,
                    "capacity": r.capacity,
                    "exam_capacity": r.exam_capacity,
                    "tags": r.tags or [],
                    "building_id": r.building_id,
                    "floor": r.floor,
                    "is_bookable": r.is_bookable,
                    "cells": cells,
                }
            )
        d = date_for(term, week, day)
        days.append({"day": day, "label": day_label(day), "date": d.isoformat() if d else None, "rooms": day_rooms})
    week_start = date_for(term, week, 1)
    return {
        "run_id": run.id,
        "term_id": term.id,
        "week": week,
        "week_start": week_start.isoformat() if week_start else None,
        "weeks": [
            {
                "id": w.id,
                "term_id": w.term_id,
                "index": w.index,
                "start_date": w.start_date.isoformat() if w.start_date else None,
                "kind": w.kind,
                "label": w.label,
            }
            for w in src.weeks
        ],
        "periods": [{"index": p.index, "start": f"{p.start:%H:%M}", "end": f"{p.end:%H:%M}"} for p in PERIODS],
        "days": days,
        "assignments": len(assignments),
        "blocks": len(blocks),
        "conflicts": sum(1 for a in assignments if enrich[a.id].is_conflict),
    }
