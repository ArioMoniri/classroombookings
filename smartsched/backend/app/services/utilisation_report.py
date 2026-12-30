"""Term utilisation report (docs/ROADMAP.md W3E-13): booked, used and empty room hours, seat fill and the busiest hour
per building and room.

Reads the same live board as the heatmap (``app.services.utilisation.build_scope``: the published course and exam runs,
the term's blocks and bookings, holidays left out), over every week of the term.  One hour is one period of one room.

* ``open``: periods on teaching days, without holidays and without pre-occupied (blocked) periods;
* ``classes``: periods with a class or exam of the timetable; ``booked``: periods with a confirmed booking;
* ``used``: classes and bookings together (a period with both counts once); ``empty = open - used``;
* ``empty_day``: the empty periods that end by 18:00;
* ``seat_fill``: students / seats over the hours in which a class or exam with a known number of students uses the
  room (an exam counts the exam seats).  Joint lectures and exams that share a room add up, a class in several rooms
  is divided by their seats.  ``None`` when no size is known;
* ``peak``: the weekday and period with the largest share of the open room hours in use (the earliest of equals).

Attendance is not recorded anywhere, so "used" means planned use; the definitions sent with the report say so.
"""

from __future__ import annotations

import csv
import io
from collections import defaultdict
from collections.abc import Iterable, Mapping
from datetime import datetime, time
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.export_safety import safe_writer
from app.importers.normalize import PERIODS
from app.models import Room
from app.services.calendar_views import DAY_EN, DAY_TR
from app.services.utilisation import (
    PERIODS_PER_DAY,
    Scope,
    _days_shown,
    _pct,
    _rooms_in_scope,
    _sources,
    _t,
    _weeks_rows,
    build_scope,
    building_of,
    placed_weeks,
    sized_rows,
)

DAY_END = time(18, 0)
COUNTS = ("open", "classes", "booked", "used", "empty", "empty_day")

DEFINITIONS = {
    "hour": _t("Bir saat, bir dersliğin bir ders saatidir.", "One hour is one period of one room."),
    "booked": _t(
        "Rezervasyon: onaylı rezervasyonların saatleri. Kullanılan: ders, sınav ve rezervasyon saatlerinin toplamı.",
        "Booked: hours of confirmed bookings. Used: hours of classes, exams and bookings together.",
    ),
    "empty": _t(
        "Boş: ders günlerinde kullanılmayan saatler; tatiller ve önceden kapatılan saatler sayılmaz.",
        "Empty: unused hours on teaching days; holidays and blocked hours are not counted.",
    ),
    "seat_fill": _t(
        "Koltuk doluluğu: öğrenci sayısı bilinen ders ve sınavların saatlerinde öğrenci / koltuk (sınavda sınav "
        "kapasitesi).",
        "Seat fill: students / seats in the hours of classes and exams with a known number of students (exams use the "
        "exam capacity).",
    ),
    "peak": _t(
        "En yoğun saat: açık derslik saatlerinin en büyük bölümünün kullanıldığı gün ve ders saati.",
        "Busiest hour: the weekday and period in which the largest share of the open room hours is used.",
    ),
    "attendance": _t(
        "Yoklama tutulmadığı için rakamlar planlanan kullanımı gösterir.",
        "Attendance is not recorded, so the figures show planned use.",
    ),
}


def _open_days(sc: Scope) -> list[tuple[int, int]]:
    """(week, weekday) pairs the report counts: teaching days; an exam period only its exam dates."""
    used = {(k[1], k[2]) for k in sc.occ.cells}
    pairs = [(w, d) for w in sc.weeks for d in _days_shown(sc) if (w, d) not in sc.occ.closed]
    # a weekend day counts only in the weeks it is used
    return [(w, d) for w, d in pairs if (w, d) in used or (d <= 5 and not sc.exam)]


def _room_counts(sc: Scope, rooms: Iterable[Room]) -> dict[int, dict[str, int]]:
    days = _open_days(sc)
    counted = set(days)
    daytime = {p.index for p in PERIODS if p.end <= DAY_END}
    out: dict[int, dict[str, int]] = {}
    for r in rooms:
        out[r.id] = dict.fromkeys(COUNTS, 0)
        out[r.id].update(open=len(days) * PERIODS_PER_DAY, empty_day=len(days) * len(daytime))
    for (rid, w, d, p), src in sc.occ.cells.items():
        if rid not in out or (w, d) not in counted:
            continue
        c = out[rid]
        c["classes"] += "run" in src
        c["booked"] += "booking" in src
        if "run" in src or "booking" in src:
            c["used"] += 1
        elif "block" in src:
            c["open"] -= 1
        else:
            continue
        c["empty_day"] -= p in daytime
    for c in out.values():
        c["empty"] = c["open"] - c["used"]
    return out


class _Detail:
    """Seat fill and busiest hour of any set of rooms, from per-room figures."""

    def __init__(self) -> None:
        self.students: dict[int, float] = defaultdict(float)  # room -> student hours
        self.seats: dict[int, int] = defaultdict(int)  # room -> seat hours of the same periods
        self.used: dict[int, dict[tuple[int, int], int]] = defaultdict(lambda: defaultdict(int))  # (weekday, period)
        self.shut: dict[int, dict[tuple[int, int], int]] = defaultdict(lambda: defaultdict(int))  # blocked periods
        self.days: dict[int, int] = defaultdict(int)  # weekday -> how often the report counts it

    def of(self, rooms: Iterable[int]) -> dict[str, Any]:
        ids = list(rooms)
        seats = sum(self.seats[i] for i in ids)
        best: tuple[float, int, int] | None = None
        for d, n in sorted(self.days.items()):
            for p in range(1, PERIODS_PER_DAY + 1):
                used = sum(self.used[i][(d, p)] for i in ids)
                free = n * len(ids) - sum(self.shut[i][(d, p)] for i in ids)
                if used and (best is None or used / free > best[0]):
                    best = (used / free, d, p)
        peak = None
        if best is not None:
            share, d, p = best
            span = f"{PERIODS[p - 1].start:%H:%M}–{PERIODS[p - 1].end:%H:%M}"
            peak = {
                "day": d,
                "period": p,
                "start": f"{PERIODS[p - 1].start:%H:%M}",
                "end": f"{PERIODS[p - 1].end:%H:%M}",
                "pct": round(100 * share, 1),
                "label": _t(f"{DAY_TR[d]} {span}", f"{DAY_EN[d]} {span}"),
            }
        return {
            "seat_fill": round(100 * sum(self.students[i] for i in ids) / seats, 1) if seats else None,
            "peak": peak,
        }


async def _details(session: AsyncSession, sc: Scope, rooms: Iterable[Room]) -> _Detail:
    by_id = {r.id: r for r in rooms}
    out = _Detail()
    counted = set(_open_days(sc))
    for _w, d in counted:
        out.days[d] += 1
    for (rid, w, d, p), src in sc.occ.cells.items():
        if rid in by_id and (w, d) in counted:
            if "run" in src or "booking" in src:
                out.used[rid][(d, p)] += 1
            elif "block" in src:
                out.shut[rid][(d, p)] += 1
    taken: dict[tuple[int, int, int, int], float] = defaultdict(float)
    seats: dict[tuple[int, int, int, int], int] = {}
    weeks_rows = await _weeks_rows(session, sc.term)
    for run, a, size in await sized_rows(session, sc.runs):
        exam = run.kind == "EXAM"
        cap = {int(r): _seats(by_id.get(int(r)) or sc.rooms.get(int(r)), exam) for r in a.room_ids}
        total = sum(cap.values())
        ws = placed_weeks(a, sc.term, weeks_rows) or set(sc.weeks)
        for w in [w for w in sc.weeks if w in ws]:
            for rid, c in cap.items():
                for p in range(max(1, a.start_period), min(PERIODS_PER_DAY, a.end_period) + 1):
                    cell = (rid, w, a.day, p)
                    if c > 0 and rid in by_id and (w, a.day) in counted and "run" in sc.occ.cells.get(cell, ()):
                        taken[cell] += size * c / total
                        seats[cell] = max(c, seats.get(cell, 0))
    for cell, n in taken.items():
        out.students[cell[0]] += n
        out.seats[cell[0]] += seats[cell]
    return out


def _seats(room: Room | None, exam: bool) -> int:
    if room is None:
        return 0
    return int((room.exam_capacity if exam else 0) or room.capacity or 0)


def _sum(items: Iterable[Mapping[str, int]]) -> dict[str, Any]:
    rows = list(items)
    total = {k: sum(int(x[k]) for x in rows) for k in COUNTS}
    return {**total, "pct": _pct(total["used"], total["open"])}


async def term_report(session: AsyncSession, term_id: int, *, now: datetime | None = None) -> dict[str, Any]:
    sc = await build_scope(session, term_id=term_id, scope="term", now=now)
    rooms = _rooms_in_scope(sc)
    counts = _room_counts(sc, rooms)
    more = await _details(session, sc, rooms)
    by_building: dict[str, list[Room]] = defaultdict(list)
    for r in rooms:
        by_building[building_of(r)].append(r)
    return {
        "term_id": sc.term.id,
        "term_code": sc.term.code,
        "term_name": sc.term.name,
        "weeks": sc.weeks,
        "days": len(_open_days(sc)),
        "runs": _sources(sc),
        "total": {"rooms": len(rooms), **_sum(counts.values()), **more.of(counts)},
        "buildings": [
            {
                "building": b,
                "label": _t(f"{b} blok", f"Building {b}"),
                **_sum(counts[r.id] for r in members),
                **more.of(r.id for r in members),
                "rooms": [
                    {
                        "room_id": r.id,
                        "code": r.code,
                        "name": r.display_name,
                        "seats": r.capacity,
                        **_sum([counts[r.id]]),
                        **more.of([r.id]),
                    }
                    for r in members
                ],
            }
            for b, members in sorted(by_building.items())
        ],
        "notes": sc.occ.notes,
        "definitions": DEFINITIONS,
        "empty": not sc.occ.cells,
    }


def report_csv(data: Mapping[str, Any]) -> str:
    """One line per room, then one per building and one for the term (``level`` tells them apart)."""
    buf = io.StringIO()
    w = safe_writer(csv.writer(buf))  # formula injection (W3-SEC)
    head = ["term", "level", "building", "room", "seats", *(f"{k}_hours" for k in COUNTS), "used_pct"]
    w.writerow([*head, "seat_fill_pct", "peak_weekday", "peak_start", "peak_end", "peak_used_pct"])

    def line(level: str, building: str, room: str, seats: Any, row: Mapping[str, Any]) -> None:
        fill, peak = row["seat_fill"], row["peak"]
        busiest = [peak[k] for k in ("day", "start", "end", "pct")] if peak else [""] * 4
        hours = [row[k] for k in COUNTS]
        w.writerow(
            [
                *(data["term_code"], level, building, room, seats, *hours, row["pct"]),
                *("" if fill is None else fill, *busiest),
            ]
        )

    for b in data["buildings"]:
        for r in b["rooms"]:
            line("room", b["building"], r["name"], r["seats"] or "", r)
    for b in data["buildings"]:
        line("building", b["building"], "", "", b)
    line("term", "", "", "", data["total"])
    return buf.getvalue()


__all__ = ["COUNTS", "DEFINITIONS", "report_csv", "term_report"]
