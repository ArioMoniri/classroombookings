"""Waiting list of full slots (W3E-23): the caller's own rows only. ``app.services.booking_waits`` has the rules."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Response

from app.api.deps import DB
from app.api.v1.bookings import Acc, _err
from app.schemas.booking_waits import TakeIn, TakeOut, WaitIn, WaitOut
from app.services import booking_waits as svc
from app.services.bookings import BookingError

router = APIRouter(prefix="/bookings/waits", tags=["bookings"])


@router.get("", response_model=list[WaitOut])
async def list_mine(db: DB, access: Acc) -> list[dict[str, Any]]:
    """The caller's open waits, running offers first."""
    return await svc.mine(db, access)


@router.post("", status_code=201, response_model=WaitOut)
async def join(body: WaitIn, db: DB, access: Acc, response: Response) -> dict[str, Any]:
    """Wait for a full slot; 200 when the caller already waits for it. 409 ``room_free``, ``wait_limit``,
    ``cannot_wait``, ``closed`` or ``past`` when waiting makes no sense."""
    try:
        row, created = await svc.join(db, access, svc.JoinIn(**body.model_dump()))
    except BookingError as exc:
        raise _err(exc) from exc
    if not created:
        response.status_code = 200
    return await svc.out(db, row)


@router.delete("/{wait_id}", status_code=204)
async def leave(wait_id: int, db: DB, access: Acc) -> None:
    try:
        await svc.leave(db, access, wait_id)
    except BookingError as exc:
        raise _err(exc) from exc


@router.post("/{wait_id}/take", status_code=201, response_model=TakeOut)
async def take(wait_id: int, body: TakeIn, db: DB, access: Acc, response: Response) -> dict[str, Any]:
    """Take the offered room: 201 booked, 202 when it became a request. 409 ``slot_taken`` (the place in line stays)
    or ``offer_over``."""
    try:
        rows = await svc.take(db, access, wait_id, confirm_unpublished=body.confirm_unpublished)
    except BookingError as exc:
        raise _err(exc) from exc
    pending = any(b.status == "PENDING" for b in rows)
    if pending:
        response.status_code = 202
    return {"status": "PENDING" if pending else "BOOKED", "booking_ids": [b.id for b in rows]}
