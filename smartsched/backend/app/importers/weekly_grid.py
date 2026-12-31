"""Importer for shape C: weekly room timetable grids (`… derslikler takvimi.xlsx`, one sheet per week).

Layout: row 1 = day labels merged over 29 columns each; header rows (2, 22, 44 …) = room headers;
18 time-slot rows follow each header row; multi-period lessons are vertically merged cells.
"""

from __future__ import annotations

import re
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import date, timedelta
from pathlib import Path
from typing import Any

from openpyxl.utils import get_column_letter
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.safe_files import open_workbook, run_isolated
from app.importers import normalize as n
from app.importers.catalog import Catalog
from app.importers.report import ImportReport
from app.importers.settings import importer_settings
from app.models import Assignment, Block, ScheduleRun, Week
from app.services.assignment_links import relink_assignments
from app.services.board_exams import relink_exams
from app.services.board_requests import is_partner
from app.services.planner_check import store_check
from app.services.term_weeks import add_missing_weeks
from app.services.week_snapshots import remember_imported_week


@dataclass
class DayBlock:
    day: int
    date: date | None
    col_start: int
    col_end: int
    label: str


@dataclass
class GridEntry:
    sheet_index: int
    week_index: int
    day: int
    date: date | None
    room_code: str
    start_period: int
    end_period: int
    cell: n.GridCell
    tag: str | None
    note: str | None
    coord: str
    column: int


@dataclass
class GridSheet:
    index: int
    name: str
    kind: str  # LECTURE | EXAM | MAKEUP | SUMMER
    week_index: int
    start_date: date | None
    days: list[DayBlock]
    rooms: dict[str, n.RoomHeader]
    entries: list[GridEntry]
    header_rows: list[int]
    warnings: list[str] = field(default_factory=list)
    #: capacity of the first (Monday) header copy of a room, per header row of this sheet
    header_caps: dict[str, list[int]] = field(default_factory=dict)
    #: day headers whose date contradicts the sheet name's date range: (header text, header date, used date)
    date_conflicts: list[tuple[str, date, date]] = field(default_factory=list)


@dataclass
class RoomFacts:
    """Consolidated room master from a workbook's headers (see :func:`consolidate_rooms`)."""

    code: str
    display_name: str
    capacity: int | None
    exam_capacity: int | None
    tags: list[str]


@dataclass
class ParsedGrid:
    sheets: list[GridSheet]
    rooms: dict[str, n.RoomHeader]
    warnings: list[str] = field(default_factory=list)

    @property
    def entries(self) -> list[GridEntry]:
        return [e for s in self.sheets for e in s.entries]


#: a sheet's header repeats a room with another capacity (``parse_weekly_grid``)
_CAP_DISAGREE = re.compile(r"room \S+ has capacity \d+ and \d+ in sheet ")


#: the sheets our own Excel export adds after the weeks (``services/exports.py``); skipped when the file is read back
LEGEND_SHEET = "Renkler - Legend"
UNPLACED_SHEET = "Yerleşmeyen - Unplaced"


def sheet_kind(name: str, default: str = "LECTURE") -> str:
    low = n.tr_casefold(name)
    if "final" in low:
        return "EXAM"
    if "büt" in low:
        return "MAKEUP"
    if "yaz" in low:
        return "SUMMER"
    return default


_WEEK_NAME_RX = re.compile(r"(\d{1,2})\s*([a-zçğıöşü]+)?\s*-\s*(\d{1,2})\s*([a-zçğıöşü]+)?")


def week_start_from_name(name: str, year: int) -> date | None:
    low = n.tr_casefold(name)
    m = _WEEK_NAME_RX.search(low)
    if not m:
        return None
    d1, m1, d2, m2 = int(m.group(1)), m.group(2), int(m.group(3)), m.group(4)
    month = n.MONTHS_TR.get(m1 or "") or n.MONTHS_TR.get(m2 or "")
    if month is None:
        return None
    if not (m1 and m1 in n.MONTHS_TR) and d1 > d2:  # "28-02 Ekim": start is in the previous month
        month = month - 1 if month > 1 else 12
    try:
        return date(year, month, d1)
    except ValueError:
        return None


def _fill_key(cell: Any) -> str | None:
    fill = cell.fill
    if fill is None or fill.fill_type != "solid" or fill.fgColor is None:
        return None
    color = fill.fgColor
    if color.type == "rgb" and isinstance(color.rgb, str):
        return color.rgb
    if color.type == "theme":
        return f"theme:{color.theme}"
    if color.type == "indexed":
        return f"indexed:{color.indexed}"
    return None


def _comment_text(cell: Any) -> str | None:
    if cell.comment is None:
        return None
    text = cell.comment.text or ""
    author = cell.comment.author or ""
    if author and text.startswith(author + ":"):
        text = text[len(author) + 1 :]
    return n.clean_text(text)


def parse_sheet(ws: Any, index: int, year: int, default_kind: str = "LECTURE") -> GridSheet:
    kind = sheet_kind(ws.title, default_kind)
    warnings: list[str] = []
    # 1. day blocks from row-1 merged ranges
    days: list[DayBlock] = []
    row1_ranges = sorted(
        (r for r in ws.merged_cells.ranges if r.min_row == 1 and r.max_row == 1), key=lambda r: r.min_col
    )
    if not row1_ranges:  # fallback: non-empty labels in row 1 extend until the next label
        labels = [(c.column, c.value) for c in ws[1] if n.clean_text(c.value)]
        for i, (col, val) in enumerate(labels):
            end = labels[i + 1][0] - 1 if i + 1 < len(labels) else ws.max_column
            day, d = n.parse_day_header(val, year)
            if day:
                days.append(DayBlock(day, d, col, end, str(val)))
    for r in row1_ranges:
        label = ws.cell(1, r.min_col).value
        day, d = n.parse_day_header(label, year)
        if day is None:
            warnings.append(f"row-1 merged range {r.coord} has no day label ({label!r})")
            continue
        days.append(DayBlock(day, d, r.min_col, r.max_col, str(label)))
    col_to_day: dict[int, DayBlock] = {}
    for db in days:
        for c in range(db.col_start, db.col_end + 1):
            col_to_day[c] = db
    # the sheet name's date range wins over day headers that contradict it: the Final sheet "15 - 21 Haziran"
    # carries the headers of the week before (9-14 June), and 484 blocks got the wrong date (comparison §6)
    name_start = week_start_from_name(ws.title, year)
    date_conflicts: list[tuple[str, date, date]] = []
    if name_start is not None:
        for db in days:
            expected = name_start + timedelta(days=db.day - name_start.isoweekday())
            if db.date is not None and db.date != expected:
                date_conflicts.append((db.label, db.date, expected))
                db.date = expected
    if date_conflicts:
        warnings.append(
            f"sheet {ws.title!r}: {len(date_conflicts)} day header(s) contradict the sheet name's dates ("
            + ", ".join(f"{label.strip()!r} = {hd:%d.%m}" for label, hd, _e in date_conflicts[:7])
            + f"); the sheet name dates are used ({name_start:%d.%m.%Y} onwards)"
        )
    start_date = next((db.date for db in days if db.day == 1 and db.date), None) or name_start
    if start_date is not None:
        for db in days:
            if db.date is None:
                db.date = start_date + timedelta(days=db.day - 1)

    # 2. merged ranges (top-left -> range)
    merged: dict[tuple[int, int], Any] = {}
    for r in ws.merged_cells.ranges:
        if r.min_row > 1:
            merged[(r.min_row, r.min_col)] = r

    # 3. walk rows: header rows then period rows
    max_col = min(ws.max_column, max((db.col_end for db in days), default=ws.max_column))
    rooms: dict[str, n.RoomHeader] = {}
    entries: list[GridEntry] = []
    header_rows: list[int] = []
    col_rooms: dict[int, n.RoomHeader] = {}
    row_period: dict[int, int] = {}
    block_rows: list[int] = []
    header_caps: dict[str, list[int]] = {}

    def flush_block() -> None:
        if not col_rooms or not block_rows:
            return
        first, last = block_rows[0], block_rows[-1]
        for row in block_rows:
            period = row_period[row]
            for col in col_rooms:
                cell = ws.cell(row, col)
                value = cell.value
                if value is None or n.clean_text(value) is None:
                    continue
                parsed = n.parse_grid_cell(value)
                if parsed is None:
                    continue
                rng = merged.get((row, col))
                end_row = min(rng.max_row, last) if rng else row
                end_period = row_period.get(end_row, period)
                cols = range(col, min(rng.max_col, max_col) + 1) if rng else [col]
                tag = n.fill_to_tag(_fill_key(cell))
                note = _comment_text(cell)
                for c in cols:
                    h = col_rooms.get(c)
                    db = col_to_day.get(c)
                    if h is None or db is None:
                        continue
                    entries.append(
                        GridEntry(
                            sheet_index=index,
                            week_index=index,
                            day=db.day,
                            date=db.date,
                            room_code=h.code,
                            start_period=period,
                            end_period=max(end_period, period),
                            cell=parsed,
                            tag=tag,
                            note=note,
                            coord=f"{get_column_letter(c)}{row}",
                            column=c,
                        )
                    )
        del first

    for row in range(2, ws.max_row + 1):
        a = ws.cell(row, 1).value
        slot = n.parse_time_slot(a) if a is not None else None
        if slot is None:
            # candidate header row?
            headers = {}
            for col in range(2, max_col + 1):
                h = n.parse_room_header(ws.cell(row, col).value)
                if h and col in col_to_day:
                    headers[col] = h
            if len(headers) >= 5:
                flush_block()
                header_rows.append(row)
                col_rooms = headers
                row_period = {}
                block_rows = []
                first_in_row: set[str] = set()
                for h in headers.values():
                    # the header row repeats per day block; the first (Monday) copy is the master: Bahar
                    # writes "A 103 (47)" on Mon/Tue and a stale "(33)" on the other days
                    if h.capacity and h.code not in first_in_row:
                        header_caps.setdefault(h.code, []).append(h.capacity)
                    first_in_row.add(h.code)
                    prev = rooms.get(h.code)
                    if prev is None or (prev.capacity is None and h.capacity):
                        rooms[h.code] = h
                    elif h.tags and set(h.tags) - set(prev.tags):
                        prev.tags = list(dict.fromkeys([*prev.tags, *h.tags]))
                    if prev and prev.capacity and h.capacity and prev.capacity != h.capacity:
                        warnings.append(
                            f"room {h.code} has capacity {prev.capacity} and {h.capacity} in sheet {ws.title!r}"
                        )
            continue
        if not col_rooms:
            continue
        pm = n.time_to_period(slot[0], "start")
        if pm.period is None:
            warnings.append(f"row {row}: time slot {a!r} not on the grid")
            continue
        if pm.warning:
            warnings.append(f"row {row}: {pm.warning}")
        row_period[row] = pm.period
        block_rows.append(row)
    flush_block()
    if len(days) != 7:
        warnings.append(f"sheet {ws.title!r}: expected 7 day blocks, found {len(days)}")
    return GridSheet(
        index=index,
        name=ws.title,
        kind=kind,
        week_index=index,
        start_date=start_date,
        days=days,
        rooms=rooms,
        entries=entries,
        header_rows=header_rows,
        warnings=warnings,
        header_caps=header_caps,
        date_conflicts=date_conflicts,
    )


#: a sheet this much before the one in front of it is of the next year (the sheets carry no year)
_NEW_YEAR = timedelta(days=180)


def parse_weekly_grid(
    path: str | Path, year: int, sheets: list[str] | None = None, default_kind: str = "LECTURE"
) -> ParsedGrid:
    # full load (merged cells + comments); refused when a sheet's real extent / merged area exceeds the caps
    wb = open_workbook(path, read_only=False, data_only=True)
    out: list[GridSheet] = []
    rooms: dict[str, n.RoomHeader] = {}
    warnings: list[str] = []
    last: date | None = None
    for idx, ws in enumerate(wb.worksheets, start=1):
        if (sheets and ws.title not in sheets) or ws.title in (LEGEND_SHEET, UNPLACED_SHEET):
            continue
        gs = parse_sheet(ws, idx, year, default_kind)
        if gs.start_date and last and last - gs.start_date > _NEW_YEAR:  # an autumn board goes on in January
            year += 1
            gs = parse_sheet(ws, idx, year, default_kind)
        last = gs.start_date or last
        out.append(gs)
        warnings.extend(f"[{ws.title}] {w}" for w in gs.warnings)
        for code, h in gs.rooms.items():
            if code not in rooms or (rooms[code].capacity is None and h.capacity):
                rooms[code] = h
    wb.close()
    return ParsedGrid(out, rooms, warnings)


def _mode(values: list[int], prefer_low: bool) -> int | None:
    """Most frequent value; ties -> the smaller (exam seating, conservative) or the larger one."""
    if not values:
        return None
    counts = Counter(values)
    best = max(counts.values())
    tied = [v for v, c in counts.items() if c == best]
    return min(tied) if prefer_low else max(tied)


def consolidate_rooms(parsed: ParsedGrid, exam_workbook: bool) -> tuple[dict[str, RoomFacts], list[str]]:
    """One capacity per room from all header occurrences of a workbook.

    * **Lecture-week sheets** are the only source of *lecture* capacity: the most frequent value of the
      first (Monday) header copy (Bahar writes ``A 103 (47)`` on Monday/Tuesday of each lecture week and
      ``(33)`` elsewhere and on the Final/BÜT/summer sheets; Sayfa2 confirms 47; the old importer let the
      last sheet win, so A 103 became a 33-seat lab).
    * **Exam-week sheets** (Final/BÜT/summer) give *exam* capacity only.  In a dedicated exam workbook
      (all sheets are exam weeks) every header is exam seating (ties -> the smaller value: ``A 203`` is
      written ``(148)`` and ``(74)``).  In a term workbook most exam-week headers are copies of the
      lecture header; only a value *smaller* than the room's lecture header is taken as its exam
      capacity (reported as a warning so the planner can confirm it).
    * Tags (``TIP``, ``PC``) are the union over all sheets.
    """
    lecture: dict[str, list[int]] = defaultdict(list)
    exam: dict[str, list[int]] = defaultdict(list)
    for sheet in parsed.sheets:
        target = exam if (exam_workbook or sheet.kind != "LECTURE") else lecture
        for code, caps in sheet.header_caps.items():
            target[code].extend(caps)
    tags: dict[str, list[str]] = defaultdict(list)
    names: dict[str, str] = {}
    for sheet in parsed.sheets:
        for code, h in sheet.rooms.items():
            names.setdefault(code, h.display_name)
            tags[code] = list(dict.fromkeys([*tags[code], *h.tags]))
    warnings: list[str] = []
    out: dict[str, RoomFacts] = {}
    for code in sorted(names):
        cap = None if exam_workbook else _mode(lecture.get(code, []), prefer_low=False)
        if cap is not None and len(set(lecture[code])) > 1:
            warnings.append(f"room {code}: lecture headers disagree {sorted(set(lecture[code]))}; using {cap}")
        exam_cap: int | None
        if exam_workbook:
            exam_cap = _mode(exam.get(code, []), prefer_low=True)
            if exam_cap is not None and len(set(exam[code])) > 1:
                warnings.append(f"room {code}: exam headers disagree {sorted(set(exam[code]))}; using {exam_cap}")
        else:
            # exam seating is never larger than the lecture seating (A 306 (48) on a BÜT sheet is a typo)
            differing = [c for c in exam.get(code, []) if cap is None or c < cap]
            exam_cap = _mode(differing, prefer_low=True)
            if exam_cap is not None:
                warnings.append(
                    f"room {code}: exam-week headers say ({exam_cap}) vs lecture ({cap}); taken as exam capacity"
                )
        out[code] = RoomFacts(code, names[code], cap, exam_cap, tags[code])
    return out, warnings


async def import_weekly_grid(
    session: AsyncSession,
    path: str | Path,
    term_code: str,
    *,
    year: int,
    filename: str | None = None,
    term_name: str | None = None,
    link_requests: bool = True,
    term_kind: str | None = None,
    parsed: ParsedGrid | None = None,
) -> ImportReport:
    """``term_kind`` FINAL/BUT marks a dedicated exam workbook (sheets without a Final/BÜT keyword are exam
    weeks and header capacities are exam seating); default: inferred from the term code/kind. ``parsed``: the board as
    the caller already parsed it (the council looks at its dates before anything is written)."""
    filename = filename or Path(path).name
    report = ImportReport(kind="weekly-grid", filename=filename, term_code=term_code)
    cat = Catalog(session, report)
    inferred_kind = term_kind or ("FINAL" if re.search(r"FINAL|BUT|BÜT", term_code.upper()) else "REGULAR")
    term = await cat.term(term_code, name=term_name, kind=inferred_kind)
    exam_term = (term_kind or term.kind) in {"FINAL", "BUT"}
    if parsed is None:
        parsed = await run_isolated(parse_weekly_grid, path, year, default_kind="EXAM" if exam_term else "LECTURE")
    # owner report 2026-11-02 item 5: a header copy that repeats a room with another number ("A 103 (47)" on Monday,
    # "(33)" later) is expected in these workbooks and resolved by the first-copy rule (and the room master): info,
    # with one summary line, so the real problems stand out among the warnings
    cap_lines = [w for w in parsed.warnings if _CAP_DISAGREE.search(w)]
    report.warnings.extend(w for w in parsed.warnings if not _CAP_DISAGREE.search(w))
    if cap_lines:
        report.note(
            f"{len(cap_lines)} header cell(s) repeat a room with another capacity; the room's first (Monday) header "
            "copy is used, the room master overrides it"
        )
        report.info.extend(cap_lines)
    lecture_weeks = [s.week_index for s in parsed.sheets if s.kind in {"LECTURE"}]
    if lecture_weeks and max(lecture_weeks) > term.week_count:
        term.week_count = max(lecture_weeks)
    exam_weeks = [s.week_index for s in parsed.sheets if s.kind == "EXAM"]
    if exam_term and exam_weeks and not lecture_weeks:
        term.week_count = max(exam_weeks)  # a Final/BÜT workbook: its exam weeks are the term (usability U5)
    if term.start_date is None:
        term.start_date = next((s.start_date for s in parsed.sheets if s.start_date), None)
    # a lecture term whose board stops early (the Güz board has weeks 1-2 only): reported; the last week's
    # blocks may be carried forward (IMPORT_GRID_CARRY_FORWARD, off by default)
    missing_weeks = (
        [w for w in range(1, (term.week_count or 0) + 1) if w not in set(lecture_weeks)] if lecture_weeks else []
    )
    carry_from = max(lecture_weeks) if lecture_weeks else 0
    carried = [w for w in missing_weeks if w > carry_from] if importer_settings().grid_carry_forward else []
    if term.end_date is None and term.start_date is not None:
        # a term without an end date cannot be opened for bookings (the Güz board covers 2 of 14 weeks): the
        # end is the later of start + week_count weeks and the last sheet's week
        by_count = term.start_date + timedelta(weeks=int(term.week_count or 14), days=-1)
        last_sheet = max((s_.start_date for s_ in parsed.sheets if s_.start_date), default=None)
        term.end_date = max(by_count, last_sheet + timedelta(days=6)) if last_sheet else by_count
        report.extra["term_end_date"] = term.end_date.isoformat()
    if missing_weeks:
        report.warn(
            f"the board covers only {len(set(lecture_weeks))} of the term's {term.week_count} weeks: "
            f"week sheets for weeks {_week_ranges(lecture_weeks)} only; weeks "
            f"{_week_ranges(missing_weeks)} have no sheet, so the solver sees no closed rooms or events there"
            + (
                f"; the blocks of week {carry_from} are carried forward to weeks {_week_ranges(carried)}"
                if carried
                else " (set IMPORT_GRID_CARRY_FORWARD=1 to carry the last week's blocks forward)"
            )
        )
    for s_ in parsed.sheets:
        for label, header_date, used in s_.date_conflicts:
            report.extra.setdefault("sheet_date_conflicts", []).append(
                {"sheet": s_.name, "header": label, "header_date": header_date.isoformat(), "used": used.isoformat()}
            )

    # weeks
    existing_weeks = {
        w.index: w for w in (await session.execute(select(Week).where(Week.term_id == term.id))).scalars()
    }
    imported_weeks: list[Week] = []
    for s in parsed.sheets:
        w = existing_weeks.get(s.week_index)
        if w is None:
            w = Week(
                term_id=term.id,
                index=s.week_index,
                start_date=s.start_date,
                kind=s.kind if s.kind != "SUMMER" else "LECTURE",
                label=s.name,
            )
            session.add(w)
            imported_weeks.append(w)
            report.created["weeks"] += 1
        elif w.edited:  # RF-06: an admin set this week's kind / label / dates; the board does not overwrite it
            report.extra.setdefault("weeks_kept", []).append(w.index)
        else:
            w.label, w.start_date = s.name, s.start_date or w.start_date
            w.kind = s.kind if s.kind != "SUMMER" else "LECTURE"
            imported_weeks.append(w)
            report.updated["weeks"] += 1
    if imported_weeks:  # E2EA2-F06: the file's values, so a week set back to them is no longer "edited"
        await session.flush()
        for w in imported_weeks:
            await remember_imported_week(session, w)
    # #191: the term's other weeks exist too, without a sheet (``extra.missing_weeks`` names them)
    report.extra["weeks_added"] = await add_missing_weeks(session, term)
    if report.extra.get("weeks_kept"):
        report.warn(
            f"weeks {report.extra['weeks_kept']} were edited by an admin; kept as they are (not from the board)"
        )

    # rooms: a dedicated exam workbook (all sheets Final/BÜT) carries exam seating in its headers;
    # a term workbook reuses the lecture headers even on its Final sheets.
    exam_workbook = bool(parsed.sheets) and all(s.kind in {"EXAM", "MAKEUP"} for s in parsed.sheets)
    report.extra["capacity_kind"] = "exam" if exam_workbook else "lecture"
    facts, room_warnings = consolidate_rooms(parsed, exam_workbook)
    report.warnings.extend(room_warnings)
    for code, f in facts.items():
        await cat.room(
            code,
            display_name=f.display_name,
            capacity=f.capacity,
            exam_capacity=f.exam_capacity,
            tags=f.tags,
            source=f"grid:{filename}",
        )
    await session.flush()

    # runs holding imported assignments: one per kind
    runs: dict[str, ScheduleRun] = {}
    for kind in ("COURSE", "EXAM"):
        label = f"Grid import: {filename}"
        run = (
            (
                await session.execute(
                    select(ScheduleRun).where(
                        ScheduleRun.term_id == term.id, ScheduleRun.kind == kind, ScheduleRun.label == label
                    )
                )
            )
            .scalars()
            .first()
        )
        if run is None:
            run = ScheduleRun(
                term_id=term.id,
                kind=kind,
                horizon="TERM",
                status="FEASIBLE",
                label=label,
                params={"source": "GRID_IMPORT"},
                hard_score=100,
                soft_score=100,
            )
            session.add(run)
            await session.flush()
            report.created["schedule_runs"] += 1
        runs[kind] = run

    existing_assign = {
        a.source_key: a
        for a in (
            await session.execute(select(Assignment).where(Assignment.run_id.in_([r.id for r in runs.values()])))
        ).scalars()
    }
    existing_blocks = {
        b.source_key: b
        for b in (
            await session.execute(select(Block).where(Block.term_id == term.id, Block.source == "GRID_IMPORT"))
        ).scalars()
    }
    seen: set[str] = set()
    for e in parsed.entries:
        room = await cat.room(e.room_code)
        assert room is not None
        key = f"GRID:{term_code}:{filename}:{e.sheet_index}:{e.coord}:{e.column}"
        seen.add(key)
        if e.cell.kind == "COURSE":
            run = runs["EXAM" if parsed.sheets[e.sheet_index - 1].kind in {"EXAM", "MAKEUP"} else "COURSE"]
            # the request link is not a file field: ``assignment_links.relink_assignments`` and
            # ``board_exams.relink_exams`` set it below for new cells and keep / re-resolve it on re-import (#26, #329)
            fields: dict[str, Any] = dict(
                run_id=run.id,
                week=e.week_index,
                weeks=[e.week_index],
                day=e.day,
                date=e.date,
                start_period=e.start_period,
                end_period=e.end_period,
                room_ids=[room.id],
                label=e.cell.raw,
                course_codes=e.cell.codes,
                tags=[e.tag] if e.tag else [],
                notes=e.note,
                origin="IMPORT",
                source_key=key,
                archived=False,
            )
            a = existing_assign.get(key)
            if a is None:
                session.add(Assignment(**fields, meeting_request_id=None))
                report.created["assignments"] += 1
            else:
                for k, v in fields.items():
                    setattr(a, k, v)
                report.updated["assignments"] += 1
        else:
            bfields: dict[str, Any] = dict(
                term_id=term.id,
                room_id=room.id,
                day=e.day,
                date=e.date,
                start_period=e.start_period,
                end_period=e.end_period,
                weeks=[e.week_index, *carried] if carried and e.week_index == carry_from else [e.week_index],
                label=e.cell.label,
                tags=[e.tag] if e.tag else [],
                notes=e.note,
                source="GRID_IMPORT",
                source_key=key,
                archived=False,
            )
            b = existing_blocks.get(key)
            if b is None:
                session.add(Block(**bfields))
                report.created["blocks"] += 1
            else:
                for k, v in bfields.items():
                    setattr(b, k, v)
                report.updated["blocks"] += 1
        report.rows_imported += 1
    for skey, a in existing_assign.items():
        if is_partner(a):  # not a cell: written again from its cell by the linking pass below
            a.archived = True
        elif skey and skey not in seen and not a.archived:
            a.archived = True
            report.updated["assignments_archived"] += 1
    for skey, b in existing_blocks.items():
        if skey and skey not in seen and not b.archived:
            b.archived = True
            report.updated["blocks_archived"] += 1
    report.rows_total = len(parsed.entries)
    # FLT R1 #26: board cells -> planning-list meeting requests, whichever file came first (idempotent; the
    # planning list importer runs the same pass at its end)
    linked = 0
    if link_requests:
        await session.flush()
        relink = await relink_assignments(session, term.id, run_ids=[runs["COURSE"].id])
        report.extra["relinked_assignments"] = relink.as_dict()
        linked = relink.already + relink.linked
        exams = await relink_exams(session, term.id, run_ids=[runs["EXAM"].id])
        report.extra["relinked_exams"] = exams.as_dict()
    # owner report 2026-11-02 item 5: every course code the board names is in the catalog (87 codes of the 2026
    # boards were in no planning list: EMED 14, ADB 501 ...); the name comes from a later planning list
    for code in sorted({c for e in parsed.entries if e.cell.kind == "COURSE" for c in e.cell.codes}):
        await cat.course(code)
    await cat.finalize_rooms(lecture_side=not exam_workbook)
    await session.flush()
    for run in runs.values():
        if not link_requests or (run.kind == "COURSE" and not linked):  # the linking passes stored the others
            await store_check(session, run)
    report.extra.update(
        missing_weeks=missing_weeks,
        carried_forward_weeks=carried,
        sheets=len(parsed.sheets),
        rooms=len(parsed.rooms),
        linked_assignments=linked,
        run_ids={k: r.id for k, r in runs.items()},
        weeks=[
            {
                "index": s.week_index,
                "name": s.name,
                "kind": s.kind,
                "start": s.start_date.isoformat() if s.start_date else None,
            }
            for s in parsed.sheets
        ],
    )
    await session.commit()
    return report


def _week_ranges(weeks: list[int]) -> str:
    """``[1, 2, 3, 7]`` -> ``"1-3, 7"``."""
    out: list[str] = []
    ws = sorted(set(weeks))
    i = 0
    while i < len(ws):
        j = i
        while j + 1 < len(ws) and ws[j + 1] == ws[j] + 1:
            j += 1
        out.append(f"{ws[i]}-{ws[j]}" if j > i else str(ws[i]))
        i = j + 1
    return ", ".join(out)
