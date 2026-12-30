"""FLT R1 (#26): link imported board cells (``Assignment`` rows of a grid import) to the planning list's
``MeetingRequest`` rows, whichever file arrived first.

The weekly grid importer creates one assignment per board cell with the course codes it read; the planning list
importer creates the meeting requests (section, day, periods, teachers). When the board is imported first (the
stack's seed order) the grid's own link step finds no requests, and every downstream reader that goes
``assignment → meeting_request → section → section_instructors`` ("Derslerim", the class feeds, the studio) sees
nothing for the teacher. :func:`relink_assignments` is idempotent and runs at the end of both importers.

Matching uses the importers' normalisation (:func:`app.importers.normalize.course_key`: no spaces, Turkish
letters folded, leading zeros dropped) on (course key, day); a cell links to a request whose period span covers
the cell's start period (board cells are single periods, requests span 1–4 periods). When several requests of the
same course cover the same slot (two sections on the same day) the one that names the cell's room is preferred,
then the one whose weeks include the cell's week, then the lowest id, so a re-run gives the same answer. The other
programmes of a joint lecture get rows of their own right after (:mod:`app.services.board_requests`).

The cells of an exam board are matched by date instead, by :mod:`app.services.board_exams`.

The readers that judge a placement per request (``planner_check``, ``moderation``, ``invigilation``) get the linked
cells through :func:`merge_board_cells`: one transient row per request (class or exam), day and week set (rooms joined,
the period range spanned), the shape a solver row has. Before the link existed those readers skipped the board's rows.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable
from dataclasses import asdict, dataclass
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.importers import normalize as n
from app.models import Assignment, Course, MeetingRequest, ScheduleRun, Section
from app.services import board_requests
from app.services.board_publish import is_grid_import

#: assignment origins the service may touch (solver / AI / manual rows always carry their request)
IMPORT_ORIGINS = frozenset({"IMPORT"})


@dataclass(frozen=True)
class RelinkResult:
    """Counts of one pass over a term's imported course assignments."""

    considered: int = 0  # live imported assignments of the term's COURSE runs
    already: int = 0  # linked to a live request before the pass (kept)
    linked: int = 0  # newly linked in this pass (including rows re-pointed from an archived request)
    unmatched: int = 0  # no request of the same course covers the cell
    ambiguous: int = 0  # several candidates, one chosen by room / weeks / id
    partners: int = 0  # rows added for the other programmes of a joint lecture (``board_requests``)

    def as_dict(self) -> dict[str, int]:
        return asdict(self)


@dataclass(frozen=True)
class _Candidate:
    id: int
    start: int
    end: int
    weeks: frozenset[int]
    rooms: frozenset[int]


def _ints(values: Any) -> frozenset[int]:
    out: set[int] = set()
    for v in values or []:
        try:
            out.add(int(v))
        except (TypeError, ValueError):
            continue
    return frozenset(out)


def _week_set(a: Assignment) -> frozenset[int]:
    return _ints(a.weeks) or (frozenset({int(a.week)}) if a.week is not None else frozenset())


def merge_board_cells(rows: Iterable[Assignment]) -> list[Assignment]:
    """The rows of a run with its linked board cells folded into placements: every group of ``IMPORT`` rows that
    share a request, a day (or date) and a week set becomes one **transient** row (never added to a session) with
    the rooms of all cells in id order, the lowest start and highest end period, and the group's weeks; its id is
    the lowest cell id. Unlinked cells, and solver / manual / AI rows (one row per placement already), pass through
    in their place. Reading a merged row is the same as reading a solver row: a request locked to nine rooms whose
    nine one-room cells are on the board is *placed in those nine rooms*, not nine times in one."""
    groups: dict[tuple[str, int, int | None, Any, frozenset[int]], list[Assignment]] = {}
    out: list[Assignment] = []
    for a in rows:
        request = a.meeting_request_id if a.meeting_request_id is not None else a.exam_request_id
        if str(a.origin or "") not in IMPORT_ORIGINS or request is None or a.day is None:
            out.append(a)
            continue
        kind = "m" if a.meeting_request_id is not None else "e"
        key = (kind, int(request), int(a.day), a.date, _week_set(a))
        if key in groups:
            groups[key].append(a)
        else:
            groups[key] = [a]
            out.append(a)  # placeholder: replaced below, keeping the first cell's position
    merged: dict[int, Assignment] = {}
    for cells in groups.values():
        if len(cells) == 1:
            continue
        cells.sort(key=lambda c: int(c.id or 0))
        first = cells[0]
        rooms: list[int] = []
        for c in cells:
            for r in c.room_ids or []:
                if int(r) not in rooms:
                    rooms.append(int(r))
        merged[int(first.id or 0)] = Assignment(
            id=first.id,
            run_id=first.run_id,
            meeting_request_id=first.meeting_request_id,
            exam_request_id=first.exam_request_id,
            week=None,
            weeks=sorted(_week_set(first)),
            day=first.day,
            date=first.date,
            start_period=min(int(c.start_period) for c in cells),
            end_period=max(int(c.end_period) for c in cells),
            room_ids=rooms,
            label=first.label,
            course_codes=list(first.course_codes or []),
            tags=list(first.tags or []),
            is_locked=all(bool(c.is_locked) for c in cells),
            origin=first.origin,
            archived=False,
        )
    return [merged.get(int(a.id or 0), a) if a.origin in IMPORT_ORIGINS else a for a in out]


def choose(cands: list[_Candidate], *, start: int, week: int | None, rooms: frozenset[int]) -> _Candidate | None:
    """The request a cell at ``start`` (week ``week``, in ``rooms``) belongs to, or ``None``."""
    covering = [c for c in cands if c.start <= start <= c.end]
    if not covering:
        return None

    def rank(c: _Candidate) -> tuple[int, int, int, int]:
        return (
            0 if c.start == start else 1,
            0 if rooms and (c.rooms & rooms) else 1,
            0 if week is None or not c.weeks or week in c.weeks else 1,
            c.id,
        )

    return min(covering, key=rank)


async def relink_assignments(session: AsyncSession, term_id: int, *, run_ids: list[int] | None = None) -> RelinkResult:
    """Point the unlinked imported course assignments of ``term_id`` (or of ``run_ids`` only) at the live meeting
    requests of the same course / day / period. Rows already linked to a live request are left alone; rows
    linked to an archived request are resolved again. Flushes, never commits."""
    runs_q = select(ScheduleRun.id).where(ScheduleRun.term_id == term_id, ScheduleRun.kind == "COURSE")
    if run_ids is not None:
        runs_q = runs_q.where(ScheduleRun.id.in_(run_ids))
    ids = [int(r) for r in (await session.execute(runs_q)).scalars()]
    if not ids:
        return RelinkResult()
    assignments = list(
        (
            await session.execute(
                select(Assignment).where(
                    Assignment.run_id.in_(ids),
                    Assignment.archived.is_(False),
                    Assignment.origin.in_(sorted(IMPORT_ORIGINS)),
                )
            )
        ).scalars()
    )
    if not assignments:
        return RelinkResult()
    live_ids: set[int] = set()
    index: dict[tuple[str, int], list[_Candidate]] = defaultdict(list)
    rows = await session.execute(
        select(
            MeetingRequest.id,
            MeetingRequest.day,
            MeetingRequest.start_period,
            MeetingRequest.end_period,
            MeetingRequest.weeks,
            MeetingRequest.definitive_room_ids,
            MeetingRequest.requested_room_ids,
            Course.code,
        )
        .join(Section, Section.id == MeetingRequest.section_id)
        .join(Course, Course.id == Section.course_id)
        .where(Section.term_id == term_id, Section.archived.is_(False), MeetingRequest.archived.is_(False))
    )
    for mid, day, sp, ep, weeks, def_rooms, req_rooms, code in rows:
        live_ids.add(int(mid))
        if day is None or sp is None:
            continue
        index[(n.course_key(code), int(day))].append(
            _Candidate(
                id=int(mid),
                start=int(sp),
                end=int(ep if ep is not None else sp),
                weeks=_ints(weeks),
                rooms=_ints(def_rooms) | _ints(req_rooms),
            )
        )
    considered = already = linked = unmatched = ambiguous = partners = 0
    for a in assignments:
        if board_requests.is_partner(a):
            continue  # written from its cell below
        considered += 1
        if a.meeting_request_id is not None and int(a.meeting_request_id) in live_ids:
            already += 1
            continue
        chosen: _Candidate | None = None
        for code in a.course_codes or []:
            cands = index.get((n.course_key(str(code)), int(a.day)))
            if not cands:
                continue
            picked = choose(cands, start=int(a.start_period), week=a.week, rooms=_ints(a.room_ids))
            if picked is not None:
                if len([c for c in cands if c.start <= int(a.start_period) <= c.end]) > 1:
                    ambiguous += 1
                chosen = picked
                break
        if chosen is None:
            unmatched += 1
            continue
        a.meeting_request_id = chosen.id
        linked += 1
    if linked:
        await session.flush()
    for run in (await session.execute(select(ScheduleRun).where(ScheduleRun.id.in_(ids)))).scalars():
        if is_grid_import(run):
            partners += await board_requests.sync_board(session, run)
    return RelinkResult(considered, already, linked, unmatched, ambiguous, partners)
