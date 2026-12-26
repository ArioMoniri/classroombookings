"""Which stored exam an exam-list row is (L327), so a re-import updates the exam instead of replacing it.

An exam is **course + programme + date + occurrence**: the occurrence separates the exams of one course, programme and
day. What the planning office changes later (the hour, the class years, the instructor, the room) is not part of it, so
an exam keeps its id - and with it the planner's edits, its rules and its place in a run.

Inside a day's exams a row first looks for the stored exam with the same content, then for the one at the same hour,
then takes what is left in time order; an exam stored without a date takes the day the file gives it.

``source_key`` is ``EX:<term>:id:<digest>#<n>``. Rows under the older content hash (``EX:<term>:<hash>#<n>``) are
re-keyed when their next import finds them; no data migration is needed. Exams typed by hand (``MAN:``) are found the
same way.
"""

from __future__ import annotations

import hashlib
import re
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.importers import normalize as n
from app.importers.adopt import is_hand_made
from app.importers.identity import plain
from app.models import ConstraintRow, ExamRequest

_CONTENT_KEY = re.compile(r"^EX:.+:[0-9a-f]{16}#\d+$")

#: (course key, programme id, ISO date)
Group = tuple[str, int | None, str | None]


@dataclass(frozen=True)
class ExamFacts:
    """What decides which exam a row is; for a stored exam the imported values, never the planner's edits."""

    group: Group
    start: str | None
    end: str | None
    class_years: tuple[int, ...]
    instructor: str
    #: the previous import archived it (it left the file): it comes back only for the row it was
    left_file: bool = False
    archived: bool = False
    row: int = 0

    @property
    def content(self) -> tuple[Any, ...]:
        return (self.start, self.end, self.class_years, self.instructor)


def facts(values: dict[str, Any], *, archived: bool = False, row: int = 0) -> ExamFacts:
    """``values`` in the form of ``imported_snapshots.values`` (times under ``_start_time`` / ``_end_time``)."""
    return ExamFacts(
        group=(
            n.course_key(str(values.get("course_code") or "")),
            values.get("program_id"),
            plain(values.get("date")),
        ),
        start=values.get("_start_time"),
        end=values.get("_end_time"),
        class_years=tuple(sorted(int(y) for y in values.get("class_years") or [])),
        instructor=n.fold(str(values.get("instructor_text") or "")),
        left_file=bool(values.get("archived")),
        archived=archived,
        row=row,
    )


def match_exams(stored: Sequence[tuple[ExamRequest, ExamFacts]], rows: Sequence[ExamFacts]) -> dict[int, ExamRequest]:
    """Row index -> the stored exam it is. A row without one is a new exam."""
    pool: dict[Group, list[tuple[ExamRequest, ExamFacts]]] = {}
    for ex, f in sorted(stored, key=lambda s: (s[1].archived, s[1].start or "99:99", s[0].id)):
        pool.setdefault(f.group, []).append((ex, f))
    order = sorted(range(len(rows)), key=lambda i: (rows[i].start or "99:99", rows[i].class_years, rows[i].row))
    out: dict[int, ExamRequest] = {}

    def same_content(a: ExamFacts, b: ExamFacts) -> bool:
        return a.content == b.content

    def same_hour(a: ExamFacts, b: ExamFacts) -> bool:
        return not a.left_file and a.start == b.start

    def same_day(a: ExamFacts, b: ExamFacts) -> bool:
        return not a.left_file

    for rule in (same_content, same_hour, same_day):
        for i in order:
            left = pool.get(rows[i].group)
            if i in out or not left:
                continue
            hit = next((s for s in left if rule(s[1], rows[i])), None)
            if hit is not None:
                out[i] = hit[0]
                left.remove(hit)
    for i in order:  # the stored exam had no date yet: the file now names the day
        course, program_id, day = rows[i].group
        left = pool.get((course, program_id, None)) if day else None
        if i in out or not left:
            continue
        hit = next((s for s in left if not s[1].left_file), None)
        if hit is not None:
            out[i] = hit[0]
            left.remove(hit)
    return out


class ExamKeys:
    """Hands out ``EX:<term>:id:<digest>#<n>`` keys that no row of the term uses."""

    def __init__(self, term_code: str, used: set[str]) -> None:
        self.term_code = term_code
        self.used = used

    def new(self, course_code: str, program_key: str, day: str | None) -> str:
        ident = f"{n.course_key(course_code)}|{program_key}|{day or '-'}"
        digest = hashlib.sha1(ident.encode()).hexdigest()[:20]
        k = 0
        while (key := f"EX:{self.term_code}:id:{digest}#{k}") in self.used:
            k += 1
        self.used.add(key)
        return key


def needs_new_key(source_key: str | None) -> bool:
    return not source_key or is_hand_made(source_key) or bool(_CONTENT_KEY.match(source_key))


async def rekey_file_rules(session: AsyncSession, term_id: int, origin: str, renamed: dict[str, str]) -> None:
    """The rules read from an exam's cells find it by its key (``source_ref.key`` = ``origin|exam key|column|n``)."""
    if not renamed:
        return
    q = select(ConstraintRow).where(ConstraintRow.term_id == term_id, ConstraintRow.source == "FILE")
    for rule in (await session.execute(q)).scalars():
        parts = str((rule.source_ref or {}).get("key") or "").split("|", 2)
        if len(parts) == 3 and parts[0] == origin and parts[1] in renamed:
            rule.source_ref = {**(rule.source_ref or {}), "key": "|".join((origin, renamed[parts[1]], parts[2]))}


__all__ = ["ExamFacts", "ExamKeys", "facts", "match_exams", "needs_new_key", "rekey_file_rules"]
