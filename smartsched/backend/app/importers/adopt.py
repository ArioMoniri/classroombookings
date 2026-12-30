"""Hand-made rows and the file row that names the same class (L740).

A planner may type a class before its list arrives: a section and its meetings keyed ``MAN:<uuid>``. When a file row
names the same class - the same course, programme and section label in the term - the hand-made section takes the
file's identity instead of getting a twin. Ids stay, so drafts, pins, rules and placed classes keep pointing at it.

What the planner typed counts as a planner edit: :func:`planning_list._merge` gets an import snapshot that says "the
earlier import knew nothing here", so typed values are kept (or the file's are taken with ``on_conflict="take"``),
differences are reported as conflicts, and blanks are filled from the file.

Only that one exact match is joined without asking. A class of the same course that could be it (two match, or the
programme or section is not the same) is offered in the review (:meth:`HandMadeSections.near`; :func:`class_key` names
the file's class in the answer) and otherwise only reported.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.importers import normalize as n
from app.importers.identity import plain
from app.models import Course, ImportedSnapshot, MeetingRequest, Section

MAN_PREFIX = "MAN:"

#: the parts of one room request: a typed request is kept or replaced as a whole, never mixed with the file's
_REQUEST = ("requested_room_text", "requested_room_ids", "requested_building", "requested_tags")


def is_hand_made(source_key: str | None) -> bool:
    return (source_key or "").startswith(MAN_PREFIX)


def class_key(course_code: str | None, program: Any, label: str | None) -> str:
    """A class as a file names it (course, programme text, section): the same key in the review and at the commit."""
    parsed = n.canon_program(program)
    return "|".join((n.course_key(course_code or ""), parsed.canonical if parsed else "", n.tr_casefold(label or "")))


class HandMadeSections:
    """The term's active hand-made sections by course and label. ``take`` hands each one out once. ``joins``: the
    reviewer's answers, :func:`class_key` -> id of the hand-made section that is this class."""

    def __init__(self, rows: Iterable[tuple[Section, str]], joins: Mapping[str, int] | None = None) -> None:
        self._by_class: dict[tuple[str, str], list[Section]] = {}
        self._joins: dict[str, Section] = {}
        wanted = {sid: key for key, sid in (joins or {}).items()}
        for sec, code in rows:
            if sec.id in wanted:  # kept for the class the reviewer named
                self._joins[wanted[sec.id]] = sec
                continue
            self._by_class.setdefault((n.course_key(code), n.tr_casefold(sec.label or "")), []).append(sec)

    @classmethod
    async def load(
        cls, session: AsyncSession, term_id: int, joins: Mapping[str, int] | None = None
    ) -> HandMadeSections:
        q = (
            select(Section, Course.code)
            .join(Course, Course.id == Section.course_id)
            .where(Section.term_id == term_id, Section.archived.is_(False), Section.source_key.like(f"{MAN_PREFIX}%"))
            .order_by(Section.id)
        )
        return cls([(sec, str(code)) for sec, code in (await session.execute(q)).all()], joins)

    def take(
        self, course_code: str | None, program_id: int | None, label: str | None, program: Any = None
    ) -> Section | None:
        """The one hand-made section of this class. A section typed without a programme matches any programme; when two
        would match, none is taken (a guess could attach the row to the wrong class). ``program``: the file's text,
        for the reviewer's answers."""
        joined = self._joins.pop(class_key(course_code, program, label), None)
        if joined is not None:
            joined.label = label or joined.label
            return joined
        found = self._by_class.get((n.course_key(course_code or ""), n.tr_casefold(label or "")), [])
        hits = [s for s in found if s.program_id == program_id] or [s for s in found if s.program_id is None]
        if len(hits) != 1:
            return None
        found.remove(hits[0])
        return hits[0]

    def near(self, course_code: str | None, label: str | None) -> list[Section]:
        """The sections left that could be this class: the same course, and the same section label or none on one side
        (two different labels are two classes)."""
        course, mine = n.course_key(course_code or ""), n.tr_casefold(label or "")
        hits = [
            s
            for (c, ln), found in self._by_class.items()
            if c == course and (ln == mine or not ln or not mine)
            for s in found
        ]
        return sorted(hits, key=lambda s: s.id)


def match_meetings(
    meetings: Sequence[MeetingRequest], wanted: Sequence[tuple[str, tuple[int, ...], int | None]]
) -> dict[str, MeetingRequest]:
    """File meeting key -> the section's hand-made meeting it stands for. ``wanted``: ``(key, days, start period)`` of
    the section's file rows. The same days and start first, then the same days in time order (the meeting identity:
    a changed hour is an edit of the class, not another class)."""
    free = sorted(meetings, key=lambda m: (m.start_period or 99, m.id))
    out: dict[str, MeetingRequest] = {}
    for exact in (True, False):
        for key, days, start in sorted(wanted, key=lambda w: (w[2] or 99, w[0])):
            if key in out:
                continue
            hit = next(
                (
                    m
                    for m in free
                    if sorted(set(m.days or ([m.day] if m.day else []))) == sorted(set(days))
                    and (not exact or m.start_period == start)
                ),
                None,
            )
            if hit is not None:
                out[key] = hit
                free.remove(hit)
    return out


def seed_snapshot(
    session: AsyncSession, snaps: dict[tuple[str, int], ImportedSnapshot], entity: str, entity_id: int, values: Any
) -> None:
    """The row's import snapshot starts from ``values`` (one a studio edit wrote is replaced: it held typed values)."""
    snap = snaps.get((entity, entity_id))
    if snap is None:
        snap = snaps[(entity, entity_id)] = ImportedSnapshot(entity=entity, entity_id=entity_id)
        session.add(snap)
    snap.values = values


def section_values(sec: Section) -> dict[str, Any]:
    """Snapshot values that know none of the typed values (an estimated enrolment is no typed value: the file's
    count replaces it)."""
    return {
        "enrolment": sec.enrolment if sec.enrolment_estimated else None,
        "mode": "F2F" if sec.mode == "F2F" else None,  # F2F is the form's default, not a decision
        "remote_pct": None,
        "whole_term_in_room": None,
        "notes": None,
        "class_year": None,
        "class_years": [],
        "semester_no": None,
    }


def meeting_values(mr: MeetingRequest, week_count: int, enrolment: int | None) -> dict[str, Any]:
    """The same for a hand-made meeting."""
    every_week = list(range(1, week_count + 1))
    typed_request = any(getattr(mr, k) for k in _REQUEST)
    return {
        "day": None,
        "days": [],
        "flexible_day": False,
        "start_period": None,
        "end_period": None,
        "_start_time": None,
        "_end_time": None,
        "weeks": plain(mr.weeks) if list(mr.weeks or []) == every_week else [],  # the whole term is the default
        "definitive_room_ids": [],
        "needs_room": True if mr.needs_room else None,
        "status": "PARSED",
        "notes": None,
        "requested_capacity": mr.requested_capacity if mr.requested_capacity == enrolment else None,
        "requested_room_text": "" if typed_request else None,
        "requested_room_ids": None if typed_request else [],
        "requested_building": "" if typed_request else None,
        "requested_tags": None if typed_request else [],
    }


__all__ = [
    "MAN_PREFIX",
    "HandMadeSections",
    "class_key",
    "is_hand_made",
    "match_meetings",
    "meeting_values",
    "section_values",
    "seed_snapshot",
]
