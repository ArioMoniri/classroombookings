"""Pure normalisation functions for Turkish planning spreadsheets (see docs/DATA_ANALYSIS.md).

Everything here is side-effect free and DB-agnostic so it can be unit-tested on raw cell values.
"""

from __future__ import annotations

import copy
import re
import unicodedata
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from functools import lru_cache
from typing import Any

# ---------------------------------------------------------------------------
# Text basics
# ---------------------------------------------------------------------------

_WS_RX = re.compile(r"\s+")
_EMPTY_TOKENS = {"", "-", "--", "---", "–", "—", "nan", "none", "null"}


def clean_text(value: Any) -> str | None:
    """Collapse whitespace (incl. NBSP/newlines), strip; return None for empty or dash-only cells."""
    if value is None:
        return None
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    text = str(value).replace("\xa0", " ").replace("​", "")
    text = _WS_RX.sub(" ", text).strip()
    if text.lower() in _EMPTY_TOKENS:
        return None
    return text


def tr_lower(s: str) -> str:
    return s.replace("I", "ı").replace("İ", "i").lower()


def tr_upper(s: str) -> str:
    return s.replace("i", "İ").replace("ı", "I").upper()


def tr_casefold(s: str) -> str:
    return _WS_RX.sub(" ", tr_lower(s.replace("\xa0", " "))).strip()


def _tr_title(s: str) -> str:
    return " ".join(w[:1].upper() + w[1:] if w else w for w in s.split(" "))


def tr_fold(s: str) -> str:
    """Keyword-matching form: Turkish casefold with the dotless ``ı`` folded to ``i`` too, so a word typed
    in capitals without the Turkish dot matches (``"ONLINE"`` casefolds to ``"onlıne"`` in Turkish)."""
    return tr_casefold(s).replace("ı", "i")


def fold(value: Any) -> str:
    """The shared matching form (one lexicon for the importers and the council's ``council/text.fold``):
    Turkish dotted/dotless i folded, every other diacritic stripped (``ÇARŞAMBA`` = ``carsamba``), NBSP and
    runs of whitespace collapsed. Never for display."""
    if value is None:
        return ""
    s = str(value).replace("\xa0", " ").replace("İ", "i").replace("I", "ı")
    s = s.casefold().replace("ı", "i")
    s = unicodedata.normalize("NFKD", s)
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.replace("ß", "ss")
    return _WS_RX.sub(" ", s).strip()


def has_phrase(folded_text: str, phrase: str) -> bool:
    """``phrase`` occurs in ``folded_text`` as whole words (both in :func:`tr_fold` form)."""
    return re.search(rf"(?<!\w){re.escape(phrase)}(?!\w)", folded_text) is not None


# ---------------------------------------------------------------------------
# Course codes
# ---------------------------------------------------------------------------

_TR_LETTERS = "A-ZÇĞİÖŞÜ"
#: owner report 2026-11-02 item 5: a hyphen between prefix and number is the same code (``BP-230`` = ``BP 230``,
#: ``MDF-516``); the catalog stores it like any other code (``BP230``, displayed ``BP 230``). Only a 2-3 digit
#: number ending the code: the placeholders :func:`canon_course_code_loose` makes (``ACU-8917``, ``ACU-B14F``:
#: four hex characters) are never read as course numbers
_COURSE_RX = re.compile(
    rf"(?<![{_TR_LETTERS}])([{_TR_LETTERS}]{{2,5}})"
    rf"(?:\s?-\s?(?=\d{{2,3}}(?![\dA-Za-z{_TR_LETTERS}]))|\s?)"
    rf"(\d{{2,4}})(?!\d)([A-Z](?![{_TR_LETTERS}a-z]))?"
)
_BARE_NUMBER_RX = re.compile(r"(?<![A-Za-z0-9.])(\d{2,4})(?![0-9.])")
_COURSE_FULL_RX = re.compile(rf"^([{_TR_LETTERS}]{{2,5}})(\d{{2,4}})([A-Z]?)$")


def code_upper(text: str) -> str:
    """Upper case for course codes: Turkish-aware (``ı`` -> ``I``), and the dotted capital ``İ`` folds to
    ``I`` - ``bif 111`` (Turkish upper ``BİF 111``), ``BİF111`` and ``BIF111`` are one course (usability U6)."""
    return tr_upper(text).replace("İ", "I")


def extract_course_codes(value: Any) -> list[str]:
    """All canonical course codes in a cell; bare numbers after a code inherit its prefix (`ING 101 /105`)."""
    text = clean_text(value)
    if not text:
        return []
    up = code_upper(text)
    codes: list[str] = []
    pos = 0
    last_prefix: str | None = None
    while pos < len(up):
        m = _COURSE_RX.search(up, pos)
        if not m:
            break
        # bare numbers between the previous code and this one inherit the previous prefix
        if last_prefix:
            for b in _BARE_NUMBER_RX.finditer(up, pos, m.start()):
                codes.append(f"{last_prefix}{b.group(1)}")
        last_prefix = m.group(1)
        codes.append(f"{m.group(1)}{m.group(2)}{m.group(3) or ''}")
        pos = m.end()
    if last_prefix:
        for b in _BARE_NUMBER_RX.finditer(up, pos):
            codes.append(f"{last_prefix}{b.group(1)}")
    seen: set[str] = set()
    out: list[str] = []
    for c in codes:
        if c not in seen:
            seen.add(c)
            out.append(c)
    return out


def canon_course_code(value: Any) -> str | None:
    codes = extract_course_codes(value)
    return codes[0] if codes else None


#: leading zeros of a course number (``SYS 018`` = ``SYS 18``); shared with the solver bridge's joint-lecture
#: merge (``solver_bridge._course_code``) so the importers and the merge agree on one lecture
LEADING_ZEROS_RX = re.compile(r"(?<=[A-Za-zÇĞİÖŞÜçğıöşü ])0+(?=\d)")


def strip_code_zeros(code: str) -> str:
    """``"SYS 018"`` -> ``"SYS 18"``, ``"SYS019"`` -> ``"SYS19"``; inner zeros stay (``MBG 100``)."""
    return LEADING_ZEROS_RX.sub("", code)


#: Turkish letters of a subject prefix -> ASCII (product-owner decision 2026-10-15: ``ÇEV`` = ``CEV``)
_CODE_FOLD = str.maketrans("ÇŞĞÜÖİ", "CSGUOI")


def fold_code_letters(code: str) -> str:
    """Upper case with the Turkish letters folded to ASCII: ``"çev 101"`` -> ``"CEV 101"``, ``"İŞL"`` -> ``"ISL"``."""
    return code_upper(code).translate(_CODE_FOLD)


def course_key(code: str | None) -> str:
    """Identity of a course code for matching (never for display): no spaces, the Turkish letters folded to
    ASCII (``BİF111`` = ``BIF111``, ``ÇEV101`` = ``CEV101``, ``İŞL101`` = ``ISL101``) and no leading zeros in
    the number (``SYS018`` = ``SYS18``, comparison R1). The stored code and ``display_code`` keep the planner's
    spelling. Frozen copies live in alembic 0016/0017 (``_key``)."""
    return strip_code_zeros(fold_code_letters(re.sub(r"\s+", "", code or "")))


_LOOSE_CODE_RX = re.compile(rf"([{_TR_LETTERS}]{{2,5}})\s?(\d[\dO ]{{1,4}}\d|[\dO]{{2,4}})(?![{_TR_LETTERS}])")
_PREFIX_ONLY_RX = re.compile(rf"^([{_TR_LETTERS}]{{2,5}})(?:\s*X{{2,4}})?$")


def canon_course_code_loose(value: Any, name: Any = None) -> tuple[str | None, str | None]:
    """Strict parse first; then repair typos (`BES 3O6`, `ING1 11`, `GT' 251`) or synthesise a placeholder
    for bare department codes (`ACU`, `MBG XXX`) from the course name. Returns (code, warning)."""
    strict = canon_course_code(value)
    if strict:
        return strict, None
    text = clean_text(value)
    if not text:
        return None, None
    up = code_upper(text).replace("'", "").replace("’", "")
    m = _LOOSE_CODE_RX.search(up)
    if m and any(ch.isdigit() for ch in m.group(2)):
        digits = m.group(2).replace("O", "0").replace(" ", "")
        code = f"{m.group(1)}{digits}"
        return code, f"course code {text!r} repaired to {code}"
    m = _PREFIX_ONLY_RX.match(up.strip())
    if m:
        cname = clean_text(name)
        if cname:
            digest = __import__("hashlib").sha1(tr_casefold(cname).encode("utf-8")).hexdigest()[:4].upper()
            code = f"{m.group(1)}-{digest}"
            return code, f"course code {text!r} has no number; placeholder {code} derived from name {cname!r}"
        return None, f"course code {text!r} has no number and no name"
    return None, f"unrecognised course code {text!r}"


def display_course_code(code: str) -> str:
    m = _COURSE_FULL_RX.match(code)
    if not m:
        return code.replace("-", " ") if "-" in code else code
    return f"{m.group(1)} {m.group(2)}{m.group(3)}"


# ---------------------------------------------------------------------------
# Days
# ---------------------------------------------------------------------------

DAY_NAMES: dict[str, int] = {
    "pazartesi": 1,
    "salı": 2,
    "çarşamba": 3,
    "perşembe": 4,
    "cuma": 5,
    "cumartesi": 6,
    "pazar": 7,
}
DAY_LABELS_TR: dict[int, str] = {v: _tr_title(k) for k, v in DAY_NAMES.items()}
_DAY_RX = re.compile(r"\b(pazartesi|cumartesi|salı|çarşamba|perşembe|cuma|pazar)\b")
#: day names in :func:`fold` form: ASCII spellings (``PAZARTESI``, ``CARSAMBA``, ``Sali``) match too (review D9)
_DAY_FOLDED = {fold(k): v for k, v in DAY_NAMES.items()}
_DAY_FOLD_RX = re.compile(r"\b(pazartesi|cumartesi|sali|carsamba|persembe|cuma|pazar)\b")

_NO_ROOM_WORDS = (
    "asenkron",
    "uzem",
    "online",
    "çevrimiçi",
    "hastane",
    "yaz dönem",
    "tez dersi",
    "yeterliliğe hazırlık",
    "uzaktan",
)
_FLEX_WORDS = (
    "belirli günü yok",
    "danışman",
    "hergün",
    "her gün",
    "veya",
    "belirlenecek",
    "belirleniyor",
    "belirtilmemiş",
    "verilmemiş",
)


@dataclass
class DayParse:
    days: list[int] = field(default_factory=list)
    flexible: bool = False
    needs_room: bool | None = True
    note: str | None = None
    warnings: list[str] = field(default_factory=list)
    raw: str | None = None


def parse_day(value: Any) -> DayParse:
    if isinstance(value, time | datetime):
        return DayParse(warnings=[f"day cell contains a time value: {value!r}"], needs_room=None, raw=str(value))
    text = clean_text(value)
    if not text:
        return DayParse(needs_room=None)
    low = fold(text)
    days = [_DAY_FOLDED[m.group(1)] for m in _DAY_FOLD_RX.finditer(low)]
    days = list(dict.fromkeys(days))
    note_m = re.search(r"\(([^)]*)\)", text)
    note = note_m.group(1).strip() if note_m else None
    needs_room: bool | None = True
    flexible = False
    if any(fold(w) in low for w in _NO_ROOM_WORDS):
        needs_room = False
    if any(fold(w) in low for w in _FLEX_WORDS):
        flexible = True
    if "hergun" in low or "her gun" in low:
        days = [1, 2, 3, 4, 5]
    warnings: list[str] = []
    if not days and needs_room and not flexible:
        warnings.append(f"unrecognised day: {text!r}")
    return DayParse(days=days, flexible=flexible, needs_room=needs_room, note=note, warnings=warnings, raw=text)


# ---------------------------------------------------------------------------
# Times & periods
# ---------------------------------------------------------------------------

_TIME_RX = re.compile(r"(\d{1,2})\s*[.:,hH]\s*(\d{2})")
#: ``24:00`` (an end time "until midnight"): the last minute of the day, never 00:00 (review D12)
END_OF_DAY = time(23, 59)
_HOUR_ONLY_RX = re.compile(r"^(\d{1,2})$")


def parse_time(value: Any) -> time | None:
    """time/datetime/float fraction-of-day/`09.00`/`09:00`/`-` -> time or None."""
    if value is None:
        return None
    if isinstance(value, datetime):
        t = value.time()
        if t != time(0, 0):
            return t.replace(second=0, microsecond=0)
        if value.year == 1900 and value.month == 1 and 1 <= value.day <= 24:
            return time(value.day, 0)  # Excel serial N rendered as a date: user typed the hour
        return None
    if isinstance(value, time):
        return value.replace(second=0, microsecond=0)
    if isinstance(value, timedelta):
        total = int(value.total_seconds()) // 60
        return time(total // 60 % 24, total % 60)
    if isinstance(value, int | float) and not isinstance(value, bool):
        if 0 < value < 1:
            minutes = round(value * 24 * 60)
            return time(minutes // 60 % 24, minutes % 60)
        if value == 24:
            return END_OF_DAY
        if 1 <= value < 24 and float(value).is_integer():
            return time(int(value), 0)
        return None
    text = clean_text(value)
    if not text:
        return None
    m = _TIME_RX.search(text)
    if m:
        h, mi = int(m.group(1)), int(m.group(2))
        if (h, mi) == (24, 0):
            return END_OF_DAY
        if 0 <= h < 24 and 0 <= mi < 60:
            return time(h, mi)
        return None
    m = _HOUR_ONLY_RX.match(text)
    if m and int(m.group(1)) == 24:
        return END_OF_DAY
    if m and 0 < int(m.group(1)) < 24:
        return time(int(m.group(1)), 0)
    return None


@dataclass(frozen=True)
class Period:
    index: int
    start: time
    end: time

    @property
    def label(self) -> str:
        return f"{self.start:%H:%M}-{self.end:%H:%M}"


#: the university's period grid as shipped (DATA_ANALYSIS "Time grid")
DEFAULT_PERIODS: tuple[Period, ...] = tuple(
    Period(i + 1, time(sh, sm), time(eh, em))
    for i, (sh, sm, eh, em) in enumerate(
        [
            (8, 30, 9, 10),
            (9, 20, 10, 0),
            (10, 10, 10, 50),
            (11, 0, 11, 40),
            (11, 50, 12, 30),
            (12, 40, 13, 20),
            (13, 30, 14, 10),
            (14, 20, 15, 0),
            (15, 10, 15, 50),
            (16, 0, 16, 40),
            (16, 50, 17, 30),
            (17, 30, 18, 0),
            (18, 0, 18, 40),
            (18, 50, 19, 30),
            (19, 40, 20, 20),
            (20, 30, 21, 10),
            (21, 20, 22, 0),
            (22, 10, 22, 50),
        ]
    )
)
#: the grid in use: the default, or the admins' clock times (``app.services.period_grid``, setting
#: ``calendar.period_grid``; RF-09). Changed in place by :func:`set_period_grid`, so every
#: ``from app.importers.normalize import PERIODS`` sees the change; the number of periods never changes (the solver,
#: the stored requests and the booking periods address P1-P18)
PERIODS: list[Period] = list(DEFAULT_PERIODS)
PERIODS_PER_DAY = len(PERIODS)


def set_period_grid(times: Sequence[tuple[time, time]] | None) -> None:
    """Use ``times`` (``PERIODS_PER_DAY`` ``(start, end)`` pairs, validated by ``app.services.period_grid``) as the
    period grid of this process; ``None`` restores the default."""
    if times is None:
        PERIODS[:] = DEFAULT_PERIODS
        return
    if len(times) != PERIODS_PER_DAY:
        raise ValueError(f"the period grid has {PERIODS_PER_DAY} periods, got {len(times)}")
    PERIODS[:] = [Period(i + 1, s, e) for i, (s, e) in enumerate(times)]


def period_grid_times() -> list[tuple[str, str]]:
    """The grid in use as ``[("08:30", "09:10"), ...]`` (picklable: handed to the parse child process)."""
    return [(f"{p.start:%H:%M}", f"{p.end:%H:%M}") for p in PERIODS]


def call_with_period_grid[T](grid: list[tuple[str, str]], fn: Callable[..., T], /, *args: Any, **kwargs: Any) -> T:
    """Run ``fn`` with ``grid`` as the period grid (``safe_files.run_isolated``: a parse child starts with the default
    grid of its forkserver, the admins' grid comes with the call)."""
    set_period_grid([(_hm(a), _hm(b)) for a, b in grid])
    return fn(*args, **kwargs)


def _hm(text: str) -> time:
    h, m = text.split(":")
    return time(int(h), int(m))


def _minutes(t: time) -> int:
    return t.hour * 60 + t.minute


@dataclass
class PeriodMatch:
    period: int | None
    warning: str | None = None


def time_to_period(t: time, kind: str = "start") -> PeriodMatch:
    """Map a clock time to the 18-period grid.

    start: the period containing ``t`` (or the next one when ``t`` falls in a break or equals a period's
    end); exact only when ``t`` equals a period start. end: the last period that starts before ``t``.
    """
    m = _minutes(t)
    if kind == "end":
        candidates = [p for p in PERIODS if _minutes(p.start) < m]
        if not candidates:
            return PeriodMatch(None, f"end time {t:%H:%M} is before the first period")
        p = candidates[-1]
        exact = any(_minutes(q.end) == m or _minutes(q.start) == m for q in PERIODS)
        return PeriodMatch(p.index, None if exact else f"end time {t:%H:%M} snapped to P{p.index} ({p.end:%H:%M})")
    for p in PERIODS:
        if _minutes(p.start) == m:
            return PeriodMatch(p.index)
    if m < _minutes(PERIODS[0].start):
        return PeriodMatch(1, f"start time {t:%H:%M} is before the grid; snapped to P1")
    for p in PERIODS:
        # a start at a period's end uses none of it (15:00 = end of P8): it falls in the break -> next one
        if _minutes(p.start) < m < _minutes(p.end):
            return PeriodMatch(
                p.index, f"start time {t:%H:%M} not on the grid; snapped to P{p.index} ({p.start:%H:%M})"
            )
    for p in PERIODS:
        if _minutes(p.start) > m:
            return PeriodMatch(p.index, f"start time {t:%H:%M} falls in a break; snapped to P{p.index}")
    return PeriodMatch(None, f"start time {t:%H:%M} is after the last period")


@dataclass
class PeriodRange:
    start_period: int | None
    end_period: int | None
    warnings: list[str] = field(default_factory=list)
    #: the list's time was off the grid and moved to whole periods (:func:`snap_to_periods`), or - for an exam -
    #: occupies some periods only partly (:func:`exam_periods`)
    snapped: bool = False
    #: periods an exam's written time covers only partly (:func:`exam_periods`)
    partial: list[int] = field(default_factory=list)

    @property
    def duration(self) -> int:
        if self.start_period is None or self.end_period is None:
            return 0
        return self.end_period - self.start_period + 1


def time_range_to_periods(start: time | None, end: time | None) -> PeriodRange:
    if start is None or end is None:
        return PeriodRange(None, None, ["missing start or end time"])
    if _minutes(end) <= _minutes(start):
        return PeriodRange(None, None, [f"end time {end:%H:%M} is not after start {start:%H:%M}"])
    s = time_to_period(start, "start")
    e = time_to_period(end, "end")
    warnings = [w for w in (s.warning, e.warning) if w]
    if s.period is None or e.period is None:
        return PeriodRange(None, None, warnings or ["time range outside grid"])
    if e.period < s.period:
        e = PeriodMatch(s.period, f"end time {end:%H:%M} inside start period; using a single period")
        warnings.append(e.warning or "")
    return PeriodRange(s.period, e.period, warnings)


def _on_grid(start: time, end: time) -> bool:
    """Starts at a period start and ends at a period end, or at the next period's start ("13:30-16:00")."""
    starts = {_minutes(p.start) for p in PERIODS}
    return _minutes(start) in starts and _minutes(end) in starts | {_minutes(p.end) for p in PERIODS}


def snap_to_periods(start: time | None, end: time | None) -> PeriodRange:
    """Periods of a CLASS time - planning list and hand-made meetings (product-owner decision 2026-10-15): every
    period the class covers for at least half of its length; exams are never moved (:func:`exam_periods`).
    ``10:20-11:40`` -> P3-P4 (30 of P3's 40 minutes); ``10:35-11:40`` -> P4.
    A class that covers no period for half of it gets the period it covers most. An off-grid time is
    ``snapped`` and says so in a warning; the data-issues report lists it (``time_snapped``).

    Booking, find-room and CRBS conflict checks keep :func:`time_range_to_periods` (any overlap counts)."""
    if start is None or end is None:
        return PeriodRange(None, None, ["missing start or end time"])
    s, e = _minutes(start), _minutes(end)
    if e <= s:
        return PeriodRange(None, None, [f"end time {end:%H:%M} is not after start {start:%H:%M}"])
    if _on_grid(start, end):
        return time_range_to_periods(start, end)
    cover = {p.index: min(e, _minutes(p.end)) - max(s, _minutes(p.start)) for p in PERIODS}
    half = [p.index for p in PERIODS if cover[p.index] * 2 >= _minutes(p.end) - _minutes(p.start)]
    if half:
        first, last = half[0], half[-1]
        how = "periods covered for at least half their length"
    else:
        best = max(cover.values())
        if best <= 0:
            return PeriodRange(None, None, [f"time {start:%H:%M}-{end:%H:%M} is outside the period grid"])
        first = last = next(i for i, c in cover.items() if c == best)
        how = "no period is covered for half its length; the one it covers most"
    a, b = PERIODS[first - 1], PERIODS[last - 1]
    msg = f"time {start:%H:%M}-{end:%H:%M} snapped to P{first}-P{last} ({a.start:%H:%M}-{b.end:%H:%M}): {how}"
    return PeriodRange(first, last, [msg], snapped=True)


def exam_periods(start: time | None, end: time | None) -> PeriodRange:
    """Periods of an exam (owner decision 2026-10-15): exams are never moved. An exam occupies EVERY period its
    written time overlaps (``14:00-16:00`` -> P7-P9: P7 13:30-14:10 is overlapped by 10 minutes) and keeps its
    written start time; only break minutes (``10:00`` = end of P2, P3 from 10:10) fall outside every period.
    Partly covered periods are listed (``partial``) and said in a warning ("covers P7 partly"); the
    data-issues report shows them as info. Classes use :func:`snap_to_periods`."""
    if start is None or end is None:
        return PeriodRange(None, None, ["missing start or end time"])
    s, e = _minutes(start), _minutes(end)
    if e <= s:
        return PeriodRange(None, None, [f"end time {end:%H:%M} is not after start {start:%H:%M}"])
    over = [p for p in PERIODS if min(e, _minutes(p.end)) > max(s, _minutes(p.start))]
    if not over:
        return PeriodRange(None, None, [f"time {start:%H:%M}-{end:%H:%M} is outside the period grid"])
    partial = [p.index for p in over if s > _minutes(p.start) or e < _minutes(p.end)]
    first, last = over[0].index, over[-1].index
    if not partial:
        return PeriodRange(first, last)
    parts = ", ".join(f"P{i}" for i in partial)
    msg = f"time {start:%H:%M}-{end:%H:%M} covers {parts} partly; the exam occupies P{first}-P{last} (not moved)"
    return PeriodRange(first, last, [msg], snapped=True, partial=partial)


_SLOT_RX = re.compile(r"(\d{1,2})[.:](\d{2})\s*-\s*(\d{1,2})[.:\-](\d{2})")


def parse_time_slot(value: Any) -> tuple[time, time] | None:
    text = clean_text(value)
    if not text:
        return None
    m = _SLOT_RX.search(text)
    if not m:
        return None
    return time(int(m.group(1)), int(m.group(2))), time(int(m.group(3)), int(m.group(4)))


# ---------------------------------------------------------------------------
# Rooms
# ---------------------------------------------------------------------------

_ROOM_RX = re.compile(r"(?<![A-Za-zÇĞİÖŞÜçğıöşü0-9])([A-Da-d])\s?([zZ]?\d{2,3})(?![0-9])")
_ROOM_BLOCK_RX = re.compile(r"([A-Da-d])\s*[Bb][Ll][Oo][Kk]\w*\s*((?:\d{3}\s*[-,/]?\s*)+)")
_ROOM_PAIR_RX = re.compile(r"\s*[-–/]\s*([zZ]?\d{2,3})(?![0-9.,]?\d)(?!\s*(?:kişi|kisi|öğr|ogr))")


def _canon_room(letter: str, num: str) -> str:
    return f"{letter.upper()}{num.upper()}"


#: nicknames that stand for one real room.  B 207 is the B-block computer lab: the Güz list writes
#: "B 207 Bilg. Lab.", the Bahar list "B Blok Bilg. Lab.", Bahar ``Sayfa2`` "B BİLGİ LAB" and the Bahar
#: Final sheet header "B Blok Bilgisayar lab." (matched on the Turkish-casefolded text)
ROOM_ALIASES: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"(?<![a-zçğıöşü0-9])b\s*(?:blok\w*\s*)?bilg(?:i|isayar)?\.?\s*lab"), "B207"),
)
_PC_LAB_RX = re.compile(r"bilg(?:i|isayar)?\.?\s*lab|bilgisayar\s+laboratuvar")


def room_aliases(value: Any) -> list[str]:
    """Room codes named by a nickname (``"B Blok Bilg. Lab."`` -> ``["B207"]``)."""
    text = clean_text(value)
    if not text:
        return []
    low = tr_casefold(text)
    return [code for rx, code in ROOM_ALIASES if rx.search(low)]


def parse_room_codes(value: Any) -> list[str]:
    """`A 101 / A 106`, `A107/ B 207`, `C z01`, `B 207\\nPC`, `a 106`, `C blok 601-602`,
    `B Blok Bilg. Lab.` (alias of B 207) -> canonical codes."""
    text = clean_text(value)
    if not text:
        return []
    codes: list[str] = []
    for m in _ROOM_RX.finditer(text):
        codes.append(_canon_room(m.group(1), m.group(2)))
        # "C 501-502", "C 403 - 404", "A 106/107": the second room of the same floor (same hundred)
        nxt = _ROOM_PAIR_RX.match(text, m.end())
        if nxt and len(nxt.group(1)) == len(m.group(2)) and nxt.group(1)[:-2] == m.group(2)[:-2]:
            codes.append(_canon_room(m.group(1), nxt.group(1)))
    for m in _ROOM_BLOCK_RX.finditer(text):
        for num in re.findall(r"\d{3}", m.group(2)):
            codes.append(_canon_room(m.group(1), num))
    codes.extend(room_aliases(text))
    return list(dict.fromkeys(codes))


def is_pc_lab_text(value: Any) -> bool:
    """``"A 103 BİLG. LAB. ZORUNLU"``, ``"Bilgisayar Laboratuvarı (SPSS)"``, ``"B BİLGİ LAB"``."""
    text = clean_text(value)
    return bool(text) and _PC_LAB_RX.search(tr_casefold(text or "")) is not None


def pc_lab_rooms(value: Any) -> list[str]:
    """The room a text calls a computer lab: exactly one room code next to a computer-lab phrase
    (``"C 202 BİLG. LAB. ZORUNLU PLANLANDI"`` -> ``["C202"]``); ambiguous texts name none."""
    if not is_pc_lab_text(value):
        return []
    codes = parse_room_codes(value)
    return codes if len(codes) == 1 else []


def display_room_code(code: str) -> str:
    if len(code) < 2:
        return code
    rest = code[1:]
    if rest[:1] == "Z":
        rest = "z" + rest[1:]
    return f"{code[0]} {rest}"


@dataclass
class RoomHeader:
    code: str
    display_name: str
    capacity: int | None
    tags: list[str]
    raw: str


_ROOM_HEADER_RX = re.compile(r"^\s*([A-Da-d])\s?([zZ]?\d{2,3})\s*(?:\((\d+)\))?\s*(.*)$", re.S)
_KNOWN_ROOM_TAGS = {"TIP", "PC", "LAB", "AMPHI", "AMFI"}


def parse_room_header(value: Any) -> RoomHeader | None:
    if value is None:
        return None
    raw = str(value)
    m = _ROOM_HEADER_RX.match(raw)
    if not m:
        alias = room_aliases(raw)  # "B Blok Bilgisayar lab." (Bahar Final sheets) = B 207
        if len(alias) == 1 and len(raw) <= 40:
            return RoomHeader(
                code=alias[0],
                display_name=display_room_code(alias[0]),
                capacity=None,
                tags=["PC"] if is_pc_lab_text(raw) else [],
                raw=raw,
            )
        return None
    rest = m.group(4) or ""
    rest_tokens = [tr_upper(t) for t in re.split(r"[\s,/]+", rest.strip()) if t]
    tags: list[str] = []
    for tok in rest_tokens:
        tok = tok.strip("()")
        if tok == "AMFI":
            tok = "AMPHI"
        if tok in _KNOWN_ROOM_TAGS and tok not in tags:
            tags.append(tok)
        elif tok.startswith("(") or not tok.isalpha():
            continue
        elif tok not in tags and len(rest_tokens) <= 2 and tok.isalpha():
            # unknown single tag word (e.g. "LAB") – keep it
            tags.append(tok)
    code = _canon_room(m.group(1), m.group(2))
    cap = int(m.group(3)) if m.group(3) else None
    return RoomHeader(code=code, display_name=display_room_code(code), capacity=cap, tags=tags, raw=raw)


@dataclass
class DefinitiveParse:
    room_codes: list[str]
    status: str  # ROOMS | NO_ROOM | CANCELLED | UNKNOWN | EMPTY
    raw: str | None = None
    #: the non-room venue (``case``, ``öğretim üyesi odası``, ``online`` ...) that made the row NO_ROOM
    venue: str | None = None


_NO_ROOM_PHRASES = (
    "online",
    "derslik talebi yok",
    "talebi yok",
    "hastane",
    "uzem",
    "laboratuvar",
    "laboratuar",
    "lab",
    "kampüs dışı",
    "asenkron",
    "çevrimiçi",
    "spor salonu",
    "toplantı",
)
_CANCELLED_PHRASES = ("iptal", "kapatıl", "kapatılacak")


def non_room_venue(value: Any, venues: Iterable[str] | None = None) -> str | None:
    """The non-room venue a text names (``"CASE 4. Kat"`` -> ``"case"``, ``"Öğretim Üyesi Odası"``,
    ``"ONLINE"``, ``"MS Teams"``), matched as whole words after Turkish folding; ``None`` when the text names
    none.  ``venues`` defaults to :data:`app.importers.settings.DEFAULT_NON_ROOM_VENUES` (the importers pass
    the configured list, setting ``IMPORT_NON_ROOM_VENUES``)."""
    text = clean_text(value)
    if not text:
        return None
    if venues is None:
        from app.importers.settings import DEFAULT_NON_ROOM_VENUES

        venues = DEFAULT_NON_ROOM_VENUES
    folded = tr_fold(text)
    for v in venues:
        fv = tr_fold(v)
        if fv and has_phrase(folded, fv):
            return v
    return None


def parse_definitive_rooms(value: Any, non_room_venues: Iterable[str] | None = None) -> DefinitiveParse:
    """The planner's definitive room cell.  A cell without a room code that names a non-room venue (CASE,
    an office, ONLINE, Zoom ...; :func:`non_room_venue`) is ``NO_ROOM`` with ``venue`` set."""
    text = clean_text(value)
    if not text or text.lower() in {"x"}:
        return DefinitiveParse([], "EMPTY", text)
    codes = parse_room_codes(text)
    low = tr_fold(text)
    if any(tr_fold(p) in low for p in _CANCELLED_PHRASES):
        return DefinitiveParse(codes, "CANCELLED", text)
    if codes:
        return DefinitiveParse(codes, "ROOMS", text)
    if any(tr_fold(p) in low for p in _NO_ROOM_PHRASES) or says_no_room(text):
        return DefinitiveParse([], "NO_ROOM", text)
    venue = non_room_venue(text, non_room_venues)
    if venue is not None:
        return DefinitiveParse([], "NO_ROOM", text, venue=venue)
    return DefinitiveParse([], "UNKNOWN", text)


def venue_note(definitive: DefinitiveParse) -> str | None:
    """Data note of a row whose definitive place is no classroom (TR / EN, shown with the request)."""
    if not definitive.venue:
        return None
    return f"Derslik dışı mekân ({definitive.raw}): derslik gerekmez / not a classroom, no room needed"


def venue_warning(definitive: DefinitiveParse) -> str:
    return f"definitive place {definitive.raw!r} is not a classroom ({definitive.venue}): no room needed"


# ---------------------------------------------------------------------------
# Weeks
# ---------------------------------------------------------------------------


@dataclass
class WeeksParse:
    weeks: list[int]
    all_weeks: bool
    needs_room: bool | None = True
    note: str | None = None
    warnings: list[str] = field(default_factory=list)


_ALL_WEEK_WORDS = ("hepsi", "tüm", "her hafta", "dönemin tamamı", "tamamı", "boyunca", "100%")
_WEEK_NO_ROOM_WORDS = ("online", "uzem", "çevrimiçi", "hastane", "laboratuvar", "asenkron", "gerek yok", "istenmiyor")
_ILK_RX = re.compile(r"ilk\s+(\d+)\s*hafta")
_SON_RX = re.compile(r"son\s+(\d+)\s*hafta")  # "son 7 hafta" = the last 7 weeks (review MINOR 8)
_HARIC_AFTER_RX = re.compile(r"hari[çc]\s*:?\s*(\d[\d\s,\-]*)")
_HARIC_BEFORE_RX = re.compile(r"(\d[\d\s.,\-]*?)\s*\.?\s*(?:hafta(?:lar[ıi]?)?)?\s*\)?\s*hari[çc]")
_RANGE_RX = re.compile(r"(\d+)\s*\.?\s*(?:-|–|ila|ile)\s*(\d+)")
_NUM_RX = re.compile(r"\d+")
_HAFTA_SEG_RX = re.compile(r"([\d.,\s\-–]+?)\s*hafta\w*\s*([^\d]*)")


def _expand_numbers(spec: str) -> list[int]:
    weeks: list[int] = []
    spec = spec.replace("ila", "-").replace("ile", "-")
    consumed: set[int] = set()
    for m in _RANGE_RX.finditer(spec):
        a, b = int(m.group(1)), int(m.group(2))
        if a <= b:
            weeks.extend(range(a, b + 1))
        consumed.update(range(m.start(), m.end()))
    for m in _NUM_RX.finditer(spec):
        if m.start() in consumed:
            continue
        weeks.append(int(m.group()))
    return sorted(set(weeks))


def parse_weeks(value: Any, max_week: int = 14) -> WeeksParse:
    all_weeks = list(range(1, max_week + 1))
    if value is None:
        return WeeksParse(all_weeks, True)
    if isinstance(value, bool):
        return WeeksParse(all_weeks, True, warnings=[f"boolean weeks value {value!r}; assuming all"])
    if isinstance(value, int | float):
        if isinstance(value, float) and not value.is_integer():
            return WeeksParse(all_weeks, True, warnings=[f"fractional weeks value {value!r}; assuming all"])
        n = int(value)
        if n <= 1:
            return WeeksParse(all_weeks, True, warnings=[f"weeks value {n}; assuming all"])
        if n < 10:
            return WeeksParse(
                list(range(1, n + 1)), False, warnings=[f"ambiguous weeks value {n}; assuming first {n} weeks"]
            )
        if n > max_week:
            return WeeksParse(all_weeks, True, warnings=[f"weeks value {n} exceeds term length {max_week}"])
        return WeeksParse(list(range(1, n + 1)), n == max_week)
    text = clean_text(value)
    if not text:
        return WeeksParse(all_weeks, True)
    low = tr_casefold(text)
    low = re.sub(r"\s+ve\s+", ", ", low)
    if low in {"x", "evet", "hayır", "var", "yok", "0", "1"}:
        return WeeksParse(all_weeks, True, warnings=[f"non-week value {text!r}; assuming all"], note=text)
    if re.fullmatch(r"[\d.,]+", low) and not re.fullmatch(r"[\d,]+", low) and "," not in low:
        try:
            f = float(low)
        except ValueError:
            f = None
        if f is not None and not f.is_integer():
            return WeeksParse(all_weeks, True, warnings=[f"fractional weeks value {text!r}; assuming all"])
    if any(w in low for w in _WEEK_NO_ROOM_WORDS) and not any(ch.isdigit() for ch in low):
        return WeeksParse([], False, needs_room=False, note=text)
    if "hariç" in low or "haric" in low:  # "2-14 (7. hafta hariç)", "1-14 hariç 8", "8. ve 9. hafta hariç"
        after = _HARIC_AFTER_RX.search(low)
        before = None if after else _HARIC_BEFORE_RX.search(low)
        hit = after or before
        if hit is not None:
            excluded = set(_expand_numbers(hit.group(1)))
            rest = (low[: hit.start()] + " " + low[hit.end() :]).replace("(", " ").replace(")", " ").strip(" ,;")
            base = parse_weeks(rest, max_week).weeks if any(ch.isdigit() for ch in rest) else all_weeks
            kept = [w for w in base if w not in excluded]
            return WeeksParse(kept, kept == all_weeks, note=text)
    if any(w in low for w in _ALL_WEEK_WORDS):
        return WeeksParse(all_weeks, True, note=text if len(text) > 20 else None)
    if "vize" in low:
        return WeeksParse(list(range(1, 8)), False, warnings=["'until midterm' approximated as weeks 1-7"], note=text)
    m = _ILK_RX.search(low)
    if m:
        n = min(int(m.group(1)), max_week)
        return WeeksParse(list(range(1, n + 1)), n == max_week, note=text)
    m = _SON_RX.search(low)
    if m:
        n = min(int(m.group(1)), max_week)
        return WeeksParse(list(range(max_week - n + 1, max_week + 1)), n == max_week, note=text)
    segments = list(_HAFTA_SEG_RX.finditer(low))
    weeks: list[int] = []
    warnings: list[str] = []
    if segments:
        for seg in segments:
            spec, desc = seg.group(1), seg.group(2)
            if any(w in desc for w in _WEEK_NO_ROOM_WORDS) and "derslik" not in desc:
                continue
            nums = _expand_numbers(spec)
            ordinal = re.search(r"\d+\s*\.", spec) is not None  # "12. hafta" = week 12
            if len(nums) == 1 and not _RANGE_RX.search(spec) and "," not in spec and not ordinal:
                n = nums[0]
                if n >= 10:  # "14 hafta" = count of weeks
                    nums = list(range(1, n + 1))
            weeks.extend(nums)
        if not weeks and any(w in low for w in _WEEK_NO_ROOM_WORDS):
            return WeeksParse([], False, needs_room=False, note=text)
    else:
        weeks = _expand_numbers(low)
        if len(weeks) == 1 and not _RANGE_RX.search(low) and "," not in low:
            n = weeks[0]
            if n <= 1:
                return WeeksParse(all_weeks, True, warnings=[f"weeks value {n}; assuming all"])
            weeks = list(range(1, n + 1))
            if n < 10:
                warnings.append(f"ambiguous weeks value {n}; assuming first {n} weeks")
    if not weeks:
        return WeeksParse(all_weeks, True, warnings=[f"unparsed weeks text {text!r}; assuming all"], note=text)
    over = [w for w in weeks if w > max_week or w < 1]
    if over:
        warnings.append(f"weeks {over} exceed term length {max_week}; capped")
    weeks = sorted({w for w in weeks if 1 <= w <= max_week})
    return WeeksParse(weeks, weeks == all_weeks, note=text if len(text) > 8 else None, warnings=warnings)


# ---------------------------------------------------------------------------
# Mode / pct / class year / ints / semester / bool
# ---------------------------------------------------------------------------

ROOM_MODES = {"F2F", "HYBRID", "SIMULATION"}


@dataclass
class ModeParse:
    mode: str
    needs_room: bool
    raw: str | None = None


def parse_mode(value: Any) -> ModeParse:
    text = clean_text(value)
    if not text:
        return ModeParse("F2F", True, None)
    low = tr_casefold(text)
    has_room_word = "derslik" in low or "sınıf" in low or "yüz yüze" in low or "yüzyüze" in low
    negated = "kullanılmayacak" in low or "gerek yok" in low or "istenmiyor" in low
    if (
        "hibrit" in low
        or "hybrid" in low
        or (("online" in low or "çevrimiçi" in low) and has_room_word and not negated)
    ):
        return ModeParse("HYBRID", True, text)
    if "simülasyon" in low or "simulasyon" in low:
        return ModeParse("SIMULATION", True, text)
    if "uzem" in low:
        return ModeParse("UZEM", False, text)
    if "asenkron" in low:
        return ModeParse("ASYNC", False, text)
    if "online" in low or "çevrimiçi" in low or "zoom" in low or "senkron" in low:
        return ModeParse("ONLINE", False, text)
    if "hastane" in low:
        return ModeParse("HOSPITAL", False, text)
    if negated:
        return ModeParse("OTHER", False, text)
    if "lab" in low:
        return ModeParse("OTHER", False, text)
    if has_room_word:
        return ModeParse("F2F", True, text)
    return ModeParse("OTHER", True, text)


def parse_pct(value: Any) -> int | None:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, int | float):
        if value < 0:
            return None  # review D12: "-5" is no 5 %
        if 0 < value <= 1:
            return int(round(value * 100))
        if 0 <= value <= 100:
            return int(round(value))
        return None
    text = clean_text(value)
    if not text:
        return None
    low = tr_casefold(text)
    if low == "uzem":
        return 100
    if low in {"yok", "hayır"}:
        return 0
    m = re.search(r"(\d+(?:[.,]\d+)?)\s*%*", low)
    if not m:
        return None
    if re.match(r"^\s*[-–—−]\s*\d", low):
        return None  # a negative percentage (review D12)
    num = float(m.group(1).replace(",", "."))
    if "%" in low or num > 1:
        return int(round(num)) if num <= 100 else None
    return int(round(num * 100))


def parse_class_year(value: Any) -> list[int]:
    if value is None or isinstance(value, bool):
        return []
    if isinstance(value, int):
        return [value]
    if isinstance(value, float):
        if value.is_integer():
            return [int(value)]
        return [int(ch) for ch in str(value) if ch.isdigit()]
    text = clean_text(value)
    if not text:
        return []
    nums = [int(x) for x in re.findall(r"\d+", text)]
    return list(dict.fromkeys(nums))


def parse_int_loose(value: Any) -> int | None:
    if value is None or isinstance(value, bool | time | datetime | date):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        return int(value)
    text = clean_text(value)
    if not text:
        return None
    if _TIME_SHAPED_RX.match(text):
        return None  # "12:30:00" is a shifted time cell, not 12 (review D11, DATA_ANALYSIS §A.13)
    m = re.match(r"^\s*(\d+)", text)
    if not m:
        return None
    return int(m.group(1))


#: a time written as text (``12:30``, ``12.30``, ``12:30:00``)
_TIME_SHAPED_RX = re.compile(r"^\s*\d{1,2}\s*[:.]\s*\d{2}(?:\s*[:.]\s*\d{2})?\s*$")
#: the largest plausible enrolment of one class (the biggest real group is ~200; the largest hall seats 156)
MAX_ENROLMENT = 5000


def parse_enrolment(value: Any) -> tuple[int | None, str | None]:
    """Enrolment cell -> (students, warning). Refuses time values (the shifted row of Bahar 1529 carries
    12:30), negatives and numbers above :data:`MAX_ENROLMENT`; the warning names the cell value."""
    if value is None or isinstance(value, bool):
        return None, None
    if isinstance(value, time | datetime):
        return None, f"enrolment {value!s} is a time value (shifted row?); ignored"
    if isinstance(value, int | float):
        n_ = int(value)
        if n_ < 0 or n_ > MAX_ENROLMENT:
            return None, f"enrolment {value!r} is out of range (0-{MAX_ENROLMENT}); ignored"
        return n_, None
    text = clean_text(value)
    if not text:
        return None, None
    if _TIME_SHAPED_RX.match(text):
        return None, f"enrolment {text!r} is a time value (shifted row?); ignored"
    if re.match(r"^\s*[-–—−]\s*\d", text):
        return None, f"enrolment {text!r} is negative; ignored"
    got = parse_int_loose(text)
    if got is None:
        return None, f"unparseable enrolment {text!r}"
    if got > MAX_ENROLMENT:
        return None, f"enrolment {text!r} is out of range (0-{MAX_ENROLMENT}); ignored"
    return got, None


def parse_float_loose(value: Any) -> float | None:
    if value is None or isinstance(value, bool | time | datetime | date):
        return None
    if isinstance(value, int | float):
        return float(value)
    text = clean_text(value)
    if not text:
        return None
    text = text.replace(",", ".")
    text = re.sub(r"\.{2,}", ".", text)
    m = re.match(r"^\s*(\d+(?:\.\d+)?)", text)
    return float(m.group(1)) if m else None


def parse_semester(value: Any) -> int | None:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, int | float):
        return int(value)
    text = clean_text(value)
    if not text:
        return None
    low = tr_casefold(text)
    m = re.match(r"^(\d+)\s*\.?\s*(yarıyıl|yy)?", low)
    if m and int(m.group(1)) <= 12:
        return int(m.group(1))
    has_guz = "güz" in low
    has_bahar = "bahar" in low
    if has_guz and has_bahar:
        return None
    if has_guz:
        return 1
    if has_bahar:
        return 2
    return None


def parse_bool_loose(value: Any) -> bool | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return value
    if isinstance(value, int | float):
        return bool(value)
    text = clean_text(value)
    if not text:
        return None
    low = tr_casefold(text)
    if low in {"evet", "x", "var", "yes", "true", "1", "tamamı derslikte", "tüm haftalar", "yüz yüze"}:
        return True
    if low in {"hayır", "hayir", "no", "false", "0", "yok"}:
        return False
    return None


def parse_section_label(value: Any) -> str | None:
    if isinstance(value, float) and not value.is_integer():
        return ",".join(ch for ch in str(value) if ch.isdigit())
    text = clean_text(value)
    if not text:
        return None
    text = text.strip("() ").strip()
    text = re.sub(r"\s*,\s*", ",", text)
    return text or None


# ---------------------------------------------------------------------------
# People
# ---------------------------------------------------------------------------

_TITLE_TOKENS = {
    "prof": "Prof.",
    "dr": "Dr.",
    "doç": "Doç.",
    "doc": "Doç.",
    "öğr": "Öğr.",
    "ogr": "Öğr.",
    "gör": "Gör.",
    "gor": "Gör.",
    "üyesi": "Üyesi",
    "uyesi": "Üyesi",
    "arş": "Arş.",
    "ars": "Arş.",
    "uzm": "Uzm.",
    "uzman": "Uzman",
    "eğt": "Eğt.",
    "egt": "Eğt.",
    "eğitmen": "Eğitmen",
    "okt": "Okt.",
    "okutman": "Okutman",
    "yrd": "Yrd.",
    "dt": "Dt.",
    "ecz": "Ecz.",
    "msc": "MSc",
    "phd": "PhD",
    "öğretim": "Öğretim",
    "ogretim": "Öğretim",
    "görevlisi": "Görevlisi",
    "gorevlisi": "Görevlisi",
    "asst": "Asst.",
    "assoc": "Assoc.",
    "assist": "Assist.",
}


@dataclass
class PersonParse:
    full_name: str
    canonical: str
    title: str | None
    raw: str


def canon_person_name(value: Any) -> PersonParse | None:
    text = clean_text(value)
    if not text:
        return None
    # split "Dr.Öğr.Üyesi" into tokens on dots as well as spaces, keeping dot information
    tokens = [t for t in re.split(r"(?<=\.)\s*|\s+", text) if t]
    title_parts: list[str] = []
    idx = 0
    while idx < len(tokens):
        key = tr_casefold(tokens[idx]).rstrip(".")
        if key in _TITLE_TOKENS:
            title_parts.append(_TITLE_TOKENS[key])
            idx += 1
        else:
            break
    rest = " ".join(tokens[idx:]).strip()
    if not rest:  # the whole string was titles – keep original
        rest = text
        title_parts = []
    canonical = tr_casefold(rest)
    title = " ".join(title_parts) if title_parts else None
    return PersonParse(full_name=rest, canonical=canonical, title=title, raw=text)


_NAME_WORD = re.compile(r"^[A-Za-zÇĞİÖŞÜçğıöşüÂâÎîÛûÄäËëÉéÈèÁáÍíÓóÚúÑñ'’.-]+$")
#: words that never occur in a person's name (sentences, units, companies written into the column)
_NOT_NAME = frozenset(
    tr_casefold(w)
    for w in (
        "ve", "ile", "için", "icin", "lütfen", "lutfen", "bu", "ders", "dersi", "sınıf", "sinif", "öğrenci",
        "koordinatörü", "anabilim", "dalı", "bölümü", "fakültesi", "a.ş", "a.ş.", "ltd", "tic", "san",
        "teknoloji", "teknolojileri", "hocalar", "tüm", "tum", "the", "and", "for",
    )
)  # fmt: skip
_LIST_SEP = re.compile(r"\n|/|;|&|,|\s{2,}-\s{2,}|\s+ve\s+", re.IGNORECASE)


def _title_and_rest(text: str) -> tuple[list[str], list[str]]:
    tokens = [t for t in re.split(r"(?<=\.)\s*|\s+", text) if t]
    titles: list[str] = []
    i = 0
    while i < len(tokens) and tr_casefold(tokens[i]).rstrip(".") in _TITLE_TOKENS:
        titles.append(tokens[i])
        i += 1
    return titles, tokens[i:]


def looks_like_person(text: str) -> bool:
    """Title(s) + 1..5 name words of letters (initials allowed), no sentence / unit / company words."""
    _titles, words = _title_and_rest(text)
    if not 1 <= len(words) <= 5 or len(text) > 80:
        return False
    if len(words) == 1 and not _titles:
        return False
    if sum(1 for w in words if w[:1].isupper()) * 2 < len(words):  # names are capitalised ("ömür Ernur TUĞÇAY" ok)
        return False
    return all(_NAME_WORD.match(w) and tr_casefold(w).rstrip(".") not in _NOT_NAME for w in words)


#: an instructor cell that names how or whether the class is taught, not who teaches it
_NON_PERSON_MODE = (
    "yüz yüze", "yüzyüze", "uzem", "online", "çevrimiçi", "asenkron", "senkron", "hibrit", "uzaktan", "zoom",
    "teams", "face to face", "remote",
)  # fmt: skip
#: placeholders and decisions still to be made
_NON_PERSON_PLACEHOLDER = (
    "yok", "evet", "hayır", "belirlenecek", "belli değil", "belli degil", "bildirecek", "yapılacak", "gerekli",
    "tba", "tbd", "n/a", "atanacak",
)  # fmt: skip
#: departments, units and offices written into the instructor column
_NON_PERSON_ORG = (
    "bölüm", "bölümü", "bölümünün", "böl", "anabilim", "anabilimdalı", "abd", "dalı", "diller", "dersler",
    "derslek", "fakülte", "fakültesi", "yüksekokul", "yüksekokulu", "enstitü", "enstitüsü", "rektörlük",
    "dekanlık", "müdürlüğü", "koordinatörlüğü", "danışmanları", "merkezi", "birimi", "department", "faculty",
)  # fmt: skip


def _any_phrase(phrases: Iterable[str]) -> re.Pattern[str]:
    """One pattern for "any of these phrases as whole words" (:func:`has_phrase` of each, on a folded text)."""
    return re.compile(rf"(?<!\w)(?:{'|'.join(re.escape(tr_fold(p)) for p in phrases)})(?!\w)")


#: compiled once: a term's name check runs these 56 phrases over every instructor
_NON_PERSON = tuple(
    (reason, _any_phrase(phrases))
    for reason, phrases in (
        ("mode", _NON_PERSON_MODE),
        ("placeholder", _NON_PERSON_PLACEHOLDER),
        ("department", _NON_PERSON_ORG),
    )
)
#: words of a sentence (a section note pasted into the column), never of a name
_SENTENCE_WORDS = frozenset(
    tr_fold(w) for w in ("ve", "ile", "için", "lütfen", "bu", "ders", "dersi", "tüm", "olarak", "the", "and", "for")
)
_MISSPELT_TITLES = frozenset({"öğt", "ögr", "psk"})


def non_person_reason(value: Any) -> str | None:
    """Why an instructor cell names no person (``"Yüz yüze"`` -> ``"mode"``, ``"Yabancı Diller Bölümü"`` ->
    ``"department"``, a pasted section note -> ``"note"``, ``"Öğt. Gör. Dr"`` -> ``"title_only"``), or
    ``None`` for a person.  Such values are never an instructor key: two classes "taught by" UZEM do not
    clash (comparison §7 false alarm)."""
    text = clean_text(value)
    if not text:
        return None
    folded = tr_fold(text)
    for reason, phrases in _NON_PERSON:
        if phrases.search(folded):
            return reason
    titles, words = _title_and_rest(text)
    if (
        words
        and all(
            tr_fold(w).rstrip(".") in _MISSPELT_TITLES or tr_casefold(w).rstrip(".") in _TITLE_TOKENS for w in words
        )
        and (titles or len(words) > 1)
    ):
        return "title_only"
    if titles:
        return None  # "Prof. Dr. X (Dış Hoca)": a titled person, whatever follows
    tokens = [tr_fold(w).strip(".,;:()") for w in words]
    if len(tokens) > 6 or any(t in _SENTENCE_WORDS for t in tokens) or (text.endswith(".") and len(tokens) >= 4):
        return "note"
    return None


def _split_glued(part: str) -> list[str]:
    """``Dr. Öğr. Üyesi A B Öğr. Gör. Dr. C D`` (two people, no separator) -> two parts at the 2nd title run."""
    tokens = [t for t in re.split(r"(?<=\.)\s*|\s+", part) if t]
    starts = [0]
    seen_name = False
    for i, t in enumerate(tokens):
        is_title = tr_casefold(t).rstrip(".") in _TITLE_TOKENS
        if is_title and seen_name:
            starts.append(i)
            seen_name = False
        elif not is_title:
            seen_name = True
    if len(starts) == 1:
        return [part]
    bounds = [*starts, len(tokens)]
    return [" ".join(tokens[a:b]) for a, b in zip(bounds, bounds[1:], strict=False)]


def split_person_names(value: Any) -> list[str]:
    """Split an instructor cell into people (review M11): ``\\n``, ``/``, ``;``, ``&``, ``,`` and `` ve ``
    separate names **when the pieces are names** (``Arş. Gör. İlnaz Elsöken, Arş. Gör. Itır Köşk
    Pınartaş`` -> 2 people); a title-only piece (``Öğr,Gör. Atıf Güğüm``) is glued to the next one, two
    people written without a separator are split at the second title run, and free text (``Lütfen Program
    Koordinatörü ... için ...``) stays one entry."""
    if value is None:
        return []
    text = str(value).replace("\xa0", " ")
    raw = [clean_text(p) for p in _LIST_SEP.split(text)]
    parts: list[str] = []
    carry = ""
    for p in raw:
        if not p:
            continue
        if carry:
            p = f"{carry} {p}"
            carry = ""
        titles, words = _title_and_rest(p)
        if titles and not words:  # "Öğr" of "Öğr,Gör." -> glue to the following piece
            carry = p
            continue
        parts.append(p)
    if carry:
        parts.append(carry)
    people: list[str] = []
    for p in parts:
        glued = _split_glued(p)
        if len(glued) > 1 and all(looks_like_person(g) for g in glued):
            people.extend(glued)
            continue
        if not looks_like_person(p):  # "Prof Dr X Y. Lütfen ..." -> keep the leading name, drop the sentence
            head = re.split(r"\.\s+(?=[A-ZÇĞİÖŞÜ][a-zçğıöşü]{2,}\s)", p, maxsplit=1)[0]
            if head != p and looks_like_person(head):
                p = head
        people.append(p)
    persons = [x for x in people if looks_like_person(x)]
    if len(people) > 1 and len(persons) < 2:
        # not a list of people (a sentence with commas or "ve"): only the line structure is trusted
        people = [c for c in (clean_text(x) for x in re.split(r"\n|;|\s{2,}-\s{2,}", text)) if c]
    elif len(persons) >= 2:
        people = persons  # a list of people: fragments of a trailing sentence are not instructors
    return list(dict.fromkeys(people))


# ---------------------------------------------------------------------------
# Faculties / programs
# ---------------------------------------------------------------------------


@dataclass
class OrgParse:
    name: str
    canonical: str
    is_evening: bool = False


FACULTY_ALIASES: dict[str, str] = {
    "mdbf": "Mühendislik ve Doğa Bilimleri Fakültesi",
    "mdbf ; mf": "Mühendislik ve Doğa Bilimleri Fakültesi",
    "mf": "Mühendislik ve Doğa Bilimleri Fakültesi",
    "shmyo": "Sağlık Hizmetleri Meslek Yüksekokulu",
    "sbf": "Sağlık Bilimleri Fakültesi",
    "itbf": "İnsan ve Toplum Bilimleri Fakültesi",
    "yabancı diller": "Yabancı Diller Bölümü",
    "ortak dersler başkanlığı": "Ortak Dersler Bölüm Başkanlığı",
    "rektörlük servis": "Rektörlük Servis",
}


def _org_key(text: str) -> str:
    low = tr_casefold(text)
    low = re.sub(r"\s*;\s*", " ; ", low)
    return low.strip(" .;,-")


def canon_faculty(value: Any) -> OrgParse | None:
    text = clean_text(value)
    if not text:
        return None
    key = _org_key(text)
    alias = FACULTY_ALIASES.get(key)
    if alias:
        return OrgParse(alias, _org_key(alias))
    # "ECZACILIK FAKÜLTESİ" vs "Eczacılık Fakültesi": canonical key is casefolded, name is title-cased when ALLCAPS
    name = _tr_title(tr_lower(text)) if text.isupper() else text
    return OrgParse(name, key)


def canon_program(value: Any) -> OrgParse | None:
    text = clean_text(value)
    if not text:
        return None
    low = tr_casefold(text)
    is_evening = bool(re.search(r"\((iö|i\.ö\.?)\)|ikinci öğretim|\biö\b|\bi\.\s?ö\b", low))
    name = _tr_title(tr_lower(text)) if text.isupper() else text
    return OrgParse(name, _org_key(text), is_evening)


_EVENING_FOLDED_RX = re.compile(r"\(?(?<!\w)(?:i\s?\.?\s?o\.?|ikinci ogretim)(?!\w)\s*\)?")
#: what stands in a programme column without being a programme: the term of the sheet ("Bahar")
_TERM_WORDS = re.compile(r"(?:guz|bahar|yaz)(?: (?:donemi|yariyili|okulu))?")


def program_spelling(name: Any) -> str:
    """The key under which two spellings of one programme are the same (#296): "Tıbbi … Teknikleri (İ.Ö.)",
    "… Teknikleri İ.Ö." and "… teknikleri(İÖ)" -> one key; evening and daytime teaching stay two. Only for
    comparing: ``canonical_name`` keeps the spelling."""
    text, evening = _EVENING_FOLDED_RX.subn(" ", fold(name))
    words = re.sub(r"[^\w]+", " ", text).split()
    if len(words) > 1 and words[-1] == "programi":
        words.pop()
    return " ".join([*words, *(["io"] if evening else [])])


def is_term_word(value: Any) -> bool:
    return _TERM_WORDS.fullmatch(fold(value)) is not None


def program_key(name: Any) -> str:
    """Canonical programme key: equals ``Program.canonical_name`` for a programme of that name
    (``"Hemşirelik"``, ``"HEMŞİRELİK"`` and ``"hemşirelik"`` -> ``"hemşirelik"``)."""
    text = clean_text(name)
    return _org_key(text) if text else ""


_COHORT_RX = re.compile(r"^PROG:(?P<p>.*):Y(?P<y>\d+)$", re.S)


def cohort_key(program: Any, year: Any) -> str:
    """The one cohort key format (``PROG:<programme key>:Y<year>``) used by the bridge, studio rules,
    templates, AI proposals and preview counts (usability U1)."""
    return f"PROG:{program_key(program)}:Y{int(year)}"


def normalize_cohort_key(key: Any) -> str:
    m = _COHORT_RX.match(str(key or "").strip())
    if m is None:
        return str(key)
    return cohort_key(m.group("p"), m.group("y"))


def normalize_selector_params(params: dict[str, Any] | None) -> dict[str, Any]:
    """Constraint params with cohort keys (``cohort``/``cohorts``) and programme selectors
    (``program``/``programs``) in canonical form; everything else unchanged. Idempotent."""
    if not params:
        return dict(params or {})
    out = dict(params)
    for key in ("cohort", "cohorts"):
        v = out.get(key)
        if isinstance(v, str):
            out[key] = normalize_cohort_key(v)
        elif isinstance(v, list):
            out[key] = list(dict.fromkeys(normalize_cohort_key(x) for x in v))
    for key in ("program", "programs"):
        v = out.get(key)
        if isinstance(v, str) and v:
            out[key] = program_key(v)
        elif isinstance(v, list):
            out[key] = list(dict.fromkeys(program_key(x) for x in v if x))
    return out


def split_program_names(value: Any) -> list[str]:
    text = clean_text(value)
    if not text:
        return []
    if re.fullmatch(r"[A-ZÇĞİÖŞÜ]{2,5}(\s*[-+/]\s*[A-ZÇĞİÖŞÜ]{2,5})+", text):
        return [p for p in re.split(r"\s*[-+/]\s*", text) if p]
    return [text]


# ---------------------------------------------------------------------------
# Free-text preferences (docs/testing/2026-10-15-academician-needs.md §2.3)
# ---------------------------------------------------------------------------

#: negation in :func:`fold` form: "olmasın" (never "olmasını", which asks *for* it), "istemiyorum", "hariç",
#: "dışında", "olmamalı", "verilmesin"
_NEG_RX = re.compile(
    r"\b(?:olmasin|olmasinlar|olmamali|olmamasi|verilmesin|istemiyor(?:um|uz|lar)?|istenmiyor|haric|disinda|"
    r"gerek yok|gerekmiyor|gerek bulunmuyor|sart degil)\b"
)
#: "dersliğin büyük olmasına gerek yok" qualifies the room (need not be large); it is no "no room needed"
_QUALIFIER_NOT_NEEDED_RX = re.compile(r"\w+\s+olmasina\s+(?:gerek yok|gerek bulunmuyor|gerekmiyor)")
#: software a lab / lectern computer must have (persona A-04) -> canonical name
SOFTWARE_NAMES: dict[str, str] = {
    "jasp": "JASP",
    "jamovi": "JAMOVI",
    "spss": "SPSS",
    "matlab": "MATLAB",
    "rstudio": "RSTUDIO",
    "r studio": "RSTUDIO",
    "stata": "STATA",
    "minitab": "MINITAB",
    "eviews": "EVIEWS",
    "nvivo": "NVIVO",
    "maxqda": "MAXQDA",
    "autocad": "AUTOCAD",
    "solidworks": "SOLIDWORKS",
    "arcgis": "ARCGIS",
    "qgis": "QGIS",
    "labview": "LABVIEW",
    "anaconda": "ANACONDA",
    "python": "PYTHON",
}
_SOFTWARE_RX = re.compile(
    r"(?<![\w])(" + "|".join(sorted(map(re.escape, SOFTWARE_NAMES), key=len, reverse=True)) + r")(?![\w])"
)
#: wish wording: a clause with one of these words but nothing structured is an "unparsed preference"
_WISH_RX = re.compile(
    r"\b(?:rica|talep|olsun|olmasin|mumkunse|tercih|istiyor\w*|isteniyor|istenmektedir|lutfen|"
    r"olmamasi|konmamasi|gerekli|gerekiyor|gerekmektedir|olabilir)\b"
)
#: "mutlaka", "zorunlu", "gerekmektedir": a strong wish (higher weight) - still soft when it comes from free text
_STRONG_RX = re.compile(r"\b(?:mutlaka|zorunlu\w*|gerekmektedir|sart)\b")
#: one or more building letters before "blok": "a veya c blokta", "b ve d blok", "a/c blok", "c blok'ta"
_BUILDING_SET_RX = re.compile(
    r"(?<![\w])((?:[a-d]\s*(?:,|/|-|\+|&|\bveya\b|\bya da\b|\bve\b|\bile\b)\s*)*[a-d])\s*blo[kg]"
)
#: "Derslik gerekiyor." asks for nothing beyond the request itself (Bahar row 50)
_NO_OP_RX = re.compile(r"^(?:bir\s+)?(?:derslik|sinif)\s+(?:gerekiyor|gereklidir|gerekmektedir|gerekli)\W*$")
_ALTERNATIVE_RX = re.compile(r"\b(?:veya|ya da|yahut)\b", re.IGNORECASE)
#: clause breaks: ";", "!", "?", a sentence-ending "." (after a word of 5+ letters, so "Bilg. Lab.", "min. 40"
#: and "2. öğretim" stay whole), newlines, brackets, " | " (joined notes) and commas
_CLAUSE_RX = re.compile(r"(?<=[;!?])\s+|(?<=[^\W\d_]{5}\.)\s+|\n+|[()]|\s\|\s|,\s*")

#: room features people ask for in free text (fold form) -> (feature key, solver tags that satisfy it).
#: A feature becomes a rule only through the P10 catalogue (``services/rooms_features.py``) or a tag the rooms
#: already carry; anything else is reported as an unparsed preference.
FEATURE_LEXICON: tuple[tuple[str, tuple[str, ...], tuple[str, ...]], ...] = (
    (
        "step_free",
        ("giris kat", "zemin kat", "engelli", "asansor", "erisilebilir", "tekerlekli sandalye", "erisim"),
        ("STEP_FREE",),
    ),
    ("projector", ("projeksiyon", "barkovizyon", "projektor"), ("PROJECTOR",)),
    ("smart_board", ("akilli tahta",), ("SMART_BOARD",)),
    ("whiteboard", ("beyaz tahta",), ("WHITEBOARD",)),
    ("microphone", ("mikrofon", "ses sistemi"), ("MICROPHONE",)),
    ("fixed_desks", ("siralar olan", "sirali sinif", "sira olan", "sabit sira"), ("FIXED_DESKS",)),
    ("armchair", ("kolcakli sandalye", "kolcakli"), ("ARMCHAIR",)),
    ("amphi", ("amfi", "anfi"), ("AMPHI",)),
    # a computer *lab* only ("Bilgisayar Mühendisliği", "bilgisayar hazırlığı" are no PC wish)
    ("pc", ("bilgisayar lab", "bilgisayarli", "bilg. lab", "bilg lab", "pc lab"), ("PC",)),
)
_FEATURE_TAGS = {key: tags for key, _ph, tags in FEATURE_LEXICON}


def feature_tags(feature: str) -> tuple[str, ...]:
    """Solver tags that satisfy a :data:`FEATURE_LEXICON` feature key."""
    return _FEATURE_TAGS.get(feature, ())


@dataclass
class PreferenceItem:
    """One wish read from free text. ``kind``: ``building_preference`` (``buildings``), ``avoid_building``
    (``avoid_buildings``), ``room_preference`` (``room_codes``), ``room_alternatives`` (``room_groups`` +
    ``room_codes`` in preference order), ``avoid_room`` (``room_codes``), ``feature`` (``feature``) or
    ``unparsed``. Free text never yields a hard rule: ``hardness`` is always ``soft``; ``strong`` marks
    "mutlaka / zorunlu" wording (a higher weight)."""

    kind: str
    params: dict[str, Any] = field(default_factory=dict)
    text: str = ""
    negated: bool = False
    strong: bool = False
    hardness: str = "soft"


def _clauses(text: str) -> list[str]:
    return [c.strip() for c in _CLAUSE_RX.split(text) if c and c.strip()]


def _buildings_in(folded: str) -> list[str]:
    out: list[str] = []
    for m in _BUILDING_SET_RX.finditer(folded):
        out.extend(x.upper() for x in re.findall(r"(?<![\w])[a-d](?![\w])", m.group(1)))
    return list(dict.fromkeys(out))


def _features_in(folded: str) -> list[tuple[str, bool]]:
    """(feature key, negated by a "-sız/-siz/-suz/-süz" suffix) of each lexicon phrase in a folded clause;
    software is keyed ``software:<NAME>`` ("JASP", "JAMOVI" ...)."""
    out: dict[str, bool] = {}
    for key, phrases, _tags in FEATURE_LEXICON:
        for ph in phrases:
            m = re.search(rf"(?<![\w]){re.escape(ph)}(\w*)", folded)
            if m:
                out.setdefault(key, bool(re.fullmatch(r"\w*s[iu]z", m.group(1))))
                break
    for m in _SOFTWARE_RX.finditer(folded):
        out.setdefault(f"software:{SOFTWARE_NAMES[m.group(1)]}", False)
    return list(out.items())


def room_alternative_groups(value: Any) -> list[list[str]]:
    """Room sets a text offers as alternatives ("A 206 veya C 403-404 veya A 106-107" -> three groups; one
    set "A 101 / A 106" -> one group). Each group is satisfied only as a whole."""
    text = clean_text(value)
    if not text:
        return []
    groups = [parse_room_codes(part) for part in _ALTERNATIVE_RX.split(text)]
    out: list[list[str]] = []
    for g in groups:
        if g and g not in out:
            out.append(g)
    return out


def parse_preference_text(value: Any) -> list[PreferenceItem]:
    """Free text (planning-list notes, request / venue cells, e-mails) -> soft wishes.

    Negation is read per clause ("Mümkünse B Blok olmasın" = avoid B; "olmasını rica etti" is a wish *for*
    it), alternatives stay alternatives ("A veya C blokta" = {A, C}; "A 206 veya C 403-404" = two room
    groups), and furniture / accessibility words map to :data:`FEATURE_LEXICON`. A clause with wish wording
    and nothing structured is kept as ``unparsed`` so it is reviewed, never dropped."""
    text = clean_text(value)
    return copy.deepcopy(_preference_items(text)) if text else []


#: texts whose reading is remembered: one term has under 2000 different notes and request cells
_READ_TEXTS = 4096


@lru_cache(maxsize=_READ_TEXTS)
def _preference_items(text: str) -> list[PreferenceItem]:
    """:func:`parse_preference_text` of one cleaned text. The reports read every note of a term again on each request
    (three times per ``/runs/{id}/data-issues``) and the reading depends on the text alone; callers get a copy."""
    strong = bool(_STRONG_RX.search(fold(text)))
    want_b: list[str] = []
    avoid_b: list[str] = []
    avoid_rooms: list[str] = []
    feats: dict[str, tuple[bool, str]] = {}
    positive_parts: list[str] = []
    unparsed: list[str] = []
    for clause in _clauses(text):
        f = fold(clause)
        neg = bool(_NEG_RX.search(f))
        blds = _buildings_in(f)
        rooms = parse_room_codes(clause)
        fts = _features_in(f)
        if neg:
            avoid_b.extend(blds)
            avoid_rooms.extend(r for r in rooms if r not in avoid_rooms)
        else:
            want_b.extend(blds)
            if rooms:
                positive_parts.append(clause)
        for key, suffix_neg in fts:
            feats.setdefault(key, (neg or suffix_neg, clause))
        if not (blds or rooms or fts) and _WISH_RX.search(f) and not _NO_OP_RX.match(f):
            unparsed.append(clause)
    items: list[PreferenceItem] = []
    want_b = [b for b in dict.fromkeys(want_b) if b not in avoid_b]
    avoid_b = list(dict.fromkeys(avoid_b))
    if avoid_b:
        items.append(PreferenceItem("avoid_building", {"avoid_buildings": sorted(avoid_b)}, text, True, strong))
    if want_b:
        items.append(PreferenceItem("building_preference", {"buildings": sorted(want_b)}, text, False, strong))
    groups = room_alternative_groups(" ".join(positive_parts)) if positive_parts else []
    groups = [[r for r in g if r not in avoid_rooms] for g in groups]
    groups = [g for g in groups if g]
    if len(groups) > 1:
        flat = list(dict.fromkeys(r for g in groups for r in g))
        items.append(
            PreferenceItem("room_alternatives", {"room_groups": groups, "room_codes": flat}, text, False, strong)
        )
    elif groups:
        items.append(PreferenceItem("room_preference", {"room_codes": groups[0]}, text, False, strong))
    if avoid_rooms:
        items.append(PreferenceItem("avoid_room", {"room_codes": avoid_rooms}, text, True, strong))
    for key, (neg, clause) in feats.items():
        if key.startswith("software:"):
            params = {"feature": "software", "software": key.split(":", 1)[1]}
        else:
            params = {"feature": key}
        items.append(PreferenceItem("feature", params, clause, neg, strong))
    if not items and unparsed:
        items.append(PreferenceItem("unparsed", {}, text, False, strong))
    elif unparsed:
        items.extend(PreferenceItem("unparsed", {}, u, False, strong) for u in unparsed)
    return items


# ---------------------------------------------------------------------------
# Venue request (free text -> structured preference)
# ---------------------------------------------------------------------------


@dataclass
class VenueRequest:
    room_codes: list[str] = field(default_factory=list)
    building: str | None = None
    min_capacity: int | None = None
    room_count: int | None = None
    tags: list[str] = field(default_factory=list)
    invigilators: int | None = None
    same_room_as: list[str] = field(default_factory=list)
    notes: str | None = None
    confidence: str = "none"  # none | low | medium | high
    needs_room: bool | None = None
    raw: str | None = None
    #: "A veya C blokta" -> ["A", "C"] (``building`` then stays None: no single building wish)
    buildings: list[str] = field(default_factory=list)
    #: "Mümkünse B Blok olmasın" -> ["B"] (a soft *avoid*, never a preference for B)
    avoid_buildings: list[str] = field(default_factory=list)
    #: "A 204 olmasın" -> ["A204"] (removed from ``room_codes``)
    avoid_room_codes: list[str] = field(default_factory=list)
    #: alternatives, each satisfied as a whole: "A 206 veya C 403-404" -> [["A206"], ["C403", "C404"]]
    room_groups: list[list[str]] = field(default_factory=list)

    def alternatives_note(self) -> str | None:
        """Data note of a request that offers alternative room sets (shown with the request, persona A-08)."""
        if len(self.room_groups) < 2:
            return None
        sets = " veya ".join(" + ".join(f"{c[0]} {c[1:]}" for c in g) for g in self.room_groups)
        return f"Alternatif derslikler / room alternatives: {sets}"

    def satisfied_by(self, room_codes: Iterable[str]) -> bool:
        """True when ``room_codes`` (the definitive or placed rooms) is exactly one of the alternative groups."""
        got = set(room_codes)
        return bool(got) and any(got == set(g) for g in self.room_groups)


_VENUE_NO_ROOM = (
    "yok",
    "talebi yok",
    "online",
    "uzem",
    "hastane",
    "asenkron",
    "çevrimiçi",
    "zoom",
    "gerek yok",
    "istenmiyor",
    "ihtiyaç bulunmuyor",
    "kampüs dışı",
    "senkron",
    "kurumda",
)
_CAP_RX = re.compile(r"(\d+)(?:\s*-\s*(\d+))?\s*kişilik")
_COUNT_RX = re.compile(r"(?<!\d)(\d+)\s*(?:adet\b|(?:büyük\s*|küçük\s*)?(?:derslik|sınıf|amfi|anfi|lab|salon))")
_INVIG_RX = re.compile(r"(\d+)\s*gözetmen")
_SAME_ROOM_RX = re.compile(r"(.+?)\s*(?:dersi\s*)?ile\s*aynı\s*derslik")


#: "derslik talebi bulunmamaktadır", "Sınıf gerekli değil", "dersliğe ihtiyaç yoktur" (fold form). The words between
#: the room and the "no" are a fixed list: "derslik için ekipman ihtiyacım yok" refuses the equipment, not the room
_ROOM_REFUSED_RX = re.compile(
    r"\b(?:derslik|derslig|sinif|amfi|anfi)\w*"
    r"(?:\s+(?:icin|ayrica|planl\w+|planma\w*|ayarla\w+|verilme\w*|tahsis\w*|atan\w+|rezerv\w+))*\s+(?:"
    r"(?:taleb|talep|ihtiyac|gerek|luzum)\w*\s+(?:yok(?:tur)?\b|bulunm(?:uyor|ama|az)\w*|duyulm(?:uyor|ama|az)\w*|"
    r"olmayacak\w*|olmadi\w*)"
    r"|gerekm(?:iyor|eme|ez|eyecek)\w*|(?:gerekli|gerekiyor|zorunlu|sart)\s+degil\w*"
    r"|(?:talep\s+)?(?:isten|edil)m(?:iyor|eme|eyecek)\w*|(?:talep\s+)?(?:ist|et)emiyor\w*|talep\s+etm(?:iyor|eme)\w*"
    r"|kullanilm(?:iyor|ama|ayacak)\w*)"
)
#: one kind of room, or one more room, is refused, not the room itself
_ROOM_QUALIFIED_RX = re.compile(
    r"(?:\b(?:ek|ikinci|baska|farkli|buyuk|kucuk|genis|tipi|ozel|\w+(?:li|lu|siz|suz|lik|luk))|\d\.)\s+(?:bir\s+)?$"
)
_ROOM_ASKED_RX = re.compile(
    r"\b(?:derslik|derslig|sinif|amfi|anfi)\w*\s+(?:\w+\s+){0,3}?"
    r"(?:gerekli|gerekiyor|gerekmekte\w*|gerekecek|yeterli|var|vardir|olacak|olsun|rica|isteniyor|istenmekte\w*|"
    r"(?:edil|bulun)(?:mekte|makta|iyor|uyor)\w*)\b(?!\s+degil)"
)


def says_no_room(value: Any) -> bool:
    """The text refuses a classroom as a whole. False when a kind of room, another room, a building or a week is
    refused, or when the text asks for a room elsewhere: a room too many is cheaper than a class without one."""
    found = False
    for clause in _clauses(clean_text(value) or ""):
        f = fold(clause)
        m = _ROOM_REFUSED_RX.search(f)
        if m is None:
            if _ROOM_ASKED_RX.search(f):
                return False
            continue
        before = f[: m.start()]
        if "hafta" in before or _ROOM_QUALIFIED_RX.search(before) or _buildings_in(f):
            return False
        found = True
    return found


def parse_venue_request(value: Any) -> VenueRequest:
    text = clean_text(value)
    if not text or text.lower() in {"x", "i"}:
        return VenueRequest(raw=text)
    return copy.deepcopy(_venue_request(text))


@lru_cache(maxsize=_READ_TEXTS)
def _venue_request(text: str) -> VenueRequest:
    """:func:`parse_venue_request` of one cleaned text, remembered like :func:`_preference_items`."""
    low = tr_casefold(text)
    v = VenueRequest(raw=text)
    same = _SAME_ROOM_RX.search(low)
    if same:
        v.same_room_as = extract_course_codes(same.group(1))
    v.room_codes = parse_room_codes(text)
    v.room_codes = [c for c in v.room_codes if c not in {x[:4] for x in v.same_room_as}]
    items = parse_preference_text(text)
    for it in items:
        if it.kind == "avoid_building":
            v.avoid_buildings = list(it.params["avoid_buildings"])
        elif it.kind == "building_preference":
            v.buildings = list(it.params["buildings"])
        elif it.kind == "avoid_room":
            v.avoid_room_codes = list(it.params["room_codes"])
    if v.avoid_room_codes:
        v.room_codes = [c for c in v.room_codes if c not in v.avoid_room_codes]
    v.room_groups = [
        [c for c in g if c in v.room_codes] for g in room_alternative_groups(text) if any(c in v.room_codes for c in g)
    ]
    if len(v.buildings) == 1:
        v.building, v.buildings = v.buildings[0], []
    elif not v.buildings and not v.avoid_buildings and v.room_codes:
        # rooms of one building say "that building"; alternatives over several buildings say no single one
        blds = {c[0] for c in v.room_codes}
        v.building = v.room_codes[0][0] if len(blds) == 1 or len(v.room_groups) <= 1 else None
    cm = _CAP_RX.search(low)
    if cm:
        v.min_capacity = int(cm.group(1))
    cnt = _COUNT_RX.search(low)
    if cnt:
        v.room_count = int(cnt.group(1))
    im = _INVIG_RX.search(low)
    if im:
        v.invigilators = int(im.group(1))
    # tags only from clauses that do not negate them: "dersliğin büyük olmasına gerek yok" is no AMPHI (A-09)
    tag_low = " ".join(tr_casefold(c) for c in _clauses(text) if not _NEG_RX.search(fold(c)))
    tags: list[str] = []
    if "bilg" in tag_low or "pc" in tag_low.split() or "bilgisayar" in tag_low:
        tags.append("PC")
    if ("lab" in tag_low or "multidisiplin" in tag_low) and "PC" not in tags:
        tags.append("LAB")
    if "amfi" in tag_low or "anfi" in tag_low or "büyük" in tag_low:
        tags.append("AMPHI")
    if "toplantı" in tag_low:
        tags.append("MEETING")
    if "tip" in tag_low.split():
        tags.append("TIP")
    v.tags = tags
    has_room_word = any(
        w in low for w in ("derslik", "dersliğ", "sınıf", "amfi", "anfi", "dersik", "derslk", "derlisk")
    )
    folded = tr_fold(text)  # "ONLINE" is "onlıne" in Turkish lower case
    # "büyük olmasına gerek yok" says something about the room, not that no room is needed (A-09)
    folded = _QUALIFIER_NOT_NEEDED_RX.sub(" ", fold(text))
    no_room = any(fold(w) in folded for w in _VENUE_NO_ROOM)
    explicit_no = any(
        fold(w) in folded
        for w in ("talebi yok", "gerek yok", "istenmiyor", "ihtiyaç bulunmuyor", "kullanılmayacak", "talebimiz yok")
    )
    explicit_no = explicit_no or folded.strip(" .!") == "hayir" or says_no_room(text)
    if explicit_no and not v.room_codes:
        v.confidence = "medium"
        v.needs_room = False
    elif v.room_codes:
        v.confidence = "high"
        v.needs_room = True
    elif "PC" in tags and ("lab" in low or "bilgisayar" in low):
        v.confidence = "medium"
        v.needs_room = True
    elif re.match(r"(?:evet|var)\b", folded):  # "EVET(%30 ONLİNE)"
        v.confidence = "low"
        v.needs_room = True
    elif no_room and not has_room_word:
        v.confidence = "medium"
        v.needs_room = False
    elif "LAB" in tags and not has_room_word:
        v.confidence = "medium"
        v.needs_room = False  # specialised lab, not a plannable classroom
    elif v.building or v.buildings or v.avoid_buildings or v.min_capacity or v.room_count or tags:
        v.confidence = "medium"
        v.needs_room = True
    elif has_room_word or low in {"evet", "var", "yüz yüze", "talep edilmektedir.", "1", "2"}:
        v.confidence = "low"
        v.needs_room = True
    else:
        v.confidence = "low"
        v.needs_room = None
    if v.confidence != "high" or len(text) > 12 or v.same_room_as:
        v.notes = text
    return v


# ---------------------------------------------------------------------------
# Dates / grid helpers
# ---------------------------------------------------------------------------

_DATE_RX = re.compile(r"(\d{1,2})[./-](\d{1,2})[./-](\d{4})")
MONTHS_TR = {
    "ocak": 1,
    "şubat": 2,
    "mart": 3,
    "nisan": 4,
    "mayıs": 5,
    "haziran": 6,
    "temmuz": 7,
    "ağustos": 8,
    "eylül": 9,
    "ekim": 10,
    "kasım": 11,
    "aralık": 12,
}


def parse_date_range(value: Any) -> tuple[date | None, date | None]:
    if isinstance(value, datetime):
        return value.date(), None
    if isinstance(value, date):
        return value, None
    text = clean_text(value)
    if not text:
        return None, None
    found = [date(int(m.group(3)), int(m.group(2)), int(m.group(1))) for m in _DATE_RX.finditer(text)]
    if not found:
        return None, None
    return found[0], (found[1] if len(found) > 1 else None)


def parse_day_header(value: Any, year: int) -> tuple[int | None, date | None]:
    text = clean_text(value)
    if not text:
        return None, None
    low = tr_casefold(text)
    m = _DAY_RX.search(low)
    day = DAY_NAMES[m.group(1)] if m else None
    dm = re.search(r"(\d{1,2})\s+([a-zçğıöşü]+)", low)
    d: date | None = None
    if dm and dm.group(2) in MONTHS_TR:
        try:
            d = date(year, MONTHS_TR[dm.group(2)], int(dm.group(1)))
        except ValueError:
            d = None
    return day, d


@dataclass
class GridCell:
    kind: str  # COURSE | BLOCK
    codes: list[str]
    label: str
    section_label: str | None = None
    raw: str = ""


_BLOCK_LABELS = {"hazırlık": "HAZIRLIK", "hazirlik": "HAZIRLIK", "uzem": "UZEM", "etkinlik": "ETKİNLİK"}
_SECTION_RX = re.compile(r"(?<![A-Z0-9])([A-Z]\d\+?(?:\s*INT\s*[A-Z]?)?|Alttan)(?![A-Za-z0-9])")


def parse_grid_cell(value: Any) -> GridCell | None:
    text = clean_text(value)
    if not text:
        return None
    codes = extract_course_codes(text)
    low = tr_casefold(text)
    if codes and not any(low.startswith(k) for k in _BLOCK_LABELS):
        rest = tr_upper(text)
        for c in codes:
            rest = rest.replace(display_course_code(c), " ").replace(c, " ")
        sm = _SECTION_RX.search(rest)
        return GridCell("COURSE", codes, text, sm.group(1) if sm else None, text)
    label = _BLOCK_LABELS.get(low, text)
    return GridCell("BLOCK", [], label, None, text)


_FILL_TAGS = {
    "FFFF00": "YELLOW",
    "FFC000": "ORANGE",
    "7030A0": "PURPLE",
    "00B0F0": "BLUE",
    "0070C0": "BLUE",
    "92D050": "GREEN",
    "00B050": "GREEN",
    "FF0000": "RED",
}


def fill_to_tag(fill: str | None) -> str | None:
    if not fill:
        return None
    if fill.startswith("theme:"):
        idx = fill.split(":", 1)[1]
        return None if idx in {"0", "1"} else f"THEME{idx}"
    if fill.startswith("indexed:"):
        return f"INDEXED{fill.split(':', 1)[1]}"
    rgb = fill[-6:].upper()
    if rgb in {"FFFFFF", "000000"}:
        return None
    return _FILL_TAGS.get(rgb, f"#{rgb}")
