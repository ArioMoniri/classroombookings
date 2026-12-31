"""A planner's own answer to "which row of the list is this board cell?" (data issues of the published weekly board).

The importers link board cells to requests by code, day and time (:mod:`app.services.assignment_links`) and take the
first match. A link made here wins: it is the cell's ``meeting_request_id`` (kept by every re-import) plus a note in
the board run's ``params["board_links"]`` that a person set it, so the board checks stop asking about the cell."""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.importers.normalize import course_key
from app.models import Assignment, MeetingRequest, Room, ScheduleRun, Section, User
from app.services.assignment_links import relink_assignments
from app.services.board_requests import cell_id
from app.services.events import Item
from app.services.planning_audit import record_assignments

PARAM = "board_links"
OPTIONS = 60


class BoardLinkError(Exception):
    def __init__(self, status: int, detail: str) -> None:
        super().__init__(detail)
        self.status, self.detail = status, detail


def manual_links(board: ScheduleRun) -> dict[int, int]:
    """Board cell (assignment id) -> request id, only the links a planner made."""
    return {int(k): int(v) for k, v in ((board.params or {}).get(PARAM) or {}).items()}


def is_manual(a: Assignment, links: dict[int, int]) -> bool:
    return a.meeting_request_id is not None and links.get(a.id) == a.meeting_request_id


async def _cells(session: AsyncSession, run: ScheduleRun, ids: Iterable[int]) -> tuple[ScheduleRun, list[Assignment]]:
    from app.services.data_issues import _board_run

    board = await _board_run(session, run) if run.kind == "COURSE" else None
    if board is None:
        raise BoardLinkError(404, "this term has no published weekly board")
    live = select(Assignment).where(Assignment.run_id == board.id, Assignment.archived.is_(False))
    asked = list((await session.execute(live.where(Assignment.id.in_(sorted(set(ids)))))).scalars())
    # the row of another programme of a joint lecture stands for its cell, which is what the board shows once
    own = {cell_id(a) for a in asked}
    q = live.where(Assignment.id.in_(sorted(own)))
    cells = list((await session.execute(q.order_by(Assignment.day, Assignment.start_period, Assignment.id))).scalars())
    if not cells:
        raise BoardLinkError(404, "board cells not found")
    return board, cells


def _requests(term_id: int) -> Any:
    return (
        select(MeetingRequest)
        .join(Section, Section.id == MeetingRequest.section_id)
        .where(Section.term_id == term_id, Section.archived.is_(False), MeetingRequest.archived.is_(False))
        .options(selectinload(MeetingRequest.section).selectinload(Section.course))
        .order_by(MeetingRequest.id)
    )


async def describe(session: AsyncSession, run: ScheduleRun, ids: Sequence[int], code: str | None) -> dict[str, Any]:
    """The cells as the board shows them and the list rows of one course (``code``, default the cell's own)."""
    board, cells = await _cells(session, run, ids)
    code = (code or "").strip() or next((str(c) for a in cells for c in a.course_codes or []), "")
    rooms = {int(r.id): r.display_name for r in (await session.execute(select(Room))).scalars()}
    # one line per class on the board: consecutive periods of a day in the same rooms, over its weeks
    groups: dict[tuple[Any, ...], dict[str, Any]] = {}
    for a in cells:
        key = (a.day, a.label or "", tuple(sorted(int(r) for r in a.room_ids or [])), a.meeting_request_id)
        g = groups.setdefault(
            key,
            {
                "label": a.label or " / ".join(str(c) for c in a.course_codes or []),
                "day": a.day,
                "start_period": a.start_period,
                "end_period": a.end_period,
                "room_codes": [rooms.get(r, str(r)) for r in key[2]],
                "weeks": set(),
                "request_id": a.meeting_request_id,
            },
        )
        g["start_period"] = min(g["start_period"], a.start_period)
        g["end_period"] = max(g["end_period"], a.end_period)
        g["weeks"] |= {int(w) for w in a.weeks or ([a.week] if a.week else [])}
    links = manual_links(board)
    wanted = course_key(code) if code else ""
    options = [
        {
            "request_id": mr.id,
            "label": f"{mr.section.course.display_code}{f' §{mr.section.label}' if mr.section.label else ''}",
            "day": mr.day,
            "start_period": mr.start_period,
            "end_period": mr.end_period,
            "weeks": [int(w) for w in mr.weeks or []],
            "room_codes": [rooms.get(int(r), str(r)) for r in mr.definitive_room_ids or mr.requested_room_ids or []],
            "source_row": mr.source_row_index,
        }
        for mr in (await session.execute(_requests(run.term_id))).scalars()
        if wanted and course_key(mr.section.course.code) == wanted
    ]
    return {
        "cells": [{**g, "weeks": sorted(g["weeks"])} for g in groups.values()],
        "code": code,
        "manual": all(is_manual(a, links) for a in cells),
        "options": options[:OPTIONS],
    }


async def link(
    session: AsyncSession, run: ScheduleRun, ids: Sequence[int], request_id: int | None, *, actor: User | None
) -> int:
    """Link the cells to a list row of the term; ``None`` gives them back to the automatic match. No commit."""
    board, cells = await _cells(session, run, ids)
    if request_id is not None:
        q = _requests(run.term_id).where(MeetingRequest.id == request_id)
        if (await session.execute(q)).scalar_one_or_none() is None:
            raise BoardLinkError(422, "the list row is not in this term")
    before = {a.id: a.meeting_request_id for a in cells}
    links = manual_links(board)
    for a in cells:
        a.meeting_request_id = request_id
        links.pop(a.id, None)
        if request_id is not None:
            links[a.id] = request_id
    board.params = {**(board.params or {}), PARAM: {str(k): v for k, v in sorted(links.items())}}
    await session.flush()
    # ``None``: the automatic match; always: the rows of the joint lecture's other programmes follow their cell
    await relink_assignments(session, run.term_id, run_ids=[board.id])
    items: list[Item] = [
        (a.id, {"meeting_request_id": before[a.id]}, {"meeting_request_id": a.meeting_request_id})
        for a in cells
        if before[a.id] != a.meeting_request_id
    ]
    await record_assignments(session, "assignment.link", board, items, actor=actor)
    return len(cells)


__all__ = ["BoardLinkError", "describe", "is_manual", "link", "manual_links"]
