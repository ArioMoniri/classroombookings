"""Bookings (CRBS ``Bookings``, ``Dashboard``, ``Export``, ``Rooms::info``): grid, single / recurring /
multi bookings, edit, cancel, my bookings, dashboard, CSV export, iCalendar feeds, timetable conflicts.

Every route here honours maintenance mode (503 unless ``system.bypass_maintenance_mode``)."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import func, select

from app.api.deps import DB, CurrentAccess, forbidden, require_permission
from app.importers import normalize as n
from app.models import (
    Assignment,
    AuditEvent,
    Booking,
    BookingPeriod,
    Building,
    Course,
    MeetingRequest,
    Program,
    RoomGroup,
    ScheduleRun,
    Section,
    Term,
    TimetableWeek,
    User,
)
from app.models.catalog import Room
from app.schemas.messages import problem
from app.services import bookings as svc
from app.services import bookings_calendar as cal
from app.services import bookings_export as export
from app.services import (
    bookings_notify,  # noqa: F401  (registers the notification event handlers)
    closed_days,
    room_faculty,
)
from app.services import rooms_features as features
from app.services import settings_service as runtime_settings
from app.services.bookable import Bookable
from app.services.bookings_calendar import date_infos, fgcol, term_info
from app.services.bookings_collation import tr_sort_key
from app.services.bookings_perms import Access, effective_limits
from app.services.bookings_settings import get_group, get_value

Day = date  # field names "date" shadow the type inside pydantic models

router = APIRouter(prefix="/bookings", tags=["bookings"])
ics_router = APIRouter(prefix="/ics", tags=["bookings"])


async def maintenance_gate(access: CurrentAccess, db: DB) -> Access:
    org = await get_group(db, "org")
    if org["maintenance_mode"] and not access.can("system.bypass_maintenance_mode"):
        raise HTTPException(503, org["maintenance_mode_message"] or "bookings are in maintenance mode")
    return access


Acc = Annotated[Access, Depends(maintenance_gate)]


async def list_gate(access: CurrentAccess, db: DB) -> Access:
    """Dashboard, my bookings, owned rooms and calendar feeds. CRBS's maintenance gate is the Bookings
    controller only (its Dashboard stays open); ``bookings.maintenance_gates_lists`` closes these too
    (audit deliberate difference g)."""
    if await get_value(db, "bookings", "maintenance_gates_lists"):
        return await maintenance_gate(access, db)
    return access


ListAcc = Annotated[Access, Depends(list_gate)]


async def _create_events(db: DB, booking_ids: list[int]) -> dict[int, int]:
    """booking id -> the id of its ``booking.create`` audit event (``POST /audit/{id}/undo`` reverses it). A request
    that went to the approvers (PENDING) has none: it is withdrawn, not undone."""
    if not booking_ids:
        return {}
    rows = await db.execute(
        select(AuditEvent.entity_id, func.max(AuditEvent.id))
        .where(
            AuditEvent.action == "booking.create",
            AuditEvent.entity_type == "booking",
            AuditEvent.entity_id.in_([str(i) for i in booking_ids]),
        )
        .group_by(AuditEvent.entity_id)
    )
    return {int(entity): int(ev) for entity, ev in rows.all() if entity is not None and str(entity).isdigit()}


def _err(exc: svc.BookingError) -> HTTPException:
    return HTTPException(exc.status, exc.as_detail())


def _notes(v: str | None) -> str | None:
    text = n.clean_text(v) if v is not None else None
    if text is not None and len(text) > 255:
        raise ValueError("notes are limited to 255 characters")
    return text


# --- schemas ---------------------------------------------------------------------------------------


class BookingIn(BaseModel):
    room_id: int
    date: Day
    period_id: int
    notes: str | None = None
    user_id: int | None = None
    department_id: int | None = None
    term_id: int | None = None
    #: T1: filled when the booking comes from "find me a room" (P2 ranks alternatives with them)
    headcount: int | None = Field(default=None, ge=0, le=5000)
    required_features: list[Any] | None = Field(default=None, max_length=20)
    #: A-24: book although the term's timetable is not published yet (the grid's timetable_state warning)
    confirm_unpublished: bool = False

    @model_validator(mode="after")
    def _clean(self) -> BookingIn:
        self.notes = _notes(self.notes)
        return self


class InstanceChoice(BaseModel):
    date: Day
    action: Literal["book", "do_not_book", "replace"]


class RecurringIn(BaseModel):
    room_id: int
    period_id: int
    date: Day
    start: Day | Literal["session"] | None = None
    end: Day | Literal["session"] | None = None
    notes: str | None = None
    user_id: int | None = None
    department_id: int | None = None
    term_id: int | None = None
    instances: list[InstanceChoice] | None = None

    @model_validator(mode="after")
    def _clean(self) -> RecurringIn:
        self.notes = _notes(self.notes)
        return self


class SlotIn(BaseModel):
    date: Day
    period_id: int
    room_id: int


class SelectionIn(BaseModel):
    slots: list[SlotIn] = Field(min_length=1, max_length=500)
    term_id: int | None = None


class SlotChoice(BaseModel):
    mbs_id: int
    create: bool = True
    notes: str | None = None
    user_id: int | None = None
    department_id: int | None = None
    recurring_start: Day | Literal["session"] | None = None
    recurring_end: Day | Literal["session"] | None = None
    #: recurring only: book / do not book / replace per date of this slot's series (CRBS multi recur preview)
    instances: list[InstanceChoice] | None = None


class MultiCreateIn(BaseModel):
    type: Literal["single", "recurring"] = "single"
    slots: list[SlotChoice] = Field(default_factory=list)
    dry_run: bool = False
    confirm_unpublished: bool = False  # A-24


class UpdateIn(BaseModel):
    date: Day | None = None
    period_id: int | None = None
    room_id: int | None = None
    notes: str | None = None
    user_id: int | None = None
    department_id: int | None = None


class CancelIn(BaseModel):
    scope: Literal["one", "future", "all"] = "one"
    reason: str | None = Field(default=None, max_length=1000)


class CancelManyIn(BaseModel):
    booking_ids: list[int] = Field(min_length=1, max_length=1000)
    reason: str | None = Field(default=None, max_length=1000)


def _single(body: BookingIn) -> svc.SingleIn:
    sent = body.model_fields_set
    return svc.SingleIn(
        room_id=body.room_id,
        date=body.date,
        period_id=body.period_id,
        notes=body.notes,
        user_id=body.user_id,
        department_id=body.department_id,
        term_id=body.term_id,
        user_given="user_id" in sent,
        department_given="department_id" in sent,
        headcount=body.headcount,
        required_features=body.required_features,
        confirm_unpublished=body.confirm_unpublished,
    )


def _recur(body: RecurringIn) -> svc.RecurIn:
    sent = body.model_fields_set
    return svc.RecurIn(
        room_id=body.room_id,
        period_id=body.period_id,
        date=body.date,
        start=body.start if isinstance(body.start, date) else None,
        end=body.end if isinstance(body.end, date) else None,
        notes=body.notes,
        user_id=body.user_id,
        department_id=body.department_id,
        term_id=body.term_id,
        user_given="user_id" in sent,
        department_given="department_id" in sent,
        instances={i.date: {"action": i.action} for i in body.instances} if body.instances is not None else None,
    )


# --- context, rooms, grid --------------------------------------------------------------------------


@router.get("/context")
async def context(db: DB, access: Acc) -> dict[str, Any]:
    """Sessions the user may use, room groups, display settings, the user's limits and active count."""
    org = await get_group(db, "org")
    view_all = access.can("system.view_all_sessions")
    today = await svc.today(db)
    current = await cal.current_term_ids(db, today)  # CRBS: computed from the dates (audit B3)
    infos = await cal.usable_terms(db, view_all=view_all)
    default = cal.default_term(infos, current, today)
    sessions = [
        {
            "id": info.term.id,
            "code": info.term.code,
            "name": info.term.name,
            "start": info.start.isoformat(),
            "end": info.end.isoformat(),
            "is_current": info.term.id in current,
            "is_selectable": info.is_selectable,
        }
        for info in infos
    ]
    rooms = await svc.visible_rooms(db, access)
    gids = sorted({r.room_group_id for r in rooms if r.room_group_id is not None})
    groups = (
        sorted(
            await db.execute(select(RoomGroup).where(RoomGroup.id.in_(gids))),
            key=lambda row: (row[0].pos, tr_sort_key(row[0].name)),  # position, then Turkish name order
        )
        if gids
        else []
    )
    # R20 NAI-003: a group named after its building (``room_groups.groups_from_buildings``) says which, so the page can
    # name it in the reader's language; a name an administrator typed stays as it is
    of_building = {
        (n.clean_text(b.name) or b.code)[:32]: b.code for b in (await db.execute(select(Building))).scalars()
    }
    return {
        "sessions": sessions,
        "current_term_id": default.term.id if default is not None else None,
        # room_count: CRBS shows "Name (n)" on the room-group tabs (Grid.php:112)
        "room_groups": [
            {
                "id": g.id,
                "name": g.name,
                "description": g.description,
                "building": of_building.get(g.name),
                "room_count": sum(1 for r in rooms if r.room_group_id == g.id),
            }
            for (g,) in groups
        ]
        + (
            [
                {
                    "id": 0,
                    "name": "—",
                    "description": None,
                    "room_count": sum(1 for r in rooms if r.room_group_id is None),
                }
            ]
            if any(r.room_group_id is None for r in rooms)
            else []
        ),
        "display": {
            "type": org["displaytype"],
            "columns": org["d_columns"],
            "use_room_groups": org["use_room_groups"],
            "grid_highlight": org["grid_highlight"],  # CRBS settings/General (MISSING 5)
        },
        "date_patterns": {k: org[k] for k in ("pattern_long", "pattern_weekday", "pattern_time")},
        "permissions": sorted(access.perms),
        "limits": await effective_limits(db, access.user),
        "active_bookings": await svc.active_booking_count(db, access.user_id),
        "remaining_bookings": await svc.remaining_bookings(db, access),
        "slot_display": await slot_display(db),
    }


# --- slot display (wave 3 W3-SLOT) ------------------------------------------------------------------------------

SLOT_DISPLAY_PREFIX = "booking.slot_display."
_SLOT_CHOICES: dict[str, tuple[str, ...]] = {
    "unit": ("periods", "blocks"),
    "label": ("both", "period", "time"),
    "period_name": ("schedule", "ordinal"),
    "time_format": ("range", "start"),
    "density": ("standard", "compact", "comfortable"),
    "default_view_phone": ("free_slots", "free_week", "quick"),
}
_DESKTOP_VIEWS = ("grid_day", "grid_room_week", "free_slots", "free_week", "quick")
_BLOCK_MINUTES = (15, 30, 60)
_LENGTH_MAX = 8
_PERIOD_MAX = 30


def _int_in(value: Any, lo: int, hi: int, default: int) -> int:
    return max(lo, min(hi, value)) if isinstance(value, int) and not isinstance(value, bool) else default


async def slot_display(db: DB) -> dict[str, Any]:
    """The administrator's slot display (docs/design/v3/slot-display.md §3), sanitised: PUT /settings stores ``extra``
    as given, so a value a surface cannot draw falls back to its default here (one read path for every surface)."""
    raw = {
        key[len(SLOT_DISPLAY_PREFIX) :]: await runtime_settings.get_value(db, key)
        for key in runtime_settings.SPECS
        if key.startswith(SLOT_DISPLAY_PREFIX)
    }
    out: dict[str, Any] = {}
    for name, allowed in _SLOT_CHOICES.items():
        value = str(raw.get(name) or "").strip().lower()
        out[name] = value if value in allowed else runtime_settings.SPECS[SLOT_DISPLAY_PREFIX + name].default
    block = raw.get("block_minutes")
    out["block_minutes"] = block if block in _BLOCK_MINUTES else 30
    first = _int_in(raw.get("first_period"), 0, _PERIOD_MAX, 0)
    last = _int_in(raw.get("last_period"), 0, _PERIOD_MAX, 0)
    if first and last and first > last:  # an impossible window shows every period rather than none
        first = last = 0
    out["first_period"], out["last_period"] = first, last
    out["hide_short"] = bool(raw.get("hide_short"))
    out["hide_weekend"] = bool(raw.get("hide_weekend"))
    out["user_override"] = bool(raw.get("user_override"))
    view = str(raw.get("default_view_desktop") or "").strip().lower()
    out["default_view_desktop"] = view if view in _DESKTOP_VIEWS else None  # None: the organisation's display type
    out["min_length"] = _int_in(raw.get("min_length"), 1, _LENGTH_MAX, 1)
    out["quick_span"] = max(out["min_length"], _int_in(raw.get("quick_span"), 1, _LENGTH_MAX, 1))
    return out


@router.get("/slot-display")
async def get_slot_display(db: DB, _: CurrentAccess) -> dict[str, Any]:
    """Read-only for every signed-in user (no maintenance gate: it is display configuration)."""
    return await slot_display(db)


def _person(u: User) -> str:
    """Display name: CRBS displayname (full_name), else first + last name, else username / e-mail."""
    full = " ".join(x for x in (u.firstname, u.lastname) if x)
    return u.full_name or full or u.username or u.email or f"#{u.id}"


async def _room_info(db: DB, room: Room) -> dict[str, Any]:
    group = await db.get(RoomGroup, room.room_group_id) if room.room_group_id else None
    owner = await db.get(User, room.owner_user_id) if room.owner_user_id else None
    building = await db.get(Building, room.building_id) if room.building_id else None
    # typed features (P10): CHECKBOX/BOOLEAN bool, SELECT option text, NUMBER number, MULTISELECT option texts
    catalogue = [f for f in await features.catalogue(db) if f.public is not False]
    typed = (await features.room_values(db, [room], catalogue))[room.id]
    fields = [
        {
            "field_id": f.id,
            "name": f.name,
            "type": f.type,
            "value": features.display(f, typed[f.id]),
            "unit": f.unit,
            "icon": f.icon,
        }
        for f in catalogue
    ]
    return {
        "id": room.id,
        "code": room.code,
        "name": room.display_name,
        "capacity": room.capacity,
        # reservation panel room details: exam seating, building and floor (rooms master data)
        "exam_capacity": room.exam_capacity,
        # owner report 2026-11-02 item 2: the faculty that alone may book the room (app/services/room_faculty.py)
        "owner_faculty_id": room.owner_faculty_id,
        "owner_faculty": await room_faculty.faculty_name(db, room.owner_faculty_id),
        "building": building.name if building else None,
        "building_code": building.code if building else None,
        "floor": room.floor,
        "tags": room.tags or [],
        "room_group_id": room.room_group_id,
        "group": group.name if group else None,
        "location": room.location,
        "owner_user_id": room.owner_user_id,
        "owner": _person(owner) if owner else None,
        "notes": room.notes,
        "icon": room.icon,
        "photo_url": room.photo_url,
        "fields": fields,
    }


@router.get("/rooms")
async def rooms(db: DB, access: Acc, room_group_id: int | None = None) -> list[dict[str, Any]]:
    out = await svc.visible_rooms(db, access)
    if room_group_id is not None:
        out = [r for r in out if (r.room_group_id or 0) == room_group_id]
    return [await _room_info(db, r) for r in out]


@router.get("/rooms/{room_id}")
async def room_detail(room_id: int, db: DB, access: Acc) -> dict[str, Any]:
    room = await db.get(Room, room_id)
    if room is None or not access.can_view_room(room):
        raise HTTPException(404, "room not found")
    return await _room_info(db, room)


async def _bookable_term(db: DB, access: Access, d: date) -> bool:
    try:
        await cal.resolve_term(db, d, None, view_all=access.can("system.view_all_sessions"))
    except cal.CalendarError:
        return False
    return True


@router.get("/dates")
async def dates(
    db: DB,
    access: Acc,
    term_id: int | None = None,
    from_: Annotated[date | None, Query(alias="from")] = None,
    to: date | None = None,
) -> dict[str, Any]:
    """Date picker data (CRBS ``Bookings::filter('date')``): each date with its timetable week (colours),
    holiday and whether it is open for bookings; at most one term's range."""
    t = await svc.today(db)
    if term_id is None and from_ is None and to is None and not await _bookable_term(db, access, t):
        # #162: "what day is it?" has an answer between two terms, too (my bookings, a room's booking list)
        return {"term_id": None, "today": t.isoformat(), "next_open": None, "weeks": [], "dates": []}
    try:
        # #10: with a term_id the date (``from`` or today) is a hint clamped into the term, never a refusal; without
        # one the date must be covered by a term (409 in both languages)
        info = await cal.resolve_term(
            db, from_ or t, term_id, view_all=access.can("system.view_all_sessions"), clamp=term_id is not None
        )
    except cal.CalendarError as exc:
        raise HTTPException(409, {"code": "calendar", "message": str(exc), **exc.texts}) from exc
    start = max(from_ or info.start, info.start)
    end = min(to or info.end, info.end)
    if (end - start).days > 400:
        raise HTTPException(422, "range too long")
    days = [start + timedelta(days=i) for i in range((end - start).days + 1)]
    infos = await date_infos(db, info, days)
    weeks = {
        w.id: {"id": w.id, "name": w.name, "bgcol": f"#{w.bgcol}", "fgcol": fgcol(w.bgcol)}
        for w in (await db.execute(select(TimetableWeek))).scalars()
    }
    # #276: the same answer as the grid and the room search: a weekday without periods or a day a rule closes for this
    # person (a blackout) is not open, with its reason. The rooms are read only when there is a rule to ask about
    taught = {
        int(x)
        for ds in (await db.execute(select(BookingPeriod.days).where(BookingPeriod.bookable.is_(True)))).scalars()
        for x in (ds or [])
    }
    may = await Bookable.load(db, access, info, t)
    rooms: list[Room] = []
    if await may.any_rules():
        rooms = await svc.visible_rooms(db, access)
        may.faculty_blocked = await room_faculty.restricted_room_ids(db, access, rooms)
    closed = {d: await may.day(d, rooms, taught) for d in infos}
    # HX12B-F02 / PER-F08: the first day from today one can book on (a Sunday opens on Monday), so a form's default
    # date finds rooms
    next_open = next((d for d in sorted(infos) if d >= t and closed[d] is None), None)
    return {
        "term_id": info.term.id,
        "today": t.isoformat(),
        "next_open": next_open.isoformat() if next_open else None,
        "weeks": list(weeks.values()),
        "dates": [
            {
                "date": d.isoformat(),
                "weekday": x.weekday,
                "term_week": x.term_week,
                "timetable_week_id": x.timetable_week_id,
                "holiday": x.holiday,
                "open": closed[d] is None,
                "reason": c.reason if (c := closed[d]) else None,
                "closed": c.as_dict() if c else None,
            }
            for d, x in infos.items()
        ],
    }


@router.get("/grid")
async def grid(
    db: DB,
    access: Acc,
    display: Literal["day", "room"] | None = None,
    date_: Annotated[date | None, Query(alias="date")] = None,
    term_id: int | None = None,
    room_group_id: int | None = None,
    room_id: int | None = None,
) -> dict[str, Any]:
    org = await get_group(db, "org")
    try:
        out = await svc.grid(
            db,
            access,
            display=display or org["displaytype"],
            d=date_,
            term_id=term_id,
            room_group_id=room_group_id,
            room_id=room_id,
            use_room_groups=org["use_room_groups"],
        )
    except cal.CalendarError as exc:
        raise HTTPException(409, {"code": "calendar", "message": str(exc), **exc.texts}) from exc
    return await _grid_extras(db, access, out)


async def _grid_extras(db: DB, access: Access, out: dict[str, Any]) -> dict[str, Any]:
    """CRBS grid details the reservation panel shows: the room owner under the room name
    (``col_room.php:14-20``) and, per booked slot, whether the viewer may cancel it (multi-select bulk
    cancel, ``slot/booked.php:66-90``)."""
    rooms: dict[int, Room] = {}
    for r in out["rooms"]:
        room = await db.get(Room, r["id"])
        owner = await db.get(User, room.owner_user_id) if room is not None and room.owner_user_id else None
        r["owner"] = _person(owner) if owner else None
        if room is not None:
            rooms[room.id] = room
    for slot in out["slots"]:
        b_out = slot.get("booking")
        if not b_out:
            continue
        b = await db.get(Booking, b_out["id"])
        room = rooms.get(slot["room_id"])
        b_out["can_cancel"] = bool(
            b is not None and room is not None and b.status == "BOOKED" and await svc.can_cancel(db, access, b, room)
        )
    return out


@router.get("/users")
async def booking_users(
    db: DB,
    access: Acc,
    q: str | None = None,
    limit: Annotated[int, Query(ge=1, le=1000)] = 500,
) -> list[dict[str, Any]]:
    """ "Booked by" choices for the create / edit forms (CRBS ``single_form.php:80-95``): active users by
    display name. Guarded by ``book_single.set_user`` / ``book_recur.set_user`` (role or any room ACL), so
    planners who may book for others need no ``setup.users``."""
    perms = ("book_single.set_user", "book_recur.set_user")
    if not any(p in access.perms for p in perms) and not any(
        p in acl for acl in (*access.acl_rooms.values(), *access.acl_groups.values()) for p in perms
    ):
        raise HTTPException(403, "requires book_single.set_user or book_recur.set_user")
    users = list((await db.execute(select(User).where(User.is_active.is_(True)))).scalars())

    rows = [{"id": u.id, "name": _person(u), "username": u.username} for u in users]
    if q:
        needle = n.tr_casefold(q)
        rows = [r for r in rows if needle in n.tr_casefold(f"{r['name']} {r['username'] or ''}")]
    rows.sort(key=lambda r: tr_sort_key(str(r["name"])))
    return rows[:limit]


# --- create ---------------------------------------------------------------------------------------


@router.post("", status_code=201)
async def create_booking(body: BookingIn, db: DB, access: Acc, response: Response) -> dict[str, Any]:
    """201 with the booking; 202 with ``status: PENDING`` when the room needs approval (P1)."""
    try:
        b = await svc.create_single(db, access, _single(body))
    except svc.BookingError as exc:
        raise _err(exc) from exc
    if b.status == "PENDING":
        response.status_code = 202
    out = await svc.booking_out(db, access, b, detail=True)
    out["audit_event_id"] = (await _create_events(db, [b.id])).get(b.id)
    return out


@router.post("/recurring/preview")
async def recurring_preview(body: RecurringIn, db: DB, access: Acc) -> dict[str, Any]:
    try:
        return svc.plan_out(await svc.plan_recurring(db, access, _recur(body)))
    except svc.BookingError as exc:
        raise _err(exc) from exc


@router.post("/recurring", status_code=201)
async def recurring_create(body: RecurringIn, db: DB, access: Acc, response: Response) -> dict[str, Any]:
    """201; 202 with ``status: PENDING`` when the room needs approval (P1)."""
    try:
        out = await svc.create_recurring(db, access, _recur(body))
    except svc.BookingError as exc:
        raise _err(exc) from exc
    if out.get("status") == "PENDING":
        response.status_code = 202
    return out


@router.post("/multi", status_code=201)
async def multi_select(body: SelectionIn, db: DB, access: Acc) -> dict[str, Any]:
    try:
        mb = await svc.create_selection(db, access, [{**s.model_dump(), "term_id": body.term_id} for s in body.slots])
        return await svc.selection_out(db, access, mb)
    except svc.BookingError as exc:
        raise _err(exc) from exc


@router.get("/multi/{mb_id}")
async def multi_get(mb_id: int, db: DB, access: Acc) -> dict[str, Any]:
    try:
        return await svc.selection_out(db, access, await svc.get_selection(db, access, mb_id))
    except svc.BookingError as exc:
        raise _err(exc) from exc


@router.delete("/multi/{mb_id}", status_code=204)
async def multi_delete(mb_id: int, db: DB, access: Acc) -> None:
    try:
        mb = await svc.get_selection(db, access, mb_id)
    except svc.BookingError as exc:
        raise _err(exc) from exc
    await db.delete(mb)
    await db.commit()


@router.post("/multi/{mb_id}/create")
async def multi_create(mb_id: int, body: MultiCreateIn, db: DB, access: Acc, response: Response) -> dict[str, Any]:
    choices: dict[int, dict[str, Any]] = {}
    for c in body.slots:
        d = c.model_dump(exclude_unset=True)
        d.pop("mbs_id", None)
        for k in ("recurring_start", "recurring_end"):
            if d.get(k) == "session":
                d.pop(k)
        if "notes" in d:
            d["notes"] = _notes(d["notes"])
        if c.instances is not None:
            d["instances"] = {i.date: {"action": i.action} for i in c.instances}
        else:
            d.pop("instances", None)
        choices[c.mbs_id] = d
    try:
        out = await svc.create_from_selection(
            db, access, mb_id, body.type, choices, body.dry_run, confirm_unpublished=body.confirm_unpublished
        )
    except svc.BookingError as exc:
        raise _err(exc) from exc
    # W3-SLOT: each created booking names its booking.create audit event, so "Geri al" is the real P7 undo
    created = [b for b in out.get("created", []) if isinstance(b, dict) and isinstance(b.get("id"), int)]
    if created:
        events = await _create_events(db, [b["id"] for b in created])
        for b in created:
            b["audit_event_id"] = events.get(b["id"])
    # T-R2-17 (c): like POST /bookings, a submission that became a request (approval-first, P1) answers 202
    if not body.dry_run and any(b.get("status") == "PENDING" for b in out.get("created", []) if isinstance(b, dict)):
        response.status_code = 202
    return out


# --- lists ----------------------------------------------------------------------------------------


@router.get("/mine")
async def mine(
    db: DB,
    access: ListAcc,
    from_: Annotated[date | None, Query(alias="from")] = None,
    to: date | None = None,
    status: Literal["BOOKED", "CANCELLED", "ALL"] = "BOOKED",
) -> list[dict[str, Any]]:
    rows = await svc.list_bookings(
        db, access, user_id=access.user_id, d_from=from_, d_to=to, status=None if status == "ALL" else status
    )
    return await closed_days.mark(db, rows)


@router.get("/dashboard")
async def dashboard(db: DB, access: ListAcc) -> dict[str, Any]:
    return await svc.dashboard(db, access)


@router.get("/owned-rooms")
async def owned_rooms(db: DB, access: ListAcc) -> list[dict[str, Any]]:
    t = await svc.today(db)
    out = []
    for room in (await db.execute(select(Room).where(Room.owner_user_id == access.user_id))).scalars():
        info = await _room_info(db, room)
        info["upcoming"] = await svc.list_bookings(db, access, room_ids=[room.id], d_from=t)
        out.append(info)
    return out


@router.get("/departments/{department_id}/rooms")
async def department_rooms(
    department_id: int,
    db: DB,
    access: Acc,
    term_id: int | None = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 12,
) -> dict[str, Any]:
    """Rooms a department (programme) uses most in a session, for the reservation panel's department
    view: its active bookings plus its weekly classes in the published timetable, counted per room.
    Only bookable rooms the caller may view are listed (same set as the grid)."""
    dep = await db.get(Program, department_id)
    if dep is None:
        raise HTTPException(404, "department not found")
    if term_id is not None:
        term = await db.get(Term, term_id)
        info = await term_info(db, term) if term else None
        if info is None:
            raise HTTPException(404, "session not found")
    else:
        try:
            info = await cal.resolve_term(
                db, await svc.today(db), None, view_all=access.can("system.view_all_sessions")
            )
        except cal.CalendarError as exc:
            raise HTTPException(409, {"code": "calendar", "message": str(exc), **exc.texts}) from exc
    booked: dict[int, int] = {
        int(rid): int(cnt)
        for rid, cnt in await db.execute(
            select(Booking.room_id, func.count(Booking.id))
            .where(
                Booking.department_id == department_id,
                Booking.status == "BOOKED",
                Booking.date.between(info.start, info.end),
            )
            .group_by(Booking.room_id)
        )
    }
    # classes: published-timetable meetings of the department's sections (solver runs link the meeting
    # request; imported boards carry only course codes, matched to the department's courses this term)
    sections = {
        int(sid): code
        for sid, code in await db.execute(
            select(Section.id, Course.code)
            .join(Course, Course.id == Section.course_id)
            .where(Section.term_id == info.term.id, Section.program_id == department_id)
        )
    }
    codes = set(sections.values())
    classes: dict[int, int] = {}
    runs = select(ScheduleRun.id).where(ScheduleRun.term_id == info.term.id, ScheduleRun.is_active.is_(True))
    q = (
        select(Assignment.room_ids, Assignment.course_codes, MeetingRequest.section_id)
        .outerjoin(MeetingRequest, MeetingRequest.id == Assignment.meeting_request_id)
        .where(Assignment.run_id.in_(runs), Assignment.archived.is_(False))
    )
    for room_ids, course_codes, section_id in await db.execute(q):
        ours = section_id in sections if section_id is not None else bool(codes.intersection(course_codes or []))
        if not ours:
            continue
        for rid in {int(r) for r in room_ids or []}:
            classes[rid] = classes.get(rid, 0) + 1
    visible = await svc.visible_rooms(db, access)
    used = [r for r in visible if booked.get(r.id) or classes.get(r.id)]
    used.sort(key=lambda r: (-(booked.get(r.id, 0) + classes.get(r.id, 0)), tr_sort_key(r.display_name or r.code)))
    return {
        "department": {"id": dep.id, "name": dep.name},
        "term_id": info.term.id,
        "rooms": [
            {
                "room_id": r.id,
                "code": r.code,
                "name": r.display_name,
                "room_group_id": r.room_group_id,
                "capacity": r.capacity,
                "bookings": booked.get(r.id, 0),
                "classes": classes.get(r.id, 0),
            }
            for r in used[:limit]
        ],
    }


@router.get("/conflicts", dependencies=[Depends(require_permission("planning.view"))])
async def conflicts(db: DB, access: Acc, term_id: int | None = None) -> list[dict[str, Any]]:
    return await svc.conflicts_with_timetable(db, term_id)


@router.get("/export.csv")
async def export_csv(
    db: DB,
    access: Acc,
    term_id: int | None = None,
    room_group_id: int | None = None,
    include_cancelled: bool = False,
    mine: bool = False,
    lang: str | None = None,
) -> Response:
    """CSV of every booking (``system.export_bookings``) or, with ``mine=1`` (FLT R4 #85), of the caller's own
    bookings: the session is enough, the rows are those of ``GET /bookings/mine``. ``lang=tr`` writes a Turkish header
    row; the own export follows the booker's profile language when ``lang`` is not given."""
    if not mine and not access.can("system.export_bookings"):
        raise forbidden("system.export_bookings")
    term: Term | None = None
    if term_id is not None:
        term = await db.get(Term, term_id)
        if term is None:
            raise problem(404, "term_not_found", f"Dönem bulunamadı ({term_id})", f"term {term_id} not found")
    if mine and lang is None:
        lang = access.user.language
    text = await export.export_csv(
        db,
        term_id=term_id,
        room_group_id=room_group_id,
        include_cancelled=include_cancelled,
        user_id=access.user_id if mine else None,
        lang=lang,
    )
    name = ("my-bookings" if mine else "bookings") + (f"-{term.code}" if term is not None else "") + ".csv"
    return Response(
        text.encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{name}"'},
    )


# --- iCalendar --------------------------------------------------------------------------------------


def _ics(text: str, name: str) -> Response:
    return Response(
        text.encode("utf-8"),
        media_type="text/calendar; charset=utf-8",
        headers={"Content-Disposition": f'inline; filename="{name}"'},
    )


@router.get("/feed/user.ics")
async def my_feed(db: DB, access: ListAcc) -> Response:
    u = access.user
    return _ics(
        await export.ics_feed(db, access, title=f"SmartSched – {u.full_name or u.username or u.email}", user_id=u.id),
        "bookings.ics",
    )


@router.get("/feed/room/{room_id}.ics")
async def room_feed(room_id: int, db: DB, access: ListAcc) -> Response:
    room = await db.get(Room, room_id)
    if room is None or not access.can_view_room(room):
        raise HTTPException(404, "room not found")
    return _ics(
        await export.ics_feed(db, access, title=f"SmartSched – {room.display_name}", room_id=room.id),
        f"{room.code}.ics",
    )


@router.post("/feed/token")
async def rotate_feed_token(db: DB, access: Acc) -> dict[str, Any]:
    """New secret for calendar subscriptions; every older link of the user stops working (= ``POST
    /calendar/feeds/reset``, docs/product/calendar-sync-api.md). Only the token's SHA-256 is stored."""
    from app.api.v1.calendar_sync import consent_refused
    from app.services import calendar_feeds, kvkk

    try:
        row, tok = await calendar_feeds.reset_tokens(db, access.user)
    except kvkk.KvkkError as exc:  # consent gates: calendar_sync consent while sync is on
        raise consent_refused(exc) from exc
    await db.commit()
    urls = await calendar_feeds.url_templates(db, tok)
    return {
        "token": tok,
        "user_feed": f"/api/v1/ics/{tok}/user.ics",
        "room_feed": f"/api/v1/ics/{tok}/room/{{room_id}}.ics",
        **calendar_feeds.token_out(row),
        "urls": urls,
        "subscribe": calendar_feeds.subscribe_links(urls["mine"]),
    }


@ics_router.get("/{token}/user.ics")
async def token_user_feed(token: str, request: Request, db: DB) -> Response:
    from app.api.v1 import calendar_sync

    return await calendar_sync.serve_feed(request, db, token, "mine", None)


@ics_router.get("/{token}/room/{room_id}.ics")
async def token_room_feed(token: str, room_id: int, request: Request, db: DB) -> Response:
    from app.api.v1 import calendar_sync

    return await calendar_sync.serve_feed(request, db, token, "room", room_id)


# --- one booking (keep these after the fixed paths above) -------------------------------------------


async def _booking(db: DB, access: Access, booking_id: int) -> Booking:
    b = await db.get(Booking, booking_id)
    if b is None:
        raise HTTPException(404, "booking not found")
    room = await db.get(Room, b.room_id)
    if room is None or not (access.can_view_room(room) or svc.is_owner(access, b)):
        raise HTTPException(404, "booking not found")
    return b


@router.get("/{booking_id}")
async def get_booking(booking_id: int, db: DB, access: Acc) -> dict[str, Any]:
    b = await _booking(db, access, booking_id)
    out = await svc.booking_out(db, access, b, detail=True)
    out["room"] = await _room_info(db, await db.get(Room, b.room_id))  # type: ignore[arg-type]
    if b.department_id:
        dep = await db.get(Program, b.department_id)
        out["department_name"] = dep.name if dep else None
    return out


@router.get("/{booking_id}/series")
async def get_series(booking_id: int, db: DB, access: Acc) -> list[dict[str, Any]]:
    b = await _booking(db, access, booking_id)
    if not b.series_id:
        raise HTTPException(404, "not a recurring booking")
    rows = (await db.execute(select(Booking).where(Booking.series_id == b.series_id).order_by(Booking.date))).scalars()
    return [await svc.booking_out(db, access, x) for x in rows]


@router.put("/{booking_id}")
async def update_booking(
    booking_id: int, body: UpdateIn, db: DB, access: Acc, scope: Literal["one", "future", "all"] = "one"
) -> list[dict[str, Any]]:
    await _booking(db, access, booking_id)
    data = body.model_dump(exclude_unset=True)
    if "notes" in data:
        try:
            data["notes"] = _notes(data["notes"])
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
    if not data:
        raise HTTPException(422, "nothing to change")
    try:
        rows = await svc.update(db, access, booking_id, scope, data)
    except svc.BookingError as exc:
        raise _err(exc) from exc
    return [await svc.booking_out(db, access, b) for b in rows]


@router.post("/{booking_id}/cancel")
async def cancel_booking(booking_id: int, body: CancelIn, db: DB, access: Acc) -> dict[str, Any]:
    await _booking(db, access, booking_id)
    try:
        ids = await svc.cancel(db, access, booking_id, body.scope, n.clean_text(body.reason) if body.reason else None)
    except svc.BookingError as exc:
        raise _err(exc) from exc
    return {"cancelled": ids}


@router.post("/cancel-multi")
async def cancel_many(body: CancelManyIn, db: DB, access: Acc) -> dict[str, Any]:
    return await svc.cancel_many(db, access, body.booking_ids, n.clean_text(body.reason) if body.reason else None)
