"""``GET /helper/search`` (HB-02): pages, "Nerede?" answers and data hits in one call, with no AI and no metering.

* Index hits come from :mod:`app.ai.helper.index`, already permission-filtered: ``page`` / ``setting`` entries go to
  the palette group "Sayfalar ve ayarlar", ``tab`` / ``control`` entries to "Nerede?" (helper.md §2.3, ask A5).
* Data hits come from the palette's own sources through the person's own rights: bookable rooms they may view (the
  booking grid's rule), and courses, instructors, programmes and sections with the filters of ``/courses`` ...
  (``planning.view``, the guard of those routes). A source the person may not read is **skipped and named**, never
  fatal and never a 403 for the whole search. Without ``planning.view`` a person still finds what is their own
  (#266): the classes of the instructor record linked to the account and the booking requests they sent.
* ``question`` tells the client to put "Yardımcıya sor" first (helper.md §2.3 rule).
"""

from __future__ import annotations

import re
import time
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.guardrails import fold
from app.ai.helper import cards
from app.ai.helper.index import get_index
from app.importers import normalize as n
from app.models import ApprovalRequest, Course, Instructor, Program, Section, SectionInstructor, Term
from app.models.booking import PENDING
from app.models.catalog import Room
from app.services import bookings as bsvc
from app.services.bookings_perms import Access

PER_GROUP = 6
TOTAL = 24
_QUESTION = re.compile(
    r"\?\s*$|^(nasil|nerede|nereden|neden|kim|ne zaman|hangi|how|where|why|can i|what|which)\b", re.IGNORECASE
)


def is_question(q: str) -> bool:
    text = (q or "").strip()
    return bool(_QUESTION.search(fold(text)) or _QUESTION.search(text) or len(text.split()) >= 5)


def _key(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", fold(text or ""))


async def _rooms(session: AsyncSession, access: Access, q: str, limit: int) -> list[dict[str, Any]]:
    """Bookable rooms the person may view (the grid's rule: ``room.view`` by role or ACL, ungrouped rooms hidden
    when CRBS hides them) whose code or name contains the query; ``a102`` = ``A 102``. Filtered in SQL first."""
    key = _key(q)
    if len(key) < 2:
        return []
    like = f"%{key}%"
    stmt = (
        select(Room)
        .where(
            Room.is_bookable.is_(True),
            or_(
                func.lower(func.replace(Room.code, " ", "")).like(like),
                func.lower(func.replace(Room.display_name, " ", "")).like(like),
            ),
        )
        .order_by(Room.code)
        .limit(limit * 4)
    )
    hide_ungrouped = await bsvc.ungrouped_rooms_hidden(session)
    out = []
    for r in (await session.execute(stmt)).scalars():
        if not access.can_view_room(r) or (hide_ungrouped and r.room_group_id is None):
            continue
        out.append(
            {
                "kind": "room",
                "id": r.id,
                "label": cards.clean(r.display_name or r.code, 64),
                "sub": cards.txt(f"{r.capacity} kişilik", f"{r.capacity} seats").model_dump(),
                "feature_id": "bookings",
            }
        )
        if len(out) >= limit:
            break
    return out


async def _planning(session: AsyncSession, q: str, limit: int, term_id: int | None) -> dict[str, Any]:
    """Courses, instructors, programmes (and the sections of a term) with the filters of ``/courses``,
    ``/instructors``, ``/programs`` and ``/sections`` (``app/api/v1/reference.py``), without their page counts.
    The caller checked ``planning.view``, the guard of those routes."""
    folded, code = n.tr_casefold(q), n.tr_upper(q).replace(" ", "")
    courses = (
        await session.execute(
            select(Course)
            .where(or_(Course.code.like(f"%{code}%"), Course.name.like(f"%{q}%")))
            .order_by(Course.code)
            .limit(limit)
        )
    ).scalars()
    instructors = (
        await session.execute(
            select(Instructor)
            .where(Instructor.canonical_name.like(f"%{folded}%"))
            .order_by(Instructor.full_name)
            .limit(limit)
        )
    ).scalars()
    programs = (
        await session.execute(
            select(Program).where(Program.canonical_name.like(f"%{folded}%")).order_by(Program.name).limit(limit)
        )
    ).scalars()
    out: dict[str, Any] = {
        "courses": [
            {
                "kind": "course",
                "id": c.id,
                "label": cards.clean(c.display_code, 32),
                "sub": cards.txt(c.name).model_dump() if c.name else None,
                "feature_id": "requests",
            }
            for c in courses
        ],
        "instructors": [
            {"kind": "instructor", "id": i.id, "label": cards.clean(i.full_name, 80), "feature_id": "moderation"}
            for i in instructors
        ],
        "programs": [
            {"kind": "program", "id": p.id, "label": cards.clean(p.name, 120), "feature_id": "requests"}
            for p in programs
        ],
    }
    if term_id:
        rows = (
            await session.execute(
                select(Section, Course)
                .join(Course, Course.id == Section.course_id)
                .where(
                    Section.term_id == term_id,
                    Section.archived.is_(False),
                    or_(Course.code.like(f"%{code}%"), Course.name.like(f"%{q}%")),
                )
                .order_by(Section.id)
                .limit(limit)
            )
        ).all()
        out["sections"] = [
            {
                "kind": "section",
                "id": sec.id,
                "label": cards.clean(f"{course.display_code} {sec.label or ''}".strip(), 64),
                "feature_id": "timetable",
            }
            for sec, course in rows
        ]
    return out


async def _own(session: AsyncSession, access: Access, q: str, limit: int) -> dict[str, Any]:
    """The person's own classes and waiting requests, for people without ``planning.view``. Both queries start from
    the account (the linked instructor record, ``requested_by``): nobody else's row can match, whatever is typed.
    A class opens Taleplerim on its term; a class given in several sections or meetings of a term is one hit."""
    key, name = _key(q), f"%{q}%"
    if len(key) < 2:
        return {}
    code = n.tr_upper(q).replace(" ", "")
    classes = (
        await session.execute(
            # columns, not entities: PostgreSQL has no DISTINCT over a JSON column
            select(Term.start_date, Course.code, Course.id, Course.display_code, Course.name, Term.id, Term.name)
            .select_from(Course)
            .join(Section, Section.course_id == Course.id)
            .join(Term, Term.id == Section.term_id)
            .join(SectionInstructor, SectionInstructor.section_id == Section.id)
            .join(Instructor, Instructor.id == SectionInstructor.instructor_id)
            .where(
                Instructor.user_id == access.user_id,
                Section.archived.is_(False),
                or_(Course.code.like(f"%{code}%"), Course.name.like(name)),
            )
            .distinct()
            .order_by(Term.start_date.desc(), Course.code)
            .limit(limit)
        )
    ).all()
    requests = (
        await session.execute(
            select(ApprovalRequest, Room)
            .join(Room, Room.id == ApprovalRequest.room_id)
            .where(
                ApprovalRequest.requested_by == access.user_id,
                ApprovalRequest.status == PENDING,
                or_(
                    func.lower(func.replace(Room.code, " ", "")).like(f"%{key}%"),
                    func.lower(func.replace(Room.display_name, " ", "")).like(f"%{key}%"),
                ),
            )
            .order_by(ApprovalRequest.id.desc())
            .limit(limit)
        )
    ).all()
    return {
        "my_classes": [
            {
                "kind": "my_class",
                "id": course_id,
                "term_id": tid,
                "label": cards.clean(shown, 32),
                "sub": cards.txt(" · ".join(x for x in (title, term) if x)).model_dump(),
                "feature_id": "my_requests",
            }
            for _start, _code, course_id, shown, title, tid, term in classes
        ],
        "my_requests": [
            {
                "kind": "my_request",
                "id": r.id,
                "label": cards.clean(room.display_name or room.code, 64),
                "sub": cards.txt("Talebiniz onay bekliyor", "Your request is waiting for approval").model_dump(),
                "feature_id": "my_bookings",
            }
            for r, room in requests
        ],
    }


async def search(
    session: AsyncSession,
    access: Access,
    q: str,
    *,
    limit: int = PER_GROUP,
    term_id: int | None = None,
    allowed_actions: list[str] | None = None,
) -> dict[str, Any]:
    t0 = time.perf_counter()
    q = (q or "").strip()[:200]
    limit = max(1, min(limit, PER_GROUP))
    hits = get_index().search(q, access.perms, limit=limit * 2)
    allowed = allowed_actions or []
    pages = [cards.dump(cards.nav(h.entry, allowed)) for h in hits if h.entry.kind in ("page", "setting")][:limit]
    where = [cards.dump(cards.nav(h.entry, allowed)) for h in hits if h.entry.kind in ("tab", "control")][:limit]
    data: dict[str, list[dict[str, Any]]] = {}
    skipped: list[dict[str, str]] = []
    if len(q) >= 2:
        data["rooms"] = await _rooms(session, access, q, limit)
        if "planning.view" in access.perms:
            data.update(await _planning(session, q, limit, term_id))
        else:
            data.update(await _own(session, access, q, limit))
            skipped += [
                {"source": src, "reason": "forbidden"}
                for src in ("courses", "instructors", "programs", *(("sections",) if term_id else ()))
            ]
    # the palette shows at most 24 rows
    budget = TOTAL - len(pages) - len(where)
    for k in list(data):
        data[k] = data[k][: max(0, budget)]
        budget -= len(data[k])
    return {
        "q": q,
        "question": is_question(q),
        "pages": pages,
        "where": where,
        "data": {k: v for k, v in data.items() if v},
        "skipped": skipped,
        "timing_ms": round((time.perf_counter() - t0) * 1000, 2),
    }


__all__ = ["PER_GROUP", "TOTAL", "is_question", "search"]
