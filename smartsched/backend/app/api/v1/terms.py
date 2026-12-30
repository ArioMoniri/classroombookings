from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import ColumnElement, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import DB, Admin, Planner, Viewer, require_permission
from app.models import Term, User, Week
from app.schemas.catalog import (
    TermIn,
    TermOut,
    TermUpdate,
    WeekIn,
    WeekOut,
    WeekPatch,
    clean_week_label,
    parse_week_kind,
)
from app.schemas.messages import Refusal, problem
from app.services import closed_days
from app.services.term_weeks import add_missing_weeks, weeks_without_sheet
from app.services.week_snapshots import matches_import

router = APIRouter(prefix="/terms", tags=["terms"])
#: CRBS ``Sessions`` controller: creating, editing and deleting sessions needs ``setup.sessions``; the
#: planning office keeps ``planning.edit`` (audit MISSING 6)
SessionsEditor = Annotated[User, Depends(require_permission("planning.edit", "setup.sessions"))]


class TermUpdateOut(TermOut):
    #: bookings cancelled because the new dates no longer contain them (CRBS ``check_session_dates``)
    cancelled_booking_ids: list[int] = []


@router.get("", response_model=list[TermOut])
async def list_terms(db: DB, user: Viewer) -> list[TermOut]:
    """The current term first (``is_current``), then by start date, newest first: a client that opens
    ``terms[0]`` lands on today's term, not the last imported one."""
    from app.services.terms import current_term, last_worked_term_id

    terms = list((await db.execute(select(Term).order_by(Term.id.desc()))).scalars())
    cur = current_term(terms)
    last = await last_worked_term_id(db, user.id)
    rest = sorted(
        (t for t in terms if t is not cur), key=lambda t: (t.start_date is not None, t.start_date, t.id), reverse=True
    )
    return [
        TermOut.model_validate(t).model_copy(update={"is_current": t is cur, "is_last_worked": t.id == last})
        for t in ([cur] if cur else []) + rest
    ]


@router.get("/current", response_model=TermOut)
async def get_current_term(db: DB, _: Viewer) -> TermOut:
    from app.services.terms import load_current_term

    t = await load_current_term(db)
    if t is None:
        raise HTTPException(404, "no terms yet")
    return TermOut.model_validate(t).model_copy(update={"is_current": True})


@router.post("", response_model=TermOut, status_code=201)
async def create_term(body: TermIn, db: DB, _: SessionsEditor) -> Term:
    if (await db.execute(select(Term).where(Term.code == body.code))).scalar_one_or_none():
        raise HTTPException(status.HTTP_409_CONFLICT, "term code exists")
    data = body.model_dump()
    data["name"] = (data.get("name") or "").strip() or body.code
    if body.is_active:
        # audit B3: deactivate the others *before* the new row exists (autoflush used to include it)
        for other in (await db.execute(select(Term).where(Term.is_active.is_(True)))).scalars():
            other.is_active = False
    term = Term(**data)
    db.add(term)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "term code exists") from exc
    await db.refresh(term)
    return term


async def _get(db: DB, term_id: int) -> Term:
    term = await db.get(Term, term_id)
    if term is None:
        raise HTTPException(404, "term not found")
    return term


@router.get("/{term_id}", response_model=TermOut)
async def get_term(term_id: int, db: DB, _: Viewer) -> Term:
    return await _get(db, term_id)


@router.put("/{term_id}", response_model=TermUpdateOut)
async def update_term(
    term_id: int, body: TermUpdate, db: DB, user: SessionsEditor, confirm: bool = False
) -> TermUpdateOut:
    """When the dates change, active bookings that fall outside the new range are cancelled with a reason
    (CRBS ``Bookings_model::check_session_dates`` deletes them). With ``bookings.term_date_change = confirm``
    the change is refused (409, the list of bookings) until it is sent again with ``?confirm=true``."""
    from app.services import bookings as booking_service
    from app.services.bookings_settings import get_value

    term = await _get(db, term_id)
    data = body.model_dump(exclude_unset=True)
    for k, v in data.items():
        if k == "name" and not v:
            v = term.code
        setattr(term, k, v)
    if body.is_active:
        for other in (await db.execute(select(Term).where(Term.id != term.id, Term.is_active.is_(True)))).scalars():
            other.is_active = False
    cancelled: list[int] = []
    if {"start_date", "end_date", "week_count"} & set(data):
        await db.flush()
        outside = await booking_service.bookings_outside_term(db, term)
        if outside:
            mode = await get_value(db, "bookings", "term_date_change")
            if mode == "confirm" and not confirm:
                listing = [await booking_service.booking_summary(db, b) for b in outside]
                await db.rollback()
                raise HTTPException(
                    409,
                    {
                        "code": "bookings_outside_term",
                        "message": f"{len(outside)} booking(s) fall outside the new dates; repeat with ?confirm=true "
                        "to cancel them",
                        "bookings": listing,
                    },
                )
            cancelled = await booking_service.cancel_outside_term(db, term, user, outside)
    if "week_count" in data:
        await add_missing_weeks(db, term)  # #191: the week list follows the term's length
    await db.commit()
    await db.refresh(term)
    return TermUpdateOut.model_validate(term).model_copy(update={"cancelled_booking_ids": cancelled})


class TermUsageOut(BaseModel):
    """What ``DELETE /terms/{id}`` erases with the term (CRBS ``session.delete.warning``: its bookings go too)."""

    term_id: int
    bookings: int
    active_bookings: int
    series: int
    holidays: int
    runs: int
    #: SmartSched planning data that goes too (course sections of the term)
    sections: int


@router.get("/{term_id}/usage", response_model=TermUsageOut)
async def term_usage(term_id: int, db: DB, _: SessionsEditor) -> TermUsageOut:
    """Counts for the delete confirmation in Admin -> Sessions (UI gap audit 2026-10-08 #3)."""
    from app.models import Booking, BookingSeries, Holiday, ScheduleRun, Section

    await _get(db, term_id)

    async def count(model: Any, *where: ColumnElement[bool]) -> int:
        q = select(func.count()).select_from(model).where(model.term_id == term_id, *where)
        return int((await db.execute(q)).scalar_one())

    return TermUsageOut(
        term_id=term_id,
        bookings=await count(Booking),
        active_bookings=await count(Booking, Booking.status == "BOOKED"),
        series=await count(BookingSeries),
        holidays=await count(Holiday),
        runs=await count(ScheduleRun),
        sections=await count(Section),
    )


@router.delete("/{term_id}", status_code=204)
async def delete_term(term_id: int, db: DB, _: SessionsEditor) -> None:
    term = await _get(db, term_id)
    await db.delete(term)
    await db.commit()


@router.get("/{term_id}/weeks", response_model=list[WeekOut])
async def list_weeks(term_id: int, db: DB, _: Viewer) -> list[WeekOut]:
    await _get(db, term_id)
    return await _weeks_out(db, term_id)


async def _weeks_out(db: AsyncSession, term_id: int, index: int | None = None) -> list[WeekOut]:
    """The term's weeks (or the one numbered ``index``), each saying whether the board has a sheet for it."""
    q = select(Week).where(Week.term_id == term_id).order_by(Week.index)
    rows = list((await db.execute(q if index is None else q.where(Week.index == index))).scalars())
    bare = await weeks_without_sheet(db, rows)
    return [WeekOut.model_validate(w).model_copy(update={"no_sheet": w.index in bare}) for w in rows]


@router.put("/{term_id}/weeks", response_model=list[WeekOut])
async def replace_weeks(term_id: int, body: list[WeekIn], db: DB, _: Planner) -> list[WeekOut]:
    """Replace the term's week calendar (audited through the ``Week`` flush hook). Weeks this call creates or changes
    are marked ``edited``, so a board re-import keeps them (RF-06/RF-09); kinds may be Turkish words."""
    term = await _get(db, term_id)
    if len({w.index for w in body}) != len(body):
        raise problem(422, "week_index_duplicate", "Aynı hafta numarası iki kez verildi.", "duplicate week index")
    existing = {w.index: w for w in (await db.execute(select(Week).where(Week.term_id == term_id))).scalars()}
    seen = set()
    for w in body:
        seen.add(w.index)
        row = existing.get(w.index)
        if row is None:
            db.add(Week(term_id=term_id, edited=True, **w.model_dump()))
        else:
            data = w.model_dump()
            if any(getattr(row, k) != v for k, v in data.items() if k != "index"):
                row.edited = True
            for k, v in data.items():
                setattr(row, k, v)
    for idx, row in existing.items():
        if idx not in seen:
            await db.delete(row)
    if body:
        term.week_count = (
            max(w.index for w in body if w.kind != "EXAM") if any(w.kind != "EXAM" for w in body) else term.week_count
        )
    await closed_days.changed(db)
    await db.commit()
    return await _weeks_out(db, term_id)


@router.patch("/{term_id}/weeks/{index}", response_model=WeekOut)
async def patch_week(term_id: int, index: int, body: WeekPatch, db: DB, _: Planner) -> WeekOut:
    """RF-09: change one week of the term calendar (kind ``Ders`` / ``Sınav`` / ``Tatil`` / ``Bütünleme`` or the
    codes, label, start date). The week is marked ``edited``: a board re-import keeps it. Audited (``term_week``)."""
    await _get(db, term_id)
    row = (await db.execute(select(Week).where(Week.term_id == term_id, Week.index == index))).scalar_one_or_none()
    if row is None:
        raise problem(404, "week_not_found", f"Bu dönemde {index}. hafta yok.", f"week {index} not found")
    data = body.model_dump(exclude_unset=True)
    if data.get("kind") is not None:
        try:
            data["kind"] = parse_week_kind(data["kind"])
        except Refusal as exc:
            raise problem(422, exc.code, exc.tr, exc.en) from exc
    elif "kind" in data:
        data.pop("kind")
    if "label" in data:
        data["label"] = clean_week_label(data["label"])
    changed = {k: v for k, v in data.items() if getattr(row, k) != v}
    for k, v in changed.items():
        setattr(row, k, v)
    if changed:
        # E2EA2-F06: back to the file's values -> no longer edited (the board import updates it again)
        row.edited = (await matches_import(db, row)) is not True
        await closed_days.changed(db)
    await db.commit()
    return (await _weeks_out(db, term_id, index))[0]


# --------------------------------------------------------------------------- relaxation policy


class RelaxationPolicyOut(BaseModel):
    """The term's relaxation policy: the setting ``term.<id>.relaxation_policy`` (``source: term``) or the
    default (``source: default``; ``stored_invalid`` when the stored value is not a policy name)."""

    term_id: int
    policy: str
    source: str
    default: str
    options: list[str]
    stored_invalid: bool = False


class RelaxationPolicyIn(BaseModel):
    #: ``null`` clears the term setting (runs then use the default)
    policy: str | None


async def _policy_out(db: DB, term_id: int) -> RelaxationPolicyOut:
    from app.services import run_params as rp

    policy, source = await rp.term_relaxation_policy(db, term_id)
    return RelaxationPolicyOut(
        term_id=term_id,
        policy=policy,
        source="term" if source == "term" else "default",
        default=rp.DEFAULT_RELAXATION_POLICY,
        options=list(rp.RELAXATION_POLICIES),
        stored_invalid=source == "invalid_setting",
    )


@router.get("/{term_id}/relaxation-policy", response_model=RelaxationPolicyOut)
async def get_relaxation_policy(term_id: int, db: DB, _: Viewer) -> RelaxationPolicyOut:
    """Which classes give way when not everything fits (P19-M2): ``lock_first`` or ``most_classes_first``."""
    await _get(db, term_id)
    return await _policy_out(db, term_id)


@router.put("/{term_id}/relaxation-policy", response_model=RelaxationPolicyOut)
async def put_relaxation_policy(term_id: int, body: RelaxationPolicyIn, db: DB, user: Admin) -> RelaxationPolicyOut:
    """Store (or with ``null`` clear) the term's policy; administrators, like ``PUT /settings`` that writes the
    same key. One ``term.relaxation_policy`` audit event with the old and new value."""
    from app.services import run_params as rp
    from app.services.events import publish_event

    term = await _get(db, term_id)
    before = await _policy_out(db, term_id)
    policy = (body.policy or "").strip() or None
    if policy is not None and policy not in rp.RELAXATION_POLICIES:
        raise HTTPException(422, f"policy must be one of {list(rp.RELAXATION_POLICIES)} or null")
    await publish_event(
        db,
        "term.relaxation_policy",
        "term",
        term.id,
        before={"policy": before.policy, "source": before.source},
        after={"policy": policy or rp.DEFAULT_RELAXATION_POLICY, "source": "term" if policy else "default"},
        actor=user,
        term_id=term.id,
    )
    await rp.set_term_relaxation_policy(db, term_id, policy)  # commits (settings_service.set_value)
    return await _policy_out(db, term_id)
