"""An exam larger than the room the planner chose, said in one sentence everywhere (FL-R14-ADM-002).

The owner's order stays "locks first, then priority": the planner's own room is kept and nothing refuses it. But the
class list, the inspector and the run report must all name it, and say who chose the room."""

from __future__ import annotations

from collections.abc import Iterable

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
