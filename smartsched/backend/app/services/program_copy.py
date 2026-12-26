"""Copy from an earlier programme into a wizard draft (P19-C6, "Önceki programdan kopyala").

Read-only: :func:`copy_payload` answers the courses of one programme in one term in the draft payload's own shape
(:mod:`app.services.program_drafts`); the wizard adds them to the draft and the coordinator edits them there. Nothing
reaches the term before the draft's commit, which writes through :mod:`app.services.catalog_admin` as always.

What is copied: the catalogue courses (reused, never duplicated), class year, mode, the sections with their people,
the weekly pattern, and the room request. Enrolments are last term's counts, so they are marked
``enrolment_estimated``: a later import replaces them without a conflict. What is not copied: placed rooms and
hours, joint-teaching links (they name sections of the old term), and anything the classes of one course do not
agree on (two different start times leave the start blank for the coordinator).
"""

from __future__ import annotations

import re
from collections import Counter, defaultdict
from collections.abc import Iterable, Sequence
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.importers import normalize as n
from app.models import MeetingRequest, Program, Room, Section, SectionInstructor, Term
from app.services.calendar_views import tr_fold
from app.services.catalog_admin import MODES
from app.services.program_drafts import MAX_COURSES, MAX_SECTIONS, DraftError, section_periods


async def sources(session: AsyncSession, q: str | None = None, limit: int = 30) -> dict[str, Any]:
    """Programmes with classes, one row per term, newest term first; ``q`` matches the name (Turkish-aware)."""
    stmt = (
        select(
            Program.id,
            Program.name,
            Term.id,
            Term.code,
            func.count(func.distinct(Section.course_id)),
            func.count(Section.id),
        )
        .join(Section, Section.program_id == Program.id)
        .join(Term, Term.id == Section.term_id)
        .where(Section.archived.is_(False), Program.archived.is_(False))
        .group_by(Program.id, Program.name, Term.id, Term.code, Term.start_date)
        .order_by(Term.start_date.desc().nulls_last(), Term.id.desc(), Program.name)
    )
    words = tr_fold(q).split() if n.clean_text(q) else []
    items = [
        {
            "program_id": pid,
            "program_name": name,
            "term_id": tid,
            "term_code": code,
            "courses": int(courses),
            "sections": int(sections),
        }
        for pid, name, tid, code, courses, sections in (await session.execute(stmt)).all()
        if all(w in tr_fold(f"{name} {code}") for w in words)
    ]
    return {"total": len(items), "items": items[:limit]}


def _agreed[T](values: Iterable[T]) -> T | None:
    """The one value every class has, else ``None``."""
    seen = list(dict.fromkeys(values))
    return seen[0] if len(seen) == 1 else None


def theory_blocks(lengths: Sequence[int], t: int, u: int, l: int) -> list[int]:
    """The split of the theory hours: the week's block lengths without one block each for U and L. ``[]`` (the
    wizard's default split) when the lengths are not this course's hours."""
    rest = sorted(lengths, reverse=True)
    for hours in (u, l):
        if hours:
            if hours not in rest:
                return []
            rest.remove(hours)
    return rest if t and sum(rest) == t else []


def _length(m: MeetingRequest) -> int:
    return section_periods([m]) if not m.archived else 0


def _weeks(weeks: Sequence[int], source_weeks: int, target_weeks: int) -> str:
    """The weeks as the wizard's text. The whole old term is the whole new term, whatever their lengths."""
    kept = sorted({int(w) for w in weeks if 1 <= int(w) <= target_weeks})
    if not kept or set(weeks) >= set(range(1, source_weeks + 1)):
        return f"1-{target_weeks}"
    runs: list[list[int]] = []
    for w in kept:
        if runs and w == runs[-1][1] + 1:
            runs[-1][1] = w
        else:
            runs.append([w, w])
    return ", ".join(str(a) if a == b else f"{a}-{b}" for a, b in runs)


def _course(sections: list[Section], rooms: dict[int, Room], source: Term, target_weeks: int) -> dict[str, Any]:
    course = sections[0].course
    t, u, l = (int(h or 0) for h in (course.t_hours, course.u_hours, course.l_hours))
    years = [int(y) for s in sections for y in (s.class_years or ([s.class_year] if s.class_year else []))]
    meetings = {s.id: [m for m in s.meeting_requests if not m.archived] for s in sections}
    every = [m for ms in meetings.values() for m in ms]
    lengths = next((x for x in ([_length(m) for m in ms if _length(m)] for ms in meetings.values()) if x), [])
    start = _agreed(m.start_time for m in every)
    room_ids = _agreed(tuple(m.requested_room_ids or []) for m in every) or ()
    preferred = rooms.get(int(room_ids[0])) if len(room_ids) == 1 else None
    tags = _agreed(tuple(m.requested_tags or []) for m in every) or ()
    used: set[str] = set()
    rows = []
    for i, s in enumerate(sections[:MAX_SECTIONS], start=1):
        label = n.clean_text(s.label) or "1"
        while n.tr_casefold(label) in used:  # the wizard wants one label per section of a course
            label = f"{label}-{i}"
        used.add(n.tr_casefold(label))
        people = sorted(s.instructors, key=lambda x: (x.role != "PRIMARY", x.instructor_id))
        rows.append(
            {
                "key": f"s{s.id}x",
                "label": label,
                "enrolment": s.enrolment,
                "enrolment_estimated": s.enrolment is not None,
                "instructors": [
                    {"id": x.instructor_id, "name": x.instructor.full_name} for x in people if not x.instructor.archived
                ],
                "joint_section_ids": [],
            }
        )
    return {
        "key": f"c{course.id}x",
        "course_id": course.id,
        "code": course.display_code,
        "name": course.name or "",
        "t": t,
        "u": u,
        "l": l,
        "credits": course.credits,
        "ects": course.ects,
        "year": min(years) if years else 1,
        "mode": _agreed(s.mode for s in sections if s.mode in MODES) or "F2F",
        "compulsory": True,
        "sections": rows,
        "pattern": {
            "theory_blocks": theory_blocks(lengths, t, u, l),
            "weekly_hours": None if t + u + l else (sum(lengths) or 1),
            "days": sorted({int(d) for m in every for d in (m.days or ([m.day] if m.day else []))}),
            "start": f"{start:%H:%M}" if start else "",
            "weeks": _weeks([w for m in every for w in (m.weeks or [])], int(source.week_count or 14), target_weeks),
        },
        "room": {
            "capacity": None,
            "tags": list(tags),
            "building": _agreed(m.requested_building for m in every) or "",
            "preferred": preferred.display_name if preferred else "",
        },
    }


async def copy_payload(session: AsyncSession, target: Term, program_id: int, term_id: int) -> dict[str, Any]:
    program = await session.get(Program, program_id, options=[selectinload(Program.faculty)])
    source = await session.get(Term, term_id)
    if program is None or program.archived or source is None:
        raise DraftError(404, {"message": "programme not found", "message_tr": "Program bulunamadı"})
    found = (
        await session.execute(
            select(Section)
            .where(Section.term_id == term_id, Section.program_id == program_id, Section.archived.is_(False))
            .options(
                selectinload(Section.course),
                selectinload(Section.meeting_requests),
                selectinload(Section.instructors).selectinload(SectionInstructor.instructor),
            )
            .order_by(Section.id)
        )
    ).scalars()
    by_course: dict[int, list[Section]] = defaultdict(list)
    for s in found:
        by_course[s.course_id].append(s)
    if not by_course:
        raise DraftError(
            404,
            {
                "message": f"{program.name} has no classes in {source.code}",
                "message_tr": f"{program.name} programının {source.code} döneminde dersi yok",
            },
        )
    rooms = {r.id: r for r in (await session.execute(select(Room))).scalars()}
    weeks = int(target.week_count or 14)
    courses = [_course(secs, rooms, source, weeks) for secs in list(by_course.values())[:MAX_COURSES]]
    courses.sort(key=lambda c: (c["year"], c["code"]))
    prefixes = Counter(m.group(0) for c in courses if (m := re.match(r"[A-Z]{2,4}(?=\s|\d)", c["code"])))
    faculty = program.faculty
    return {
        "program_id": program.id,
        "program_name": program.name,
        "term_id": source.id,
        "term_code": source.code,
        "program": {
            "faculty_id": faculty.id if faculty and not faculty.archived else None,
            "faculty_name": faculty.name if faculty and not faculty.archived else "",
            "prefix": prefixes.most_common(1)[0][0] if prefixes else "",
            "years": max(c["year"] for c in courses),
        },
        "courses": courses,
    }
