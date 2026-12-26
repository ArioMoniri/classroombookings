"""Term utilisation report (docs/ROADMAP.md W3E-13): booked and used hours and empty-room hours per building and room.

Reads the same live board as the heatmap (``app.services.utilisation.build_scope``: the published course and exam runs,
the term's blocks and bookings, holidays left out), over every week of the term.  One hour is one period of one room.

* ``open``: periods on teaching days, without holidays and without pre-occupied (blocked) periods;
* ``classes``: periods with a class or exam of the timetable; ``booked``: periods with a confirmed booking;
* ``used``: classes and bookings together (a period with both counts once); ``empty = open - used``;
* ``empty_day``: the empty periods that end by 18:00.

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
from app.services.utilisation import (
    PERIODS_PER_DAY,
    Scope,
    _days_shown,
    _pct,
    _rooms_in_scope,
    _sources,
    _t,
    build_scope,
    building_of,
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


def _sum(items: Iterable[Mapping[str, int]]) -> dict[str, Any]:
    rows = list(items)
    total = {k: sum(int(x[k]) for x in rows) for k in COUNTS}
    return {**total, "pct": _pct(total["used"], total["open"])}


async def term_report(session: AsyncSession, term_id: int, *, now: datetime | None = None) -> dict[str, Any]:
    sc = await build_scope(session, term_id=term_id, scope="term", now=now)
    rooms = _rooms_in_scope(sc)
    counts = _room_counts(sc, rooms)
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
        "total": {"rooms": len(rooms), **_sum(counts.values())},
        "buildings": [
            {
                "building": b,
                "label": _t(f"{b} blok", f"Building {b}"),
                **_sum(counts[r.id] for r in members),
                "rooms": [
                    {
                        "room_id": r.id,
                        "code": r.code,
                        "name": r.display_name,
                        "seats": r.capacity,
                        **_sum([counts[r.id]]),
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
    w.writerow(["term", "level", "building", "room", "seats", *(f"{k}_hours" for k in COUNTS), "used_pct"])

    def line(level: str, building: str, room: str, seats: Any, row: Mapping[str, Any]) -> None:
        w.writerow([data["term_code"], level, building, room, seats, *(row[k] for k in COUNTS), row["pct"]])

    for b in data["buildings"]:
        for r in b["rooms"]:
            line("room", b["building"], r["name"], r["seats"] or "", r)
    for b in data["buildings"]:
        line("building", b["building"], "", "", b)
    line("term", "", "", "", data["total"])
    return buf.getvalue()


__all__ = ["COUNTS", "DEFINITIONS", "report_csv", "term_report"]
