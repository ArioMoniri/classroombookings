"""An exam larger than the room the planner chose, said in one sentence everywhere (FL-R14-ADM-002).

The owner's order stays "locks first, then priority": the planner's own room is kept and nothing refuses it. But the
class list, the inspector and the run report must all name it, and say who chose the room."""

from __future__ import annotations

import re
from collections.abc import Callable, Iterable

from app.models import ExamRequest


def ids(raw: Iterable[object] | None) -> set[int]:
    return {int(str(r)) for r in raw or []}


def planner_room(ex: ExamRequest | None, room_ids: Iterable[object] | None) -> bool:
    """The exam sits exactly in the rooms its LOCKED list row names."""
    return (
        ex is not None
        and ex.status == "LOCKED"
        and bool(ex.definitive_room_ids)
        and (ids(ex.definitive_room_ids) == ids(room_ids))
    )


def sentence(seats: object, students: object, *, planner: bool) -> dict[str, str]:
    return {
        "tr": f"Sınav kapasitesi aşılıyor: {seats} yer, {students} öğrenci"
        + ("; dersliği planlayıcı seçti" if planner else ""),
        "en": f"Over the exam capacity: {seats} seats, {students} students"
        + ("; the planner chose the room" if planner else ""),
    }


def reason_sentence(reason: str, room_name: Callable[[str], str] = str) -> dict[str, str] | None:
    """The grid's seat flags (``services/grid.py``: "seats: A204 90 > 74", "capacity: 90 > 74") of an exam as a
    sentence; ``room_name`` turns the room's code into the name people read. ``None``: another flag."""
    m = re.fullmatch(r"seats: (.+) (\d+) > (\d+)", reason)
    if m:
        room, need, seats = room_name(m[1]), m[2], m[3]
        return {
            "tr": f"{room} dersliğinde bu saatteki sınavlar {need} öğrenci, sınav kapasitesi {seats} yer",
            "en": f"The exams in {room} at this time have {need} students, for {seats} exam seats",
        }
    m = re.fullmatch(r"capacity: (\d+) > (\d+)", reason)
    return sentence(m[2], m[1], planner=False) if m else None
