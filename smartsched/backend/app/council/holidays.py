"""Holidays an uploaded academic calendar names: proposals for the review, and the accepted ones at commit.

A calendar row of kind ``HOLIDAY`` (:func:`app.council.extract._calendar`) becomes one review item per range of days
(``holiday:<start>:<end>``, ``:half`` when the file says half a day): the same days in two files are one question.
Nothing is added by itself: an item nobody answered is not written and the commit says so. The state of an item:

* ``new``: one or more terms hold every day of it. Two terms hold it: the person picks (``edit {term: code}``);
* ``there``: the term's holidays already cover those days; nothing to decide;
* ``reversed`` (the end is before the start), ``outside`` (no term has these days), ``partly`` (some days are
  outside the term): shown with the reason, cannot be accepted. The Holidays page refuses the same ranges.

``notes`` are what the person should look at before a ``new`` one is accepted: half a day (a holiday closes whole
days), a range longer than :data:`MAX_DAYS`, a year the file does not name, several dates in one cell, another
number of days in the text, days another holiday already has.

The accepted ones are created by the Holidays page's own handler (:func:`app.api.v1.holidays.create_holiday`): the same
check, the same audit event, the same effects; the person who writes needs the same permission. Exam weeks and the
other rows of the calendar are only counted (:func:`write`), so the summary can say that nothing came of them.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Any, cast

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.council import airows, storage
from app.council import text as tx
from app.models import CouncilJob, Holiday, Term, User
from app.schemas.names import ANY_NAME, fit

#: the permission of the Holidays page
PERMISSION = "setup.sessions"
#: a longer holiday is asked about in so many words (a wrong month or year closes half a term)
MAX_DAYS = 14
#: ``Holiday.name``
NAME_MAX = 50
#: entries listed in the commit result (the counts are always complete)
LIST_MAX = 100
#: item states a person can accept
OPEN = "new"


@dataclass(frozen=True)
class TermDays:
    id: int | None  #: ``None``: a term this job would create
    code: str
    name: str
    start: date
    end: date
    taken: tuple[tuple[date, date, str], ...] = ()

    def holds(self, a: date, b: date) -> bool:
        return self.start <= a and b <= self.end

    def names_on(self, a: date, b: date) -> list[str]:
        return list(dict.fromkeys(name for s, e, name in self.taken if s <= b and a <= e))

    def covers(self, a: date, b: date) -> bool:
        return all(
            any(s <= a + timedelta(days=i) <= e for s, e, _ in self.taken) for i in range(min((b - a).days, 400) + 1)
        )


@dataclass
class Proposal:
    start: date
    end: date
    name: str
    half: bool
    flags: set[str]
    files: list[int]
    source: dict[str, Any]
    state: str = OPEN
    terms: list[TermDays] = field(default_factory=list)  #: the terms it can go to
    near: TermDays | None = None  #: the term a ``there`` / ``partly`` / ``reversed`` one is about

    @property
    def id(self) -> str:
        return f"holiday:{self.start.isoformat()}:{self.end.isoformat()}" + (":half" if self.half else "")

    @property
    def days(self) -> int:
        return (self.end - self.start).days + 1

    def brief(self, term: str | None = None, **extra: Any) -> dict[str, Any]:
        out = {"name": self.name, "start_date": self.start.isoformat(), "end_date": self.end.isoformat()}
        return {**out, "term": term, **extra}


def holiday_name(label: Any) -> str:
    """The name the holiday gets: the row's text on one line, cut at a word (the column holds 50 characters)."""
    name, _ = fit(tx.cell_text(label), ANY_NAME)  # what the Holidays page takes: no markup, no control characters
    if len(name) > NAME_MAX:
        cut = name[: NAME_MAX - 1]
        name = (cut.rsplit(" ", 1)[0] if " " in cut[20:] else cut).rstrip(" ,;:-(") + "…"
    return name or "Tatil"


async def _terms(session: AsyncSession, plan: dict[str, Any] | None) -> list[TermDays]:
    """Every term with dates, and the terms the job's planner groups would create."""
    from app.council.term_match import candidates
    from app.services.bookings_calendar import term_info

    taken: dict[int, list[tuple[date, date, str]]] = {}
    for h in (await session.execute(select(Holiday).order_by(Holiday.date_start, Holiday.id))).scalars():
        taken.setdefault(h.term_id, []).append((h.date_start, h.date_end or h.date_start, h.name))
    out: list[TermDays] = []
    for term in (await session.execute(select(Term).order_by(Term.id))).scalars():
        info = await term_info(session, term)
        if info is not None:
            out.append(TermDays(term.id, term.code, term.name, info.start, info.end, tuple(taken.get(term.id, ()))))
    for g in (plan or {}).get("groups", []):
        start, end = tx.parse_date(g.get("start_date")), tx.parse_date(g.get("end_date"))
        if g.get("code") and start and end and start <= end and not await candidates(session, g):
            out.append(TermDays(None, str(g["code"]), str(g.get("name") or g["code"]), start, end))
    return out


def _place(p: Proposal, terms: list[TermDays]) -> None:
    if p.end < p.start:
        p.state = "reversed"
        return
    holding = [t for t in terms if t.holds(p.start, p.end)]
    p.terms = [t for t in holding if not t.covers(p.start, p.end)]
    if p.terms:
        p.state = OPEN
    elif holding:
        p.state, p.near = "there", holding[0]
    else:
        p.near = next((t for t in terms if t.start <= p.end and p.start <= t.end), None)
        p.state = "partly" if p.near else "outside"


async def proposals(
    session: AsyncSession, job: CouncilJob, decided: dict[str, dict[str, Any]], plan: dict[str, Any] | None = None
) -> list[Proposal]:
    """The job's holiday rows as they stand (rejected rows are out, edited rows count as edited), by date."""
    found: dict[str, Proposal] = {}
    for fi, records in sorted((await storage.records_by_file(session, job)).items()):
        for r in _rows(fi, records, decided):
            if r.get("kind") != "HOLIDAY":
                continue
            start = tx.parse_date(r.get("start_date"))
            end = tx.parse_date(r.get("end_date")) or start
            if start is None or end is None:
                continue
            flags = set(r.get("flags") or [])
            p = Proposal(
                start, end, holiday_name(r.get("label")), "half_day" in flags, flags, [fi], r.get("source") or {}
            )
            same = found.setdefault(p.id, p)
            if same is not p:
                same.flags &= flags  # one of the files says it plainly
                same.files = sorted({*same.files, fi})
    out = sorted(found.values(), key=lambda p: (p.start, p.end, p.half))
    terms = await _terms(session, plan) if out else []
    for p in out:
        _place(p, terms)
    return out


def _rows(fi: int, records: list[dict[str, Any]], decided: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    out = []
    for n, r in enumerate(records):
        if r.get("type") != "calendar":
            continue
        d = decided.get(airows.row_id(fi, n)) or {}
        if d.get("action") == "reject":
            continue
        out.append({**r, **(d.get("value") or {})} if d.get("action") == "edit" else r)
    return out


# --------------------------------------------------------------------------------------------------
# Review items
# --------------------------------------------------------------------------------------------------


def _day(d: date) -> str:
    return f"{d:%d.%m.%Y}"


def _span(a: date, b: date) -> str:
    return _day(a) if a == b else f"{_day(a)} - {_day(b)}"


def _notes(p: Proposal) -> list[dict[str, str]]:
    out: list[tuple[str, str, str]] = []
    if p.state == "reversed":
        out.append(
            (
                "reversed",
                "Bitiş tarihi başlangıçtan önce. Eklenemez.",
                "The end is before the start. It cannot be added.",
            )
        )
    elif p.state == "outside":
        out.append(
            (
                "outside",
                "Bu tarihler hiçbir dönemin içinde değil. Eklenemez.",
                "These dates are not inside any term. It cannot be added.",
            )
        )
    elif p.near is not None:
        t = p.near
        if p.state == "there":
            names = ", ".join(t.names_on(p.start, p.end)[:3])
            out.append(("there", f"Zaten var: {t.code}, {names}.", f"Already there: {t.code}, {names}."))
        else:
            span = _span(t.start, t.end)
            out.append(
                (
                    "partly",
                    f"Bir bölümü {t.code} döneminin dışında ({span}). Eklenemez; dönem içindeki günleri Tatiller "
                    "sayfasından ekleyin.",
                    f"Part of it is outside the term {t.code} ({span}). It cannot be added; add the days inside the "
                    "term on the Holidays page.",
                )
            )
    if p.state != OPEN:
        return [{"code": c, "tr": tr, "en": en} for c, tr, en in out]
    if p.half:
        out.append(
            (
                "half_day",
                "Dosyada yarım gün ya da saat yazıyor. Tatil bütün günü kapatır: eklerseniz sabah da ders olmaz.",
                "The file says half a day or gives a time. A holiday closes the whole day: if you add it, there are no "
                "classes in the morning either.",
            )
        )
    if p.days > MAX_DAYS:
        out.append(
            (
                "long",
                f"{p.days} gün sürüyor. Tarihleri kontrol edin.",
                f"It lasts {p.days} days. Check the dates.",
            )
        )
    if "year_assumed" in p.flags:
        out.append(
            (
                "year_assumed",
                f"Dosyada yıl yazmıyor; {p.start.year} sayıldı.",
                f"The file gives no year; {p.start.year} was assumed.",
            )
        )
    if "several_dates" in p.flags:
        out.append(
            (
                "several_dates",
                "Hücrede birden çok tarih var; yalnız ilki okundu.",
                "The cell has several dates; only the first was read.",
            )
        )
    if "day_count" in p.flags:
        out.append(
            (
                "day_count",
                f"Satırda yazan gün sayısı tarihlerle uyuşmuyor ({p.days} gün).",
                f"The number of days written in the row does not match its dates ({p.days}).",
            )
        )
    others = list(dict.fromkeys(n for t in p.terms for n in t.names_on(p.start, p.end)))[:3]
    if others:
        out.append(
            (
                "overlap",
                f"Bazı günlerde zaten tatil var: {', '.join(others)}.",
                f"Some of these days already have a holiday: {', '.join(others)}.",
            )
        )
    return [{"code": c, "tr": tr, "en": en} for c, tr, en in out]


def _choices(p: Proposal) -> list[dict[str, str]]:
    add = ("Tatil olarak ekle", "Add as a holiday")
    if p.half:
        add = (
            ("Bütün gün tatil yap", "Close the whole day")
            if p.days == 1
            else ("Bütün gün olarak ekle", "Add as whole days")
        )
    elif p.days > MAX_DAYS:
        add = (f"{p.days} günü ekle", f"Add all {p.days} days")
    return [
        {"code": "merge", "label_tr": add[0], "label_en": add[1]},
        {"code": "keep_new", "label_tr": "Ekleme", "label_en": "Do not add"},
    ]


def review_item(p: Proposal) -> tuple[str, str, dict[str, Any]]:
    """``(item id, English title, fields)`` for :func:`app.council.review.build_items`."""
    terms = [{"id": t.id, "code": t.code, "name": t.name} for t in p.terms]
    where_tr = f" ({terms[0]['code']} dönemi)" if len(terms) == 1 else ""
    where_en = f" (term {terms[0]['code']})" if len(terms) == 1 else ""
    head = f"{p.name}: {_span(p.start, p.end)}"
    return (
        p.id,
        head + where_en,
        {
            "title_tr": head + where_tr,
            "file_index": p.files[0],
            "file_indexes": p.files,
            "state": p.state,
            "current": {**p.brief(), "days": p.days},
            "terms": terms,
            "notes": _notes(p),
            "choices": _choices(p) if p.state == OPEN else [],
            "source": p.source,
        },
    )


def permission_note(item: dict[str, Any]) -> dict[str, Any]:
    """The item for a person who may not add holidays: the commit would leave it out, so say it before."""
    note = {
        "code": "permission",
        "tr": "Tatil ekleme izniniz yok: siz yazarsanız eklenmez, izni olan biri yazarsa eklenir.",
        "en": "You may not add holidays: it is left out when you write, and added when someone with that right does.",
    }
    return {**item, "notes": [*item.get("notes", []), note]} if item.get("state") == OPEN else item


def refuse(item: dict[str, Any], action: str, value: dict[str, Any] | None) -> str | None:
    """Why a decision on a holiday item is not stored (English, a council message), else ``None``."""
    if action == "reject":
        return None
    if item["state"] != OPEN:
        return "this holiday cannot be added"
    codes = [t["code"] for t in item["terms"]]
    if action == "edit" and (value or {}).get("term") not in codes:
        return "choose one of the terms that have these days"
    if action == "accept" and len(codes) > 1:
        return "choose one of the terms that have these days"
    return None


# --------------------------------------------------------------------------------------------------
# Commit
# --------------------------------------------------------------------------------------------------


async def write(
    session: AsyncSession,
    job: CouncilJob,
    decided: dict[str, dict[str, Any]],
    chosen: list[int],
    term: Term,
    actor: User | None,
    *,
    allowed: bool,
) -> dict[str, Any] | None:
    """Create the accepted holidays of the ``chosen`` files; what came of every calendar row (``None``: no calendar).

    Each goes to the term that has its days: the one the person picked, else ``term`` (the commit's), else the only
    one. A dry run calls this inside its rolled-back transaction like the rest of the commit."""
    from app.api.v1.holidays import create_holiday
    from app.schemas.crbs import HolidayIn

    records = await storage.records_by_file(session, job)
    kinds = Counter(r.get("kind") for fi in chosen for r in _rows(fi, records.get(fi, []), decided))
    if not kinds:
        return None
    lists: dict[str, list[dict[str, Any]]] = {"added": [], "already": [], "not_added": []}
    counts: Counter[str] = Counter()

    def note(what: str, entry: dict[str, Any]) -> None:
        counts[what] += 1
        if len(lists[what]) < LIST_MAX:
            lists[what].append(entry)

    for p in await proposals(session, job, decided):
        if not set(p.files) & set(chosen):
            continue
        d = decided.get(p.id) or {}
        if d.get("action") == "reject":
            counts["rejected"] += 1
            continue
        if p.state == "there" and p.near is not None:
            note("already", p.brief(p.near.code))
            continue
        if p.state != OPEN:
            note("not_added", p.brief(p.near.code if p.near else None, reason=p.state))
            continue
        if not d:
            counts["undecided"] += 1
            continue
        by_code = {t.code: t for t in p.terms}
        target = by_code.get(str((d.get("value") or {}).get("term"))) or by_code.get(term.code)
        if target is None and len(p.terms) == 1:
            target = p.terms[0]
        if target is None or target.id is None:
            note("not_added", p.brief(reason="several_terms"))
            continue
        if not allowed:
            note("not_added", p.brief(target.code, reason="permission"))
            continue
        now = (
            await session.execute(
                select(Holiday.date_start, Holiday.date_end, Holiday.name).filter_by(term_id=target.id)
            )
        ).all()
        if TermDays(target.id, "", "", target.start, target.end, tuple((a, b, n) for a, b, n in now)).covers(
            p.start, p.end
        ):
            note("already", p.brief(target.code))  # a wider one of this file was added a moment ago
            continue
        body = HolidayIn(term_id=target.id, name=p.name, date_start=p.start, date_end=p.end)
        try:
            await create_holiday(body, session, cast(User, actor))
        except HTTPException:  # the page's own check says no (the term's dates changed meanwhile)
            note("not_added", p.brief(target.code, reason="outside"))
            continue
        note("added", p.brief(target.code))
    keys = ("added", "already", "not_added", "rejected", "undecided")
    return {
        **lists,
        "counts": {**{k: counts[k] for k in keys}, "exam_rows": kinds["EXAM"], "other_rows": kinds["OTHER"]},
    }


__all__ = [
    "MAX_DAYS",
    "PERMISSION",
    "Proposal",
    "holiday_name",
    "permission_note",
    "proposals",
    "refuse",
    "review_item",
    "write",
]
