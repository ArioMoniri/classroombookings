"""The room types a rule can name (#284): the tags that rooms really carry, with their label and the number of rooms.

Booking rules, approval rules and approver scopes compare a tag with ``rooms.tags``. A person writes the label
("Bilgisayar laboratuvarı"), the rooms carry the code (``PC``): :func:`resolve` turns the one into the other and
refuses a type no room has, so a rule that can never apply is not saved."""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.importers import normalize as n
from app.models.catalog import Room
from app.services import room_needs
from app.services.rooms_features import TAG_SYNONYMS, ascii_upper, tag_text


@dataclass(frozen=True)
class RoomType:
    tag: str
    tr: str
    en: str
    rooms: int

    def as_dict(self) -> dict[str, Any]:
        return {"tag": self.tag, "label_tr": self.tr, "label_en": self.en, "rooms": self.rooms}


class UnknownRoomType(Exception):
    """No room has the type; ``tr`` / ``en`` name the ones that exist."""

    def __init__(self, text: str, types: list[RoomType]) -> None:
        super().__init__(text)
        have_tr = ", ".join(f"{t.tr} ({t.rooms})" for t in types)
        have_en = ", ".join(f"{t.en} ({t.rooms})" for t in types)
        self.tr = f"“{text}” türünde derslik yok, bu yüzden kural hiçbir dersliğe uygulanmaz. " + (
            f"Derslik türleri: {have_tr}."
            if types
            else "Henüz hiçbir dersliğin türü yok; önce derslik özelliklerini girin."
        )
        self.en = f"No room has the type “{text}”, so the rule would apply to no room. " + (
            f"Room types: {have_en}." if types else "No room has a type yet; enter the room features first."
        )


def _key(text: str) -> str:
    return " ".join(ascii_upper(n.clean_text(text) or "").replace("_", " ").split())


async def room_types(session: AsyncSession) -> list[RoomType]:
    """Every tag of the rooms, the most frequent first."""
    count: Counter[str] = Counter()
    for tags in (await session.execute(select(Room.tags))).scalars():
        count.update({str(t) for t in tags or [] if t})
    labels = await room_needs.labels(session) if count else {}
    rows = []
    for tag, rooms in count.items():
        tr, en = tag_text(tag, labels)
        rows.append(RoomType(tag, tr, en, rooms))
    return sorted(rows, key=lambda t: (-t.rooms, t.tr))


def find(text: str, types: list[RoomType]) -> str | None:
    """The code of the type ``text`` names: the code itself, its label in either language, or a word for it."""
    want = _key(text)
    if not want:
        return None
    for t in types:
        if _key(t.tag) == want:
            return t.tag
    for t in types:
        if want in {_key(t.tr), _key(t.en), *(_key(w) for w in TAG_SYNONYMS.get(t.tag, ()))}:
            return t.tag
    return None


async def resolve(session: AsyncSession, text: str, *, keep: str | None = None) -> str:
    """The code to store. ``keep``: the tag the rule already has; it stays as it is even when no room has it any
    more (an unrelated change of an old rule must not be refused; the list warns about it)."""
    if keep and text == keep:
        return keep
    types = await room_types(session)
    tag = find(text, types)
    if tag is None:
        raise UnknownRoomType(text, types)
    return tag


def rooms_with(tag: str | None, types: list[RoomType]) -> int:
    return next((t.rooms for t in types if t.tag == tag), 0)
