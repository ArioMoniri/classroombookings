"""What a class may ask of its room, by the room feature catalogue (P19-T5).

One system for both sides, the typed features of :mod:`app.services.rooms_features`: a feature with a solver tag *is*
that tag on ``rooms.tags``, and a request that needs it carries the same tag in ``requested_tags``. A choice feature
(SELECT / MULTISELECT, e.g. "Yazılım") gives one tag per option (``SOFTWARE:JASP``), so a room with SPSS does not
satisfy a class that needs JASP.

A need chosen on the class is a Must, like the PC lab always was (free text of the lists still gives soft rules only,
:mod:`app.importers.preference_rules`). Not enforced: ``LAB`` and ``AMPHI``, which the importers read out of the venue
cell and which were never more than a record, ``TIP``, which has its own rule (who may use a medicine room), and a tag
the catalogue does not have any more. An accessibility need is always enforced, catalogue or not, and reaches the solver
as ``ACCESSIBLE``, the one tag a planner's lock never waives (policy Q4, ``app.solver.domains.NEVER_WAIVED_TAGS``)."""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass, replace

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import RoomCustomField
from app.models.catalog import Room
from app.services import rooms_features as rf
from app.solver import model as sm

#: tags a request may carry that never bind the solver's choice of room by themselves
RECORD_ONLY = frozenset({"LAB", "AMPHI", "AMFI", "TIP"})
#: a step-free need, as the catalogue and as the solver call it
ACCESS_TAGS = frozenset({"STEP_FREE", "ACCESSIBLE"})
SOLVER_ACCESS = "ACCESSIBLE"


@dataclass(frozen=True)
class Need:
    tag: str
    label: str
    category: str | None = None


async def needs(session: AsyncSession) -> list[Need]:
    """Every need a class can carry, in the order of the catalogue."""
    fields = (
        await session.execute(select(RoomCustomField).order_by(RoomCustomField.pos, RoomCustomField.id))
    ).scalars()
    out: dict[str, Need] = {}
    for f in fields:
        for tag, label in rf.field_tags(f):
            if tag not in RECORD_ONLY:
                out.setdefault(tag, Need(tag, label, f.category))
    return list(out.values())


async def needs_with_rooms(session: AsyncSession) -> list[dict[str, object]]:
    """The needs with the number of bookable rooms that meet them (0 = the class could not be placed)."""
    tags = [
        set(t or []) for t in (await session.execute(select(Room.tags).where(Room.is_bookable.is_(True)))).scalars()
    ]
    return [
        {"tag": x.tag, "label": x.label, "category": x.category, "rooms": sum(1 for t in tags if x.tag in t)}
        for x in await needs(session)
    ]


async def labels(session: AsyncSession) -> dict[str, str]:
    """Solver tag -> the feature's name, for messages ("Yazılım: JASP")."""
    out = {x.tag: x.label for x in await needs(session)}
    if "STEP_FREE" in out:
        out.setdefault(SOLVER_ACCESS, out["STEP_FREE"])
    return out


async def enforced_tags(session: AsyncSession) -> frozenset[str]:
    return frozenset({"PC", *ACCESS_TAGS, *(x.tag for x in await needs(session))})


def required(tags: Iterable[str], enforced: frozenset[str]) -> frozenset[str]:
    """``Event.required_tags`` of a request's tags."""
    binding = {str(t) for t in tags} & enforced
    if binding & ACCESS_TAGS:
        binding = (binding - ACCESS_TAGS) | {SOLVER_ACCESS}
    return frozenset(binding)


def with_access(rooms: tuple[sm.Room, ...], events: Iterable[sm.Event]) -> tuple[sm.Room, ...]:
    """Step-free rooms carry the solver's accessibility tag when some class needs it (else nothing changes)."""
    if not any(SOLVER_ACCESS in e.required_tags for e in events):
        return rooms
    return tuple(replace(r, tags=r.tags | {SOLVER_ACCESS}) if r.tags & ACCESS_TAGS else r for r in rooms)


__all__ = [
    "ACCESS_TAGS",
    "RECORD_ONLY",
    "Need",
    "enforced_tags",
    "labels",
    "needs",
    "needs_with_rooms",
    "required",
    "with_access",
]
