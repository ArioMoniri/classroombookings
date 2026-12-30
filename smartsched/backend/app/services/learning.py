"""Learned suggestions: priors, explanations, decisions and resettable memory (P19-L3 / P19-L4).

Model (review 2026-10-15 §3b, decisions in docs/ROADMAP.md Phase 19):

* **score** of a (subject, attribute, value) for a target term T = Σ weight·sign·0.5^(Δterms/2), Δterms = lecture
  terms between the evidence's term and T (half-life of two terms).
* **confidence** = Wilson lower bound of support / total, with z = 1 (:data:`WILSON_Z`). With z = 1.96 the
  decided minimum evidence (2 rows over 2 terms, 3 repeats in one term) could never reach 0.6 (6/6 rows would be
  needed), so the one-sigma bound is used: 2/2 -> 0.67, 3/3 -> 0.75, 8/8 -> 0.89, 1/2 -> 0.21.
* **suggested** only when score > 0, support >= 2 over >= 2 terms or >= 3 in one term, confidence >= 0.6 and the
  attribute has a soft rule to propose. Room, room-feature (its proposal names the tagged rooms) and time
  evidence counts only from terms of T's season (a Güz room says nothing about Bahar, academician needs §3.2);
  building evidence is kept across seasons and labelled "farklı dönem verisi" (L2: a building at most).
* **suggest only**: nothing here is applied without a person. Accepting creates one soft, targeted
  ``ConstraintRow(source="LEARNED")`` of the allowlist {room_preference, building_preference,
  same_room_across_weeks, day_window}, weight 5 by default (Q7: learned 5 < explicit 10), checked by
  :mod:`app.services.constraint_guard` and the per-source policy of ``app.ai.catalog``.
* explicit requests always win: classes of T that already request or hold rooms / a building (or a fixed time, for
  a time band) are not targeted; a suggestion with no class left is hidden (``room_already_set`` when every class
  already holds its definitive room, else ``explicit_request_wins``). A term whose classes are all roomed (Güz
  2026 as imported) therefore shows its people's building habits as hidden priors, not open cards: they become
  cards for the classes of a term that still need a room. A room below the classes' current
  enrolment or no longer bookable is never suggested.
* stored text names no person (KVKK): ``{subject}`` is filled when read, from the FK. The accepted rule's
  ``source_ref.explanation`` uses the person's title + initials (:func:`masked_person`), never a bare id.

Memory reset (planning.admin, audited): person / term / all stamps ``reset_id`` on the matching observations and
dismissals and leaves a watermark so they are not learned again; undo within 30 days restores them; a daily purge
deletes expired resets' rows. A KVKK erasure deletes a person's observations, dismissals and priors at once and
cannot be undone. Neither touches requests, runs, bookings or accepted rules.
"""

from __future__ import annotations

import asyncio
import contextlib
import hashlib
import logging
import math
import re
from collections import defaultdict
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

from sqlalchemy import delete, func, insert, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.importers import normalize as n
from app.models import (
    ConstraintRow,
    Course,
    ExamRequest,
    Instructor,
    LearnedObservation,
    LearnedPrior,
    LearningReset,
    MeetingRequest,
    Program,
    Room,
    ScheduleRun,
    Section,
    SectionInstructor,
    Setting,
    Term,
    User,
)
from app.models.base import utcnow
from app.models.learning import SuggestionFeedback
from app.services import constraint_guard
from app.services.events import publish_event
from app.services.learning_extract import BANDS, SIGNALS, band_range, exam_seats
from app.services.seasons import season_of  # AS-02: one definition, re-exported here
from app.services.tr_grammar import _spoken_tail

log = logging.getLogger("smartsched.learning")

LEARNED_KINDS: frozenset[str] = frozenset(
    {"room_preference", "building_preference", "same_room_across_weeks", "day_window", "day_preference"}
)
LEARNED_WEIGHT = 5  # Q7: learned preference weight 5 < explicit soft preference 10
MAX_WEIGHT = 5
MIN_CONFIDENCE = 0.6
MIN_TERMS, MIN_TERM_SUPPORT, MIN_ONE_TERM = 2, 2, 3
WILSON_Z = 1.0
UNDO_DAYS = 30
SNOOZE_MODES = ("next_solve", "P7D", "next_term")
#: evidence that counts only from terms of the target term's season (L2: other-season data gives a building at most).
#: ``tag`` is here because its proposal names the tagged rooms (room_preference with room_ids): a Bahar PC-lab
#: habit must not become a Güz room suggestion (round-1 T-R1-40 b)
SAME_SEASON_ATTRS = frozenset({"room", "tag", "day", "period", "day_period"})
#: ``avoid_day``: a weekday (Monday..Friday) an instructor never taught on. Derived from the ``day`` evidence of
#: every season; three to six lectures leave a day unused by chance, so it needs a real history
AVOID_MIN_TERMS, AVOID_MIN_PER_TERM, AVOID_MIN_LECTURES, AVOID_MIN_DAYS = 2, 3, 7, 3
WEEKDAYS = (1, 2, 3, 4, 5)
#: exam terms learn from exam terms only, and class terms from class terms only: on Bahar and Final 2026 the lecture
#: room was one of the exam's rooms in 72 of 448 exams (12 of the 125 whose lecture room would have fitted)
EXAM_SEASONS = frozenset({"FINAL", "BUT", "EXAM"})
LEVELS = ((0.8, "high", "Yüksek"), (0.6, "medium", "Orta"), (0.5, "low", "Düşük"))
_DAYS_TR = {1: "Pazartesi", 2: "Salı", 3: "Çarşamba", 4: "Perşembe", 5: "Cuma", 6: "Cumartesi", 7: "Pazar"}
_DAYS_EN = {1: "Monday", 2: "Tuesday", 3: "Wednesday", 4: "Thursday", 5: "Friday", 6: "Saturday", 7: "Sunday"}
_BAND_TR = {"morning": "sabah", "afternoon": "öğleden sonra", "evening": "akşam"}
#: a band's clock times in a stored sentence, e.g. "(08:30–13:20)": refreshed from the grid at read time (RF-14)
_BAND_HOURS_RE = re.compile(r"\(\d{2}:\d{2}–\d{2}:\d{2}\)")
_SEASON_MONTH = {"BAHAR": 2, "FINAL": 6, "BUT": 6, "YAZ": 7, "GUZ": 9}
_BACK, _FRONT = set("aıouAIOU"), set("eiöüEİÖÜ")
_HARD = set("fstkçşhpFSTKÇŞHP")


async def _count(session: AsyncSession, stmt: Any) -> int:
    """Rows touched by a bulk UPDATE / DELETE."""
    res = await session.execute(stmt)
    return int(getattr(res, "rowcount", 0) or 0)


class LearningError(Exception):
    """``detail`` is a plain string or a coded ``{"code", "message_tr", "message_en"}`` dict (HTTP ``detail``)."""

    def __init__(self, status: int, detail: str | dict[str, Any]) -> None:
        super().__init__(detail if isinstance(detail, str) else detail.get("message_en") or detail.get("code"))
        self.status = status
        self.detail = detail


#: the typed confirmation words of "reset everything" and the KVKK erasure (phase19-suggestions.md §6: SIFIRLA in
#: Turkish, RESET in English, either accepted in either locale), compared after a Turkish casefold
CONFIRM_WORDS = frozenset({"sıfırla", "reset"})


def check_confirm_word(word: str | None) -> None:
    """#110: the server-side half of the typed word. ``sıfırla`` / ``SIFIRLA`` / ``reset`` pass (NBSP and outer
    spaces ignored); ``sifirla`` (dotted i), a missing word or anything else is a coded 422 that hides nothing."""
    from app.importers.normalize import tr_casefold

    if word is not None and tr_casefold(str(word)) in CONFIRM_WORDS:
        return
    raise LearningError(
        422,
        {
            "code": "reset_word_mismatch",
            "message_tr": "Yazılan kelime eşleşmiyor. Onaylamak için SIFIRLA (ya da RESET) yazın.",
            "message_en": "The typed word does not match. Type RESET (or SIFIRLA) to confirm.",
        },
    )


# ------------------------------------------------------------------------------------------------ helpers


def band_hours(name: str) -> str:
    """The clock times of a learning band in the period grid in use (``08:30–13:20`` for ``morning`` by default).
    RF-14: read from ``normalize.PERIODS`` at every call (admins edit the grid, RF-09; it changes in place), never
    cached at import time; ``""`` for an unknown band."""
    rng = band_range(name)
    if rng is None or not 1 <= rng[0] <= rng[1] <= len(n.PERIODS):
        return ""
    return f"{n.PERIODS[rng[0] - 1].start:%H:%M}–{n.PERIODS[rng[1] - 1].end:%H:%M}"


def _band_of_prior(p: LearnedPrior) -> str | None:
    return p.value if p.attribute == "period" else None


def _value_label(p: LearnedPrior) -> Any:
    """The stored value label of a prior, a period band with the current grid's times (RF-14)."""
    label = (p.evidence or {}).get("value_label")
    band = _band_of_prior(p)
    if band is None or not isinstance(label, dict):
        return label
    return {k: _fill(v, "", band) if isinstance(v, str) else v for k, v in label.items()}


def _evidence(p: LearnedPrior) -> dict[str, Any]:
    """The evidence as returned: its ``value_label`` with the current grid's times, like ``value_label`` (E2EA2-F05)."""
    ev = dict(p.evidence or {})
    if "value_label" in ev:
        ev["value_label"] = _value_label(p)
    return ev


def locative(text: str) -> str:
    """``text`` + the locative suffix: ``A 204'te``, ``C 201'de``, ``A Blok'ta``, ``A 106'da``."""
    word = _spoken_tail(text)
    vowels = [c for c in word if c in _BACK or c in _FRONT]
    front = bool(vowels) and vowels[-1] in _FRONT
    hard = bool(word) and word[-1] in _HARD
    return f"{text.rstrip()}'{'t' if hard else 'd'}{'e' if front else 'a'}"


def masked_person(title: str | None, full_name: str | None) -> str:
    """A person as title + initials (``Öğr. Gör. A. Y. Y.``): what the stored rule text and the reset rows show
    (KVKK: no full name is stored with learned data; round-1 T-R1-41 replaced the bare ``#98``)."""
    letters = []
    for w in (full_name or "").split():
        head = w.lstrip("(\"'")[:1]
        if head:
            letters.append(f"{head.replace('i', 'İ').replace('ı', 'I').upper()}.")
    return " ".join(x for x in ((title or "").strip(), " ".join(letters)) if x)


def wilson_lower(pos: int, total: int, z: float = WILSON_Z) -> float:
    if total <= 0:
        return 0.0
    p = pos / total
    z2 = z * z
    centre = p + z2 / (2 * total)
    margin = z * math.sqrt(p * (1 - p) / total + z2 / (4 * total * total))
    return max(0.0, (centre - margin) / (1 + z2 / total))


def level_of(confidence: float) -> dict[str, str] | None:
    for lo, en, tr in LEVELS:
        if confidence >= lo:
            return {"code": en, "tr": tr, "en": en.capitalize()}
    return None


def term_date(term: Term) -> date:
    if term.start_date is not None:
        return term.start_date
    m = re.search(r"(19|20)\d{2}", term.code or "")
    year = int(m.group(0)) if m else 2000
    return date(year, _SEASON_MONTH.get(season_of(term), 1), 1)


def is_lecture_term(term: Term) -> bool:
    return (term.kind or "REGULAR").upper() not in ("FINAL", "BUT")


def term_distance(terms: Mapping[int, Term], a: int, b: int) -> int:
    """Lecture terms from ``a`` to ``b`` (0 for the same term)."""
    if a == b or a not in terms or b not in terms:
        return 0
    da, db = sorted((term_date(terms[a]), term_date(terms[b])))
    between = sum(1 for t in terms.values() if is_lecture_term(t) and da < term_date(t) < db)
    return between + 1


def _term_label(t: Term) -> str:
    return t.code


# ------------------------------------------------------------------------------------------------ priors


Unit = tuple[Any, ...]


def evidence_unit(term_id: int | None, src: str, sid: int, sign: int, detail: Mapping[str, Any] | None) -> Unit:
    """One piece of evidence: a request row, except that the rows of one lecture (FIZ 111 §1 listed once per
    programme: same course, day, periods and rooms in one term) are one lecture, not five repeats."""
    tag = "neg" if sign < 0 else "pos"
    if src in ("meeting_requests", "exam_requests") and detail and detail.get("course"):
        periods = tuple(detail.get("periods") or ())
        rooms = tuple(sorted(str(r) for r in detail.get("rooms") or ()))
        return ("lecture", term_id, str(detail["course"]), detail.get("day"), periods, rooms, tag)
    return (src, sid, tag)


@dataclass
class _Group:
    rows_pos: dict[str, set[Unit]] = field(default_factory=lambda: defaultdict(set))
    rows_neg: dict[str, set[Unit]] = field(default_factory=lambda: defaultdict(set))
    score: dict[str, float] = field(default_factory=lambda: defaultdict(float))
    scored: set[tuple[str, Unit, str]] = field(default_factory=set)
    all_pos: set[Unit] = field(default_factory=set)
    row_term: dict[Unit, int | None] = field(default_factory=dict)
    kinds: dict[str, dict[str, int]] = field(default_factory=lambda: defaultdict(lambda: defaultdict(int)))
    requests: dict[str, set[int]] = field(default_factory=lambda: defaultdict(set))
    excluded: dict[str, dict[str, dict[str, Any]]] = field(default_factory=lambda: defaultdict(dict))


def _proposal(attribute: str, value: str, tagged: Mapping[str, list[int]]) -> dict[str, Any] | None:
    if attribute == "room" and value.isdigit():
        return {"kind": "room_preference", "params": {"room_ids": [int(value)]}}
    if attribute == "building":
        return {"kind": "building_preference", "params": {"building": value}}
    if attribute == "period":
        rng = band_range(value)
        if rng:
            return {"kind": "day_window", "params": {"earliest": rng[0], "latest": rng[1]}}
    if attribute == "tag" and tagged.get(value):
        return {"kind": "room_preference", "params": {"room_ids": list(tagged[value])}}
    if attribute == "day" and value.isdigit():
        return {"kind": "day_preference", "params": {"days": [int(value)]}}
    if attribute == "avoid_day" and value.isdigit():
        return {"kind": "day_preference", "params": {"days": [d for d in WEEKDAYS if d != int(value)]}}
    return None  # day_period: a weekday and a band together has no rule kind


def _value_text(attribute: str, value: str, rooms: Mapping[int, Room]) -> dict[str, str]:
    if attribute == "room" and value.isdigit() and int(value) in rooms:
        name = rooms[int(value)].display_name
        return {"tr": name, "en": name, "tr_loc": locative(name), "en_loc": f"in {name}"}
    if attribute == "building":
        tr_b = f"{value} Blok"
        return {"tr": tr_b, "en": f"{value} block", "tr_loc": locative(tr_b), "en_loc": f"in {value} block"}
    if attribute == "period":
        band, hours = _BAND_TR.get(value, value), band_hours(value)
        return {
            "tr": f"{band} saatleri ({hours})",
            "en": f"the {value} ({hours})",
            "tr_loc": f"{band} saatlerinde ({hours})",
            "en_loc": f"in the {value} ({hours})",
        }
    if attribute == "tag":
        return {"tr": f"{value} özellikli derslik", "en": f"a {value} room", "tr_loc": f"{value} özellikli derslikte"}
    if attribute == "day" and value.isdigit():
        d = int(value)
        tr_day, en_day = _DAYS_TR.get(d, value), _DAYS_EN.get(d, value)
        return {"tr": tr_day, "en": en_day, "tr_loc": f"{tr_day} günü", "en_loc": f"on {en_day}"}
    if attribute == "avoid_day" and value.isdigit():
        d = int(value)
        return {"tr": f"{_DAYS_TR.get(d, value)} hariç", "en": f"not {_DAYS_EN.get(d, value)}"}
    if attribute == "day_period" and ":" in value:
        day_s, b = value.split(":", 1)
        day_i = int(day_s) if day_s.isdigit() else 0
        tr = f"{_DAYS_TR.get(day_i, day_s)} {_BAND_TR.get(b, b)}"
        en = f"{_DAYS_EN.get(day_i, day_s)} {b}"
        return {"tr": tr, "en": en, "tr_loc": tr, "en_loc": f"on {en}"}
    return {"tr": value, "en": value, "tr_loc": value, "en_loc": f"in {value}"}


def explanation(
    attribute: str, vt: Mapping[str, str], support: int, total: int, terms: list[dict[str, Any]], cross: bool
) -> dict[str, str]:
    """TR + EN evidence sentence with counts and terms; ``{subject}`` is filled at read time. Never says
    "her zaman" / "always" (fewer than 3 terms of history is the normal case)."""
    seen = [t for t in terms if t["pos"]]
    k = len(seen)
    breakdown = ", ".join(f"{t['code']}: {t['pos']}/{t['total']}" for t in terms)
    if attribute == "period":
        where_tr, where_en = vt["tr_loc"], vt.get("en_loc", vt["en"])
        tr = (
            f"{{subject}} {k} dönemdir {where_tr} ders veriyor: {support}/{total} ders ({breakdown})."
            if k >= 2
            else f"{{subject}}: tek dönemde {support}/{total} ders {where_tr} ({breakdown})."
        )
    elif attribute == "tag":
        where_tr, where_en = vt["tr"], vt["en"]
        tr = (
            f"{{subject}} {k} dönemdir {where_tr} istiyor: {support}/{total} talep ({breakdown})."
            if k >= 2
            else f"{{subject}}: tek dönemde {support}/{total} talepte {where_tr} istendi ({breakdown})."
        )
    else:
        where_tr, where_en = vt["tr_loc"], vt.get("en_loc", vt["en"])
        tr = (
            f"{{subject}} {k} dönemdir {where_tr}: {support}/{total} kayıt ({breakdown})."
            if k >= 2
            else f"{{subject}}: tek dönemde {support}/{total} kayıt {where_tr} ({breakdown})."
        )
    if attribute == "tag":
        en = (
            f"{{subject}} has asked for {where_en} for {k} terms: {support} of {total} requests ({breakdown})."
            if k >= 2
            else f"{{subject}} asked for {where_en} in {support} of {total} requests in one term ({breakdown})."
        )
    else:
        en = (
            f"{{subject}} has been {where_en} for {k} terms: {support} of {total} records ({breakdown})."
            if k >= 2
            else f"{{subject}}: {support} of {total} records in one term were {where_en} ({breakdown})."
        )
    if cross:
        tr += " Farklı dönem verisi içerir."
        en += " Includes other-season data."
    return {"tr": tr, "en": en}


_EXCLUDED_TEXT = {
    "locked_double_booking": ("kilitli çift rezervasyon", "locked double booking"),
    "over_capacity_lock": ("kapasite üstü kilit", "over-capacity lock"),
}


def _excluded_out(raw: Mapping[str, Mapping[str, Any]]) -> list[dict[str, Any]]:
    out = []
    for reason, info in sorted(raw.items()):
        out.append(
            {
                "reason": reason,
                "lectures": len(info["units"]),
                "terms": sorted(info["terms"]),
                "size": int(info["size"]) or None,
                "seats": info["seats"],
            }
        )
    return out


def excluded_explanation(vt: Mapping[str, str], excluded: list[dict[str, Any]]) -> dict[str, str]:
    """Why a definitive room is not learned (academician needs §3.4: planner errors are no evidence)."""
    tr_parts, en_parts = [], []
    for e in excluded:
        tr, en = _EXCLUDED_TEXT.get(e["reason"], (e["reason"], e["reason"]))
        if e.get("size") and e.get("seats"):
            tr += f": {e['size']} öğrenci, {e['seats']} koltuk"
            en += f": {e['size']} students, {e['seats']} seats"
        when = ", ".join(e["terms"])
        tr_parts.append(f"{tr}; {when}: {e['lectures']} ders")
        en_parts.append(f"{en}; {when}: {e['lectures']} lecture{'s' if e['lectures'] != 1 else ''}")
    return {
        "tr": f"{{subject}}: {vt['tr']} kesinleşen derslikti ama öğrenilmedi ({' | '.join(tr_parts)}).",
        "en": f"{{subject}}: {vt['en']} was the definitive room but is not learned ({' | '.join(en_parts)}).",
    }


def _claim(vt: Mapping[str, str]) -> dict[str, str]:
    return {"tr": f"{{subject}} için {vt['tr']} tercih edilsin mi?", "en": f"Prefer {vt['en']} for {{subject}}?"}


def if_accepted(weight: int) -> dict[str, str]:
    return {
        "tr": f"Kabul ederseniz yumuşak bir tercih (ağırlık {weight}) eklenir; kesin kural değildir.",
        "en": f"If accepted: adds a soft preference (weight {weight}), not a hard rule.",
    }


def avoided_days(by_term: Mapping[int, Mapping[Unit, str]]) -> tuple[int, dict[int, int], list[int]]:
    """``(lectures, lectures per term, weekdays never used)`` of one instructor from ``{term: {lecture: day}}``.
    Terms with fewer than ``AVOID_MIN_PER_TERM`` dated lectures say nothing, but a lecture there still disproves."""
    counts = {t: len(rows) for t, rows in by_term.items() if len(rows) >= AVOID_MIN_PER_TERM}
    used = {int(d) for rows in by_term.values() for d in rows.values()}
    total = sum(counts.values())
    if len(counts) < AVOID_MIN_TERMS or total < AVOID_MIN_LECTURES or len(used) < AVOID_MIN_DAYS:
        return total, counts, []
    return total, counts, [d for d in WEEKDAYS if d not in used]


def _avoid_text(day: int, total: int, terms: list[dict[str, Any]]) -> dict[str, str]:
    """A question, never a statement about the person (academician needs, section 3.2)."""
    tr_day, en_day = _DAYS_TR[day], _DAYS_EN[day]
    breakdown = ", ".join(f"{t['code']}: {t['total']}" for t in terms)
    return {
        "tr": f"{{subject}}: {tr_day} günü hiç dersi olmadı ({len(terms)} dönem, {total} ders; {breakdown}).",
        "en": f"{{subject}} had no class on {en_day} ({len(terms)} terms, {total} lectures; {breakdown}).",
        "claim_tr": f"{{subject}} için {tr_day} gününden kaçınılsın mı?",
        "claim_en": f"Avoid {en_day} for {{subject}}?",
    }


#: this file's content: a release that computes priors differently computes them once more
_CODE = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()[:12]
#: settings row per term: the evidence its priors were computed from, shared by every worker and kept over a restart
FRESH_PREFIX = "learning.fresh."


async def _fingerprint(session: AsyncSession) -> str:
    obs = (
        await session.execute(
            select(func.count(), func.max(LearnedObservation.id), func.count(LearnedObservation.reset_id))
        )
    ).one()
    rs = (
        await session.execute(
            select(
                func.count(),
                func.max(LearningReset.id),
                func.count(LearningReset.undone_at),
                func.count(LearningReset.purged_at),
            )
        )
    ).one()
    return "|".join(str(v if v is not None else "") for v in (*tuple(obs), *tuple(rs), _CODE))


async def _mark_fresh(session: AsyncSession, term_id: int, fingerprint: str) -> None:
    """In the transaction of the priors themselves (kept or rolled back with them); an upsert, as two workers may
    finish the same term together, and not through the ORM: this is bookkeeping, not a setting somebody changed."""
    from sqlalchemy.dialects import postgresql, sqlite

    insert_ = postgresql.insert if session.get_bind().dialect.name == "postgresql" else sqlite.insert
    row = {"value": fingerprint, "updated_at": utcnow()}
    stmt = insert_(Setting).values(key=f"{FRESH_PREFIX}{term_id}", is_secret=False, **row)
    await session.execute(stmt.on_conflict_do_update(index_elements=["key"], set_=row))


async def ensure_priors(session: AsyncSession, term_id: int, *, force: bool = False) -> bool:
    """Recompute the term's priors when the evidence changed since the last computation, by whichever worker."""
    fp = await _fingerprint(session)
    has = (await session.execute(select(func.count()).where(LearnedPrior.term_id == term_id))).scalar_one()
    if not force and has:
        kept = await session.execute(select(Setting.value).where(Setting.key == f"{FRESH_PREFIX}{term_id}"))
        if kept.scalar_one_or_none() == fp:
            return False
        from app.services import learning_versions as lv

        if await lv.pinned(session, term_id):  # AS-13: a reverted version holds until the next manual refresh
            return False
    await _recompute_fresh(session, term_id, fp)
    return True


async def _recompute_fresh(session: AsyncSession, term_id: int, fp: str) -> int:
    count = await recompute_priors(session, term_id)
    # a reset or an extraction that committed while this recompute ran must trigger the next one (T-R2-24):
    # the term is marked fresh only when the evidence it read is still the evidence in the database
    if await _fingerprint(session) == fp:
        await _mark_fresh(session, term_id, fp)
    return count


async def forget_fresh(session: AsyncSession, term_id: int | None = None) -> None:
    """The next read computes the term's priors again (None: every term's), on every worker once this commits."""
    q = delete(Setting).where(Setting.key.startswith(FRESH_PREFIX, autoescape=True))
    if term_id is not None:
        q = delete(Setting).where(Setting.key == f"{FRESH_PREFIX}{term_id}")
    await session.execute(q.execution_options(synchronize_session=False))


def _priors_from(
    evidence: Iterable[Any],
    term_id: int,
    terms: dict[int, Term],
    rooms: dict[int, Room],
    tagged: dict[str, list[int]],
    habits: dict[str, dict[str, Any]],
    min_conf: dict[str, float],
    now: datetime,
) -> dict[tuple[str, str, str, str], dict[str, Any]]:
    """The priors of target term ``term_id``, per ``(subject type, subject, attribute, value)``, from the rows of
    evidence :func:`recompute_priors` read. Pure computation: it runs in a worker thread."""
    from app.services import learning_versions as lv

    season = season_of(terms[term_id])
    exam_term = season in EXAM_SEASONS
    groups: dict[tuple[str, str, str], _Group] = defaultdict(_Group)
    cross: dict[tuple[str, str, str, str], bool] = defaultdict(bool)
    taught: dict[str, dict[int, dict[Unit, str]]] = defaultdict(lambda: defaultdict(dict))
    taught_requests: dict[str, set[int]] = defaultdict(set)
    declined: set[tuple[str, str, str]] = set()
    seasons = {tid: season_of(t) for tid, t in terms.items()}
    decays = {tid: 0.5 ** (term_distance(terms, term_id, tid) / 2) for tid in terms}
    for t_id, kind, st, sk, attr, val, sign, weight, src, sid, detail in evidence:
        tid_k = int(t_id) if t_id is not None else -1
        known = tid_k in terms
        other = known and seasons[tid_k] != season
        if (known and (seasons[tid_k] in EXAM_SEASONS) != exam_term) or (exam_term and not known):
            continue
        if attr == "avoid_day":  # only a decision on such a card: a dismissal ends the habit, an accept adds no lecture
            if sign < 0:
                declined.add((st, sk, val))
            continue
        if attr == "day" and st == "instructor" and kind == "request_time" and known and weight and sign > 0:
            taught[sk][tid_k][evidence_unit(t_id, src, sid, sign, detail)] = val
            if detail and detail.get("request_id"):
                taught_requests[sk].add(int(detail["request_id"]))
        if attr in SAME_SEASON_ATTRS and (not known or other):
            continue
        g = groups[(st, sk, attr)]
        row = evidence_unit(t_id, src, sid, sign, detail)
        if not weight:  # a planner lock that is never learned: named on the prior, counted nowhere
            reason = str((detail or {}).get("excluded") or "excluded")
            info = g.excluded[val].setdefault(reason, {"units": set(), "size": 0, "seats": None, "terms": set()})
            info["units"].add(row)
            info["terms"].add(terms[tid_k].code if known else "—")
            info["size"] = max(int(info["size"]), int((detail or {}).get("size") or 0))
            info["seats"] = (detail or {}).get("seats") or info["seats"]
            continue
        g.row_term[row] = t_id
        if (val, row, kind) not in g.scored:  # a lecture listed once per programme counts once
            g.scored.add((val, row, kind))
            g.score[val] += weight * sign * (decays[tid_k] if known else 1.0)
        g.kinds[val][kind] += 1
        if detail and detail.get("request_id"):
            g.requests[val].add(int(detail["request_id"]))
        if sign < 0:
            g.rows_neg[val].add(row)
        else:
            g.rows_pos[val].add(row)
            g.all_pos.add(row)
        if other:
            cross[(st, sk, attr, val)] = True

    computed: dict[tuple[str, str, str, str], dict[str, Any]] = {}
    for (st, sk, attr), g in groups.items():
        for val in set(g.rows_pos) | set(g.rows_neg) | set(g.excluded):
            pos = g.rows_pos.get(val, set())
            excluded = _excluded_out(g.excluded.get(val, {}))
            if not pos and not excluded:
                continue
            universe = g.all_pos | g.rows_neg.get(val, set())
            support, total = len(pos), len(universe)
            per_term: dict[int | None, list[int]] = defaultdict(lambda: [0, 0])
            for row in universe:
                per_term[g.row_term.get(row)][1] += 1
            for row in pos:
                per_term[g.row_term.get(row)][0] += 1
            term_rows = sorted(
                (
                    {
                        "term_id": tid,
                        "code": _term_label(terms[tid]) if tid in terms else "—",
                        "pos": c[0],
                        "total": c[1],
                    }
                    for tid, c in per_term.items()
                ),
                key=lambda d: term_date(terms[d["term_id"]]) if d["term_id"] in terms else date.min,
            )
            seen_terms = sum(1 for d in term_rows if int(d["pos"] or 0))
            best_one = max((int(d["pos"] or 0) for d in term_rows), default=0)
            conf = round(wilson_lower(support, total), 4)
            score = round(g.score.get(val, 0.0), 4)
            proposal = _proposal(attr, val, tagged)
            enough = (seen_terms >= MIN_TERMS and support >= MIN_TERM_SUPPORT) or best_one >= MIN_ONE_TERM
            is_cross = cross.get((st, sk, attr, val), False)
            vt = _value_text(attr, val, rooms)
            computed[(st, sk, attr, val)] = {
                "score": score,
                "support": support,
                "total": total,
                "terms_count": seen_terms,
                "confidence": conf,
                "suggestible": bool(proposal)
                and score > 0
                and enough
                and conf >= max(MIN_CONFIDENCE, min_conf.get(attr, MIN_CONFIDENCE))
                and (habits.get(lv.scope_key(st, sk, attr, val)) or {}).get("state") not in ("disabled", "corrected"),
                "active": True,
                "proposal": proposal,
                "explanation": {
                    **(
                        explanation(attr, vt, support, total, term_rows, is_cross)
                        if pos
                        else excluded_explanation(vt, excluded)
                    ),
                    "claim_tr": _claim(vt)["tr"],
                    "claim_en": _claim(vt)["en"],
                },
                "evidence": {
                    "terms": term_rows,
                    "kinds": dict(g.kinds.get(val, {})),
                    "request_ids": sorted(g.requests.get(val, set()))[:50],
                    "cross_season": is_cross,
                    "value_label": {"tr": vt["tr"], "en": vt["en"]},
                    "excluded": excluded,
                    **(
                        {"habit": habits[lv.scope_key(st, sk, attr, val)]}
                        if lv.scope_key(st, sk, attr, val) in habits
                        else {}
                    ),
                },
                "computed_at": now,
            }

    for sk, by_term in taught.items():
        lectures, counts, unused = avoided_days(by_term)
        rows_ = [
            {"term_id": tid, "code": _term_label(terms[tid]), "pos": c, "total": c}
            for tid, c in sorted(counts.items(), key=lambda x: (term_date(terms[x[0]]), x[0]))
        ]
        conf = round(1 - (1 - 1 / len(WEEKDAYS)) ** lectures, 4)  # how unlikely an unused day is by chance alone
        for d in unused:
            key = ("instructor", sk, "avoid_day", str(d))
            habit = habits.get(lv.scope_key(*key))
            vt = _value_text("avoid_day", str(d), rooms)
            computed[key] = {
                "score": -1.0 if ("instructor", sk, str(d)) in declined else float(lectures),
                "support": lectures,
                "total": lectures,
                "terms_count": len(counts),
                "confidence": conf,
                "suggestible": ("instructor", sk, str(d)) not in declined
                and conf >= max(MIN_CONFIDENCE, min_conf.get("avoid_day", MIN_CONFIDENCE))
                and (habit or {}).get("state") not in ("disabled", "corrected"),
                "active": True,
                "proposal": _proposal("avoid_day", str(d), tagged),
                "explanation": _avoid_text(d, lectures, rows_),
                "evidence": {
                    "terms": rows_,
                    "kinds": {"request_time": lectures},
                    "request_ids": sorted(taught_requests[sk])[:50],
                    "cross_season": False,
                    "value_label": vt,
                    "excluded": [],
                    **({"habit": habit} if habit else {}),
                },
                "computed_at": now,
            }
    return computed


async def recompute_priors(
    session: AsyncSession, term_id: int, *, subjects: list[tuple[str, str]] | None = None
) -> int:
    """Upsert the priors of target term ``term_id`` from the visible observations (``reset_id IS NULL``).

    ``subjects`` (``[(subject_type, subject_key), ...]``) limits the work to those subjects' priors: a person reset
    and its undo recompute the person at once (milliseconds) instead of leaving the whole term to the next read."""
    terms = {t.id: t for t in (await session.execute(select(Term))).scalars()}
    target = terms.get(term_id)
    if target is None:
        raise LearningError(404, "term not found")
    from app.services import learning_versions as lv

    habits = await lv.habit_overrides(session)  # RF-07: disabled / corrected habits are never suggested
    min_conf = await lv.min_confidence(session)  # AS-13: per-attribute minimum confidence an admin applied
    rooms = {r.id: r for r in (await session.execute(select(Room))).scalars()}
    tagged: dict[str, list[int]] = defaultdict(list)
    for r in sorted(rooms.values(), key=lambda r: (-int(r.capacity or 0), r.code)):
        if r.is_bookable:
            for t in r.tags or []:
                tagged[str(t).upper()].append(r.id)
    q = select(
        LearnedObservation.term_id,
        LearnedObservation.kind,
        LearnedObservation.subject_type,
        LearnedObservation.subject_key,
        LearnedObservation.attribute,
        LearnedObservation.value,
        LearnedObservation.sign,
        LearnedObservation.weight,
        LearnedObservation.source_table,
        LearnedObservation.source_id,
        LearnedObservation.detail,
    ).where(LearnedObservation.reset_id.is_(None), LearnedObservation.subject_type != "intake")
    if subjects is not None:
        q = q.where(_subject_clause(LearnedObservation, subjects))
    evidence = (await session.execute(q)).all()
    now = utcnow()
    # half a second of counting on a full term, so not on the event loop
    computed = await asyncio.to_thread(_priors_from, evidence, term_id, terms, rooms, tagged, habits, min_conf, now)

    fields = tuple(k for k in next(iter(computed.values()), {}) if k != "computed_at")
    cols = [getattr(LearnedPrior, k) for k in fields]
    q_old = select(
        LearnedPrior.id,
        LearnedPrior.subject_type,
        LearnedPrior.subject_key,
        LearnedPrior.attribute,
        LearnedPrior.value,
        LearnedPrior.active,
        LearnedPrior.suggestible,
        *cols,
    ).where(LearnedPrior.term_id == term_id)
    if subjects is not None:
        q_old = q_old.where(_subject_clause(LearnedPrior, subjects))
    existing: dict[tuple[str, str, str, str], tuple[int, bool, bool, dict[str, Any]]] = {}
    for row in (await session.execute(q_old)).all():
        existing[(row[1], row[2], row[3], row[4])] = (row[0], row[5], row[6], dict(zip(fields, row[7:], strict=True)))
    fresh_rows: list[dict[str, Any]] = []
    changed: list[dict[str, Any]] = []
    for key, data in computed.items():
        old = existing.get(key)
        if old is None:
            fresh_rows.append(
                {
                    "term_id": term_id,
                    "subject_type": key[0],
                    "subject_key": key[1],
                    "attribute": key[2],
                    "value": key[3],
                    **data,
                }
            )
        elif any(old[3].get(k) != data[k] for k in fields):
            changed.append({"id": old[0], **data})
    for key, (pid, active, suggestible, _) in existing.items():
        if key not in computed and (active or suggestible):
            changed.append({"id": pid, "active": False, "suggestible": False, "computed_at": now})
    # bulk executemany by primary key (thousands of priors change at once after a reset or a new import)
    for chunk in range(0, len(changed), 2000):
        await session.execute(update(LearnedPrior), changed[chunk : chunk + 2000])
    for chunk in range(0, len(fresh_rows), 2000):
        await session.execute(insert(LearnedPrior), fresh_rows[chunk : chunk + 2000])
    await session.flush()
    return len(computed)


# ------------------------------------------------------------------------------------------------ targets


@dataclass
class _Targets:
    """Meeting (or exam) requests of the target term, per subject, with what they already ask for."""

    exam: bool = False
    by_subject: dict[tuple[str, str], list[MeetingRequest | ExamRequest]] = field(
        default_factory=lambda: defaultdict(list)
    )
    enrolment: dict[int, int] = field(default_factory=dict)


async def _exam_targets(session: AsyncSession, term_id: int) -> _Targets:
    out = _Targets(exam=True)
    courses = {str(code): int(cid) for cid, code in (await session.execute(select(Course.id, Course.code))).all()}
    q = (
        select(ExamRequest)
        .where(
            ExamRequest.term_id == term_id,
            ExamRequest.archived.is_(False),
            ExamRequest.no_exam.is_(False),
            ExamRequest.needs_room.is_(True),
        )
        .order_by(ExamRequest.id)
    )
    rows = list((await session.execute(q)).scalars())
    size: dict[tuple[Any, ...], int] = defaultdict(int)
    for e in rows:
        size[(e.course_code, e.date, e.start_period)] += int(e.enrolment or 0)
    for e in rows:  # the rows of one exam sit together
        out.enrolment[e.id] = size[(e.course_code, e.date, e.start_period)]
        if e.course_code in courses:
            out.by_subject[("course", str(courses[e.course_code]))].append(e)
        if e.program_id is not None:
            out.by_subject[("program", str(e.program_id))].append(e)
    return out


async def _targets(session: AsyncSession, term_id: int) -> _Targets:
    term = await session.get(Term, term_id)
    if term is not None and season_of(term) in EXAM_SEASONS:
        return await _exam_targets(session, term_id)
    out = _Targets()
    q = (
        select(MeetingRequest, Section)
        .join(Section, Section.id == MeetingRequest.section_id)
        .where(
            Section.term_id == term_id,
            Section.archived.is_(False),
            MeetingRequest.archived.is_(False),
            MeetingRequest.needs_room.is_(True),
        )
        .order_by(MeetingRequest.id)
    )
    rows = (await session.execute(q)).all()
    sections = {sec.id for _, sec in rows}
    people: dict[int, list[int]] = defaultdict(list)
    if sections:
        for si in (
            await session.execute(
                select(SectionInstructor).where(
                    SectionInstructor.section_id.in_(sections), SectionInstructor.role == "PRIMARY"
                )
            )
        ).scalars():
            people[si.section_id].append(si.instructor_id)
    users = {
        i.id: i.user_id
        for i in (await session.execute(select(Instructor).where(Instructor.user_id.is_not(None)))).scalars()
    }
    for mr, sec in rows:
        out.enrolment[mr.id] = int(sec.enrolment or 0)
        keys = [("course", str(sec.course_id)), ("section", str(sec.id))]
        if sec.program_id is not None:
            keys.append(("program", str(sec.program_id)))
        for iid in people.get(sec.id, []):
            keys.append(("instructor", str(iid)))
            if users.get(iid):
                keys.append(("user", str(users[iid])))
        for k in keys:
            out.by_subject[k].append(mr)
    return out


def _explicit(mr: MeetingRequest | ExamRequest, attribute: str) -> bool:
    """The class already says what it wants (an explicit request always wins over a learned habit)."""
    if attribute in ("room", "building", "tag"):
        return bool(mr.requested_room_ids or mr.definitive_room_ids or mr.requested_building)
    if isinstance(mr, ExamRequest):
        return True  # exam times are planned with exam windows, never from a habit
    if attribute == "period":
        return mr.start_period is not None and not mr.flexible_day
    if attribute in ("day", "avoid_day"):
        return mr.day is not None and not mr.flexible_day
    return True


# ------------------------------------------------------------------------------------------------ read model


async def _subject_labels(
    session: AsyncSession, keys: Iterable[tuple[str, str]]
) -> dict[tuple[str, str], dict[str, Any]]:
    """Display labels, rendered at read time from the FKs (names are never stored with the learned data)."""
    wanted: dict[str, set[int]] = defaultdict(set)
    for st, sk in keys:
        if sk.isdigit():
            wanted[st].add(int(sk))
    out: dict[tuple[str, str], dict[str, Any]] = {}
    if wanted.get("course"):
        for c in (await session.execute(select(Course).where(Course.id.in_(wanted["course"])))).scalars():
            out[("course", str(c.id))] = {"label": c.display_code, "safe": c.display_code}
    if wanted.get("section"):
        q = select(Section.id, Section.label, Course.display_code).join(Course, Course.id == Section.course_id)
        for sid, label, code in (await session.execute(q.where(Section.id.in_(wanted["section"])))).all():
            text = f"{code} §{label}" if label else code
            out[("section", str(sid))] = {"label": text, "safe": text}
    if wanted.get("program"):
        for p in (await session.execute(select(Program).where(Program.id.in_(wanted["program"])))).scalars():
            out[("program", str(p.id))] = {"label": p.name, "safe": p.name}
    if wanted.get("instructor"):
        for i in (await session.execute(select(Instructor).where(Instructor.id.in_(wanted["instructor"])))).scalars():
            name = " ".join(x for x in (i.title, i.full_name) if x)
            out[("instructor", str(i.id))] = {"label": name, "safe": masked_person(i.title, i.full_name) or "?"}
    if wanted.get("user"):
        for u in (await session.execute(select(User).where(User.id.in_(wanted["user"])))).scalars():
            out[("user", str(u.id))] = {
                "label": u.full_name or u.email,
                "safe": masked_person(None, u.full_name) or "?",
            }
    return out


def _fill(text: str, subject: str, band: str | None = None) -> str:
    """A stored sentence for display: ``{subject}`` filled; for a period band, the clock times written when the
    habit was learned become the current grid's (RF-14: an admin may have changed the grid since)."""
    out = text.replace("{subject}", subject)
    hours = band_hours(band) if band else ""
    return _BAND_HOURS_RE.sub(f"({hours})", out) if hours else out


async def _feedback_state(session: AsyncSession, term_id: int) -> dict[tuple[str, str, str, str], SuggestionFeedback]:
    rows = (
        await session.execute(
            select(SuggestionFeedback)
            .where(SuggestionFeedback.term_id == term_id, SuggestionFeedback.reset_id.is_(None))
            .order_by(SuggestionFeedback.id)
        )
    ).scalars()
    return {(f.subject_type, f.subject_key, f.attribute, f.value): f for f in rows}  # latest decision wins


async def _snooze_active(session: AsyncSession, fb: SuggestionFeedback, now: datetime) -> bool:
    if fb.snooze_mode == "next_term":
        return True
    if fb.snooze_mode == "P7D":
        return fb.snoozed_until is not None and fb.snoozed_until > now
    later = (
        await session.execute(
            select(func.count()).where(ScheduleRun.term_id == fb.term_id, ScheduleRun.created_at > fb.created_at)
        )
    ).scalar_one()
    return later == 0


def _subject_filter(
    person_id: int | None, course_id: int | None, user_of: Mapping[int, int]
) -> set[tuple[str, str]] | None:
    if person_id is None and course_id is None:
        return None
    keys: set[tuple[str, str]] = set()
    if person_id is not None:
        keys.add(("instructor", str(person_id)))
        if person_id in user_of:
            keys.add(("user", str(user_of[person_id])))
    if course_id is not None:
        keys.add(("course", str(course_id)))
    return keys


async def suggestions(
    session: AsyncSession,
    term_id: int,
    *,
    person_id: int | None = None,
    course_id: int | None = None,
    state: str = "open",
    limit: int = 200,
) -> list[dict[str, Any]]:
    """Suggestions for ``term_id`` (``state``: open | accepted | dismissed | snoozed | hidden | all)."""
    if await session.get(Term, term_id) is None:
        raise LearningError(404, "term not found")
    await ensure_priors(session, term_id)
    user_of = {
        i.id: i.user_id
        for i in (await session.execute(select(Instructor).where(Instructor.user_id.is_not(None)))).scalars()
        if i.user_id is not None
    }
    wanted = _subject_filter(person_id, course_id, user_of)
    if wanted is not None and course_id is not None:  # the course's sections too
        q_sec = select(Section.id).where(Section.term_id == term_id, Section.course_id == course_id)
        wanted |= {("section", str(s)) for s in (await session.execute(q_sec)).scalars()}
    feedback = await _feedback_state(session, term_id)
    # an acceptance outlives a memory reset of its subject (its LEARNED rule is a normal preference now, T-R2-24):
    # the card stays listed as accepted although the prior is inactive
    accepted_ids = [fb.prior_id for fb in feedback.values() if fb.action == "ACCEPT" and fb.prior_id is not None]
    visible: Any = LearnedPrior.active.is_(True)
    if accepted_ids:
        visible = or_(visible, LearnedPrior.id.in_(accepted_ids))
    q = select(LearnedPrior).where(LearnedPrior.term_id == term_id, visible)
    # suggested priors, plus decided ones (a dismissal lowers the score below the threshold: History still lists it)
    priors = [
        p
        for p in (await session.execute(q)).scalars()
        if (p.active and p.suggestible or (p.subject_type, p.subject_key, p.attribute, p.value) in feedback)
        and (p.active or feedback[(p.subject_type, p.subject_key, p.attribute, p.value)].action == "ACCEPT")
        and (wanted is None or (p.subject_type, p.subject_key) in wanted)
    ]
    targets = await _targets(session, term_id)
    rooms = {r.id: r for r in (await session.execute(select(Room))).scalars()}
    labels = await _subject_labels(session, {(p.subject_type, p.subject_key) for p in priors})
    now = utcnow()
    carried = await _persistent_accepts(session, term_id)
    out: list[dict[str, Any]] = []
    order = sorted(priors, key=lambda p: (-p.confidence, -p.score, p.id))
    order.sort(key=lambda p: (p.subject_type, p.subject_key, p.attribute, p.value) not in carried)
    for p in order:
        item = _render(p, targets, rooms, labels)
        item["persistent_accept"] = carried.get((p.subject_type, p.subject_key, p.attribute, p.value))
        fb = feedback.get((p.subject_type, p.subject_key, p.attribute, p.value))
        if fb is not None:
            if fb.action == "ACCEPT":
                item["state"], item["constraint_id"] = "accepted", fb.constraint_id
                item["scope"] = fb.scope or "term"
            elif fb.action == "REJECT":
                item["state"] = "dismissed"
            elif fb.action == "SNOOZE" and await _snooze_active(session, fb, now):
                item["state"], item["snoozed_until"] = "snoozed", fb.snoozed_until
                item["snooze_mode"] = fb.snooze_mode
            if fb.action in ("ACCEPT", "REJECT") or item["state"] == "snoozed":
                item["decided_at"], item["decided_by"] = fb.created_at, fb.actor_id
        if state != "all" and item["state"] != state:
            continue
        out.append(item)
        if len(out) >= limit:
            break
    return out


async def _persistent_accepts(session: AsyncSession, term_id: int) -> dict[tuple[str, str, str, str], dict[str, Any]]:
    """Scopes accepted as ``persistent`` in another term (and not undone there): the later term's suggestion is
    marked and listed first."""
    rows = (
        await session.execute(
            select(SuggestionFeedback)
            .where(SuggestionFeedback.term_id != term_id, SuggestionFeedback.reset_id.is_(None))
            .order_by(SuggestionFeedback.id)
        )
    ).scalars()
    latest: dict[tuple[int, str, str, str, str], SuggestionFeedback] = {}
    for f in rows:
        latest[(f.term_id, f.subject_type, f.subject_key, f.attribute, f.value)] = f
    out: dict[tuple[str, str, str, str], dict[str, Any]] = {}
    for (tid, *key), f in latest.items():
        if f.action == "ACCEPT" and f.scope == "persistent":
            out[(key[0], key[1], key[2], key[3])] = {"term_id": tid, "accepted_at": f.created_at, "by": f.actor_id}
    return out


def _render(
    p: LearnedPrior,
    targets: _Targets,
    rooms: Mapping[int, Room],
    labels: Mapping[tuple[str, str], Mapping[str, Any]],
    weight: int = LEARNED_WEIGHT,
) -> dict[str, Any]:
    label = labels.get((p.subject_type, p.subject_key), {"label": f"#{p.subject_key}", "safe": f"#{p.subject_key}"})
    reqs = targets.by_subject.get((p.subject_type, p.subject_key), [])
    free = [mr for mr in reqs if not _explicit(mr, p.attribute)]
    state, why = "open", None
    if not reqs:
        state, why = "hidden", "no_classes_this_term"
    elif not free:
        roomed = p.attribute in ("room", "building", "tag") and all(mr.definitive_room_ids for mr in reqs)
        state, why = "hidden", "room_already_set" if roomed else "explicit_request_wins"
    elif p.attribute == "room" and p.value.isdigit():
        room = rooms.get(int(p.value))
        need = max((targets.enrolment.get(mr.id, 0) for mr in free), default=0)
        if room is None or not room.is_bookable:
            state, why = "hidden", "room_unavailable"
        elif (seats := exam_seats(room) if targets.exam else int(room.capacity or 0)) and need > seats:
            state, why = "hidden", "room_too_small"
    expl = p.explanation or {}
    subj = str(label["label"])
    band = _band_of_prior(p)
    proposal = dict(p.proposal or {})
    params = {**dict(proposal.get("params") or {}), "event_ids": [mr.id for mr in free]}
    lvl = level_of(p.confidence)
    return {
        "id": p.id,
        "term_id": p.term_id,
        "subject": {
            "type": p.subject_type,
            "id": int(p.subject_key) if p.subject_key.isdigit() else p.subject_key,
            "label": subj,
        },
        "attribute": p.attribute,
        "value": p.value,
        "value_label": _value_label(p),
        "claim": {
            "tr": _fill(str(expl.get("claim_tr", "")), subj, band),
            "en": _fill(str(expl.get("claim_en", "")), subj, band),
        },
        "explanation": {
            "tr": _fill(str(expl.get("tr", "")), subj, band),
            "en": _fill(str(expl.get("en", "")), subj, band),
        },
        "if_accepted": if_accepted(weight),
        "proposal": {"kind": proposal.get("kind"), "params": params, "hardness": "soft", "weight": weight},
        "support": {"rows": p.support, "total": p.total, "seen_terms": p.terms_count},
        "score": p.score,
        "confidence": p.confidence,
        "level": lvl,
        "cross_season": bool((p.evidence or {}).get("cross_season")),
        "evidence": _evidence(p),
        "impact": {
            "request_ids": [mr.id for mr in free],
            "covered_request_ids": [mr.id for mr in reqs if mr not in free],
        },
        "state": state,
        "hidden_reason": why,
        "snoozed_until": None,
        "snooze_mode": None,
        "constraint_id": None,
        "decided_at": None,
        "decided_by": None,
        "scope": None,
    }


async def priors_for(
    session: AsyncSession, term_id: int, subject_type: str | None = None, subject_key: str | None = None
) -> list[dict[str, Any]]:
    """All active priors (suggested or not) of a subject: the evidence view behind the cards."""
    if await session.get(Term, term_id) is None:
        raise LearningError(404, "term not found")
    await ensure_priors(session, term_id)
    q = select(LearnedPrior).where(LearnedPrior.term_id == term_id, LearnedPrior.active.is_(True))
    if subject_type:
        q = q.where(LearnedPrior.subject_type == subject_type)
    if subject_key:
        q = q.where(LearnedPrior.subject_key == subject_key)
    rows = list((await session.execute(q.order_by(LearnedPrior.score.desc(), LearnedPrior.id).limit(500))).scalars())
    labels = await _subject_labels(session, {(p.subject_type, p.subject_key) for p in rows})
    out = []
    for p in rows:
        subj = str(labels.get((p.subject_type, p.subject_key), {"label": f"#{p.subject_key}"})["label"])
        expl = p.explanation or {}
        out.append(
            {
                "id": p.id,
                "subject": {"type": p.subject_type, "id": p.subject_key, "label": subj},
                "attribute": p.attribute,
                "value": p.value,
                "value_label": _value_label(p),
                "score": p.score,
                "support": p.support,
                "total": p.total,
                "terms_count": p.terms_count,
                "confidence": p.confidence,
                "suggestible": p.suggestible,
                "explanation": {
                    "tr": _fill(str(expl.get("tr", "")), subj, _band_of_prior(p)),
                    "en": _fill(str(expl.get("en", "")), subj, _band_of_prior(p)),
                },
                "evidence": _evidence(p),
            }
        )
    return out


# ------------------------------------------------------------------------------------------------ decisions


def learned_rule_issues(kind: str, params: Mapping[str, Any], hardness: str, weight: int) -> list[str]:
    """Why a learned rule may not be written: the allowlist, soft only, weight 1..5, targeted, and the hard-rule
    integrity guard (``constraint_guard``: no structural waiver from LEARNED, ever) plus the AI layer's per-source
    policy (``app.ai.catalog.source_policy_issues``)."""
    from app.ai.catalog import source_policy_issues

    issues: list[str] = []
    if kind not in LEARNED_KINDS:
        issues.append(f"learned suggestions may only become {', '.join(sorted(LEARNED_KINDS))}; not '{kind}'")
    if hardness != "soft":
        issues.append("learned suggestions are soft preferences only")
    if not 1 <= int(weight) <= MAX_WEIGHT:
        issues.append(f"learned suggestions carry weight 1..{MAX_WEIGHT}")
    if not constraint_guard.is_targeted_params(params):
        issues.append("a learned rule must name its classes (event_ids)")
    issues += constraint_guard.guard_rule(kind, params, hardness, source="LEARNED", may_waive=False, reason=None)
    issues += source_policy_issues(kind, dict(params), hardness, "LEARNED", weight=weight)
    return list(dict.fromkeys(issues))


async def _prior(session: AsyncSession, prior_id: int) -> LearnedPrior:
    p = await session.get(LearnedPrior, prior_id)
    if p is None or not p.active:
        raise LearningError(404, "suggestion not found")
    return p


async def _render_one(session: AsyncSession, p: LearnedPrior, weight: int = LEARNED_WEIGHT) -> dict[str, Any]:
    targets = await _targets(session, p.term_id)
    rooms = {r.id: r for r in (await session.execute(select(Room))).scalars()}
    labels = await _subject_labels(session, [(p.subject_type, p.subject_key)])
    return _render(p, targets, rooms, labels, weight)


async def _decision_obs(session: AsyncSession, p: LearnedPrior, fb: SuggestionFeedback, kind: str, actor: User) -> None:
    sign, weight = SIGNALS[kind]
    await session.execute(
        insert(LearnedObservation),
        [
            {
                "ts": fb.created_at,
                "created_at": utcnow(),
                "term_id": p.term_id,
                "kind": kind,
                "subject_type": p.subject_type,
                "subject_key": p.subject_key,
                "attribute": p.attribute,
                "value": p.value,
                "sign": sign,
                "weight": weight,
                "source_table": "suggestion_feedback",
                "source_id": fb.id,
                "actor_id": actor.id,
                "detail": {"prior_id": p.id},
            }
        ],
    )


def _scope_of(p: LearnedPrior) -> dict[str, Any]:
    return {
        "term_id": p.term_id,
        "subject_type": p.subject_type,
        "subject_key": p.subject_key,
        "attribute": p.attribute,
        "value": p.value,
    }


async def accept(
    session: AsyncSession,
    prior_id: int,
    actor: User,
    *,
    weight: int | None = None,
    kind: str | None = None,
    scope: str = "term",
) -> dict[str, Any]:
    """One soft, targeted LEARNED rule for the term's classes the suggestion names (never anything else).

    ``scope`` (P19-S-02): ``term`` (default) or ``persistent`` (the API asks ``planning.admin``): the acceptance is
    remembered as the person's preference and the same suggestion in a later term is marked ``persistent_accept``
    (shown first, still accepted by a person: learned suggestions are never applied by themselves)."""
    if scope not in ("term", "persistent"):
        raise LearningError(422, "scope must be term or persistent")
    p = await _prior(session, prior_id)
    if weight is None:  # RF-07: a tuned habit carries the weight an admin chose
        from app.services import learning_versions as lv

        tuned = (await lv.habit_overrides(session)).get(
            lv.scope_key(p.subject_type, p.subject_key, p.attribute, p.value)
        )
        weight = int(tuned["weight"]) if tuned and tuned.get("state") == "tuned" and tuned.get("weight") else None
    w = LEARNED_WEIGHT if weight is None else int(weight)
    item = await _render_one(session, p, w)
    if item["state"] != "open":
        raise LearningError(409, f"the suggestion cannot be accepted ({item['hidden_reason'] or item['state']})")
    fb_prev = (await _feedback_state(session, p.term_id)).get((p.subject_type, p.subject_key, p.attribute, p.value))
    if fb_prev is not None and fb_prev.action == "ACCEPT":
        raise LearningError(409, "the suggestion was already accepted")
    proposal = item["proposal"]
    rule_kind = kind or proposal["kind"]
    params: dict[str, Any] = dict(proposal["params"])
    if rule_kind != proposal["kind"]:
        if rule_kind == "same_room_across_weeks" and p.attribute in ("room", "building"):
            params = {"event_ids": params["event_ids"]}
        elif rule_kind in LEARNED_KINDS:
            raise LearningError(422, f"'{rule_kind}' does not fit a {p.attribute} suggestion")
    issues = learned_rule_issues(rule_kind, params, "soft", w)
    if issues:
        raise LearningError(422, "; ".join(issues))
    labels = await _subject_labels(session, [(p.subject_type, p.subject_key)])
    safe = str(labels.get((p.subject_type, p.subject_key), {"safe": f"#{p.subject_key}"})["safe"])
    expl = p.explanation or {}
    band = _band_of_prior(p)
    stored = {"tr": _fill(str(expl.get("tr", "")), safe, band), "en": _fill(str(expl.get("en", "")), safe, band)}
    row = ConstraintRow(
        term_id=p.term_id,
        run_id=None,
        kind=rule_kind,
        params=params,
        hardness="soft",
        weight=w,
        source="LEARNED",
        source_ref={
            "prior_id": p.id,
            "explanation": stored,
            "subject": {"type": p.subject_type, "id": p.subject_key},
            "attribute": p.attribute,
            "value": p.value,
            "support": {"rows": p.support, "total": p.total, "seen_terms": p.terms_count},
            "confidence": p.confidence,
            "request_ids": (p.evidence or {}).get("request_ids", [])[:20],
            "scope": scope,
        },
        nl_text=_fill(str(expl.get("claim_tr", "")), safe, band),
        enabled=True,
        created_by=actor.id,
    )
    session.add(row)
    await session.flush()
    fb = SuggestionFeedback(
        **_scope_of(p), prior_id=p.id, action="ACCEPT", constraint_id=row.id, actor_id=actor.id, scope=scope
    )
    session.add(fb)
    await session.flush()
    await _decision_obs(session, p, fb, "suggestion_accepted", actor)
    await publish_event(
        session,
        "suggestion.accept",
        "suggestion",
        p.id,
        after={
            "constraint_id": row.id,
            "kind": rule_kind,
            "weight": w,
            "event_ids": params["event_ids"],
            "scope": scope,
            **_scope_of(p),
        },
        actor=actor,
        term_id=p.term_id,
    )
    return {
        "constraint_id": row.id,
        "kind": rule_kind,
        "params": params,
        "weight": w,
        "hardness": "soft",
        "scope": scope,
    }


async def restore(session: AsyncSession, prior_id: int, actor: User) -> dict[str, Any]:
    """P19-S-03 undo: the suggestion goes back to open. A dismissal's -3 evidence and an acceptance's +2 are taken
    back (their decision observations are deleted, so the next prior recompute sees the memory as before), an
    acceptance's LEARNED rule is deleted (#112: "the constraint is gone", no disabled leftover in the Preferences
    tab and a re-accept writes exactly one rule), a snooze ends. Audited ``suggestion.restore`` (``before`` keeps
    the rule's id and shape); 409 when there is nothing to undo."""
    p = await _prior(session, prior_id)
    fb = (await _feedback_state(session, p.term_id)).get((p.subject_type, p.subject_key, p.attribute, p.value))
    if fb is None or fb.action == "RESTORE":
        raise LearningError(409, "the suggestion is open; there is no decision to undo")
    undone = {"ACCEPT": "accepted", "REJECT": "dismissed", "SNOOZE": "snoozed"}[fb.action]
    deleted: int | None = None
    rule_shape: dict[str, Any] | None = None
    if fb.action == "ACCEPT" and fb.constraint_id is not None:
        rule = await session.get(ConstraintRow, fb.constraint_id)
        if rule is not None:
            rule_shape = {"kind": rule.kind, "params": rule.params, "weight": rule.weight, "enabled": rule.enabled}
            deleted = rule.id
            fb.constraint_id = None  # the FK is SET NULL; cleared here so the flush order cannot matter
            await session.delete(rule)
            await session.flush()
    await session.execute(
        delete(LearnedObservation).where(
            LearnedObservation.source_table == "suggestion_feedback", LearnedObservation.source_id == fb.id
        )
    )
    back = SuggestionFeedback(**_scope_of(p), prior_id=p.id, action="RESTORE", actor_id=actor.id)
    session.add(back)
    await session.flush()
    await publish_event(
        session,
        "suggestion.restore",
        "suggestion",
        p.id,
        before={"state": undone, "feedback_id": fb.id, "constraint_id": deleted, "rule": rule_shape},
        after={**_scope_of(p), "state": "open", "deleted_constraint_id": deleted},
        actor=actor,
        term_id=p.term_id,
    )
    await forget_fresh(session, p.term_id)
    # ``disabled_constraint_id`` stays (always null) for clients built before #112
    return {
        "id": p.id,
        "state": "open",
        "undone": undone,
        "deleted_constraint_id": deleted,
        "disabled_constraint_id": None,
    }


async def reject(session: AsyncSession, prior_id: int, actor: User, *, reason: str | None = None) -> dict[str, Any]:
    """-3 evidence and the suggestion stays hidden for its scope and term (``Bir daha önerme``)."""
    p = await _prior(session, prior_id)
    fb = SuggestionFeedback(**_scope_of(p), prior_id=p.id, action="REJECT", reason=(reason or None), actor_id=actor.id)
    session.add(fb)
    await session.flush()
    await _decision_obs(session, p, fb, "suggestion_rejected", actor)
    await publish_event(
        session,
        "suggestion.dismiss",
        "suggestion",
        p.id,
        after=_scope_of(p),
        actor=actor,
        reason=reason,
        term_id=p.term_id,
    )
    return {"id": p.id, "state": "dismissed"}


async def snooze(session: AsyncSession, prior_id: int, actor: User, *, until: str) -> dict[str, Any]:
    if until not in SNOOZE_MODES:
        raise LearningError(422, f"until must be one of {', '.join(SNOOZE_MODES)}")
    p = await _prior(session, prior_id)
    now = utcnow()
    fb = SuggestionFeedback(
        **_scope_of(p),
        prior_id=p.id,
        action="SNOOZE",
        snooze_mode=until,
        snoozed_until=now + timedelta(days=7) if until == "P7D" else None,
        actor_id=actor.id,
        created_at=now,
    )
    session.add(fb)
    await session.flush()
    await publish_event(
        session,
        "suggestion.snooze",
        "suggestion",
        p.id,
        after={**_scope_of(p), "until": until},
        actor=actor,
        term_id=p.term_id,
    )
    return {"id": p.id, "state": "snoozed", "until": until, "snoozed_until": fb.snoozed_until}


# ------------------------------------------------------------------------------------------------ memory


async def _person_keys(session: AsyncSession, instructor_id: int) -> list[tuple[str, str]]:
    ins = await session.get(Instructor, instructor_id)
    if ins is None:
        raise LearningError(404, "instructor not found")
    keys = [("instructor", str(ins.id))]
    if ins.user_id is not None:
        keys.append(("user", str(ins.user_id)))
    return keys


def _subject_clause(model: Any, keys: list[tuple[str, str]]) -> Any:
    from sqlalchemy import and_

    return or_(*(and_(model.subject_type == st, model.subject_key == sk) for st, sk in keys))


async def _recompute_subjects(session: AsyncSession, keys: list[tuple[str, str]]) -> None:
    """Recompute the priors of ``keys`` in every target term that holds one (a person reset and its undo, T-R2-24):
    the person's suggestions close or reopen in the same transaction, not on the next read."""
    q = select(LearnedPrior.term_id).where(_subject_clause(LearnedPrior, keys)).distinct()
    for tid in (await session.execute(q)).scalars():
        await recompute_priors(session, int(tid), subjects=keys)


async def _scope(session: AsyncSession, scope: str, value: Any) -> tuple[str | None, Any, Any]:
    """(scope_value, observation filter, feedback filter) of a reset scope."""
    if scope == "all":
        return None, LearnedObservation.reset_id.is_(None), SuggestionFeedback.action.in_(("REJECT", "SNOOZE"))
    if value is None or not str(value).strip().isdigit():
        raise LearningError(422, f"scope '{scope}' needs a numeric value")
    vid = int(str(value).strip())
    if scope == "term":
        if await session.get(Term, vid) is None:
            raise LearningError(404, "term not found")
        # a term reset excludes that term's evidence; dismissals stay (they are decisions, not learned data)
        return str(vid), LearnedObservation.term_id == vid, None
    if scope == "person":
        keys = await _person_keys(session, vid)
        return (
            str(vid),
            _subject_clause(LearnedObservation, keys),
            _subject_clause(SuggestionFeedback, keys) & SuggestionFeedback.action.in_(("REJECT", "SNOOZE")),
        )
    raise LearningError(422, "scope must be person, term or all")


async def reset(session: AsyncSession, actor: User, *, scope: str, value: Any, reason: str) -> dict[str, Any]:
    """Hide the scope's learned evidence and dismissals (undo for 30 days, then purged)."""
    if len((reason or "").strip()) < 3:
        raise LearningError(422, "a reset needs a written reason")
    scope_value, obs_where, fb_where = await _scope(session, scope, value)
    now = utcnow()
    rs = LearningReset(
        kind="RESET",
        scope_type=scope,
        scope_value=scope_value,
        reason=reason.strip(),
        actor_id=actor.id,
        created_at=now,
        watermark=now,
        expires_at=now + timedelta(days=UNDO_DAYS),
        counts={},
    )
    session.add(rs)
    await session.flush()
    before_open = await _open_count(session, scope, scope_value)
    n_obs = await _count(
        session,
        update(LearnedObservation)
        .where(obs_where, LearnedObservation.reset_id.is_(None))
        .values(reset_id=rs.id)
        .execution_options(synchronize_session=False),
    )
    n_fb = 0
    if fb_where is not None:
        n_fb = await _count(
            session,
            update(SuggestionFeedback)
            .where(fb_where, SuggestionFeedback.reset_id.is_(None))
            .values(reset_id=rs.id)
            .execution_options(synchronize_session=False),
        )
    rs.counts = {"observations": int(n_obs or 0), "feedback": int(n_fb or 0), "suggestions": before_open}
    if scope == "person" and scope_value is not None:
        await _recompute_subjects(session, await _person_keys(session, int(scope_value)))
    await forget_fresh(session)
    await publish_event(
        session,
        "learning.reset",
        "learning_reset",
        rs.id,
        after={"scope": scope, "subject": scope_value, "counts": rs.counts, "undo_until": rs.expires_at.isoformat()},
        actor=actor,
        reason=rs.reason,
        term_id=int(scope_value) if scope == "term" and scope_value else None,
    )
    return await reset_view(session, rs)


async def _open_count(session: AsyncSession, scope: str, scope_value: str | None) -> int:
    """Suggestible priors the reset touches (all target terms), for the dialog and the audit row."""
    q = select(func.count()).where(LearnedPrior.active.is_(True), LearnedPrior.suggestible.is_(True))
    if scope == "person" and scope_value is not None:
        keys = await _person_keys(session, int(scope_value))
        q = q.where(_subject_clause(LearnedPrior, keys))
    return int((await session.execute(q)).scalar_one())


def reset_out(rs: LearningReset, now: datetime | None = None, subject_label: str | None = None) -> dict[str, Any]:
    now = now or utcnow()
    undoable = rs.kind == "RESET" and rs.undone_at is None and rs.purged_at is None and rs.expires_at > now
    return {
        "id": rs.id,
        "reset_id": rs.id,
        "kind": rs.kind,
        "scope": rs.scope_type,
        "value": rs.scope_value,
        "reason": rs.reason,
        "actor_id": rs.actor_id,
        "created_at": rs.created_at,
        "undo_until": rs.expires_at,
        "days_left": max(0, (rs.expires_at - now).days) if undoable else 0,
        "undoable": undoable,
        "undone_at": rs.undone_at,
        "purged_at": rs.purged_at,
        "counts": rs.counts or {},
        "subject_label": subject_label,
    }


async def _person_labels(session: AsyncSession, resets: Iterable[LearningReset]) -> dict[str, str]:
    """Masked labels (title + initials) of the people that person resets / erasures name, by scope value."""
    ids = {int(v) for r in resets if r.scope_type == "person" and (v := r.scope_value or "").isdigit()}
    if not ids:
        return {}
    rows = (await session.execute(select(Instructor).where(Instructor.id.in_(ids)))).scalars()
    return {str(i.id): masked_person(i.title, i.full_name) for i in rows}


async def reset_view(session: AsyncSession, rs: LearningReset, now: datetime | None = None) -> dict[str, Any]:
    labels = await _person_labels(session, [rs])
    return reset_out(rs, now, labels.get(rs.scope_value or ""))


async def list_resets(session: AsyncSession, limit: int = 100) -> list[dict[str, Any]]:
    rows = list((await session.execute(select(LearningReset).order_by(LearningReset.id.desc()).limit(limit))).scalars())
    now = utcnow()
    labels = await _person_labels(session, rows)
    return [reset_out(r, now, labels.get(r.scope_value or "")) for r in rows]


async def undo_reset(
    session: AsyncSession, reset_id: int, actor: User, *, now: datetime | None = None
) -> dict[str, Any]:
    rs = await session.get(LearningReset, reset_id)
    if rs is None:
        raise LearningError(404, "reset not found")
    now = now or utcnow()
    if rs.kind != "RESET":
        raise LearningError(409, "a KVKK erasure cannot be undone")
    if rs.undone_at is not None:
        raise LearningError(409, "the reset was already undone")
    if rs.purged_at is not None or rs.expires_at <= now:
        raise LearningError(409, f"the undo window ended on {rs.expires_at.date().isoformat()}")
    n_obs = await _count(
        session,
        update(LearnedObservation)
        .where(LearnedObservation.reset_id == rs.id)
        .values(reset_id=None)
        .execution_options(synchronize_session=False),
    )
    n_fb = await _count(
        session,
        update(SuggestionFeedback)
        .where(SuggestionFeedback.reset_id == rs.id)
        .values(reset_id=None)
        .execution_options(synchronize_session=False),
    )
    rs.undone_at, rs.undone_by = now, actor.id
    if rs.scope_type == "person" and rs.scope_value is not None and str(rs.scope_value).isdigit():
        await _recompute_subjects(session, await _person_keys(session, int(rs.scope_value)))
    await forget_fresh(session)
    await publish_event(
        session,
        "learning.reset.undo",
        "learning_reset",
        rs.id,
        after={
            "scope": rs.scope_type,
            "subject": rs.scope_value,
            "restored": {"observations": n_obs, "feedback": n_fb},
        },
        actor=actor,
    )
    return await reset_view(session, rs, now)


async def purge_expired(session: AsyncSession, *, now: datetime | None = None) -> dict[str, int]:
    """Hard-delete the rows of resets whose undo window ended (daily job). The reset row and its audit entry stay
    (no personal content beyond the subject id), so the watermark keeps the evidence from being learned again."""
    now = now or utcnow()
    due = list(
        (
            await session.execute(
                select(LearningReset).where(
                    LearningReset.kind == "RESET",
                    LearningReset.undone_at.is_(None),
                    LearningReset.purged_at.is_(None),
                    LearningReset.expires_at <= now,
                )
            )
        ).scalars()
    )
    totals = {"resets": 0, "observations": 0, "feedback": 0}
    for rs in due:
        n_obs = await _count(session, delete(LearnedObservation).where(LearnedObservation.reset_id == rs.id))
        n_fb = await _count(session, delete(SuggestionFeedback).where(SuggestionFeedback.reset_id == rs.id))
        rs.purged_at = now
        totals["resets"] += 1
        totals["observations"] += int(n_obs or 0)
        totals["feedback"] += int(n_fb or 0)
        await publish_event(
            session,
            "learning.purge",
            "learning_reset",
            rs.id,
            after={"scope": rs.scope_type, "subject": rs.scope_value, "observations": n_obs, "feedback": n_fb},
        )
    if due:
        await forget_fresh(session)
    return totals


async def erase_person(session: AsyncSession, actor: User, *, instructor_id: int, reason: str) -> dict[str, Any]:
    """KVKK erasure of a person's learned memory: observations, dismissals and priors are deleted now (no undo
    window). Requests, runs, bookings and accepted rules are source data: erasing them is a separate flow."""
    if len((reason or "").strip()) < 3:
        raise LearningError(422, "an erasure needs a written reason")
    keys = await _person_keys(session, instructor_id)
    now = utcnow()
    rs = LearningReset(
        kind="ERASURE",
        scope_type="person",
        scope_value=str(instructor_id),
        reason=reason.strip(),
        actor_id=actor.id,
        created_at=now,
        watermark=now,
        expires_at=now,
        purged_at=now,
        counts={},
    )
    session.add(rs)
    await session.flush()
    n_obs = await _count(session, delete(LearnedObservation).where(_subject_clause(LearnedObservation, keys)))
    n_fb = await _count(session, delete(SuggestionFeedback).where(_subject_clause(SuggestionFeedback, keys)))
    n_pr = await _count(session, delete(LearnedPrior).where(_subject_clause(LearnedPrior, keys)))
    from app.services import learning_versions as lv

    n_snap = await lv.scrub_person(session, keys)  # AS-13: no version revert can bring the person back
    rs.counts = {
        "observations": int(n_obs or 0),
        "feedback": int(n_fb or 0),
        "priors": int(n_pr or 0),
        "snapshot_rows": int(n_snap),
    }
    await forget_fresh(session)
    await publish_event(
        session,
        "learning.erase",
        "learning_reset",
        rs.id,
        after={"scope": "person", "subject": str(instructor_id), "counts": rs.counts},
        actor=actor,
        reason=rs.reason,
    )
    return await reset_view(session, rs, now)


async def memory_summary(session: AsyncSession, term_id: int | None = None) -> dict[str, Any]:
    terms = {t.id: t for t in (await session.execute(select(Term))).scalars()}
    per_term = dict(
        (
            await session.execute(
                select(LearnedObservation.term_id, func.count())
                .where(LearnedObservation.reset_id.is_(None))
                .group_by(LearnedObservation.term_id)
            )
        ).all()
    )
    hidden = (await session.execute(select(func.count()).where(LearnedObservation.reset_id.is_not(None)))).scalar_one()
    out: dict[str, Any] = {
        "terms": [
            {"term_id": tid, "code": terms[tid].code if tid in terms else None, "observations": int(c)}
            for tid, c in sorted(per_term.items(), key=lambda kv: (kv[0] is None, kv[0] or 0))
        ],
        "observations": int(sum(per_term.values())),
        "hidden_by_reset": int(hidden),
    }
    if term_id is not None:
        items = await suggestions(session, term_id, state="all", limit=100_000)
        counts: dict[str, int] = defaultdict(int)
        for it in items:
            counts[it["state"]] += 1
        out.update({"term_id": term_id, "suggestions": dict(counts)})
    return out


async def refresh(session: AsyncSession, term_id: int | None = None) -> dict[str, Any]:
    from app.services import learning_extract

    rep = await learning_extract.extract(session)
    out: dict[str, Any] = {"extract": rep.as_dict()}
    if term_id is not None:
        out["priors"] = await _recompute_fresh(session, term_id, await _fingerprint(session))
    return out


# ------------------------------------------------------------------------------------------------ daily purge job

PURGE_INTERVAL_S = 24 * 3600.0
_task: asyncio.Task[None] | None = None


async def purge_once() -> dict[str, int]:
    from app.core.db import get_session_factory

    async with get_session_factory()() as session:
        out = await purge_expired(session)
        await session.commit()
    return out


async def _loop(interval: float) -> None:
    while True:
        try:
            out = await purge_once()
            if out.get("resets"):
                log.info("learning purge: %s", out)
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001 - a failing purge must never stop the loop or the app
            log.exception("learning purge failed")
        await asyncio.sleep(interval)


def start_purge_job(interval: float = PURGE_INTERVAL_S) -> None:
    """Started from ``app.main`` lifespan next to ``approvals_sweeper.start()`` (not in the test environment)."""
    global _task
    if _task is None or _task.done():
        _task = asyncio.create_task(_loop(interval), name="learning-purge")


async def stop_purge_job() -> None:
    global _task
    if _task is not None:
        _task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await _task
        _task = None


__all__ = [
    "season_of",
    "BANDS",
    "LEARNED_KINDS",
    "LEARNED_WEIGHT",
    "CONFIRM_WORDS",
    "LearningError",
    "accept",
    "check_confirm_word",
    "ensure_priors",
    "erase_person",
    "explanation",
    "learned_rule_issues",
    "list_resets",
    "locative",
    "memory_summary",
    "priors_for",
    "purge_expired",
    "purge_once",
    "recompute_priors",
    "refresh",
    "reject",
    "reset",
    "snooze",
    "start_purge_job",
    "stop_purge_job",
    "suggestions",
    "undo_reset",
    "wilson_lower",
]
