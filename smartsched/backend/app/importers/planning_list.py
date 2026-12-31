"""Importer for shape A: course planning request lists (`… Derslik Planlama Listesi.xlsx`, sheet Sayfa1)."""

from __future__ import annotations

import hashlib
from collections import Counter
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field, replace
from datetime import time, timedelta
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.safe_files import open_workbook, run_isolated
from app.importers import normalize as n
from app.importers.adopt import (
    HandMadeSections,
    is_hand_made,
    match_meetings,
    meeting_values,
    section_values,
    seed_snapshot,
)
from app.importers.catalog import Catalog
from app.importers.identity import (
    COUPLED,
    TIME_SHADOW,
    is_legacy_key,
    meeting_identity,
    meeting_snapshot_fp,
    meeting_snapshot_values,
    occurrences,
    plain,
    section_snapshot_fp,
    section_snapshot_values,
    source_ref,
    time_sort_key,
)
from app.importers.preference_rules import RoomMate, TextCell, same_room_rules, sync_text_preferences
from app.importers.report import ImportReport
from app.importers.settings import importer_settings
from app.importers.xlsx import iter_sheet_rows, map_headers, row_dict, sheet_title
from app.models import ImportedSnapshot, MeetingRequest, Program, Section, SectionInstructor, StudioDraft, Term
from app.services.assignment_links import relink_assignments

HEADER_SPEC: dict[str, list[str]] = {
    "faculty": ["fakülte"],
    "program": ["bölüm/program", "program"],
    "class_year": ["=sınıf", "sınıf"],
    "semester": ["yarıyıl"],
    "code": ["ders kodu"],
    "name": ["ders adı"],
    "label": ["şube"],
    "t": ["=t"],
    "u": ["=u"],
    "l": ["=l"],
    "k": ["=k"],
    "ects": ["akts"],
    "enrolment": ["öğrenci sayısı"],
    "day": ["dersin günü", "günü"],
    "start": ["başlangıç"],
    "end": ["bitiş"],
    "request": ["derslik talebi"],
    "definitive": ["kesinleşen"],
    "ins1": ["1. öğretim elemanı"],
    "ins2": ["2. öğretim elemanı"],
    "mode": ["öğretim şekli"],
    "notes": ["özel açıklama", "açıklama"],
    "whole_term": ["dönemin tamamı"],
    "weeks": ["kullanılacağı haftalar", "haftalar"],
    "remote_pct": ["yüzdesi"],
}


@dataclass
class PlanningRow:
    row: int
    raw: dict[str, Any]
    course_code: str | None
    course_name: str | None
    faculty: str | None
    program: str | None
    class_years: list[int]
    semester: int | None
    label: str | None
    t: int | None
    u: int | None
    l: int | None
    credits: float | None
    ects: float | None
    enrolment: int | None
    day: n.DayParse
    start_time: time | None
    end_time: time | None
    periods: n.PeriodRange
    venue: n.VenueRequest
    definitive: n.DefinitiveParse
    instructors: list[str]
    secondary_instructors: list[str]
    mode: n.ModeParse
    notes: str | None
    whole_term: bool | None
    weeks: n.WeeksParse
    remote_pct: int | None
    needs_room: bool
    warnings: list[str] = field(default_factory=list)

    @property
    def has_day_and_time(self) -> bool:
        return bool(self.day.days) and self.start_time is not None and self.end_time is not None

    @property
    def fingerprint(self) -> str:
        parts = [
            self.course_code or "",
            n.tr_casefold(self.program or ""),
            self.label or "",
            ",".join(map(str, self.day.days)),
            str(self.start_time),
            str(self.end_time),
            n.tr_casefold(self.venue.raw or ""),
            n.tr_casefold(self.definitive.raw or ""),
            ",".join(self.instructors),
            ",".join(map(str, self.class_years)),
        ]
        return hashlib.sha1("|".join(parts).encode("utf-8")).hexdigest()[:16]


@dataclass
class CapacityEntry:
    """One room of a capacity bucket in the list's summary sheet (Bahar ``Sayfa2``)."""

    code: str
    capacity: int | None
    bucket: int  # column index of the bucket's DERSLİK column
    raw: str
    pc_lab: bool = False  # the bucket is the computer-lab bucket


@dataclass
class ParsedPlanningList:
    rows: list[PlanningRow]
    rows_total: int
    skipped: list[tuple[int, str, str | None]]
    headers: list[str | None]
    capacities: list[CapacityEntry] = field(default_factory=list)
    sheet_name: str | None = None


def parse_capacity_buckets(path: str | Path, skip_sheet: int = 0) -> list[CapacityEntry]:
    """Room capacity buckets from the summary sheet(s): every ``DERSLİK`` header cell followed by a
    ``KAPASİTE`` cell starts a bucket (two columns, rooms listed downwards).  A bucket that contains a
    computer-lab nickname (``B BİLGİ LAB``) is the computer-lab bucket: all its rooms are PC labs (Bahar:
    A 103 / A 104 / A 105 / B 207, matching the summary count "Bilgisayar 4")."""
    wb = open_workbook(path, read_only=True, data_only=True, max_rows=200, max_cols=60)
    out: list[CapacityEntry] = []
    try:
        for idx, ws in enumerate(wb.worksheets):
            if idx == skip_sheet:
                continue
            grid = [list(r) for r in ws.iter_rows(min_row=1, max_row=200, max_col=60, values_only=True)]
            for r, row in enumerate(grid):
                for c in range(len(row) - 1):
                    if n.tr_casefold(n.clean_text(row[c]) or "") != "derslik":
                        continue
                    if not n.tr_casefold(n.clean_text(row[c + 1]) or "").startswith("kapasite"):
                        continue
                    bucket: list[CapacityEntry] = []
                    for below in grid[r + 1 :]:
                        raw = n.clean_text(below[c]) if c < len(below) else None
                        if raw is None:
                            break
                        codes = n.parse_room_codes(raw)
                        if len(codes) != 1:
                            continue
                        cap = n.parse_int_loose(below[c + 1]) if c + 1 < len(below) else None
                        bucket.append(CapacityEntry(codes[0], cap or None, c, raw))
                    if any(n.is_pc_lab_text(e.raw) for e in bucket):
                        for e in bucket:
                            e.pc_lab = True
                    out.extend(bucket)
    finally:
        wb.close()
    return out


def _get(values: tuple[Any, ...], mapping: dict[str, int], key: str) -> Any:
    idx = mapping.get(key)
    if idx is None or idx >= len(values):
        return None
    return values[idx]


def parse_planning_row(
    row: int,
    values: tuple[Any, ...],
    mapping: dict[str, int],
    headers: list[str | None],
    max_week: int = 14,
    non_room_venues: list[str] | tuple[str, ...] | None = None,
) -> PlanningRow | tuple[str, str | None]:
    """Return a PlanningRow or (skip_reason, detail)."""

    def g(k: str) -> Any:
        return _get(values, mapping, k)

    code, code_warning = n.canon_course_code_loose(g("code"), g("name"))
    if code is None:
        raw_code = n.clean_text(g("code"))
        # an empty code cell is a meeting / elective placeholder (info); a written but unreadable one a warning
        return ("unreadable course code" if raw_code else "no course code", raw_code or n.clean_text(g("name")))
    day = n.parse_day(g("day"))
    start = n.parse_time(g("start"))
    end = n.parse_time(g("end"))
    warnings: list[str] = list(day.warnings)
    if code_warning:
        warnings.append(code_warning)
    periods = n.snap_to_periods(start, end) if (start and end) else n.PeriodRange(None, None)
    if start and end:
        warnings.extend(periods.warnings)
    elif (g("start") is not None and n.clean_text(g("start")) and start is None) and day.days:
        warnings.append(f"unparseable start time {g('start')!r}")
    venue = n.parse_venue_request(g("request"))
    definitive = n.parse_definitive_rooms(g("definitive"), non_room_venues)
    mode = n.parse_mode(g("mode"))
    weeks = n.parse_weeks(g("weeks"), max_week=max_week)
    warnings.extend(weeks.warnings)
    whole_term = n.parse_bool_loose(g("whole_term"))
    needs_room = mode.needs_room
    if day.needs_room is False or weeks.needs_room is False or venue.needs_room is False:
        needs_room = False
    if venue.needs_room is None and n.says_no_room(g("notes")):  # "Derslik gerekmemektedir." next to an empty request
        needs_room = False
    if definitive.status in {"NO_ROOM", "CANCELLED"}:
        needs_room = False
    if definitive.status == "ROOMS":
        needs_room = True
    enrol, enrol_warning = n.parse_enrolment(g("enrolment"))  # time-shaped / out-of-range values refused (D11)
    if enrol_warning:
        warnings.append(enrol_warning)
    return PlanningRow(
        row=row,
        raw=row_dict(headers, values),
        course_code=code,
        course_name=n.clean_text(g("name")),
        faculty=n.clean_text(g("faculty")),
        program=n.clean_text(g("program")),
        class_years=n.parse_class_year(g("class_year")),
        semester=n.parse_semester(g("semester")),
        label=n.parse_section_label(g("label")),
        t=n.parse_int_loose(g("t")),
        u=n.parse_int_loose(g("u")),
        l=n.parse_int_loose(g("l")),
        credits=n.parse_float_loose(g("k")),
        ects=n.parse_float_loose(g("ects")),
        enrolment=enrol,
        day=day,
        start_time=start,
        end_time=end,
        periods=periods,
        venue=venue,
        definitive=definitive,
        instructors=n.split_person_names(g("ins1")),
        secondary_instructors=n.split_person_names(g("ins2")),
        mode=mode,
        notes=n.clean_text(g("notes")),
        whole_term=whole_term,
        weeks=weeks,
        remote_pct=n.parse_pct(g("remote_pct")),
        needs_room=needs_room,
        warnings=warnings,
    )


def parse_planning_list(
    path: str | Path,
    sheet: str | int = 0,
    max_week: int = 14,
    non_room_venues: list[str] | tuple[str, ...] | None = None,
) -> ParsedPlanningList:
    headers, rows = iter_sheet_rows(path, sheet)
    mapping = map_headers(headers, HEADER_SPEC)
    missing = [k for k in ("code", "day", "start", "end") if k not in mapping]
    if missing:
        from app.importers.detect import WrongFileError

        raise WrongFileError.build("planning-list", headers, missing)
    parsed: list[PlanningRow] = []
    skipped: list[tuple[int, str, str | None]] = []
    total = 0
    for row, values in rows:
        total += 1
        res = parse_planning_row(row, values, mapping, headers, max_week, non_room_venues)
        if isinstance(res, tuple):
            skipped.append((row, res[0], res[1]))
        else:
            parsed.append(res)
    capacities = parse_capacity_buckets(path, skip_sheet=sheet if isinstance(sheet, int) else 0)
    return ParsedPlanningList(parsed, total, skipped, headers, capacities, sheet_title(path, sheet))


def _program_key(text: Any, program: Program | None) -> str:
    """The programme part of a section's stable key: the file's own spelling, canonicalised. An admin's rename
    changes ``Program.canonical_name`` (the old spelling stays an alias), so keying on the stored name would archive
    and recreate every section of a renamed programme on the next re-import (FIX-J, round-4 E2EA-F02)."""
    if program is None:
        return ""
    parsed = n.canon_program(text)
    return parsed.canonical if parsed is not None else program.canonical_name


async def import_planning_list(
    session: AsyncSession,
    path: str | Path,
    term_code: str,
    *,
    filename: str | None = None,
    term_name: str | None = None,
    week_count: int = 14,
    on_conflict: str = "keep",
    choices: Mapping[str, str] | None = None,
    joins: Mapping[str, int] | None = None,
) -> ImportReport:
    """Import / re-import a planning list. Re-imports match meetings by their stable identity
    (:mod:`app.importers.identity`), skip unchanged rows, keep planner (studio) edits of fields the file
    also changed (``on_conflict="keep"``, reported in ``extra.conflicts``; ``"take"`` applies the file),
    and remap draft / rule ids of meetings that were archived and replaced (``extra.remapped_ids``). ``joins``: the
    reviewer's "same class" answers (:class:`app.importers.adopt.HandMadeSections`)."""
    if on_conflict not in ("keep", "take"):
        raise ValueError("on_conflict must be keep or take")
    report = ImportReport(kind="planning-list", filename=filename or Path(path).name, term_code=term_code)
    settings = importer_settings()
    # one term, one length: "Tüm dönem" is every week of the TERM, as in ``council.commit``; ``week_count`` only sizes a
    # term this import creates (a fixed 14 rewrote 1,329 requests of a 15-week term at the next import of the same file)
    known = (await session.execute(select(Term.week_count).where(Term.code == term_code))).scalar_one_or_none()
    week_count = int(known or week_count)
    parsed = await run_isolated(  # off the loop, rlimit
        parse_planning_list, path, max_week=week_count, non_room_venues=settings.non_room_venues
    )
    report.rows_total = parsed.rows_total
    for row, reason, detail in parsed.skipped:
        report.skip(row, reason, detail)
    cat = Catalog(session, report)
    term = await cat.term(term_code, name=term_name, week_count=week_count)
    if term.end_date is None and term.start_date is not None:  # a board imported first gave the start only
        term.end_date = term.start_date + timedelta(weeks=int(term.week_count or week_count), days=-1)
        report.extra["term_end_date"] = term.end_date.isoformat()
    # room master facts from the summary sheet: lecture capacities + the computer-lab bucket
    for e in parsed.capacities:
        await cat.room(
            e.code, capacity=e.capacity, tags=["PC"] if e.pc_lab else None, source=f"planning-list:{report.filename}"
        )
    report.extra["capacity_buckets"] = len({e.bucket for e in parsed.capacities})
    report.extra["pc_labs"] = sorted({e.code for e in parsed.capacities if e.pc_lab})
    pc_from_text: set[str] = set()

    existing_sections = {
        s.source_key: s for s in (await session.execute(select(Section).where(Section.term_id == term.id))).scalars()
    }
    sections_by_id = {sec.id: sec for sec in existing_sections.values()}
    term_meetings = list(
        (await session.execute(select(MeetingRequest).join(Section).where(Section.term_id == term.id))).scalars()
    )
    snaps = await _load_snapshots(session, term_meetings, list(sections_by_id))
    report.extra["rekeyed_legacy"] = _rekey_legacy(term_code, term_meetings, sections_by_id, snaps)
    await session.flush()
    existing_meetings = {m.source_key: m for m in term_meetings}
    # stable identity: section key + day(s) + occurrence (by start time, then file row)
    keyed: list[tuple[str, tuple[int, ...], tuple[Any, ...]]] = []
    for r in parsed.rows:
        # rooms named only in a later row's definitive column must exist before earlier rows resolve their
        # requested venue, or a second import of the same file "changes" those rows
        await cat.room_ids(r.definitive.room_codes, create=True)
        prog = await cat.program(r.program, await cat.faculty(r.faculty))
        sk = f"{r.course_code}|{_program_key(r.program, prog)}|{r.label or ''}"
        keyed.append((sk, tuple(r.day.days), time_sort_key(r.start_time, r.row)))
    merged_into, merged_units = _class_year_merges(parsed.rows, keyed)
    # occurrence numbers count the rows that become meetings (a row merged into another class year's row is
    # none), so a meeting's key is its index among the section's meetings - as the legacy re-key derives it
    kept = [i for i in range(len(keyed)) if i not in merged_into]
    occ: list[int] = [0] * len(keyed)
    for i, o in zip(kept, occurrences([keyed[i] for i in kept]), strict=True):
        occ[i] = o
    merged_items: list[dict[str, Any]] = []
    conflicts: list[dict[str, Any]] = []
    unchanged = Counter[str]()
    created_now: list[MeetingRequest] = []
    text_rows: list[tuple[MeetingRequest, PlanningRow]] = []
    take = on_conflict == "take"
    seen_meeting_keys: set[str] = set()
    seen_section_keys: set[str] = set()
    with_periods = 0
    with_day_time = 0
    # a hand-made section / meeting that a row of the file names takes the file's identity (app.importers.adopt)
    hand_made = await HandMadeSections.load(session, term.id, joins)
    rows_of: dict[str, list[tuple[str, tuple[int, ...], int | None]]] = {}
    for i in kept:
        sk, days, _ = keyed[i]
        rows_of.setdefault(sk, []).append(
            (meeting_identity(term_code, sk, days, occ[i]), days, parsed.rows[i].periods.start_period)
        )
    adopted: list[dict[str, Any]] = []
    new_classes: list[PlanningRow] = []

    venue_rows = 0
    non_person: Counter[str] = Counter()
    for i_row, r in enumerate(parsed.rows):
        for w in r.warnings:
            report.warn(w, r.row)
        if i_row in merged_into:  # taught once with an earlier row to another class year (owner decision)
            report.rows_imported += 1
            continue
        merged_note: str | None = None
        if i_row in merged_units:
            unit = [parsed.rows[j] for j in merged_units[i_row]]
            years = sorted({y for u in unit for y in u.class_years})
            enrols = [u.enrolment for u in unit if u.enrolment is not None]
            if len(set(enrols)) > 1:
                report.warn(
                    f"class years merged with rows {[u.row for u in unit[1:]]}: enrolment "
                    f"{' / '.join(map(str, enrols))} differ; using {max(enrols)} (the class is taught once)",
                    r.row,
                )
            shown = ", ".join(f"{u.row} ({'/'.join(f'{y}.' for y in u.class_years) or '?'} sınıf)" for u in unit)
            merged_note = f"{MERGED_YEARS_NOTE}: satır {shown}"
            merged_items.append(
                {
                    "course": r.course_code,
                    "section": r.label,
                    "rows": [u.row for u in unit],
                    "class_years": years,
                    "enrolments": enrols,
                }
            )
            r = replace(r, class_years=years, enrolment=max(enrols) if enrols else r.enrolment)
        if r.definitive.venue:
            venue_rows += 1
            report.warn(n.venue_warning(r.definitive), r.row)
        faculty = await cat.faculty(r.faculty)
        program = await cat.program(r.program, faculty)
        course = await cat.course(
            r.course_code or "", name=r.course_name, t=r.t, u=r.u, l=r.l, credits=r.credits, ects=r.ects
        )
        section_key = f"{r.course_code}|{_program_key(r.program, program)}|{r.label or ''}"
        section = existing_sections.get(section_key)
        class_year = r.class_years[0] if r.class_years else None
        if section is None:
            section = hand_made.take(r.course_code, program.id if program else None, r.label, r.program)
            if section is not None:
                seed_snapshot(session, snaps, "section", section.id, section_values(section))
                existing_sections.pop(section.source_key, None)
                existing_sections[section_key] = section
                section.source_key = section_key
                section.program_id = program.id if program else section.program_id
                section.enrolment_estimated = section.enrolment_estimated and r.enrolment is None
                adopted.append({"section_id": section.id, "course": r.course_code, "section": r.label, "row": r.row})
        if section is not None and section_key not in seen_section_keys:
            typed = [m for m in term_meetings if m.section_id == section.id and _typed(m)]
            open_rows = [w for w in rows_of.get(section_key, []) if w[0] not in existing_meetings] if typed else []
            for file_key, typed_mr in match_meetings(typed, open_rows).items():
                typed_values = meeting_values(typed_mr, int(term.week_count or week_count), section.enrolment)
                seed_snapshot(session, snaps, "meeting", typed_mr.id, typed_values)
                existing_meetings.pop(typed_mr.source_key, None)
                existing_meetings[file_key] = typed_mr
                typed_mr.source_key = file_key
                report.extra["adopted_meetings"] = report.extra.get("adopted_meetings", 0) + 1
        if section is None:
            new_classes.append(r)
            section = Section(
                term_id=term.id,
                course_id=course.id,
                program_id=program.id if program else None,
                label=r.label,
                class_year=class_year,
                class_years=r.class_years,
                semester_no=r.semester,
                enrolment=r.enrolment,
                mode=r.mode.mode,
                remote_pct=r.remote_pct,
                whole_term_in_room=r.whole_term,
                notes=r.notes,
                source_row=r.raw,
                source_key=section_key,
            )
            session.add(section)
            await session.flush()
            existing_sections[section_key] = section
            report.created["sections"] += 1
        else:
            if section_key not in seen_section_keys:
                ssnap = snaps.get(("section", section.id))
                prev = (ssnap.values or {}).get("enrolment", section.enrolment) if ssnap else section.enrolment
                sec_values: dict[str, Any] = dict(
                    enrolment=r.enrolment if r.enrolment is not None else prev,  # blank cell: no change
                    mode=r.mode.mode,
                    remote_pct=r.remote_pct,
                    whole_term_in_room=r.whole_term,
                    notes=r.notes,
                    class_year=class_year,
                    class_years=r.class_years,
                    semester_no=r.semester,
                    source_row=r.raw,
                    archived=False,
                )
                ctx = {"entity": "section", "id": section.id, "row": r.row, "course": r.course_code}
                if _merge(section, sec_values, ssnap, take, conflicts, ctx, choices):
                    report.updated["sections"] += 1
                else:
                    unchanged["sections"] += 1
                if ssnap is not None:
                    ssnap.fingerprint = section_snapshot_fp(section.source_row, section_key)
        if merged_note is not None and section_key in seen_section_keys:
            # the section was written by an earlier row: it gains the merged years too
            union = sorted({*(section.class_years or []), *r.class_years})
            if union != sorted(section.class_years or []):
                section.class_years = union
        seen_section_keys.add(section_key)

        # instructors; a cell that names no person ("Yüz yüze", "UZEM", a pasted note) is a data issue and
        # never an instructor (two classes "taught by" it do not clash; comparison §7)
        for idx, text in enumerate(r.instructors + r.secondary_instructors):
            why = n.non_person_reason(text)
            if why is not None:
                non_person[text] += 1
                report.warn(f"instructor value {text!r} names no person ({why}); not used as an instructor", r.row)
                await _unlink_non_person(session, section.id, text)
                continue
            ins = await cat.instructor(text)
            if ins is None:
                continue
            role = "PRIMARY" if idx < len(r.instructors) else "SECONDARY"
            link = await session.get(SectionInstructor, (section.id, ins.id))
            if link is None:
                session.add(SectionInstructor(section_id=section.id, instructor_id=ins.id, role=role))

        mkey = meeting_identity(term_code, keyed[i_row][0], keyed[i_row][1], occ[i_row])
        seen_meeting_keys.add(mkey)
        if r.has_day_and_time:
            with_day_time += 1
            if r.periods.start_period is not None:
                with_periods += 1
        requested_ids = await cat.room_ids(r.venue.room_codes, create=False)
        definitive_ids = await cat.room_ids(r.definitive.room_codes, create=True)
        # "C 202 BİLG. LAB. ZORUNLU PLANLANDI", "A 105 nolu bilgi lab": the named room is a computer lab
        for lab_text in (r.definitive.raw, r.venue.raw):
            for code in n.pc_lab_rooms(lab_text):
                room = await cat.room(code, create=False)
                if room is not None and "PC" not in (room.tags or []):
                    await cat.room(code, tags=["PC"])
                    pc_from_text.add(code)
        status = "PARSED"
        if r.definitive.status == "ROOMS":
            status = "LOCKED"
        elif r.needs_room and (not r.has_day_and_time or r.periods.start_period is None):
            status = "NEEDS_REVIEW"
        elif r.warnings:
            status = "NEEDS_REVIEW"
        fields: dict[str, Any] = dict(
            section_id=section.id,
            day=r.day.days[0] if len(r.day.days) == 1 else None,
            days=r.day.days,
            start_period=r.periods.start_period,
            end_period=r.periods.end_period,
            start_time=r.start_time,
            end_time=r.end_time,
            weeks=r.weeks.weeks,
            requested_room_text=r.venue.raw,
            requested_room_ids=requested_ids,
            requested_building=r.venue.building,
            requested_tags=r.venue.tags,
            requested_capacity=r.venue.min_capacity or r.enrolment,
            flexible_day=r.day.flexible or len(r.day.days) > 1,
            needs_room=r.needs_room,
            definitive_room_text=r.definitive.raw,
            definitive_room_ids=definitive_ids,
            status=status,
            parse_warnings=r.warnings,
            notes=" | ".join(p for p in (_join_notes(r), merged_note) if p) or None,
            source_key=mkey,
            source_row_index=r.row,
            source_ref=source_ref(report.filename, parsed.sheet_name, r.row),
            archived=False,
        )
        mr = existing_meetings.get(mkey)
        if mr is None:
            mr = MeetingRequest(**fields)
            session.add(mr)
            existing_meetings[mkey] = mr
            created_now.append(mr)
            report.created["meeting_requests"] += 1
        else:
            if mr.status == "LOCKED" and status != "LOCKED":
                fields.pop("status")  # never downgrade a planner lock
            msnap = snaps.get(("meeting", mr.id))
            ctx = {"entity": "meeting", "id": mr.id, "row": r.row, "course": r.course_code, "section": r.label}
            if _merge(mr, fields, msnap, take, conflicts, ctx, choices):
                report.updated["meeting_requests"] += 1
            else:
                unchanged["meeting_requests"] += 1  # identical row: nothing written
            if msnap is not None:
                msnap.fingerprint = meeting_snapshot_fp(section.source_row, mkey, r.row)
        report.rows_imported += 1
        text_rows.append((mr, r))

    # rows absent from the new file are archived, never deleted
    archived_now: list[MeetingRequest] = []
    for key, mr in existing_meetings.items():
        if key and key.startswith(f"PL:{term_code}:") and key not in seen_meeting_keys and not mr.archived:
            mr.archived = True
            archived_now.append(mr)
            report.updated["meeting_requests_archived"] += 1
    await session.flush()
    # free-text wishes: the notes column -> soft rules pending review; the request cell -> what the request
    # fields cannot carry (avoid / building sets / features), active (preference_rules)
    cols = map_headers(parsed.headers, HEADER_SPEC)

    def _header(key: str, default: str) -> str:
        i = cols.get(key)
        return str(parsed.headers[i]) if i is not None and i < len(parsed.headers) and parsed.headers[i] else default

    sections_now = {sec.id: sec for sec in existing_sections.values()}
    notes_col, venue_col = _header("notes", "Derse Özel Açıklama"), _header("request", "Derslik Talebi")
    cells: list[TextCell] = []
    classes: list[RoomMate] = []
    wishes: list[tuple[TextCell, RoomMate, list[str]]] = []  # "NUT 470 ile aynı derslikte" (L84)
    for mr, r in text_rows:
        mate = RoomMate(
            mr.id,
            r.course_code,
            sections_now[mr.section_id].program_id,
            tuple(mr.days or []),
            mr.start_period,
            mr.end_period,
        )
        if mr.needs_room and not mr.archived:
            classes.append(mate)
        if r.notes:
            cells.append(TextCell(mr.id, mr.source_key or str(mr.id), r.row, notes_col, r.notes, True))
        if r.venue.raw:
            structured = bool(r.venue.room_codes or r.venue.min_capacity or r.venue.room_count or r.venue.tags)
            cells.append(
                TextCell(
                    mr.id,
                    mr.source_key or str(mr.id),
                    r.row,
                    venue_col,
                    r.venue.raw,
                    False,
                    structured,
                    tuple(r.venue.tags),
                )
            )
            if r.venue.same_room_as and mr.needs_room and not mr.archived:
                wishes.append((cells[-1], mate, r.venue.same_room_as))
    known_courses = {n.course_key(c.course_code or "") for c in classes}
    for cell, _mate, codes in wishes:
        for code in codes:
            if n.course_key(code) not in known_courses:
                report.note(f"same room as {code}: the list has no class of this course with a room", cell.row)
    prefs = await sync_text_preferences(
        session,
        term,
        cat,
        cells,
        origin="planning-list",
        kind="course",
        filename=report.filename,
        sheet=parsed.sheet_name,
        same_room=same_room_rules(wishes, classes, origin="planning-list", kind="course"),
    )
    report.extra["preferences"] = prefs
    if prefs["pending_review"]:
        report.warn(
            f"{prefs['pending_review']} wish(es) read from the notes column wait for review "
            "(soft, active while they wait); "
            f"{prefs['unparsed']} could not be read as a rule"
        )
    remapped = _successors(archived_now, created_now)
    if remapped:
        await remap_request_ids(session, term.id, remapped)
    report.extra["remapped_ids"] = {str(k): v for k, v in sorted(remapped.items())}
    report.extra["unchanged"] = dict(unchanged)
    report.extra["conflicts_count"] = len(conflicts)
    report.extra["conflicts"] = conflicts[:500]
    report.extra["on_conflict"] = on_conflict
    if conflicts:
        report.warn(
            f"{len(conflicts)} field(s) edited by a planner were also changed by the file: "
            + conflict_outcome(conflicts)
        )
    for key, sec in existing_sections.items():
        # hand-made sections (``MAN:<uuid>``, from-scratch API) are never in a file: a list import keeps them
        if key not in seen_section_keys and not sec.archived and not is_hand_made(key):
            sec.archived = True
            report.updated["sections_archived"] += 1

    if adopted:
        report.extra["adopted_sections"] = adopted
        report.warn(
            f"{len(adopted)} class(es) typed by hand are in the file too; they were joined with the file's row "
            "(typed values kept unless the file's were asked for)"
        )
    alike = [
        {"section_id": s.id, "course": r.course_code, "section": r.label, "row": r.row}
        for r in new_classes
        for s in hand_made.near(r.course_code, r.label)
    ]
    if alike:  # after every row: a section another row took is no candidate
        report.extra["adoption_candidates"] = alike
        report.warn(
            f"{len({a['section_id'] for a in alike})} class(es) typed by hand may be in the file too; they were not "
            "joined (two match, or the section or programme differs)"
        )
    report.extra["non_room_venues"] = venue_rows
    report.extra["non_person_instructors"] = dict(non_person.most_common())
    if pc_from_text:
        report.warn(f"rooms tagged PC because a row calls them a computer lab: {', '.join(sorted(pc_from_text))}")
        report.extra["pc_labs"] = sorted({*report.extra["pc_labs"], *pc_from_text})
    await cat.finalize_rooms(lecture_side=True)
    report.extra["rows_with_day_time"] = with_day_time
    report.extra["merged_class_years"] = {
        "groups": len(merged_items),
        "rows": sum(len(i["rows"]) for i in merged_items),
        "items": merged_items[:500],
    }
    report.extra["rows_with_periods"] = with_periods
    report.extra["period_coverage"] = round(with_periods / with_day_time, 4) if with_day_time else None
    # FLT R1 #26: a board imported before this list has cells without a request; link them now (idempotent)
    await session.flush()
    relink = await relink_assignments(session, term.id)
    report.extra["relinked_assignments"] = relink.as_dict()
    # the imported values, so every later edit (studio, chat, data issues) shows as one (L99)
    written = {mr.section_id for mr, _r in text_rows}
    keep_imported_values(session, snaps, [mr for mr, _r in text_rows], {i: sections_now[i] for i in written})
    await session.commit()
    return report


def keep_imported_values(
    session: AsyncSession,
    snaps: Mapping[tuple[str, int], ImportedSnapshot | None],
    meetings: Iterable[MeetingRequest],
    sections: Mapping[int, Section],
) -> None:
    """A snapshot of the imported values for each row that has none; an existing one was updated by :func:`_merge`."""
    for sid, sec in sections.items():
        if ("section", sid) not in snaps:
            fp = section_snapshot_fp(sec.source_row, sec.source_key)
            snap = ImportedSnapshot(
                entity="section", entity_id=sid, values=section_snapshot_values(sec), fingerprint=fp
            )
            session.add(snap)
    for mr in meetings:
        if ("meeting", mr.id) not in snaps:
            fp = meeting_snapshot_fp(sections[mr.section_id].source_row, mr.source_key, mr.source_row_index)
            snap = ImportedSnapshot(
                entity="meeting", entity_id=mr.id, values=meeting_snapshot_values(mr), fingerprint=fp
            )
            session.add(snap)


def _typed(m: MeetingRequest) -> bool:
    return not m.archived and is_hand_made(m.source_key)


#: columns written by every import that are bookkeeping, not content (a change alone is "unchanged")
_META = frozenset({"source_key", "source_row_index", "parse_warnings", "section_id", "source_row", "source_ref"})


def _group_of(key: str) -> frozenset[str]:
    if key in TIME_SHADOW:
        key = "start_period"
    return next((g for g in COUPLED if key in g), frozenset({key}))


def conflict_outcome(conflicts: list[dict[str, Any]]) -> str:
    """What became of the listed conflicts, for the import's report."""
    taken = sum(c.get("resolution") == "taken" for c in conflicts)
    if taken == len(conflicts):
        return "the file's values were taken"
    if not taken:
        return "the planner's edits were kept (see extra.conflicts)"
    return f"{taken} from the file, {len(conflicts) - taken} kept (see extra.conflicts)"


def _merge(
    obj: Any,
    values: dict[str, Any],
    snap: ImportedSnapshot | None,
    take: bool,
    conflicts: list[dict[str, Any]],
    ctx: dict[str, Any],
    choices: Mapping[str, str] | None = None,
) -> bool:
    """Write the file's ``values`` onto ``obj`` (a meeting or section). Fields the planner edited (current
    value != the snapshot of the previous import, per coupled group) are kept unless the file changed them
    too, which is a conflict: kept (default) or taken, and reported. The snapshot follows the file, so
    "revert" restores the newest imported values. ``choices`` answers single conflicts (the ``choice`` key of each
    listed one -> ``keep`` / ``take``) against the import's own ``take``. Returns True when content changed."""
    missing = object()
    sv: dict[str, Any] = dict(snap.values or {}) if snap is not None else {}

    def shadow(k: str) -> str:
        return TIME_SHADOW.get(k, k)

    edited = {
        _group_of(k)
        for k in values
        if k not in TIME_SHADOW and shadow(k) in sv and plain(getattr(obj, k)) != sv[shadow(k)]
    }
    changed = False
    handled: set[str] = set()
    for group in edited:
        keys = [k for k in values if _group_of(k) == group]
        diff = [k for k in keys if plain(values[k]) != sv.get(shadow(k), missing)]
        agrees = all(plain(values[k]) == plain(getattr(obj, k)) for k in keys)
        choice = f"{ctx.get('entity')}:{ctx.get('id')}:{min(group)}"  # coupled fields (day + times) are one answer
        take_it = (choices or {}).get(choice, "take" if take else "keep") == "take"
        # keep: a conflict only when the file changed the field since the previous import; take: the file
        # wins wherever it disagrees with the planner's edit
        if (diff or take) and not agrees:  # the file now says what the planner set: the edit is absorbed, no conflict
            for k in diff or [k for k in keys if plain(values[k]) != plain(getattr(obj, k))]:
                if k in TIME_SHADOW:
                    continue
                conflicts.append(
                    {
                        **ctx,
                        "field": k,
                        "planner": plain(getattr(obj, k)),
                        "file": plain(values[k]),
                        "previous_import": sv.get(shadow(k)),
                        "resolution": "taken" if take_it else "kept",
                        "choice": choice,
                    }
                )
            if take_it:
                for k in keys:
                    if plain(getattr(obj, k)) != plain(values[k]):
                        setattr(obj, k, values[k])
                        changed = True
        for k in keys:
            if shadow(k) in sv:
                sv[shadow(k)] = plain(values[k])
        handled |= set(keys)
    for k, v in values.items():
        if k in handled or plain(getattr(obj, k)) == plain(v):
            continue
        setattr(obj, k, v)
        if k not in _META:
            changed = True
        if shadow(k) in sv:
            sv[shadow(k)] = plain(v)
    if snap is not None and sv != (snap.values or {}):
        snap.values = sv
    return changed


async def _load_snapshots(
    session: AsyncSession, meetings: list[MeetingRequest], section_ids: list[int]
) -> dict[tuple[str, int], ImportedSnapshot]:
    out: dict[tuple[str, int], ImportedSnapshot] = {}
    for entity, ids in (("meeting", [m.id for m in meetings]), ("section", section_ids)):
        for i in range(0, len(ids), 500):
            chunk = ids[i : i + 500]
            q = select(ImportedSnapshot).where(ImportedSnapshot.entity == entity, ImportedSnapshot.entity_id.in_(chunk))
            for row in (await session.execute(q)).scalars():
                out[(entity, row.entity_id)] = row
    return out


def _rekey_legacy(
    term_code: str,
    meetings: list[MeetingRequest],
    sections: dict[int, Section],
    snaps: dict[tuple[str, int], ImportedSnapshot],
) -> int:
    """Data migration (review M4): legacy content-hash keys of active rows -> stable identity keys, from
    the imported values (the snapshot when the planner edited the row)."""
    legacy = [m for m in meetings if not m.archived and is_legacy_key(term_code, m.source_key)]
    if not legacy:
        return 0
    items: list[tuple[str, tuple[int, ...], tuple[Any, ...]]] = []
    for m in legacy:
        snap = snaps.get(("meeting", m.id))
        sv = snap.values if snap is not None else {}
        days = sv.get("days") if "days" in sv else (m.days or ([m.day] if m.day else []))
        start = sv.get("_start_time") if "_start_time" in sv else m.start_time
        sec = sections.get(m.section_id)
        items.append(
            (
                sec.source_key if sec else str(m.section_id),
                tuple(int(d) for d in days or []),
                time_sort_key(start, m.source_row_index),
            )
        )
    for m, (sk, days, _), o in zip(legacy, items, occurrences(items), strict=True):
        m.source_key = meeting_identity(term_code, sk, days, o)
        snap = snaps.get(("meeting", m.id))
        sec = sections.get(m.section_id)
        if snap is not None and sec is not None:
            snap.fingerprint = meeting_snapshot_fp(sec.source_row, m.source_key, m.source_row_index)
    return len(legacy)


def _successors(archived: list[MeetingRequest], created: list[MeetingRequest]) -> dict[int, int]:
    """Archived meeting -> the new meeting of the same section that replaced it in this import (paired in
    start-time order when the counts match; anything ambiguous is left alone)."""
    by_sec_old: dict[int, list[MeetingRequest]] = {}
    by_sec_new: dict[int, list[MeetingRequest]] = {}
    for m in archived:
        by_sec_old.setdefault(m.section_id, []).append(m)
    for m in created:
        by_sec_new.setdefault(m.section_id, []).append(m)
    out: dict[int, int] = {}
    for sid, olds in by_sec_old.items():
        news = by_sec_new.get(sid) or []
        if not news or len(news) != len(olds):
            continue
        key = lambda m: (m.start_period or 99, m.source_row_index or 0, m.id)  # noqa: E731
        for o, nw in zip(sorted(olds, key=key), sorted(news, key=key), strict=True):
            out[o.id] = nw.id
    return out


async def remap_request_ids(session: AsyncSession, term_id: int, mapping: dict[int, int]) -> None:
    """Point studio drafts (left-out classes, pins) and term rules (``params.event_ids``) of ``term_id`` at
    the successors of archived meetings."""
    from app.models import ConstraintRow

    def sub(ids: list[Any]) -> list[Any]:
        return list(dict.fromkeys(mapping.get(int(i), int(i)) for i in ids))

    for d in (
        await session.execute(select(StudioDraft).where(StudioDraft.term_id == term_id, StudioDraft.kind == "COURSE"))
    ).scalars():
        ex = sub(d.excluded_event_ids or [])
        pins = [{**p, "event_id": mapping.get(int(p["event_id"]), int(p["event_id"]))} for p in d.pins or []]
        if ex != list(d.excluded_event_ids or []) or pins != list(d.pins or []):
            d.excluded_event_ids, d.pins = ex, pins
            d.version = int(d.version) + 1
            d.last_precheck = None
    for c in (await session.execute(select(ConstraintRow).where(ConstraintRow.term_id == term_id))).scalars():
        ids = (c.params or {}).get("event_ids")
        if isinstance(ids, list) and any(int(i) in mapping for i in ids if isinstance(i, int)):
            c.params = {**c.params, "event_ids": sub([i for i in ids if isinstance(i, int)])}


async def _unlink_non_person(session: AsyncSession, section_id: int, text: str) -> None:
    """Drop the link to an "instructor" a previous import created from a non-person value."""
    from app.models import Instructor

    parsed = n.canon_person_name(text)
    if parsed is None:
        return
    ins_id = (
        await session.execute(select(Instructor.id).where(Instructor.canonical_name == parsed.canonical))
    ).scalar_one_or_none()
    if ins_id is not None:
        link = await session.get(SectionInstructor, (section_id, ins_id))
        if link is not None:
            await session.delete(link)


#: the meeting note that keeps the provenance of rows merged across class years (skipped as a wish)
MERGED_YEARS_NOTE = "Sınıf yılları birleşik / class years merged"


def _class_year_merges(
    rows: list[PlanningRow], keyed: list[tuple[str, tuple[int, ...], Any]]
) -> tuple[dict[int, int], dict[int, list[int]]]:
    """Rows identical except for the class year (owner decision 2026-10-15): same section key (course,
    programme, section label), instructors, days, start / end, weeks, definitive rooms and mode -> one section
    taught once. Within such a group the k-th row of each class-year set forms one unit (exact repeats of
    one year stay separate meetings, as before). Returns (row index -> lead index, lead index -> unit)."""
    groups: dict[tuple[Any, ...], list[int]] = {}
    for i, r in enumerate(rows):
        ident = (
            keyed[i][0],
            tuple(r.day.days),
            r.start_time,
            r.end_time,
            tuple(sorted(n.fold(x) for x in r.instructors + r.secondary_instructors)),
            tuple(r.definitive.room_codes),
            tuple(r.weeks.weeks),
            r.weeks.all_weeks,
            r.mode.mode,
        )
        groups.setdefault(ident, []).append(i)
    into: dict[int, int] = {}
    units: dict[int, list[int]] = {}
    for idx in groups.values():
        by_years: dict[tuple[int, ...], list[int]] = {}
        for i in idx:
            by_years.setdefault(tuple(rows[i].class_years), []).append(i)
        if len(by_years) < 2:
            continue
        for k in range(max(len(v) for v in by_years.values())):
            unit = sorted(v[k] for v in by_years.values() if k < len(v))
            if len(unit) < 2:
                continue
            units[unit[0]] = unit
            for j in unit[1:]:
                into[j] = unit[0]
    return into, units


def _join_notes(r: PlanningRow) -> str | None:
    parts = [
        p
        for p in (
            r.notes,
            r.day.note,
            r.weeks.note,
            r.venue.notes if r.venue.same_room_as else None,
            r.venue.alternatives_note(),
            n.venue_note(r.definitive),
        )
        if p
    ]
    return " | ".join(dict.fromkeys(parts)) or None
