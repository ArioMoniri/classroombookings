"""The cells of an imported exam board and the exams of the list (#329): which exam sits in which cell, and a named
reason for every exam the board does not hold.

The exam counterpart of :mod:`app.services.assignment_links` and :mod:`app.services.board_requests`, run by both
importers (exam grid, exam list) at their end and once at start-up for boards imported earlier. An exam has a date, not
a week pattern, and may fill several rooms, so the rule differs from the weekly classes:

* a cell belongs to the exams of its course(s) on its **date** whose periods cover it; those whose own rooms
  (definitive, else requested) name the cell's room come first. A member of the same joint exam without a room of its
  own sits with them, as the solver seats it;
* a cell in a room no exam names goes to the exam whose rooms the board shows nowhere (the exam changed rooms), and
  else to the one exam of that hour, which then has one room more than the list gives. A cell that holds several courses
  adds no such room: the board does not say whose it is;
* the first exam gets the cell (``exam_request_id``), every other one a partner row, exactly like the programmes of a
  joint lecture (``board_requests``). One exam in three rooms over two periods is six cells of **one** exam: the
  readers fold them with ``assignment_links.merge_board_cells``;
* ``stats.event_members``: the joint exams (one ``merge_key``: course, date and start), as the solver stores them, so
  their students add up;
* ``diagnosis``: every exam that needs a room and has no cell, under its reason (:data:`REASONS`).

The links of the untouched cells are derived data: a later list decides them anew. A cell moved by hand is kept."""

from __future__ import annotations

import logging
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import asdict, dataclass
from datetime import date

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.importers.normalize import course_key
from app.models import Assignment, ExamRequest, ScheduleRun
from app.services import board_requests as boards
from app.services.board_publish import is_grid_import

log = logging.getLogger("smartsched.board_exams")

#: ``stats`` key: the version of this module's work a board has had
STATS_KEY = "board_exams"
VERSION = 1
#: diagnosis code -> (tr, en): why the board does not place an exam; read for one exam and for a list of them
REASONS: dict[str, tuple[str, str]] = {
    "board_exam_no_cell": (
        "Sınavın ders kodu içe aktarılan sınav panosunda hiç geçmiyor. Panoyu ya da sınav listesini düzeltip yeniden "
        "içe aktarın.",
        "The exam's course code is nowhere on the imported exam board. Correct the board or the exam list and import "
        "again.",
    ),
    "board_exam_other_date": (
        "Sınav içe aktarılan panoda var, ama sınav listesindeki tarihte değil. Doğru tarihi seçip diğerini düzeltin.",
        "The exam is on the imported board, but not on the date of the exam list. Decide which date is right and "
        "correct the other.",
    ),
    "board_exam_other_time": (
        "Sınav listedeki tarihte panoda var, ama listedeki saatte değil. Doğru saati seçip diğerini düzeltin.",
        "The exam is on the board on the date of the exam list, but not at its time. Decide which time is right and "
        "correct the other.",
    ),
    "board_exam_group_unclear": (
        "Bu tarih ve saatte panoda aynı kodla başka sınavlar var ve pano hangi dersliğin bu sınava ait olduğunu "
        "yazmıyor. Sınavın dersliğini panoda ya da listede düzeltip yeniden içe aktarın.",
        "Other exams with the same code are on the board at this date and time and the board does not say which room "
        "belongs to this one. Correct the exam's room on the board or in the list and import again.",
    ),
    "board_exam_no_time": (
        "Sınav listesinde bu sınavın tarihi ya da saati yok, bu yüzden panodaki yeri bulunamıyor. Tarihi ve saati "
        "yazıp listeyi yeniden içe aktarın.",
        "The exam list has no date or no time for this exam, so its place on the board cannot be found. Write the "
        "date and the time and import the list again.",
    ),
}


@dataclass(frozen=True)
class ExamLinkResult:
    """Counts of one pass over a term's imported exam boards."""

    considered: int = 0  # cells of the exam boards
    linked: int = 0  # cells with an exam after the pass
    unmatched: int = 0  # cells no exam of the list covers
    partners: int = 0  # rows added for the other exams of a cell

    def as_dict(self) -> dict[str, int]:
        return asdict(self)


@dataclass(frozen=True)
class Exam:
    """An exam of the list as the match reads it."""

    id: int
    key: str
    date: date
    start: int
    end: int
    rooms: frozenset[int]
    group: str  # one joint exam (``merge_key``)
    needs_room: bool = True


def _exam(ex: ExamRequest) -> Exam | None:
    if ex.date is None or ex.start_period is None or ex.end_period is None:
        return None
    return Exam(
        id=int(ex.id),
        key=course_key(ex.course_code),
        date=ex.date,
        start=int(ex.start_period),
        end=int(ex.end_period),
        rooms=frozenset(int(r) for r in ex.definitive_room_ids or ex.requested_room_ids or []),
        group=str(ex.merge_key or f"single:{ex.id}"),
        needs_room=bool(ex.needs_room),
    )


def exam_span(a: Assignment, ex: ExamRequest) -> tuple[int, int]:
    """First and last period of the exam ``ex`` placed by ``a``. A board cell often shows only the hour an exam starts;
    the list says how long it lasts, and whoever watches or owns the exam is busy until then."""
    start, end = int(a.start_period), int(a.end_period)
    if a.origin == "IMPORT" and a.date == ex.date and ex.start_period is not None and ex.end_period is not None:
        return min(start, int(ex.start_period)), max(end, int(ex.end_period))
    return start, end


def _keys(a: Assignment) -> list[str]:
    return list(dict.fromkeys(course_key(str(c)) for c in a.course_codes or []))


def match(cells: Iterable[Assignment], exams: Iterable[Exam], placed: Iterable[int] = ()) -> dict[int, list[int]]:
    """Cell id -> the ids of the exams in it, the one that names the cell's room (then the lowest id) first; a cell of
    no exam is missing. ``placed``: exams that hold a row moved by hand, which look for no other cell."""
    index: dict[tuple[str, date | None], list[Exam]] = defaultdict(list)
    for e in sorted(exams, key=lambda e: e.id):
        index[(e.key, e.date)].append(e)
    cells = list(cells)

    def covering(a: Assignment, key: str) -> list[Exam]:
        found = [e for e in index.get((key, a.date), []) if e.start <= a.end_period and a.start_period <= e.end]
        return [e for e in found if e.needs_room] or found

    def rooms(a: Assignment) -> set[int]:
        return {int(r) for r in a.room_ids or []}

    #: exams with a cell in one of their own rooms: a cell elsewhere is not theirs without more to go by
    at_home = {int(i) for i in placed}
    for a in cells:
        for key in _keys(a):
            at_home |= {e.id for e in covering(a, key) if e.rooms & rooms(a)}

    out: dict[int, list[int]] = {}
    for a in cells:
        keys, here = _keys(a), []
        for key in keys:
            cov = covering(a, key)
            named = [e for e in cov if e.rooms & rooms(a)]
            if named:
                joint = {e.group for e in named}
                here += named + [e for e in cov if not e.rooms and e.group in joint]
                continue
            homeless = [e for e in cov if e.id not in at_home]
            if homeless:
                group = min(homeless, key=lambda e: (e.start != a.start_period, e.id)).group
                here += [e for e in homeless if e.group == group]
            elif len(keys) == 1 and len({e.group for e in cov}) == 1:
                here += cov
        if here:
            out[int(a.id)] = list(dict.fromkeys(e.id for e in here))
    return out


def _reason(e: Exam, on_board: dict[str, list[Assignment]]) -> str:
    mine = on_board.get(e.key, [])
    if not mine:
        return "board_exam_no_cell"
    same_day = [a for a in mine if a.date == e.date]
    if not same_day:
        return "board_exam_other_date"
    if any(e.start <= a.end_period and a.start_period <= e.end for a in same_day):
        return "board_exam_group_unclear"
    return "board_exam_other_time"


async def sync_board(session: AsyncSession, run: ScheduleRun) -> ExamLinkResult:
    """Link the cells of the exam board ``run`` to the term's exams and name the exams without one (see the module
    docstring). Repeating it changes nothing. Flushes, never commits."""
    q = select(ExamRequest).where(ExamRequest.term_id == run.term_id, ExamRequest.archived.is_(False))
    requests = list((await session.execute(q.order_by(ExamRequest.id))).scalars())
    exams = {e.id: e for ex in requests if (e := _exam(ex)) is not None}
    rows = await boards.run_rows(session, run)
    live = [a for a in rows if not a.archived]
    cells = [a for a in live if boards.is_cell(a) and a.origin == "IMPORT"]
    by_hand = [int(a.exam_request_id) for a in live if a.exam_request_id is not None and a.origin != "IMPORT"]
    in_cell = match(cells, exams.values(), by_hand)
    wanted: dict[str, tuple[Assignment, int]] = {}
    for a in cells:
        ids = in_cell.get(int(a.id), [])
        first = a.exam_request_id if a.exam_request_id in ids else next(iter(ids), None)
        if a.exam_request_id != first:
            a.exam_request_id = first
        wanted |= {f"{boards.PARTNER}{a.id}:{i}": (a, i) for i in ids if i != first}
    added = await boards.write_partners(session, rows, wanted, "exam_request_id")

    groups: dict[str, list[int]] = defaultdict(list)
    for e in exams.values():
        if e.needs_room:
            groups[e.group].append(e.id)
    on_board: dict[str, list[Assignment]] = defaultdict(list)
    for a in live:
        if boards.is_cell(a):
            for key in _keys(a):
                on_board[key].append(a)
    undated = [int(ex.id) for ex in requests if ex.needs_room and not ex.no_exam and int(ex.id) not in exams]
    await boards.explain(
        session,
        run,
        members=[ids for ids in groups.values() if len(ids) > 1],
        reasons=REASONS,
        reason_of=lambda rid, _placed: _reason(exams[rid], on_board),
        also={"board_exam_no_time": undated},
        done={STATS_KEY: VERSION},
    )
    linked = sum(1 for a in cells if a.exam_request_id is not None)
    return ExamLinkResult(len(cells), linked, len(cells) - linked, added)


async def relink_exams(session: AsyncSession, term_id: int, *, run_ids: list[int] | None = None) -> ExamLinkResult:
    """:func:`sync_board` for every imported exam board of the term (or those of ``run_ids``)."""
    q = select(ScheduleRun).where(ScheduleRun.term_id == term_id, ScheduleRun.kind == "EXAM").order_by(ScheduleRun.id)
    if run_ids is not None:
        q = q.where(ScheduleRun.id.in_(run_ids))
    total = ExamLinkResult()
    for run in (await session.execute(q)).scalars().all():
        if is_grid_import(run):
            r = await sync_board(session, run)
            total = ExamLinkResult(**{k: v + getattr(total, k) for k, v in r.as_dict().items()})
    return total


__all__ = [
    "REASONS",
    "STATS_KEY",
    "VERSION",
    "Exam",
    "ExamLinkResult",
    "exam_span",
    "match",
    "relink_exams",
    "sync_board",
]
