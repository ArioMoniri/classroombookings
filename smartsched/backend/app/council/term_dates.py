"""The guard on an existing term's dates (#439): weeks a file dates outside the term are not written unasked.

A weekly board and the week list of a planner group carry the dates of their weeks, and the commit writes them on the
term's weeks. Chosen for the wrong term (the Bahar 2026 board into Bahar 2027) they would move that term's weeks to
another year, and a commit has no undo. So before anything is written the weeks a commit would date are compared with
the dates the term has; :class:`app.council.commit.CommitError` ``weeks_outside_term`` names both ranges, and the same
request with ``confirm_outside_dates`` writes them.

Not asked about: a new term, a term without any date (the file gives it its dates), a week an administrator edited (the
file does not overwrite it), and weeks close to the term: :data:`MARGIN` on both sides (a file a week or two longer),
and :data:`EXAM_MARGIN` after the end for the exam and summer sheets a board of a lecture term goes on with.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Term, Week
from app.services.bookings_calendar import EN_DAY
from app.services.term_weeks import EXAM_TERM_KINDS, weeks_without_sheet

MARGIN = timedelta(weeks=2)
EXAM_MARGIN = timedelta(weeks=8)
_WEEK = timedelta(days=6)


@dataclass(frozen=True)
class FileWeek:
    """A week as the commit would write it."""

    index: int
    start: date | None
    kind: str = "LECTURE"


async def term_span(session: AsyncSession, term: Term) -> tuple[date, date] | None:
    """The first and last day an existing term has: its own dates, else those of its dated weeks; ``None``: no date."""
    q = select(Week.start_date).where(Week.term_id == term.id, Week.start_date.is_not(None))
    starts = [d for d in (await session.execute(q)).scalars() if d is not None]
    start = term.start_date or min(starts, default=None)
    if start is None:
        return None
    by_count = start + timedelta(weeks=int(term.week_count or 14), days=-1)
    return start, term.end_date or max([by_count, *(s + _WEEK for s in starts)])


def outside(weeks: list[FileWeek], span: tuple[date, date], *, exam_term: bool) -> list[FileWeek]:
    """The ``weeks`` that lie outside ``span`` by more than the margins."""
    start, end = span
    out = []
    for w in weeks:
        if w.start is None:
            continue
        after = MARGIN if exam_term or w.kind == "LECTURE" else EXAM_MARGIN
        if w.start + _WEEK < start - MARGIN or w.start > end + after:
            out.append(w)
    return out


async def written_weeks(
    session: AsyncSession, term: Term, sheets: list[FileWeek], group: list[dict[str, Any]]
) -> list[FileWeek]:
    """The dated weeks a commit would write into ``term``: every sheet of the boards (``sheets``, week rows an
    administrator edited excepted), and the planner group's weeks where the term has no row of its own yet
    (:meth:`app.council.commit.Writer.weeks`)."""
    rows = {w.index: w for w in (await session.execute(select(Week).where(Week.term_id == term.id))).scalars()}
    bare = await weeks_without_sheet(session, list(rows.values()))
    out = [w for w in sheets if not (w.index in rows and rows[w.index].edited)]
    known = {w.index for w in sheets}
    for g in group:
        index, row = int(g["index"]), rows.get(int(g["index"]))
        if index in known or not g.get("start_date") or (term.week_count and index > int(term.week_count)):
            continue
        if row is None or (index in bare and not row.edited):
            out.append(FileWeek(index, date.fromisoformat(g["start_date"]), str(g.get("kind") or "LECTURE")))
    return [w for w in out if w.start is not None]


async def refusal(
    session: AsyncSession, term: Term, weeks: list[FileWeek], *, assumed_year: int | None = None
) -> dict[str, Any] | None:
    """Why ``weeks`` need a person's yes (``code``, ``message`` in English, ``message_tr`` and the two ranges), else
    ``None``. ``assumed_year``: the files name no year and this one was taken."""
    span = await term_span(session, term)
    if span is None:
        return None
    wrong = outside(weeks, span, exam_term=(term.kind or "").upper() in EXAM_TERM_KINDS)
    if not wrong:
        return None
    starts = [w.start for w in weeks if w.start is not None]
    first, last = min(starts), max(starts) + _WEEK

    def tr(d: date) -> str:
        return f"{d:%d.%m.%Y}"

    def en(d: date) -> str:
        return d.strftime(EN_DAY)

    many = "" if len(wrong) == 1 else "s"
    message = (
        f"{len(wrong)} week{many} of the file lie{'s' if len(wrong) == 1 else ''} outside the term {term.code}: the "
        f"file's weeks run {en(first)} - {en(last)}, the term runs {en(span[0])} - {en(span[1])}. "
        "Choose the right term, or confirm that the file's dates replace the term's week dates."
    )
    message_tr = (
        f"Dosyadaki {len(wrong)} hafta {term.code} döneminin dışında: dosyanın haftaları {tr(first)} - {tr(last)}, "
        f"dönem {tr(span[0])} - {tr(span[1])}. Doğru dönemi seçin ya da dönemin hafta tarihlerinin dosyadakilerle "
        "değişmesini onaylayın."
    )
    if assumed_year is not None:
        message += (
            f" The file names no year, so {assumed_year} was assumed: if that is wrong, put the year in the file's "
            "name and upload it again."
        )
        message_tr += (
            f" Dosyada yıl yazmıyor, {assumed_year} sayıldı: yanlışsa yılı dosya adına yazıp dosyayı yeniden yükleyin."
        )
    return {
        "code": "weeks_outside_term",
        "message": message,
        "message_tr": message_tr,
        "term_code": term.code,
        "weeks": len(wrong),
        "file_start": first.isoformat(),
        "file_end": last.isoformat(),
        "term_start": span[0].isoformat(),
        "term_end": span[1].isoformat(),
        "assumed_year": assumed_year,
    }


__all__ = ["EXAM_MARGIN", "MARGIN", "FileWeek", "outside", "refusal", "term_span", "written_weeks"]
