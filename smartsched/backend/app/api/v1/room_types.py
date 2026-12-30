"""``GET /room-types`` (#284): the types that rooms really have, for the forms that make a rule for a room type."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends

from app.api.deps import DB, require_permission
from app.models import User
from app.services.room_types import room_types

router = APIRouter(prefix="/room-types", tags=["rooms"])
RuleMaker = Annotated[User, Depends(require_permission("setup.settings", "setup.rooms_acl", "setup.users"))]


@router.get("")
async def list_room_types(db: DB, _: RuleMaker) -> list[dict[str, Any]]:
    """``[{tag, label_tr, label_en, rooms}]``, the most frequent first."""
    return [t.as_dict() for t in await room_types(db)]
