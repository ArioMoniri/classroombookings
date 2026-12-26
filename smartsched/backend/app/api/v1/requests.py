from __future__ import annotations

from collections import defaultdict
from typing import Any

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import selectinload

from app.api.deps import DB, Planner, Viewer
from app.importers import normalize as n
from app.models import Course, ExamRequest, MeetingRequest, Program, Section, SectionInstructor
from app.schemas.common import Page
from app.schemas.requests import (
    CheckRoomIn,
    CheckRoomOut,
    ExamCohortOut,
    ExamRequestOut,
    ExamRequestUpdate,
    MeetingRequestOut,
    MeetingRequestUpdate,
)
from app.services import catalog_admin as catalog_svc
from app.services.bookings_i18n import display_language
from app.services.conflicts import check_meeting_room
from app.services.events import publish_event
from app.services.planning_audit import capacity_override_suffix, changed_fields

router = APIRouter(prefix="/requests", tags=["requests"])

_UNSET: Any = object()


def _enrolment(data: dict[str, Any]) -> Any:
    """Pop ``enrolment`` from an update body and parse it like the catalogue does (``"80"``, ``"80 kişi"``; a time
    or a value outside 0..2000 is a 422); ``_UNSET`` when the body did not carry it."""
    if "enrolment" not in data:
        return _UNSET
    try:
        return catalog_svc.parse_count(data.pop("enrolment"), "enrolment")
    except catalog_svc.CatalogError as exc:
        raise HTTPException(exc.status, exc.detail) from exc


def _meeting_out(mr: MeetingRequest) -> MeetingRequestOut:
    d = MeetingRequestOut.model_validate(mr)
    sec = mr.section
    d.course_code = sec.course.display_code
    d.course_name = sec.course.name
    d.section_label = sec.label
    d.program_name = sec.program.name if sec.program else None
    d.enrolment = sec.enrolment
    d.mode = sec.mode
    d.instructors = [si.instructor.full_name for si in sec.instructors]
    return d


_MEETING_OPTS = (
    selectinload(MeetingRequest.section).selectinload(Section.course),
    selectinload(MeetingRequest.section).selectinload(Section.program),
    selectinload(MeetingRequest.section).selectinload(Section.instructors).selectinload(SectionInstructor.instructor),
)


@router.get("/meetings", response_model=Page[MeetingRequestOut])
async def list_meetings(
    db: DB,
    _: Viewer,
    term_id: int | None = None,
    status: str | None = None,
    needs_room: bool | None = None,
    day: int | None = None,
    program_id: int | None = None,
    search: str | None = None,
    include_archived: bool = False,
    limit: int = Query(100, le=2000),
    offset: int = 0,
) -> dict[str, Any]:
    q = (
        select(MeetingRequest)
        .join(Section, Section.id == MeetingRequest.section_id)
        .options(*_MEETING_OPTS)
        .order_by(MeetingRequest.id)
    )
    if term_id:
        q = q.where(Section.term_id == term_id)
    if status:
        q = q.where(MeetingRequest.status == status)
    if needs_room is not None:
        q = q.where(MeetingRequest.needs_room.is_(needs_room))
    if day:
        q = q.where(MeetingRequest.day == day)
    if program_id:
        q = q.where(Section.program_id == program_id)
    if not include_archived:
        q = q.where(MeetingRequest.archived.is_(False))
    if search:
        s = n.tr_upper(search).replace(" ", "")
        q = q.join(Course, Course.id == Section.course_id).where(
            or_(Course.code.like(f"%{s}%"), Course.name.like(f"%{search}%"))
        )
    total = (await db.execute(select(func.count()).select_from(q.subquery()))).scalar_one()
    items = [_meeting_out(m) for m in (await db.execute(q.limit(limit).offset(offset))).scalars()]
    return {"items": items, "total": total, "limit": limit, "offset": offset}


async def _meeting(db: DB, mr_id: int) -> MeetingRequest:
    mr = (
        await db.execute(select(MeetingRequest).where(MeetingRequest.id == mr_id).options(*_MEETING_OPTS))
    ).scalar_one_or_none()
    if mr is None:
        raise HTTPException(404, "meeting request not found")
    return mr


@router.get("/meetings/{mr_id}", response_model=MeetingRequestOut)
async def get_meeting(mr_id: int, db: DB, _: Viewer) -> MeetingRequestOut:
    return _meeting_out(await _meeting(db, mr_id))


@router.put("/meetings/{mr_id}", response_model=MeetingRequestOut)
async def update_meeting(mr_id: int, body: MeetingRequestUpdate, db: DB, user: Planner) -> MeetingRequestOut:
    mr = await _meeting(db, mr_id)
    data = body.model_dump(exclude_unset=True, exclude={"override_reason"})
    if body.days is not None and len(body.days) == 1:
        data["day"] = body.days[0]
    enrolment = _enrolment(data)
    override = await _check_pinned_capacity(db, mr, data, user, body.override_reason)
    if enrolment is not _UNSET and mr.section is not None and mr.section.enrolment != enrolment:
        # RF-01: the class size lives on the section (one number for all of its meetings), audited there
        await catalog_svc.update_section(db, user, mr.section.id, {"enrolment": enrolment})
    before, after = changed_fields(mr, data)
    for k, v in data.items():
        setattr(mr, k, v)
    if after:  # review D5: planning edits are audited
        term_id = mr.section.term_id if mr.section is not None else None
        await publish_event(
            db,
            "meeting_request.update",
            "meeting_request",
            mr.id,
            before=before,
            after=after,
            actor=user,
            term_id=term_id,
            reason=override,
        )
    await db.commit()
    return _meeting_out(await _meeting(db, mr_id))


async def _check_pinned_capacity(
    db: DB, mr: MeetingRequest, data: dict[str, Any], user: Any, override_reason: str | None
) -> str | None:
    """Persona Q8: pinning a class to rooms that cannot seat it ("102 öğrenci 30 kişilik B 201'e sığmaz") is refused
    at the edit (422), unless a planning administrator overrides it with a written reason (returned, audited).
    Only edits that change the pinned rooms or raise the requested size are checked."""
    from app.models import Room
    from app.services import publish_guard
    from app.services.bookings_perms import load_access
    from app.services.tr_grammar import dative

    current = sorted(int(r) for r in mr.definitive_room_ids or [])
    new_rooms = "definitive_room_ids" in data and sorted(int(r) for r in data["definitive_room_ids"] or []) != current
    grows = "requested_capacity" in data and int(data["requested_capacity"] or 0) > int(mr.requested_capacity or 0)
    if not (new_rooms or grows):
        return None  # the planner's own rooms from the planning list stay an accepted exception (D1)
    rooms = [int(r) for r in (data.get("definitive_room_ids", mr.definitive_room_ids) or [])]
    if not rooms:
        return None
    size = int((mr.section.enrolment if mr.section is not None else 0) or 0)
    size = size or int(data.get("requested_capacity", mr.requested_capacity) or 0)
    found = {r.id: r for r in (await db.execute(select(Room).where(Room.id.in_(rooms)))).scalars()}
    seats = sum(int(found[r].capacity or 0) for r in rooms if r in found)
    if not size or not seats or seats >= size:
        return None
    codes = " + ".join(found[r].display_name for r in rooms if r in found)
    msg_tr = f"{size} öğrenci {seats} kişilik {dative(codes)} sığmaz"
    msg_en = f"{size} students do not fit {codes} ({seats} seats)"
    admin = "planning.admin" in (await load_access(db, user)).perms
    if admin and publish_guard.valid_reason(override_reason):
        lang = display_language(user.language)
        suffix = capacity_override_suffix(msg_tr if lang == "tr" else msg_en, lang)
        return f"{(override_reason or '').strip()} ({suffix})"
    raise HTTPException(
        422,
        {
            "code": "capacity",
            "message": msg_en,
            "message_tr": msg_tr,
            "message_en": msg_en,
            "override": "an administrator may pin it anyway with override_reason",
        },
    )


@router.post("/meetings/{mr_id}/check-room", response_model=CheckRoomOut)
async def check_room(mr_id: int, body: CheckRoomIn, db: DB, _: Viewer) -> CheckRoomOut:
    mr = await _meeting(db, mr_id)
    conflicts = await check_meeting_room(db, mr, body.room_ids)
    return CheckRoomOut(ok=not conflicts, conflicts=conflicts)


def _exam_out(ex: ExamRequest) -> ExamRequestOut:
    d = ExamRequestOut.model_validate(ex)
    d.program_name = ex.program.name if ex.program else None
    return d


@router.get("/exams")
async def list_exams(
    db: DB,
    _: Viewer,
    term_id: int | None = None,
    status: str | None = None,
    group_by: str | None = Query(None, pattern="^(merge_key)$"),
    date: str | None = None,
    search: str | None = None,
    include_archived: bool = False,
    limit: int = Query(200, le=5000),
    offset: int = 0,
) -> dict[str, Any]:
    q = (
        select(ExamRequest)
        .options(selectinload(ExamRequest.program))
        .order_by(ExamRequest.date, ExamRequest.start_period, ExamRequest.course_code)
    )
    if term_id:
        q = q.where(ExamRequest.term_id == term_id)
    if status:
        q = q.where(ExamRequest.status == status)
    if date:
        q = q.where(ExamRequest.date == date)
    if not include_archived:
        q = q.where(ExamRequest.archived.is_(False))
    if search:
        s = n.tr_upper(search).replace(" ", "")
        q = q.where(or_(ExamRequest.course_code.like(f"%{s}%"), ExamRequest.course_name.like(f"%{search}%")))
    if group_by == "merge_key":
        rows = list((await db.execute(q)).scalars())
        groups: dict[str, list[ExamRequest]] = defaultdict(list)
        for ex in rows:
            groups[ex.merge_key or f"single:{ex.id}"].append(ex)
        cohorts = []
        for key, members in groups.items():
            head = members[0]
            statuses = {m.status for m in members}
            cohorts.append(
                ExamCohortOut(
                    merge_key=key,
                    course_code=head.course_code,
                    course_name=head.course_name,
                    date=head.date,
                    start_period=head.start_period,
                    end_period=head.end_period,
                    start_time=head.start_time,
                    end_time=head.end_time,
                    enrolment=sum(int(m.enrolment or 0) for m in members),
                    programs=[m.program.name if m.program else "?" for m in members],
                    request_ids=[m.id for m in members],
                    definitive_room_ids=list(
                        dict.fromkeys(int(r) for m in members for r in (m.definitive_room_ids or []))
                    ),
                    status="LOCKED"
                    if statuses == {"LOCKED"}
                    else ("NEEDS_REVIEW" if "NEEDS_REVIEW" in statuses else head.status),
                )
            )
        total = len(cohorts)
        return {
            "items": [c.model_dump() for c in cohorts[offset : offset + limit]],
            "total": total,
            "limit": limit,
            "offset": offset,
            "group_by": "merge_key",
        }
    total = (await db.execute(select(func.count()).select_from(q.subquery()))).scalar_one()
    items = [_exam_out(e).model_dump() for e in (await db.execute(q.limit(limit).offset(offset))).scalars()]
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.put("/exams/{ex_id}", response_model=ExamRequestOut)
async def update_exam(ex_id: int, body: ExamRequestUpdate, db: DB, user: Planner) -> ExamRequestOut:
    ex = (
        await db.execute(select(ExamRequest).where(ExamRequest.id == ex_id).options(selectinload(ExamRequest.program)))
    ).scalar_one_or_none()
    if ex is None:
        raise HTTPException(404, "exam request not found")
    data = body.model_dump(exclude_unset=True)
    enrolment = _enrolment(data)
    if enrolment is not _UNSET:
        data["enrolment"] = enrolment
    before, after = changed_fields(ex, data)
    for k, v in data.items():
        setattr(ex, k, v)
    if after:
        await publish_event(
            db, "exam_request.update", "exam_request", ex.id, before=before, after=after, actor=user, term_id=ex.term_id
        )
    await db.commit()
    await db.refresh(ex)
    return _exam_out(ex)


@router.get("/stats")
async def request_stats(db: DB, _: Viewer, term_id: int) -> dict[str, Any]:
    q = (
        select(MeetingRequest.status, func.count())
        .join(Section, Section.id == MeetingRequest.section_id)
        .where(Section.term_id == term_id, MeetingRequest.archived.is_(False))
        .group_by(MeetingRequest.status)
    )
    meetings = {k: v for k, v in (await db.execute(q)).all()}
    qe = (
        select(ExamRequest.status, func.count())
        .where(ExamRequest.term_id == term_id, ExamRequest.archived.is_(False))
        .group_by(ExamRequest.status)
    )
    exams = {k: v for k, v in (await db.execute(qe)).all()}
    programs = (
        await db.execute(select(func.count(func.distinct(Section.program_id))).where(Section.term_id == term_id))
    ).scalar_one()
    return {
        "term_id": term_id,
        "meetings": meetings,
        "exams": exams,
        "programs": programs,
        "program_count": (await db.execute(select(func.count(Program.id)))).scalar_one(),
    }
