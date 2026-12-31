"""The term's week list (#191): a lecture term has a row for each of its ``week_count`` weeks.

The room board has one sheet per week and often only the first ones (Güz 2026-27: 2 of 14). The importer wrote a row
per sheet, so the timetable and the Studio knew 2 weeks while the solver, the exports and the charts used
``1..week_count``. :func:`add_missing_weeks` writes the others: a lecture week on the term's own dates, marked
``no_sheet`` in its imported values (``imported_snapshots``), so a screen can tell it from a week the board covers and a
later board with that sheet simply fills it in.

A missing row was already read as a lecture week (``seasons.week_kinds`` users default to it) and dated by the same
arithmetic, so plans, scores and feeds keep their values. What changes is what depended on the *list*: week pickers,
and a dated holiday in one of these weeks, which ``seasons.week_of_date`` could not place before."""

from __future__ import annotations

import logging
from collections.abc import Sequence
from datetime import timedelta

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import ImportedSnapshot, Term, Week
from app.services import seasons
from app.services.week_snapshots import ENTITY, remember_imported_week

log = logging.getLogger("smartsched.term_weeks")

#: exam terms are as long as their sheets or exam dates, not ``week_count`` lecture weeks
EXAM_TERM_KINDS = frozenset({"FINAL", "BUT"})
#: ``terms.week_count`` when nobody gave a length
DEFAULT_WEEKS = Term.__table__.c.week_count.default.arg
NO_SHEET = "no_sheet"


def _length(term: Term) -> int:
    """The number of lecture weeks to fill, 0 = only the sheets say how long the term is."""
    count = int(term.week_count or 0)
    if (term.kind or "").upper() in EXAM_TERM_KINDS:
        return 0
    if count == DEFAULT_WEEKS and seasons.is_summer_term(term):
        return 0  # no summer term has 14 weeks: nobody set its length
    return count


async def add_missing_weeks(session: AsyncSession, term: Term) -> list[int]:
    """Write the lecture weeks ``term`` has no row for and return their numbers; weeks added earlier that lie past a
    length made shorter since go again. A term without any lecture week row is left alone: every reader then takes
    ``1..week_count`` by itself. Flushes, the caller commits."""
    rows = list((await session.execute(select(Week).where(Week.term_id == term.id))).scalars())
    if not any((w.kind or "LECTURE").upper() == "LECTURE" for w in rows):
        return []
    length = _length(term)
    past = [w for w in rows if length and w.index > length and not w.edited]
    bare = await weeks_without_sheet(session, past)
    for w in past:
        if w.index in bare:
            await session.execute(
                delete(ImportedSnapshot).where(ImportedSnapshot.entity == ENTITY, ImportedSnapshot.entity_id == w.id)
            )
            await session.delete(w)
    known = {int(w.index) for w in rows}
    taken = {w.start_date - timedelta(days=w.start_date.weekday()) for w in rows if w.start_date is not None}
    new: list[Week] = []
    for index in range(1, length + 1):
        if index in known:
            continue
        monday = seasons.week_start(term, index, rows)
        # a board whose sheets skip a calendar week: two weeks never share one date
        new.append(Week(term_id=term.id, index=index, kind="LECTURE", start_date=None if monday in taken else monday))
    session.add_all(new)
    await session.flush()
    for w in new:
        await remember_imported_week(session, w, no_sheet=True)
    return [w.index for w in new]


async def weeks_without_sheet(session: AsyncSession, weeks: Sequence[Week]) -> set[int]:
    """The numbers of the ``weeks`` that :func:`add_missing_weeks` wrote and no board has filled in since."""
    by_id = {w.id: int(w.index) for w in weeks if w.label is None}
    if not by_id:
        return set()
    snaps = select(ImportedSnapshot.entity_id, ImportedSnapshot.values).where(
        ImportedSnapshot.entity == ENTITY, ImportedSnapshot.entity_id.in_(by_id)
    )
    return {by_id[i] for i, values in (await session.execute(snaps)).all() if (values or {}).get(NO_SHEET)}


async def complete_terms(session: AsyncSession) -> int:
    """Start-up: terms imported before #191 get their missing weeks. Does nothing on the next start."""
    try:
        terms = list((await session.execute(select(Term).order_by(Term.id))).scalars())
        added = {t.code: w for t in terms if (w := await add_missing_weeks(session, t))}
        await session.commit()
    except IntegrityError:  # another process of the same start wrote them first
        await session.rollback()
        return 0
    if added:
        log.info("added the weeks without a board sheet: %s", added)
    return sum(len(w) for w in added.values())
