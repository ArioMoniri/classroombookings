from __future__ import annotations

from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy import delete, select

from app.api.deps import DB, Planner, require_permission
from app.core.config import get_settings
from app.core.images import check_image
from app.core.safe_files import UnsafeFileError, read_upload
from app.importers import normalize as n
from app.models import Building, Room, RoomAcl, RoomGroup, User
from app.schemas.catalog import BuildingIn, BuildingOut, RoomIn, RoomOut, RoomUpdate
from app.services.room_groups import building_of_group
from app.services.rooms_features import keep_option_tags

PHOTO_MAX_BYTES = 10 * 1024 * 1024

router = APIRouter(tags=["rooms"])
#: CRBS ``setup/rooms/Rooms::add`` / ``delete``: a room administrator (``setup.rooms``) creates and deletes rooms
#: from Admin -> Rooms; the planning office keeps ``planning.edit`` (UI gap audit 2026-10-08 #4)
RoomsEditor = Annotated[User, Depends(require_permission("planning.edit", "setup.rooms"))]
#: HB-23d UX-03: a room administrator (setup.rooms) reads the list too: the room-master import diffs against it.
#: #34 (flow-loop round 2): so does a booking-side user with ``room.view`` ("Salonları ve rezervasyonlarını görme",
#: the Teacher role): a room's public details, the room list and the buildings (the room page, the find-room result
#: cards); the writes keep ``RoomsEditor``. ``RoomOut`` carries no ACL or account data, so nothing is dropped.
RoomsPublicReader = Annotated[User, Depends(require_permission("planning.view", "setup.rooms", "room.view"))]


@router.get("/buildings", response_model=list[BuildingOut])
async def list_buildings(db: DB, _: RoomsPublicReader) -> list[Building]:
    return list((await db.execute(select(Building).order_by(Building.code))).scalars())


@router.post("/buildings", response_model=BuildingOut, status_code=201)
async def create_building(body: BuildingIn, db: DB, _: Planner) -> Building:
    b = Building(code=body.code.upper(), name=body.name)
    db.add(b)
    await db.commit()
    await db.refresh(b)
    return b


async def _out(db: DB, *rooms: Room) -> list[RoomOut]:
    """The rooms with the block that every view names (#288)."""
    codes = {i: c for i, c in (await db.execute(select(Building.id, Building.code))).all()}
    out = [RoomOut.model_validate(r) for r in rooms]
    for room in out:
        room.building_code = codes.get(room.building_id or 0) or room.code[:1].upper() or None
    return out


@router.get("/rooms", response_model=list[RoomOut])
async def list_rooms(
    db: DB,
    _: RoomsPublicReader,
    building: str | None = None,
    bookable: bool | None = None,
    search: str | None = None,
) -> list[RoomOut]:
    q = select(Room).order_by(Room.code)
    if bookable is not None:
        q = q.where(Room.is_bookable.is_(bookable))
    rooms = list((await db.execute(q)).scalars())
    if search:
        s = n.tr_casefold(search).replace(" ", "")
        rooms = [r for r in rooms if s in n.tr_casefold(r.code) or s in n.tr_casefold(r.display_name).replace(" ", "")]
    out = await _out(db, *rooms)
    return [r for r in out if (r.building_code or "") == building.upper()] if building else out


@router.post("/rooms", response_model=RoomOut, status_code=201)
async def create_room(body: RoomIn, db: DB, _: RoomsEditor) -> RoomOut:
    codes = n.parse_room_codes(body.code)
    code = codes[0] if codes else n.tr_upper(body.code).replace(" ", "")
    if (await db.execute(select(Room).where(Room.code == code))).scalar_one_or_none():
        raise HTTPException(status.HTTP_409_CONFLICT, "room code exists")
    data = body.model_dump(exclude={"create_building", "room_group_id"})
    data["code"] = code
    data["display_name"] = body.display_name or n.display_room_code(code)
    if data.get("building_id") is None and body.room_group_id is not None:
        group = await db.get(RoomGroup, body.room_group_id)
        block = await building_of_group(db, group.name) if group is not None else None
        data["building_id"] = block.id if block is not None else None
    if data.get("building_id") is None and code[:1].isalpha():
        b = (await db.execute(select(Building).where(Building.code == code[:1]))).scalar_one_or_none()
        if b is None and not body.create_building:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                {
                    "code": "building_missing",
                    "message": f"there is no building {code[:1]} yet; it would be created with this room",
                    "message_tr": f"{code[:1]} Blok listede yok; bu derslikle birlikte eklenecek.",
                    "message_en": f"There is no block {code[:1]} yet; it will be added with this room.",
                },
            )
        if b is None:
            b = Building(code=code[:1], name=f"{code[:1]} Blok")
            db.add(b)
            await db.flush()
        data["building_id"] = b.id
    room = Room(**data)
    db.add(room)
    await db.commit()
    await db.refresh(room)
    return (await _out(db, room))[0]


async def _room(db: DB, room_id: int) -> Room:
    room = await db.get(Room, room_id)
    if room is None:
        raise HTTPException(404, "room not found")
    return room


@router.get("/rooms/{room_id}", response_model=RoomOut)
async def get_room(room_id: int, db: DB, _: RoomsPublicReader) -> RoomOut:
    return (await _out(db, await _room(db, room_id)))[0]


@router.put("/rooms/{room_id}", response_model=RoomOut)
async def update_room(room_id: int, body: RoomUpdate, db: DB, _: RoomsEditor) -> RoomOut:
    from app.importers.catalog import MASTER_ATTRS, mark_master

    room = await _room(db, room_id)
    data = body.model_dump(exclude_unset=True)
    if data.get("tags") is not None:
        data["tags"] = keep_option_tags(room, data["tags"])
    edited = [k for k in MASTER_ATTRS if k in data and data[k] is not None and data[k] != getattr(room, k)]
    for k, v in data.items():
        if k == "display_name" and not v:  # no name of its own: the code as people write it
            v = n.display_room_code(room.code)
        setattr(room, k, v)
    mark_master(room, *edited)  # RF-06: the next workbook import keeps what the admin set
    await db.commit()
    await db.refresh(room)
    return (await _out(db, room))[0]


@router.delete("/rooms/{room_id}", status_code=204)
async def delete_room(room_id: int, db: DB, _: RoomsEditor) -> None:
    """Refused while bookings point at the room (audit B16: ``ON DELETE CASCADE`` would erase their history
    and nobody would be told); make the room not bookable instead, or cancel its bookings first."""
    from sqlalchemy import func

    from app.models import Booking

    room = await _room(db, room_id)
    rows = (
        await db.execute(
            select(Booking.status, func.count(Booking.id)).where(Booking.room_id == room.id).group_by(Booking.status)
        )
    ).all()
    counts = {st: int(c) for st, c in rows}
    if counts:
        active = counts.get("BOOKED", 0)
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            {
                "code": "room_has_bookings",
                "message": f"{room.display_name} has {sum(counts.values())} booking(s) ({active} active); "
                "set it not bookable instead of deleting it",
                "active_bookings": active,
                "bookings": sum(counts.values()),
            },
        )
    # CRBS ``Rooms_model::delete`` drops the room's ACL entries. SQLite gives the highest deleted id to the next
    # room, so a leftover row would hand this room's permissions to an unrelated new room.
    await db.execute(delete(RoomAcl).where(RoomAcl.entity_type == "room", RoomAcl.entity_id == room.id))
    await db.delete(room)
    await db.commit()


@router.post("/rooms/{room_id}/photo", response_model=RoomOut)
async def upload_photo(room_id: int, db: DB, _: RoomsEditor, file: UploadFile = File(...)) -> RoomOut:
    room = await _room(db, room_id)
    ext = Path(file.filename or "photo.jpg").suffix.lower() or ".jpg"
    if ext not in {".jpg", ".jpeg", ".png", ".webp", ".gif"}:
        raise HTTPException(400, "unsupported image type")
    try:
        data = await read_upload(file, PHOTO_MAX_BYTES)
    except UnsafeFileError as exc:
        raise HTTPException(exc.status, exc.message) from exc
    problem = check_image(data, ext, file.content_type)
    if problem:
        raise HTTPException(400, problem)
    target_dir = Path(get_settings().upload_dir) / "rooms"
    target_dir.mkdir(parents=True, exist_ok=True)
    for old in target_dir.glob(f"{room.id}.*"):
        old.unlink(missing_ok=True)
    target = target_dir / f"{room.id}{ext}"
    target.write_bytes(data)
    room.photo_url = f"/uploads/rooms/{room.id}{ext}"
    await db.commit()
    await db.refresh(room)
    return (await _out(db, room))[0]
