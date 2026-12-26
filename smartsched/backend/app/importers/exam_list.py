"""Importer for shape B: exam planning request lists (`… Final Planlama Listesi.xlsx`)."""

from __future__ import annotations

import hashlib
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import date as date_
from datetime import datetime, time
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.safe_files import run_isolated
from app.importers import normalize as n
from app.importers.catalog import Catalog
from app.importers.identity import TIME_SHADOW, plain
from app.importers.planning_list import _META, _merge, conflict_outcome
from app.importers.preference_rules import TextCell, sync_text_preferences
from app.importers.report import ImportReport
from app.importers.settings import importer_settings
from app.importers.xlsx import iter_sheet_rows, map_headers, row_dict, sheet_title
from app.models import AuditEvent, ExamRequest, ImportedSnapshot, ImportJob

HEADER_SPEC: dict[str, list[str]] = {
    "faculty": ["fakülte"],
    "program": ["bölüm/program", "program"],
    "class_year": ["=sınıf", "sınıf"],
    "code": ["ders kodu"],
    "name": ["ders adı"],
    "enrolment": ["öğr. sayısı", "öğrenci sayısı"],
    "instructor": ["öğretim elemanı"],
    "date": ["sınav tarihi", "tarih"],
    "start": ["başlangıç"],
    "end": ["bitiş"],
    "venue": ["yapılacağı yer", "talep"],
    "definitive": ["kesinleşen"],
    "on_campus": ["kampüste"],
    "no_exam": ["yapılmayacak"],
}


@dataclass
class ExamRow:
    row: int
    raw: dict[str, Any]
    course_code: str | None
    course_name: str | None
    faculty: str | None
    program: str | None
    class_years: list[int]
    enrolment: int | None
    instructor: str | None
    date: date_ | None
    date_end: date_ | None
    start_time: time | None
    end_time: time | None
    periods: n.PeriodRange
    venue: n.VenueRequest
    definitive: n.DefinitiveParse
    on_campus_written: bool
    no_exam: bool
    needs_room: bool
    warnings: list[str] = field(default_factory=list)

    @property
    def merge_key(self) -> str | None:
        if not self.course_code or self.date is None or self.start_time is None:
            return None
        # BİF 111 and BIF 111, SYS 18 and SYS 018 on the same slot are one exam (dotted/undotted I, leading
        # zeros typed inconsistently)
        code = n.course_key(self.course_code)
        return f"{code}:{self.date.isoformat()}:{self.start_time:%H%M}"

    @property
    def fingerprint(self) -> str:
        parts = [
            self.course_code or "",
            n.tr_casefold(self.program or ""),
            ",".join(map(str, self.class_years)),
            str(self.date),
            str(self.start_time),
            str(self.end_time),
            n.tr_casefold(self.instructor or ""),
        ]
        return hashlib.sha1("|".join(parts).encode("utf-8")).hexdigest()[:16]


@dataclass
class ParsedExamList:
    rows: list[ExamRow]
    rows_total: int
    skipped: list[tuple[int, str, str | None]]
    headers: list[str | None] = field(default_factory=list)
    sheet_name: str | None = None


def parse_exam_row(
    row: int,
    values: tuple[Any, ...],
    mapping: dict[str, int],
    headers: list[str | None],
    non_room_venues: list[str] | tuple[str, ...] | None = None,
) -> ExamRow | tuple[str, str | None]:
    def g(k: str) -> Any:
        idx = mapping.get(k)
        return values[idx] if idx is not None and idx < len(values) else None

    code, code_warning = n.canon_course_code_loose(g("code"), g("name"))
    if code is None:
        # an empty code cell is a meeting, a UZEM / staj note or an exam without a course (info); a written but
        # unreadable code a warning (owner report 2026-11-02 item 5)
        raw_code = n.clean_text(g("code"))
        return ("unreadable course code" if raw_code else "no course code", raw_code or n.clean_text(g("name")))
    warnings: list[str] = [code_warning] if code_warning else []
    d, d_end = n.parse_date_range(g("date"))
    start = n.parse_time(g("start"))
    end = n.parse_time(g("end"))
    periods = n.exam_periods(start, end) if (start and end) else n.PeriodRange(None, None)  # never moved
    if start and end:
        warnings.extend(periods.warnings)
    raw_date = n.clean_text(g("date"))
    if raw_date and d is None:
        warnings.append(f"unparseable exam date {raw_date!r}")
    if d_end:
        warnings.append(f"exam date range {d}..{d_end}; using first day")
    enrolment, enrol_warning = n.parse_enrolment(g("enrolment"))
    if enrol_warning:
        warnings.append(enrol_warning)
    venue = n.parse_venue_request(g("venue"))
    definitive = n.parse_definitive_rooms(g("definitive"), non_room_venues)
    no_exam = n.clean_text(g("no_exam")) is not None
    on_campus = n.clean_text(g("on_campus")) is not None
    needs_room = not no_exam
    if definitive.status in {"NO_ROOM", "CANCELLED"} or venue.needs_room is False:
        needs_room = False
    if definitive.status == "ROOMS":
        needs_room = True
    if raw_date and n.tr_casefold(raw_date) in {"uzem", "yok", "online"}:
        needs_room = False
    return ExamRow(
        row=row,
        raw=row_dict(headers, values),
        course_code=code,
        course_name=n.clean_text(g("name")),
        faculty=n.clean_text(g("faculty")),
        program=n.clean_text(g("program")),
        class_years=n.parse_class_year(g("class_year")),
        enrolment=enrolment,
        instructor=n.clean_text(g("instructor")),
        date=d,
        date_end=d_end,
        start_time=start,
        end_time=end,
        periods=periods,
        venue=venue,
        definitive=definitive,
        on_campus_written=on_campus,
        no_exam=no_exam,
        needs_room=needs_room,
        warnings=warnings,
    )


def parse_exam_list(
    path: str | Path, sheet: str | int = 0, non_room_venues: list[str] | tuple[str, ...] | None = None
) -> ParsedExamList:
    headers, rows = iter_sheet_rows(path, sheet)
    mapping = map_headers(headers, HEADER_SPEC)
    missing = [k for k in ("code", "date", "start") if k not in mapping]
    if missing:
        from app.importers.detect import WrongFileError

        raise WrongFileError.build("exam-list", headers, missing)
    parsed: list[ExamRow] = []
    skipped: list[tuple[int, str, str | None]] = []
    total = 0
    for row, values in rows:
        total += 1
        res = parse_exam_row(row, values, mapping, headers, non_room_venues)
        if isinstance(res, tuple):
            skipped.append((row, res[0], res[1]))
        else:
            parsed.append(res)
    return ParsedExamList(parsed, total, skipped, headers, sheet_title(path, sheet))


async def import_exam_list(
    session: AsyncSession,
    path: str | Path,
    term_code: str,
    *,
    filename: str | None = None,
    term_name: str | None = None,
    term_kind: str = "FINAL",
    on_conflict: str = "keep",
    choices: Mapping[str, str] | None = None,
) -> ImportReport:
    """Import / re-import an exam list. Rows are matched by ``source_key``; what an admin edited since the previous
    import (an ``imported_snapshots`` row ``entity = exam`` holds the imported values, written by every import) is
    kept, also an archived row. A field the file changed too is a conflict: kept (``on_conflict="keep"``) or taken
    (``"take"``), listed in ``extra.conflicts`` with the admin's, the file's and the previous import's value (RF-06,
    as the planning list does). Rows that left the file are archived, never deleted; an import-archived row comes back
    when the file has it again."""
    if on_conflict not in ("keep", "take"):
        raise ValueError("on_conflict must be keep or take")
    take = on_conflict == "take"
    report = ImportReport(kind="exam-list", filename=filename or Path(path).name, term_code=term_code)
    settings = importer_settings()
    # off the event loop, memory-capped child
    parsed = await run_isolated(parse_exam_list, path, non_room_venues=settings.non_room_venues)
    report.rows_total = parsed.rows_total
    for row, reason, detail in parsed.skipped:
        report.skip(row, reason, detail)
    cat = Catalog(session, report)
    term = await cat.term(term_code, name=term_name, kind=term_kind, week_count=3)
    existing = {
        e.source_key: e
        for e in (await session.execute(select(ExamRequest).where(ExamRequest.term_id == term.id))).scalars()
    }
    for r in parsed.rows:
        # rooms named only in a later row's definitive column must exist before earlier rows resolve their
        # requested venue, or a second import of the same file "changes" those rows (as the planning list does)
        await cat.room_ids(r.definitive.room_codes, create=True)
    snaps = await _exam_snapshots(session, [e.id for e in existing.values()])
    # RF-15: rows imported before RF-06 have no (or only partial) stored import values: rebuilt from the audit log
    evidence = await _edit_evidence(
        session, term_code, [e.id for e in existing.values() if not _complete(snaps.get(e.id))]
    )
    rebuilt = {"from_audit": 0, "edited_unknown": 0}
    conflicts: list[dict[str, Any]] = []
    unchanged = 0
    to_snapshot: list[tuple[ExamRequest, dict[str, Any]]] = []
    seen_fp: dict[str, int] = {}
    seen_keys: set[str] = set()
    merge_groups: dict[str, int] = {}
    venue_rows = 0
    text_rows: list[tuple[ExamRequest, ExamRow]] = []
    partial_rows = 0
    for r in parsed.rows:
        for w in r.warnings:
            # owner report 2026-11-02 item 5: an exam's written time that covers a period only partly is expected
            # (exam lists are not on the period grid; the exam keeps its time and occupies every period it touches):
            # info, summed up in one line, not a warning
            if w in r.periods.warnings and r.periods.partial:
                report.note(w, r.row)
                partial_rows += 1
            else:
                report.warn(w, r.row)
        if r.definitive.venue:
            venue_rows += 1
            report.warn(n.venue_warning(r.definitive), r.row)
        faculty = await cat.faculty(r.faculty)
        program = await cat.program(r.program, faculty)
        await cat.course(r.course_code or "", name=r.course_name)
        # owner report 2026-11-02 item 5: the exam's instructors join the catalog (as the planning list's do; the
        # exam row keeps its text). A value that names no person ("UZEM") is not an instructor. Names never logged.
        for person in n.split_person_names(r.instructor):
            if n.non_person_reason(person) is None:
                await cat.instructor(person)
        occ = seen_fp.get(r.fingerprint, 0)
        seen_fp[r.fingerprint] = occ + 1
        key = f"EX:{term_code}:{r.fingerprint}#{occ}"
        seen_keys.add(key)
        mk = f"{term_code}:{r.merge_key}" if r.merge_key else None
        if mk:
            merge_groups[mk] = merge_groups.get(mk, 0) + 1
        status = "PARSED"
        if r.definitive.status == "ROOMS":
            status = "LOCKED"
        elif r.needs_room and (r.date is None or r.periods.start_period is None):
            status = "NEEDS_REVIEW"
        fields: dict[str, Any] = dict(
            term_id=term.id,
            course_code=r.course_code,
            course_name=r.course_name,
            program_id=program.id if program else None,
            faculty_text=r.faculty,
            class_year=r.class_years[0] if r.class_years else None,
            class_years=r.class_years,
            enrolment=r.enrolment,
            instructor_text=r.instructor,
            date=r.date,
            date_end=r.date_end,
            start_time=r.start_time,
            end_time=r.end_time,
            start_period=r.periods.start_period,
            end_period=r.periods.end_period,
            requested_venue_text=r.venue.raw,
            requested_room_ids=await cat.room_ids(r.venue.room_codes, create=False),
            requested_building=r.venue.building,
            requested_room_count=r.venue.room_count,
            requested_min_capacity=r.venue.min_capacity,
            requested_tags=r.venue.tags,
            invigilators_requested=r.venue.invigilators,
            on_campus_written=r.on_campus_written,
            no_exam=r.no_exam,
            needs_room=r.needs_room,
            definitive_room_text=r.definitive.raw,
            definitive_room_ids=await cat.room_ids(r.definitive.room_codes, create=True),
            merge_key=mk,
            status=status,
            parse_warnings=r.warnings,
            notes=" | ".join(p for p in (r.venue.notes, r.venue.alternatives_note(), n.venue_note(r.definitive)) if p)
            or None,
            source_row=r.raw,
            source_key=key,
            source_row_index=r.row,
            archived=False,
        )
        ex = existing.get(key)
        if ex is None:
            ex = ExamRequest(**fields)
            session.add(ex)
            existing[key] = ex
            report.created["exam_requests"] += 1
            to_snapshot.append((ex, fields))
        else:
            if ex.status == "LOCKED" and status != "LOCKED":
                fields.pop("status")  # never downgrade a planner lock
            snap = snaps.get(ex.id)
            if ex.id in evidence:
                snap = _rebuild_snapshot(session, ex, fields, snap, evidence.pop(ex.id), rebuilt)
                if snap is not None:
                    snaps[ex.id] = snap
            ctx = {"entity": "exam", "id": ex.id, "row": r.row, "course": r.course_code}
            if snap is None:  # imported before RF-06 (no record of the imported values): the file applies
                changed = _merge(ex, fields, None, take, conflicts, ctx)
                to_snapshot.append((ex, fields))
            else:
                changed = _merge(ex, fields, snap, take, conflicts, ctx, choices)
                snap.values = {**_snapshot_values(fields), **(snap.values or {})}  # partial (AI / precheck) rows grow
            if changed:
                report.updated["exam_requests"] += 1
            else:
                unchanged += 1
        report.rows_imported += 1
        text_rows.append((ex, r))
    for skey, ex in existing.items():
        if skey and skey not in seen_keys and not ex.archived:
            ex.archived = True
            report.updated["exam_requests_archived"] += 1
            snap = snaps.get(ex.id)
            if snap is not None:  # the import archived it: when the file has the row again, the import restores it
                snap.values = {**(snap.values or {}), "archived": True}
    await session.flush()
    for ex, values in to_snapshot:
        session.add(ImportedSnapshot(entity="exam", entity_id=ex.id, values=_snapshot_values(values)))
    for c in conflicts:  # a field edited without a recorded old value has no previous import value to show
        if c.get("previous_import") == _UNKNOWN:
            c["previous_import"] = None
    report.extra["unchanged"] = {"exam_requests": unchanged}
    report.extra["rebuilt_import_values"] = rebuilt
    report.extra["conflicts_count"] = len(conflicts)
    report.extra["conflicts"] = conflicts[:500]
    report.extra["on_conflict"] = on_conflict
    if conflicts:
        report.warn(
            f"{len(conflicts)} field(s) edited by a planner were also changed by the file: "
            + conflict_outcome(conflicts)
        )
    # the venue cell's wishes the request fields cannot carry (avoid / building sets / features): soft rules
    # (preference_rules); furniture wishes without a room feature are reported as unparsed
    cols = map_headers(parsed.headers, HEADER_SPEC)
    vi = cols.get("venue")
    venue_col = str(parsed.headers[vi]).strip() if vi is not None and parsed.headers[vi] else "Sınavın Yapılacağı Yer"
    cells = [
        TextCell(
            ex.id,
            ex.source_key or str(ex.id),
            r.row,
            venue_col,
            r.venue.raw,
            False,
            bool(
                r.venue.room_codes or r.venue.min_capacity or r.venue.room_count or r.venue.tags or r.venue.invigilators
            ),
            tuple(r.venue.tags),
        )
        for ex, r in text_rows
        if r.venue.raw
    ]
    report.extra["preferences"] = await sync_text_preferences(
        session, term, cat, cells, origin="exam-list", kind="exam", filename=report.filename, sheet=parsed.sheet_name
    )
    await cat.finalize_rooms(lecture_side=False)
    if partial_rows:
        report.info.insert(
            0,
            f"{partial_rows} exam time(s) do not align with the period grid; each exam keeps its written time and "
            "occupies every period it overlaps (not moved): expected for exam lists",
        )
    report.extra["non_room_venues"] = venue_rows
    report.extra["merge_groups"] = len(merge_groups)
    report.extra["merged_rows"] = sum(c for c in merge_groups.values() if c > 1)
    await session.commit()
    return report


#: exam columns written by the import that are bookkeeping, not content (never in the snapshot, never a conflict)
_SNAPSHOT_SKIP = frozenset({*_META, "term_id"})


def _snapshot_values(fields: dict[str, Any]) -> dict[str, Any]:
    """The imported content of one exam row as ``imported_snapshots.values`` (times under ``_start_time`` /
    ``_end_time``, as the planning list keeps them)."""
    return {TIME_SHADOW.get(k, k): plain(v) for k, v in fields.items() if k not in _SNAPSHOT_SKIP}


#: RF-15: the import value of a field an admin edited without the old value in the audit log (never equal to a
#: real value, so the field counts as edited; shown as ``previous_import: null``)
_UNKNOWN: dict[str, str] = {"rf15": "unknown"}
#: audit entity types of exam edits: ``PUT /requests/exams/{id}`` (``exam_request.update``) and the catalogue's
#: ``exam.archive``
_EXAM_AUDIT_TYPES = ("exam_request", "exam")


def _complete(snap: ImportedSnapshot | None) -> bool:
    """Whether a stored snapshot holds every imported field (an RF-06 import writes all of them; the AI and precheck
    fixes before RF-06 wrote only the fields they changed)."""
    return snap is not None and "enrolment" in (snap.values or {}) and "archived" in (snap.values or {})


async def _previous_import_at(session: AsyncSession, term_code: str) -> datetime | None:
    """When the previous real (not preview) exam-list import of the term finished, or ``None`` (none recorded:
    seed / CLI imports before RF-08). An edit before it was already replaced by that import's file value."""
    jobs = (
        await session.execute(
            select(ImportJob.finished_at, ImportJob.summary).where(
                ImportJob.kind == "exam-list",
                ImportJob.term_code == term_code,
                ImportJob.status == "DONE",
                ImportJob.finished_at.is_not(None),
            )
        )
    ).all()
    done = [at for at, summary in jobs if not (summary or {}).get("dry_run")]
    return max(done) if done else None


async def _edit_evidence(session: AsyncSession, term_code: str, ids: list[int]) -> dict[int, dict[str, Any]]:
    """RF-15: for exam rows without complete stored import values, ``{exam id: {snapshot key: imported value}}``
    from the audit log's edit events since the previous import (the ``before`` value of the first edit of a field;
    :data:`_UNKNOWN` when the event did not record it). Rows without an edit event are not listed: the file applies
    to them, as before RF-06."""
    if not ids:
        return {}
    since = await _previous_import_at(session, term_code)
    out: dict[int, dict[str, Any]] = {}
    for i in range(0, len(ids), 500):
        q = (
            select(AuditEvent)
            .where(
                AuditEvent.entity_type.in_(_EXAM_AUDIT_TYPES),
                AuditEvent.entity_id.in_([str(x) for x in ids[i : i + 500]]),
                AuditEvent.action != "exam.create",
            )
            .order_by(AuditEvent.id)
        )
        if since is not None:
            q = q.where(AuditEvent.ts > since)
        for ev in (await session.execute(q)).scalars():
            if not str(ev.entity_id or "").isdigit():
                continue
            before = ev.before if isinstance(ev.before, dict) else {}
            if isinstance(ev.diff, dict) and ev.diff:
                changed = {k: v[0] for k, v in ev.diff.items() if isinstance(v, list | tuple) and len(v) == 2}
            else:
                after = ev.after if isinstance(ev.after, dict) else {}
                changed = {k: before.get(k, _UNKNOWN) for k in after if before.get(k, _UNKNOWN) != after[k]}
            seen = out.setdefault(int(str(ev.entity_id)), {})
            for k, old in changed.items():
                key = TIME_SHADOW.get(k, k)
                if key not in seen:  # the first edit's old value is the imported one
                    seen[key] = _audit_plain(k, old)
    return {k: v for k, v in out.items() if v}


def _audit_plain(field: str, value: Any) -> Any:
    """An audit log value in the snapshot's form (times ``HH:MM``; the rest is already JSON)."""
    if value is _UNKNOWN or value is None:
        return value
    if field in TIME_SHADOW and isinstance(value, str):
        t = n.parse_time(value)
        return plain(t) if t is not None else value
    return value


def _rebuild_snapshot(
    session: AsyncSession,
    ex: ExamRequest,
    fields: dict[str, Any],
    snap: ImportedSnapshot | None,
    evidence: dict[str, Any],
    counts: dict[str, int],
) -> ImportedSnapshot | None:
    """The import values of a row imported before RF-06: a field an admin edited (``evidence``) has its imported
    value from the audit log; every other field its current value (nothing says it was edited). Values already
    stored (a partial AI / precheck snapshot) win. The merge then keeps the edits and reports conflicts."""
    file_keys = _snapshot_values(fields).keys()
    edited = {k: v for k, v in evidence.items() if k in file_keys}
    if not edited:  # only columns the file does not carry were edited: the file applies, as before
        return snap
    current = {TIME_SHADOW.get(k, k): plain(getattr(ex, k)) for k in fields if k not in _SNAPSHOT_SKIP}
    values = {k: edited.get(k, current.get(k)) for k in file_keys}
    counts["edited_unknown" if any(v == _UNKNOWN for v in edited.values()) else "from_audit"] += 1
    if snap is None:
        snap = ImportedSnapshot(entity="exam", entity_id=ex.id, values={})
        session.add(snap)
    snap.values = {**values, **(snap.values or {})}
    return snap


async def _exam_snapshots(session: AsyncSession, ids: list[int]) -> dict[int, ImportedSnapshot]:
    out: dict[int, ImportedSnapshot] = {}
    for i in range(0, len(ids), 500):
        q = select(ImportedSnapshot).where(
            ImportedSnapshot.entity == "exam", ImportedSnapshot.entity_id.in_(ids[i : i + 500])
        )
        for row in (await session.execute(q)).scalars():
            out[row.entity_id] = row
    return out
