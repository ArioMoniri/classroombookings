"""An imported weekly board as a run: one row per request, and a named reason for every class it does not hold.

A solved run stores one row per request, so a joint lecture (``BME 102 §1`` listed once per programme) has a row for
each programme in the same room, and an unplaced class has a diagnosis. The board importer writes one row per cell and
a row points at one request: the first programme got the cell, the others looked unplaced and their students were not
counted, and nothing in the run said why a class of the planning list was missing (FL-R13-ADM-002).

:func:`sync_board` runs after every linking pass (``assignment_links.relink_assignments``) and gives the board run the
same shape:

* **partner rows**: for a cell linked to one request of a joint lecture, a row for every other request of that lecture
  that meets in the cell's room, week and period (``source_key`` ``GRID+:<cell id>:<request id>``). Which requests are
  one lecture is the solver's own rule (``solver_bridge.joint_requests``);
* ``stats.event_members``: the joint lectures, as the solver stores them (one class in the grid, seats added up);
* **diagnosis**: every request the board does not place in all of its weeks is named with its reason
  (:data:`REASONS`), so ``planner_check`` never finds a class that is neither placed nor explained;
* ``stats.planner_check`` of the result.

:mod:`app.services.board_exams` does the same for an exam board, with its own matching rule and reasons."""

from __future__ import annotations

import logging
from collections import defaultdict
from collections.abc import Callable, Iterable
from dataclasses import replace
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.importers import normalize as n
from app.models import Assignment, ExamRequest, MeetingRequest, ScheduleRun, Section

log = logging.getLogger("smartsched.board_requests")

#: ``source_key`` prefix of a partner row; the cells of the workbook itself have ``GRID:``
PARTNER = "GRID+:"
#: ``stats`` key: the version of this module's work a board has had (see :func:`complete_boards`)
STATS_KEY = "board_requests"
VERSION = 1
#: diagnosis code -> (tr, en): why the board does not place a class; read for one class and for a list of them
REASONS: dict[str, tuple[str, str]] = {
    "board_no_cell": (
        "Ders kodu içe aktarılan panoda hiç geçmiyor. Panoyu ya da planlama listesini düzeltip yeniden içe aktarın.",
        "The course code is nowhere on the imported board. Correct the board or the planning list and import again.",
    ),
    "board_other_time": (
        "Ders içe aktarılan panoda var, ama planlama listesindeki gün ve saatte değil. Doğru olanı seçip diğerini "
        "düzeltin.",
        "The course is on the imported board, but not at the day and time of the planning list. Decide which one is "
        "right and correct the other.",
    ),
    "board_group_unclear": (
        "Bu saatte panoda aynı kodla başka gruplar var ve pano hangi hücrenin bu gruba ait olduğunu yazmıyor. "
        "Hücreyi elle bu satıra bağlayın.",
        "Other groups with the same code are on the board at this time and the board does not say which cell belongs "
        "to this group. Link the cell to this row by hand.",
    ),
    "board_weeks_missing": (
        "Ders içe aktarılan panoda bazı haftalarında yok: o haftaların sayfası yok ya da hücresi boş.",
        "The class is missing from some of its weeks on the imported board: those weeks have no sheet or no cell.",
    ),
}


def is_partner(a: Assignment) -> bool:
    """A row :func:`sync_board` made for another request of a joint lecture; not a cell of the workbook."""
    return str(a.source_key or "").startswith(PARTNER)


def is_cell(a: Assignment) -> bool:
    return str(a.source_key or "").startswith("GRID:")


def cell_id(a: Assignment) -> int:
    """The id of the workbook cell behind a row (a partner row names it in its key)."""
    return int(str(a.source_key).split(":")[1]) if is_partner(a) else int(a.id)


def unique_cells(rows: Iterable[Assignment]) -> list[Assignment]:
    """``rows`` with each cell of an imported board once. Its partner rows repeat the cell for the other programmes of a
    joint lecture or exam: one class in the room, and one line in a list of what the rooms hold. A row without the
    board's text (a solver row) is never dropped."""
    seen: set[tuple[Any, ...]] = set()
    out: list[Assignment] = []
    for a in rows:
        codes = tuple(str(c) for c in a.course_codes or [])
        if a.label:
            where = (a.day, a.date, a.start_period, a.end_period, tuple(int(r) for r in a.room_ids or []))
            key = (a.run_id, a.label, codes, tuple(sorted(_weeks(a))), *where)
            if key in seen:
                continue
            seen.add(key)
        out.append(a)
    return out


def _ints(values: Iterable[Any] | None) -> set[int]:
    return {int(v) for v in values or []}


def _weeks(a: Assignment) -> set[int]:
    return _ints(a.weeks) or ({int(a.week)} if a.week is not None else set())


def _meets_in(mr: MeetingRequest, a: Assignment) -> bool:
    """``mr`` covers the cell ``a``: its day, period and week, and the cell's room is not against its own rooms."""
    if mr.day != a.day or mr.start_period is None or mr.end_period is None:
        return False
    if not int(mr.start_period) <= int(a.start_period) <= int(mr.end_period):
        return False
    own, weeks = _ints(mr.definitive_room_ids), _ints(mr.weeks)
    if own and not own & _ints(a.room_ids):
        return False
    return not weeks or not _weeks(a) or bool(weeks & _weeks(a))


async def _requests(session: AsyncSession, term_id: int) -> dict[int, MeetingRequest]:
    q = (
        select(MeetingRequest)
        .join(Section, Section.id == MeetingRequest.section_id)
        .where(Section.term_id == term_id, Section.archived.is_(False), MeetingRequest.archived.is_(False))
        .options(
            selectinload(MeetingRequest.section).selectinload(Section.course),
            selectinload(MeetingRequest.section).selectinload(Section.instructors),
        )
        .order_by(MeetingRequest.id)
        .execution_options(populate_existing=False)
    )
    return {int(m.id): m for m in (await session.execute(q)).scalars()}


async def run_rows(session: AsyncSession, run: ScheduleRun) -> list[Assignment]:
    q = select(Assignment).where(Assignment.run_id == run.id).order_by(Assignment.id)
    return list((await session.execute(q)).scalars())


def _missing_partners(
    rows: list[Assignment], requests: dict[int, MeetingRequest], groups: list[list[int]]
) -> list[tuple[Assignment, int]]:
    """(row, request) for every request of a joint lecture that has no row where another one of them has: the same
    room, day, week and period."""
    mates = {rid: g for g in groups for rid in g}
    slots: dict[tuple[int, int, int], set[int]] = defaultdict(set)
    for a in rows:
        if a.meeting_request_id is not None:
            for w in _weeks(a):
                for p in range(int(a.start_period), int(a.end_period) + 1):
                    slots[(w, a.day, p)].add(int(a.meeting_request_id))
    out: list[tuple[Assignment, int]] = []
    for a in rows:
        for rid in mates.get(int(a.meeting_request_id or 0), ()):
            if rid == a.meeting_request_id or not _meets_in(requests[rid], a):
                continue
            if any(rid not in slots[(w, a.day, int(a.start_period))] for w in _weeks(a)):
                out.append((a, rid))
    return out


async def half_shown_joint_lectures(session: AsyncSession, run: ScheduleRun) -> list[dict[str, Any]]:
    """The joint lectures of the term that ``run`` shows for some of their programmes only (their seats are counted
    too low). Empty for every healthy run, solved or imported."""
    from app.services.solver_bridge import joint_requests

    requests = await _requests(session, run.term_id)
    rows = [a for a in await run_rows(session, run) if not a.archived]
    groups = joint_requests(requests.values())
    missing: dict[int, set[int]] = defaultdict(set)
    head = {rid: g[0] for g in groups for rid in g}
    for _a, rid in _missing_partners(rows, requests, groups):
        missing[head[rid]].add(rid)
    by_head = {g[0]: g for g in groups}
    return [
        {
            "label": requests[h].section.course.display_code,
            "request_ids": by_head[h],
            "missing": sorted(rids),
            "seats_missing": sum(int(requests[r].section.enrolment or 0) for r in rids),
        }
        for h, rids in sorted(missing.items())
    ]


#: the columns a partner row takes from its cell
_COPIED = ("run_id", "week", "weeks", "day", "date", "start_period", "end_period", "room_ids", "label", "course_codes",
           "tags", "notes", "is_locked")  # fmt: skip


async def write_partners(
    session: AsyncSession, rows: list[Assignment], wanted: dict[str, tuple[Assignment, int]], column: str
) -> int:
    """Make the partner rows of a board exactly ``wanted`` (``source_key`` -> cell, request id in ``column``) and return
    how many were added. ``rows``: every row of the run, archived ones too. Flushes."""
    partners = {str(a.source_key): a for a in rows if is_partner(a)}
    live_cells = {int(a.id) for a in rows if is_cell(a) and not a.archived and a.origin == "IMPORT"}
    added = 0
    for key, (cell, rid) in wanted.items():
        row = partners.get(key)
        if row is None:
            row = Assignment(source_key=key, origin="IMPORT")
            session.add(row)
            added += 1
        elif not row.archived and row.origin != "IMPORT":
            continue  # moved by hand since: a new import of the list leaves it where it was put
        values = {c: getattr(cell, c) for c in _COPIED} | {column: rid, "origin": "IMPORT", "archived": False}
        for k, v in values.items():
            if getattr(row, k) != v:
                setattr(row, k, v)
    for key, row in partners.items():
        # the cell now belongs to somebody else (a list row left, a link by hand); a moved cell keeps its partners
        if key not in wanted and not row.archived and row.origin == "IMPORT" and cell_id(row) in live_cells:
            row.archived = True
    await session.flush()
    return added


async def _sync_partners(
    session: AsyncSession, run: ScheduleRun, requests: dict[int, MeetingRequest], groups: list[list[int]]
) -> int:
    rows = await run_rows(session, run)
    cells = [a for a in rows if is_cell(a) and not a.archived and a.origin == "IMPORT"]
    wanted = {f"{PARTNER}{a.id}:{rid}": (a, rid) for a, rid in _missing_partners(cells, requests, groups)}
    return await write_partners(session, rows, wanted, "meeting_request_id")


def _reason(mr: MeetingRequest, placed: bool, cells: dict[str, list[Assignment]]) -> str:
    if placed:
        return "board_weeks_missing"
    mine = cells.get(n.course_key(mr.section.course.code), [])
    if not mine:
        return "board_no_cell"
    lo, hi = int(mr.start_period or 0), int(mr.end_period or 0)
    same = [a for a in mine if a.day == mr.day and lo <= int(a.start_period) <= hi]
    return "board_group_unclear" if same else "board_other_time"


async def explain(
    session: AsyncSession,
    run: ScheduleRun,
    *,
    members: list[list[int]],
    reasons: dict[str, tuple[str, str]],
    reason_of: Callable[[int, bool], str],
    done: dict[str, int],
    also: dict[str, list[int]] | None = None,
) -> None:
    """Store what the board run ``run`` holds: the joint requests (``members``), one diagnosis per reason with the
    requests it does not place in all of their weeks (``reason_of(request id, placed in some)``; ``also``: requests the
    check leaves out, by reason), the planner's check of the result, and the mark ``done``. Flushes."""
    from app.services import planner_check

    run.stats = {**(run.stats or {}), "event_members": {str(g[0]): list(g) for g in members}, **done}
    run.diagnosis = [d for d in run.diagnosis or [] if not (isinstance(d, dict) and d.get("code") in reasons)]
    data = await planner_check.load(session, run)
    placed = {r.req for r in data.rows}
    by_reason: dict[str, list[int]] = defaultdict(list, {k: list(v) for k, v in (also or {}).items()})
    for f in planner_check.check(data).findings:
        if f.rule == "unplaced":
            for rid in f.request_ids:
                by_reason[reason_of(rid, rid in placed)].append(rid)
    labels = {rid: r.label for rid, r in data.reqs.items()}
    if also:
        ids = [i for v in also.values() for i in v if i not in labels]
        q = select(ExamRequest.id, ExamRequest.course_code).where(ExamRequest.id.in_(ids))
        labels |= {int(i): str(c) for i, c in (await session.execute(q)).all()}
    found = [
        {
            "code": code,
            "severity": "error",
            "event_ids": sorted(by_reason[code]),
            "event_labels": [labels[r] for r in sorted(by_reason[code])],
            "constraint_kinds": [],
            "message": text[1],
            "text": {"tr": text[0], "en": text[1]},
            "suggestions": [],
            "params": {"count": len(by_reason[code])},
        }
        for code, text in reasons.items()
        if by_reason.get(code)
    ]
    run.diagnosis = [*run.diagnosis, *found]
    check = planner_check.check(replace(data, diagnoses=[d for d in run.diagnosis if isinstance(d, dict)]))
    run.stats = {**run.stats, "planner_check": check.summary()}
    await session.flush()


async def sync_board(session: AsyncSession, run: ScheduleRun) -> int:
    """Complete the board run ``run`` (see the module docstring) and return the number of rows added. Repeating it
    changes nothing. Flushes, never commits."""
    from app.services.solver_bridge import joint_requests

    requests = await _requests(session, run.term_id)
    groups = joint_requests(requests.values())
    added = await _sync_partners(session, run, requests, groups)
    cells: dict[str, list[Assignment]] = defaultdict(list)
    for a in await run_rows(session, run):
        if is_cell(a) and not a.archived:
            for c in a.course_codes or []:
                cells[n.course_key(str(c))].append(a)
    await explain(
        session,
        run,
        members=groups,
        reasons=REASONS,
        reason_of=lambda rid, placed: _reason(requests[rid], placed, cells),
        done={STATS_KEY: VERSION},
    )
    return added


async def _complete(session: AsyncSession, run_id: int) -> int | None:
    """Bring one board to the current version; ``None``: another process did it or is at it. The run's row is locked and
    a locked one is passed over, so the processes of one start share the boards and none waits for another."""
    from app.services import board_exams
    from app.services.assignment_links import relink_assignments

    q = select(ScheduleRun).where(ScheduleRun.id == run_id).with_for_update(key_share=True, skip_locked=True)
    run = (await session.execute(q.execution_options(populate_existing=True))).scalar_one_or_none()
    if run is None or not _outdated(run):
        return None
    if run.kind == "EXAM":
        return (await board_exams.sync_board(session, run)).partners
    added = (await relink_assignments(session, run.term_id, run_ids=[run.id])).partners
    if _outdated(run):  # a board without a cell
        await sync_board(session, run)
    return added


def _outdated(run: ScheduleRun) -> bool:
    from app.services import board_exams
    from app.services.board_publish import is_grid_import

    key, version = (board_exams.STATS_KEY, board_exams.VERSION) if run.kind == "EXAM" else (STATS_KEY, VERSION)
    return is_grid_import(run) and (run.stats or {}).get(key) != version


async def complete_boards(session: AsyncSession) -> int:
    """Start-up: boards imported before :data:`VERSION` (exam boards: ``board_exams.VERSION``) get their partner
    rows and reasons (returns the rows added). One commit per board. Does nothing on the next start."""
    runs = (await session.execute(select(ScheduleRun).order_by(ScheduleRun.id))).scalars().all()
    todo = [int(r.id) for r in runs if _outdated(r)]
    await session.commit()
    added = 0
    for run_id in todo:
        try:
            added += await _complete(session, run_id) or 0
            await session.commit()
        except (IntegrityError, OperationalError) as exc:
            # another process of the same start is writing the board (SQLite has one writer), or the next start does it
            await session.rollback()
            log.warning("board %d was not completed at start-up: %s", run_id, type(exc).__name__)
    if added:
        log.info("added %d rows for the other requests in the cells of imported boards", added)
    return added


__all__ = [
    "REASONS",
    "cell_id",
    "complete_boards",
    "explain",
    "half_shown_joint_lectures",
    "is_cell",
    "is_partner",
    "run_rows",
    "sync_board",
    "unique_cells",
    "write_partners",
]
