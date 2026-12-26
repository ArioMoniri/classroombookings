"""What people changed on one class, newest first (the inspector's *Geçmiş*): its moves and locks in the shown run and
the edits of its request, read from the audit log, each with what undoes it.

An entry is undoable while the class still is as that entry left it: the state before is then the state to go back to.
A later change makes the older entry history only (undo the newest first). The undo itself runs through the routes that
made the change (``POST /runs/{id}/assignments/restore``, ``PUT /requests/meetings/{id}``), so it is checked, scored and
audited like any other edit."""

from __future__ import annotations

from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Assignment, AuditEvent, MeetingRequest, Room, ScheduleRun, Section
from app.schemas.calendar import ClassEdit, ClassEditCell, Snapshot, UndoToken
from app.schemas.requests import MeetingRequestUpdate
from app.services.audit import jsonable

MOVES = ("assignment.move", "assignment.bulk_move")
LOCKS = ("assignment.lock", "assignment.unlock")
RESTORE = "assignment.restore"
_CELL = ("day", "start_period", "end_period", "room_ids")
_STATE = (*_CELL, "weeks", "week", "is_locked")
LIMIT = 15
_EDITABLE = set(MeetingRequestUpdate.model_fields) - {"override_reason"}


def _cell(state: dict[str, Any] | None) -> tuple[Any, ...] | None:
    if not state or state.get("day") is None:
        return None
    return (state["day"], state.get("start_period"), state.get("end_period"), tuple(state.get("room_ids") or []))


def _unchanged(row: Assignment | None, after: dict[str, Any]) -> bool:
    return row is not None and all(jsonable(getattr(row, k)) == after[k] for k in _STATE if k in after)


def _cell_out(state: dict[str, Any], codes: dict[int, str]) -> ClassEditCell:
    weeks = state.get("weeks") or ([state["week"]] if state.get("week") else [])
    return ClassEditCell(
        day=state["day"],
        start_period=state["start_period"],
        end_period=state["end_period"],
        room_codes=[codes.get(int(r), f"#{r}") for r in state.get("room_ids") or []],
        weeks=[int(w) for w in weeks],
    )


def _undo_token(items: list[AuditEvent], rows: dict[int, Assignment]) -> UndoToken | None:
    """Every row of the entry back to its ``before``; rows the move created go away. None = something moved on."""
    snapshots: list[Snapshot] = []
    delete_ids: list[int] = []
    for ev in items:
        aid = int(ev.entity_id or 0)
        row = rows.get(aid)
        if row is None or not _unchanged(row, ev.after or {}):
            return None
        if ev.before is None:
            delete_ids.append(aid)
            continue
        now = {k: jsonable(getattr(row, k)) for k in (*_STATE, "origin")}
        snapshots.append(
            Snapshot.model_validate({**now, **{k: v for k, v in ev.before.items() if k in now}, "id": aid})
        )
    return UndoToken(snapshots=snapshots, delete_ids=delete_ids) if snapshots else None


async def _placement_edits(
    session: AsyncSession, run: ScheduleRun, class_id: int, kind: str, codes: dict[int, str]
) -> list[ClassEdit]:
    col = Assignment.exam_request_id if kind == "exams" else Assignment.meeting_request_id
    own = {
        a.id: a
        for a in (
            await session.execute(select(Assignment).where(Assignment.run_id == run.id, col == class_id))
        ).scalars()
    }
    if not own:
        return []
    events = list(
        (
            await session.execute(
                select(AuditEvent)
                .where(
                    AuditEvent.entity_type == "assignment",
                    AuditEvent.entity_id.in_([str(i) for i in own]),
                    AuditEvent.action.in_((*MOVES, *LOCKS, RESTORE)),
                )
                .order_by(AuditEvent.id.desc())
                .limit(LIMIT * 8)
            )
        ).scalars()
    )
    groups: dict[int, list[AuditEvent]] = {}
    for ev in events:  # a bulk move writes one child per row under one parent: one entry
        groups.setdefault(ev.parent_id or ev.id, []).append(ev)
    out: list[ClassEdit] = []
    for gid, items in list(groups.items())[:LIMIT]:
        head = items[0]
        moved = next(
            (e for e in items if _cell(e.after) and (e.before is None or _cell(e.before) != _cell(e.after))), None
        )
        origin = next((e for e in items if _cell(e.before)), None)
        entry = ClassEdit(event_id=gid, at=head.ts.isoformat() + "Z", by=head.actor_label, kind="move")
        if head.action in LOCKS:
            entry.kind = "lock" if head.action == "assignment.lock" else "unlock"
        elif head.action == RESTORE:
            entry.kind = "undo"
        if moved is not None and moved.after is not None:
            entry.to = _cell_out(moved.after, codes)
        if origin is not None and origin.before is not None and entry.to is not None:
            entry.from_ = _cell_out(origin.before, codes)
        if head.action != RESTORE:
            entry.undo = await _with_partners(session, run, gid, items, own, origin, moved)
        out.append(entry)
    return out


async def _with_partners(
    session: AsyncSession,
    run: ScheduleRun,
    gid: int,
    items: list[AuditEvent],
    own: dict[int, Assignment],
    origin: AuditEvent | None,
    moved: AuditEvent | None,
) -> UndoToken | None:
    """The other groups of a joint lecture went from the same cell to the same cell in the same action: they come back
    together. Other classes of a bulk move stay where they are."""
    head = items[0]
    if head.action not in MOVES or head.parent_id is None or origin is None or moved is None:
        return _undo_token(items, own)
    cells = (_cell(origin.before), _cell(moved.after))
    known = {e.id for e in items}
    mates = [
        e
        for e in (await session.execute(select(AuditEvent).where(AuditEvent.parent_id == gid))).scalars()
        if e.id not in known and (e.before is None or _cell(e.before) == cells[0]) and _cell(e.after) in cells
    ]
    rows = dict(own)
    if mates:
        ids = [int(e.entity_id or 0) for e in mates]
        q = select(Assignment).where(Assignment.run_id == run.id, Assignment.id.in_(ids))
        rows |= {a.id: a for a in (await session.execute(q)).scalars()}
    return _undo_token([*items, *mates], rows)


async def _request_edits(session: AsyncSession, mr: MeetingRequest, codes: dict[int, str]) -> list[ClassEdit]:
    section = await session.get(Section, mr.section_id)
    own = (AuditEvent.entity_type == "meeting_request") & (AuditEvent.entity_id == str(mr.id))
    size = (
        (AuditEvent.entity_type == "section")
        & (AuditEvent.entity_id == str(mr.section_id))
        & AuditEvent.action.like("section.%")
    )
    events = (
        await session.execute(
            select(AuditEvent)
            .where(or_(own, size), AuditEvent.before.isnot(None), AuditEvent.after.isnot(None))
            .order_by(AuditEvent.id.desc())
            .limit(LIMIT)
        )
    ).scalars()
    out: list[ClassEdit] = []

    def shown(field: str, v: Any) -> str | None:
        if v is None or v == []:
            return None
        if field.endswith("room_ids"):
            return ", ".join(codes.get(int(r), f"#{r}") for r in v)
        return ", ".join(str(x) for x in v) if isinstance(v, list) else str(v)

    for ev in events:
        before, after = dict(ev.before or {}), dict(ev.after or {})
        if ev.entity_type == "section":  # the class size lives on the section
            if before.get("enrolment") == after.get("enrolment"):
                continue
            before, after = {"enrolment": before.get("enrolment")}, {"enrolment": after.get("enrolment")}
            now: dict[str, Any] = {"enrolment": section.enrolment if section else None}
        else:
            now = {k: jsonable(getattr(mr, k, None)) for k in after}
        field = next(iter(after), None)
        if field is None:
            continue
        out.append(
            ClassEdit(
                event_id=ev.id,
                at=ev.ts.isoformat() + "Z",
                by=ev.actor_label,
                kind="request",
                field=field,
                from_text=shown(field, before.get(field)),
                to_text=shown(field, after[field]),
                undo_request={k: before.get(k) for k in after} if now == after and after.keys() <= _EDITABLE else None,
            )
        )
    return out


async def class_edits(session: AsyncSession, class_id: int, *, kind: str, run: ScheduleRun | None) -> list[ClassEdit]:
    codes = {r.id: r.display_name for r in (await session.execute(select(Room))).scalars()}
    out = await _placement_edits(session, run, class_id, kind, codes) if run is not None else []
    meeting = await session.get(MeetingRequest, class_id) if kind == "meetings" else None
    if meeting is not None:
        out += await _request_edits(session, meeting, codes)
    return sorted(out, key=lambda e: e.event_id, reverse=True)[:LIMIT]


__all__ = ["class_edits"]
