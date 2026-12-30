"""Hard room pins that cannot seat their class (persona Q8, round-1 R1-M-03).

"100 öğrenci 30 kişilik B 201'e sığmaz": a Must rule (``room_pin``, hard) that puts a class into rooms whose seats
cannot hold it is impossible: the solver prunes every other room, the capacity rule then refuses the pinned ones,
and the class is left out. Every write path refuses such a rule with the same TR/EN sentence (422 ``capacity``);
only a planning administrator may keep it, with a written reason (audited by the caller):

* ``POST /constraints`` / ``PUT /constraints/{id}`` (the Studio templates such as "Her zaman bu derslikte" and the
  rule editor write through them);
* AI / upload / import approval (``app.ai.elicit.accept_proposals``: Studio review tray, chat, council commit),
  never overridable there;
* Studio copy-from-term and presets (``app.services.studio_rules``);
* moderation pins and programme-wizard rules; the meeting edit (``PUT /requests/meetings/{id}``, definitive rooms).

A pin may name its classes (``event_ids``) or describe them (programme, class year, instructor, text match): the
second form is resolved with the solver's own selector on the term's classes, so both are refused alike
(:func:`_described`).

The check is an upper bound (the pinned rooms' seats added up, as if the class could split over all of them): it
refuses only what can never fit. The exact solver semantics (single-room classes, ``max_rooms``) are the static
checker's (``app.solver.diagnose`` ``no_room`` / ``reason: capacity`` with ``pin_constraint_ids``), which the
Studio pre-check and the run report show for rules written before this guard.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any, Literal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import ExamRequest, MeetingRequest, Room, Section
from app.services.planning_audit import capacity_override_suffix
from app.services.tr_grammar import dative

REASON_MIN = 3
#: selector keys that describe classes instead of naming them
DESCRIBED_BY = ("program", "programs", "cohort", "cohorts", "match", "instructor", "instructors")


@dataclass(frozen=True)
class Shortfall:
    request_id: int
    label: str
    size: int
    seats: int
    rooms: str  # "B 201" / "A 101 + A 106"

    @property
    def tr(self) -> str:
        return f"{self.size} öğrenci {self.seats} kişilik {dative(self.rooms)} sığmaz"

    @property
    def en(self) -> str:
        return f"{self.size} students do not fit {self.rooms} ({self.seats} seats)"


def capacity_message(size: int, seats: int, rooms: str) -> dict[str, str]:
    """The one sentence of every refusal: ``{"tr": "100 öğrenci 30 kişilik B 201'e sığmaz", "en": ...}``."""
    s = Shortfall(0, "", size, seats, rooms)
    return {"tr": s.tr, "en": s.en}


def _ints(value: Any) -> list[int]:
    if value is None:
        return []
    if isinstance(value, int | str):
        value = [value]
    out = []
    for v in value:
        try:
            out.append(int(v))
        except (TypeError, ValueError):
            continue
    return out


def is_hard_pin(kind: str, params: Mapping[str, Any] | None, hardness: str | None) -> bool:
    return kind == "room_pin" and (hardness or "hard") == "hard" and bool(_ints((params or {}).get("room_ids")))


async def shortfalls(
    session: AsyncSession,
    kind: str,
    params: Mapping[str, Any] | None,
    hardness: str | None,
    *,
    term_id: int | None = None,
) -> list[Shortfall]:
    """The classes a hard ``room_pin`` puts into rooms that cannot seat them.  A pin that describes its classes
    (programme, year, instructor, text) needs ``term_id``; one that names no class at all is not a pin."""
    p = dict(params or {})
    if not is_hard_pin(kind, p, hardness):
        return []
    event_ids = _ints(p.get("event_ids"))
    room_ids = _ints(p.get("room_ids"))
    described = any(p.get(k) for k in DESCRIBED_BY)
    if not room_ids or not (event_ids or (described and term_id is not None)):
        return []
    exam = "exam" in [str(k) for k in (p.get("kinds") or p.get("kind") or [])]
    rooms = {r.id: r for r in (await session.execute(select(Room).where(Room.id.in_(room_ids)))).scalars()}
    if not rooms:
        return []
    names = " + ".join(rooms[r].display_name or rooms[r].code for r in room_ids if r in rooms)
    if described and term_id is not None:
        return await _described(session, p, term_id, rooms, names)
    seats = sum(int((rooms[r].exam_capacity if exam else rooms[r].capacity) or 0) for r in rooms)
    if seats <= 0:
        return []  # rooms without a known capacity (outside the pool): nothing to compare with
    out: list[Shortfall] = []
    if exam:
        qe = select(ExamRequest).where(ExamRequest.id.in_(event_ids))
        if term_id is not None:
            qe = qe.where(ExamRequest.term_id == term_id)
        for ex in (await session.execute(qe)).scalars():
            size = int(ex.enrolment or 0)
            if size > seats:
                out.append(Shortfall(ex.id, ex.course_code, size, seats, names))
        return out
    q = (
        select(MeetingRequest)
        .join(Section, Section.id == MeetingRequest.section_id)
        .where(MeetingRequest.id.in_(event_ids))
        .options(selectinload(MeetingRequest.section).selectinload(Section.course))
    )
    if term_id is not None:
        q = q.where(Section.term_id == term_id)
    for mr in (await session.execute(q)).scalars():
        sec = mr.section
        size = int((sec.enrolment if sec is not None else 0) or mr.requested_capacity or 0)
        if size > seats:
            label = f"{sec.course.display_code}{' §' + sec.label if sec.label else ''}" if sec is not None else ""
            out.append(Shortfall(mr.id, label, size, seats, names))
    return sorted(out, key=lambda s: s.request_id)


async def _described(
    session: AsyncSession, params: dict[str, Any], term_id: int, rooms: dict[int, Room], names: str
) -> list[Shortfall]:
    """Shortfalls of a pin that selects its classes by programme, year, instructor or text: the term's classes and
    exams as the solver sees them (same keys, labels and selector).  A class the planner locked into the pinned
    rooms keeps them whatever its size (``trust_locked_rooms``), so it is not a shortfall."""
    from app.importers.normalize import normalize_selector_params
    from app.services.solver_bridge import _cohort_keys
    from app.solver import model as sm
    from app.solver.constraints._common import select_events

    kinds = {str(k) for k in ([params["kinds"]] if isinstance(params.get("kinds"), str) else params.get("kinds") or [])}
    seats = {
        "course": sum(int(r.capacity or 0) for r in rooms.values()),
        "exam": sum(int(r.exam_capacity or 0) for r in rooms.values()),
    }
    events: list[sm.Event] = []

    def add(
        kind: Literal["course", "exam"],
        rid: int,
        label: str,
        size: int,
        keys: frozenset[str],
        people: frozenset[str],
        weeks: Any,
    ) -> None:
        if size > seats[kind] > 0:  # only a class that does not fit needs the selector
            span = frozenset(int(w) for w in weeks or [])
            events.append(
                sm.Event(
                    id=rid,
                    kind=kind,
                    label=label,
                    size=size,
                    duration=1,
                    weeks=span,
                    fixed_day=None,
                    fixed_start=None,
                    allowed_days=frozenset(),
                    cohort_keys=keys,
                    instructor_keys=people,
                )
            )

    if not kinds or "course" in kinds:
        q = (
            select(MeetingRequest)
            .join(Section, Section.id == MeetingRequest.section_id)
            .where(Section.term_id == term_id, MeetingRequest.archived.is_(False), MeetingRequest.needs_room.is_(True))
            .options(
                selectinload(MeetingRequest.section).selectinload(Section.course),
                selectinload(MeetingRequest.section).selectinload(Section.program),
                selectinload(MeetingRequest.section).selectinload(Section.instructors),
            )
        )
        for mr in (await session.execute(q)).scalars():
            planned = {int(r) for r in mr.definitive_room_ids or []}
            if mr.status == "LOCKED" and planned and planned <= set(rooms):
                continue
            sec = mr.section
            years = sec.class_years or [sec.class_year]
            add(
                "course",
                mr.id,
                f"{sec.course.display_code}{' §' + sec.label if sec.label else ''}",
                int(sec.enrolment or mr.requested_capacity or 0),
                _cohort_keys(sec.program.canonical_name if sec.program else None, years),
                frozenset(f"INS:{si.instructor_id}" for si in sec.instructors),
                mr.weeks,
            )
    if not kinds or "exam" in kinds:
        qe = (
            select(ExamRequest)
            .where(ExamRequest.term_id == term_id, ExamRequest.archived.is_(False), ExamRequest.needs_room.is_(True))
            .options(selectinload(ExamRequest.program))
        )
        for ex in (await session.execute(qe)).scalars():
            planned = {int(r) for r in ex.definitive_room_ids or []}
            if ex.status == "LOCKED" and planned and planned <= set(rooms):
                continue
            keys = _cohort_keys(ex.program.canonical_name if ex.program else None, ex.class_years or [ex.class_year])
            people = frozenset({f"INS:{ex.instructor_text}"}) if ex.instructor_text else frozenset()
            add("exam", ex.id, ex.course_code, int(ex.enrolment or 0), keys, people, None)
    clean = normalize_selector_params({k: v for k, v in params.items() if not str(k).startswith("_")})
    # request ids of courses and exams are separate number ranges: select per kind
    hit = [
        e
        for kind in ("course", "exam")
        for e in select_events(
            sm.SolverInput(rooms=(), events=tuple(x for x in events if x.kind == kind), constraints=()), clean
        )
    ]
    out = [Shortfall(e.id, e.label, e.size, seats[e.kind], names) for e in hit]
    return sorted(out, key=lambda s: (-s.size, s.label, s.request_id))


def refusal(found: list[Shortfall], *, overridable: bool) -> dict[str, Any]:
    """The 422 body (``code: capacity``) naming every class that does not fit."""
    one = len(found) == 1
    tr = found[0].tr if one else "; ".join(f"{s.label}: {s.tr}" for s in found[:5])
    en = found[0].en if one else "; ".join(f"{s.label}: {s.en}" for s in found[:5])
    if len(found) > 5:
        tr += f" (+{len(found) - 5} ders)"
        en += f" (+{len(found) - 5} classes)"
    body: dict[str, Any] = {
        "code": "capacity",
        "message": en,
        "message_tr": tr,
        "message_en": en,
        "classes": [
            {"request_id": s.request_id, "label": s.label, "size": s.size, "seats": s.seats, "rooms": s.rooms}
            for s in found[:50]
        ],
    }
    if overridable:
        body["override"] = "a planning administrator may keep it with a written reason (reason)"
    return body


def valid_reason(reason: str | None) -> bool:
    return len((reason or "").strip()) >= REASON_MIN


async def check(
    session: AsyncSession,
    kind: str,
    params: Mapping[str, Any] | None,
    hardness: str | None,
    *,
    term_id: int | None,
    may_override: bool,
    reason: str | None,
    lang: str = "tr",
) -> tuple[dict[str, Any] | None, str | None]:
    """``(refusal, None)`` when the pin is impossible and not overridden; ``(None, override_text)`` when a planning
    administrator keeps it with a reason; ``(None, None)`` when it fits."""
    found = await shortfalls(session, kind, params, hardness, term_id=term_id)
    if not found:
        return None, None
    if may_override and valid_reason(reason):
        what = "; ".join(f"{s.label}: {s.tr if lang == 'tr' else s.en}" for s in found[:5])
        return None, f"{(reason or '').strip()} ({capacity_override_suffix(what, lang)})"
    return refusal(found, overridable=True), None


__all__ = ["Shortfall", "capacity_message", "check", "is_hard_pin", "refusal", "shortfalls", "valid_reason"]
