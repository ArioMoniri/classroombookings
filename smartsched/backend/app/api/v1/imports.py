from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import DB, CurrentAccess, Planner, forbidden, require_permission
from app.core import kvkk_guard, safe_files
from app.core.db import get_session_factory
from app.importers.detect import WrongFileError
from app.importers.report import ImportReport
from app.models import ImportJob, User
from app.schemas.messages import Refusal, problem
from app.schemas.names import TERM_CODE, clean_name
from app.schemas.runs import ImportJobOut
from app.services import audit, import_jobs, import_undo, term_lock
from app.workers.queue import JobState, get_queue, worker_id

router = APIRouter(prefix="/imports", tags=["imports"])
log = logging.getLogger(__name__)


def _job_files(job_id: int) -> list[Path]:
    return import_jobs.job_files(job_id)


def _cleanup(job_id: int) -> None:
    """Remove the uploaded files of a job (failed or refused imports keep nothing on disk)."""
    import_jobs.remove_files(job_id)


async def _save_upload(db: DB, job: ImportJob, file: UploadFile, *, full_load: bool = False) -> Path:
    """Stream the upload to disk with the size cap and pre-inspect OOXML containers (review B1). A refused
    file is deleted, its job marked FAILED and the client gets 413 / 400."""
    target = import_jobs.file_target(job.id, file.filename)
    try:
        await safe_files.save_upload(file, target)
    except safe_files.UnsafeFileError as exc:
        _cleanup(job.id)
        job.status, job.error, job.finished_at = "FAILED", exc.message, utcnow()
        await db.commit()
        raise HTTPException(exc.status, exc.message) from exc
    return await _check_saved(db, job, target, file.filename, full_load=full_load)


async def _save_bytes(db: DB, job: ImportJob, filename: str, data: bytes, *, full_load: bool = False) -> Path:
    """A file handed over by the helper (HB-23b ``upload_token``): written to the job's own target, then the same
    pre-inspection and KVKK guard as an upload."""
    target = import_jobs.file_target(job.id, filename)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    return await _check_saved(db, job, target, filename, full_load=full_load)


async def _check_saved(db: DB, job: ImportJob, target: Path, filename: str | None, *, full_load: bool) -> Path:
    try:
        await safe_files.precheck_upload(target, filename, full_load=full_load)
    except safe_files.UnsafeFileError as exc:
        _cleanup(job.id)
        job.status, job.error, job.finished_at = "FAILED", exc.message, utcnow()
        await db.commit()
        raise HTTPException(exc.status, exc.message) from exc
    try:
        # KVKK guard of recording / test stacks (FIX-J E2EA-F01): no raw seed workbook, no unmasked names
        kvkk_guard.check(target.read_bytes(), filename)
    except kvkk_guard.KvkkRefused as exc:
        _cleanup(job.id)
        job.status, job.error, job.finished_at = "FAILED", exc.message_tr, utcnow()
        await db.commit()
        raise problem(422, exc.code, exc.message_tr, exc.message_en) from exc
    return target


#: how long a queued import waits for another writer of its term (term_lock) before it fails
IMPORT_LOCK_WAIT_S = 900.0


def locked_409(exc: term_lock.TermLocked) -> HTTPException:
    """409 for a term another writer holds (P19-03): the holder and since when, in Turkish and English."""
    err = term_lock.http_error(exc)
    detail = dict(err.detail) if isinstance(err.detail, dict) else {"message": str(exc)}
    since = f" ({exc.since:%Y-%m-%d %H:%M} UTC'den beri)" if exc.since else ""
    term = exc.key.split(":", 1)[-1]
    detail["message_tr"] = (
        f"{term} dönemi şu anda kilitli: {exc.holder or 'başka bir işlem'}{since} bu dönemin verisini yazıyor. "
        "İşlem bitince yeniden deneyin."
    )
    return HTTPException(409, detail)


async def _refuse_if_locked(term_code: str) -> None:
    """A request handler's early 409 when the term is being written (the job itself also waits for the lock)."""
    try:
        await term_lock.assert_unlocked(term_lock.term_key(term_code))
    except term_lock.TermLocked as exc:
        raise locked_409(exc) from exc


async def _run_recorded(session: AsyncSession, job: ImportJob, run: Any) -> ImportReport:
    """The real import, with the journal ``POST /imports/{id}/undo`` needs. A journal that cannot be kept never fails
    the import: that import then has no undo."""
    if job.kind not in import_undo.WORKBOOK_KINDS:
        report: ImportReport = await run(session)
        await import_undo.forget(session)
        await session.commit()
        return report
    journal = import_undo.Journal().attach(session)
    try:
        report = await run(session)
    finally:
        journal.detach(session)
    try:
        await import_undo.store(session, job.id, journal)
    except Exception:
        log.exception("import job %s: the undo journal could not be stored", job.id)
        await session.rollback()
        await import_undo.forget(session)
        await session.commit()
    return report


async def _start_job(
    db: DB,
    job: ImportJob,
    run: Any,
    *,
    term_code: str | None = None,
    dry_run: bool = False,
    upload: tuple[str | None, Path] | None = None,
) -> ImportJob:
    """Queue the import. With ``term_code`` the job holds that term's write lock (``term_lock``) for the whole
    import - the API's early check and the worker share the one lock row, so two imports of a term never write
    at once; the lock's heartbeat extends it while a long workbook is parsed, and it is released in ``finally``
    (also when the import fails). ``dry_run`` (RF-06): the importer runs in a transaction that is rolled back and
    the job's summary carries the report and ``diff``; no lock (nothing is written), the file is kept for apply."""
    factory = get_session_factory()

    async def body(progress: Any) -> dict[str, Any]:
        progress("importing", 10)
        try:
            if dry_run:
                async with factory() as session:
                    out = await import_jobs.run_preview(session, run)
                    if upload is not None:
                        # PER-F04 (fix-h-2026-10-18): the season and year the file names against the target term
                        from app.services.import_term_check import term_check

                        out |= await term_check(session, term_code=term_code, filename=upload[0], path=upload[1])
                    return out
            if term_code is None:
                async with factory() as session:
                    report: ImportReport = await _run_recorded(session, job, run)
            else:
                progress("waiting for the term lock", 5)
                async with term_lock.term_write_lock(
                    term_lock.term_key(term_code), f"import:{job.id} {job.kind}", wait_s=IMPORT_LOCK_WAIT_S
                ):
                    progress("importing", 10)
                    async with factory() as session:
                        report = await _run_recorded(session, job, run)
        except WrongFileError as exc:
            _cleanup(job.id)
            async with factory() as session:  # the "import it as ..." offer of the import screen (M-20)
                row = await session.get(ImportJob, job.id)
                if row is not None:
                    row.summary = {**(row.summary or {}), "detected_kind": exc.detected, "expected_kind": exc.expected}
                    await session.commit()
            raise ValueError(str(exc)) from exc
        except term_lock.TermLocked as exc:
            _cleanup(job.id)
            raise ValueError(locked_409(exc).detail["message"]) from exc  # type: ignore[index]
        except safe_files.UnsafeFileError as exc:
            _cleanup(job.id)
            raise ValueError(exc.message) from exc
        except Exception:
            _cleanup(job.id)  # failed imports keep no workbook on disk (review MINOR 1)
            raise
        return report.to_dict()

    async def on_status(st: JobState) -> None:
        async with factory() as session:
            row = await session.get(ImportJob, job.id)
            if row is None:
                return
            row.status = {"RUNNING": "RUNNING", "DONE": "DONE", "FAILED": "FAILED"}.get(st.status, st.status)
            if st.result:
                row.summary = import_jobs.merged_summary(row.summary, st.result)
            if st.error:
                # short and path-free; the traceback is in the server log under the job key
                row.error = f"import job {job.id} failed: {st.error} (details in the server log)"
            if st.finished_at:
                row.finished_at = st.finished_at.replace(tzinfo=None)
            if row.status in {"DONE", "FAILED"}:
                await import_jobs.audit_run(session, row)  # RF-08: who imported what, and how it ended
            await session.commit()

    get_queue().enqueue(f"import:{job.id}", body, on_status=on_status)
    return job


async def _new_job(
    db: DB,
    kind: str,
    filename: str | None,
    term_code: str | None,
    user: User | None = None,
    *,
    params: dict[str, Any] | None = None,
    dry_run: bool = False,
    preview_of: int | None = None,
    source: str = "upload",
) -> ImportJob:
    """The job row: who imports (RF-08: ``created_by_id`` + ``actor``), the importer's parameters (an apply of a
    preview reuses them) and, for a preview, ``dry_run`` / ``applied_job_id``."""
    summary: dict[str, Any] = {"worker": worker_id(), "source": source, "params": params or {}}
    if dry_run:
        summary |= {"dry_run": True, "applied_job_id": None}
    if preview_of is not None:
        summary["preview_of"] = preview_of
    job = ImportJob(
        kind=kind,
        filename=filename,
        term_code=term_code,
        status="QUEUED",
        summary=summary,
        created_by_id=user.id if user is not None else None,
        actor="user" if user is not None else "system",
    )
    db.add(job)
    await db.commit()
    await db.refresh(job)
    return job


def _runner(kind: str, path: Path, filename: str | None, term_code: str | None, params: dict[str, Any]) -> Any:
    """The importer call of one job kind (an upload and the apply of its preview run the same call)."""
    term = term_code or ""  # the term-scoped kinds always carry one (a Form field of their upload)
    if kind == "planning-list":
        from app.importers.planning_list import import_planning_list

        return lambda s: import_planning_list(
            s,
            path,
            term,
            filename=filename,
            week_count=int(params.get("week_count") or 14),
            on_conflict=str(params.get("on_conflict") or "keep"),
            choices=params.get("conflict_choices"),
        )
    if kind == "exam-list":
        from app.importers.exam_list import import_exam_list

        return lambda s: import_exam_list(
            s,
            path,
            term,
            filename=filename,
            on_conflict=str(params.get("on_conflict") or "keep"),
            choices=params.get("conflict_choices"),
        )
    if kind == "weekly-grid":
        from app.importers.weekly_grid import import_weekly_grid

        return lambda s: import_weekly_grid(
            s, path, term, year=int(params["year"]), filename=filename, term_kind=params.get("term_kind")
        )
    if kind == "room-master":
        from app.importers.room_master import import_room_master

        return lambda s: import_room_master(s, path, filename=filename)
    raise HTTPException(400, f"{kind} imports have no preview")


@dataclass
class Incoming:
    """One file of an import request: an upload, or a file the helper handed over (``upload_token``, HB-23b)."""

    filename: str | None
    upload: UploadFile | None = None
    data: bytes | None = None
    #: a checked, not yet consumed hand-over (consumed by :func:`_resolve` after the endpoint's own checks)
    token: str | None = None
    request: Request | None = None
    user: User | None = None

    @property
    def source(self) -> str:
        return "upload" if self.upload is not None else "helper"


async def _resolve(item: Incoming) -> Incoming:
    """Consume a hand-over token once everything else passed (permission, term lock); 410 when it was used."""
    if item.token is None or item.data is not None:
        return item
    from app.api.v1.helper_files import take

    assert item.request is not None and item.user is not None
    _ext, item.data, _meta = await take(item.request, item.user, item.token)
    return item


def _exactly_one() -> HTTPException:
    return problem(
        422,
        "file_or_token",
        "Bir dosya ya da yardımcıdan gelen dosya gönderin (ikisi birden değil).",
        "Send either a file or the helper's upload_token (not both).",
    )


async def incoming(
    request: Request, user: User, file: UploadFile | None, upload_token: str | None, filename: str | None
) -> Incoming:
    """``file`` or ``upload_token``, exactly one. The token is checked here (403 another person / session, 410
    used / expired) and consumed by :func:`_resolve` after the endpoint's own checks; the stored name is the
    browser's ``filename`` when sent, else ``helper-<sha12>.<ext>``."""
    if (file is None) == (not upload_token):
        raise _exactly_one()
    if file is not None:
        return Incoming(file.filename, upload=file)
    from app.api.v1.helper_files import handed_name, look

    ext, meta = look(request, user, str(upload_token))  # owner, session and expiry now; consumed later
    return Incoming(handed_name(meta, ext, filename), token=str(upload_token), request=request, user=user)


async def _store(db: DB, job: ImportJob, item: Incoming, *, full_load: bool = False) -> Path:
    if item.upload is not None:
        return await _save_upload(db, job, item.upload, full_load=full_load)
    assert item.data is not None and item.filename is not None
    return await _save_bytes(db, job, item.filename, item.data, full_load=full_load)


async def _upload_job(
    db: DB,
    user: User,
    kind: str,
    item: Incoming,
    term_code: str | None,
    params: dict[str, Any],
    *,
    dry_run: bool,
    full_load: bool = False,
) -> ImportJob:
    if term_code is not None:
        try:
            term_code = clean_name(term_code, TERM_CODE)  # an unknown code makes a term (FL-R17-ADM-001)
        except Refusal as exc:
            raise problem(422, exc.code, exc.tr, exc.en, field="term_code") from exc
        if not dry_run:
            await _refuse_if_locked(term_code)
    item = await _resolve(item)
    job = await _new_job(db, kind, item.filename, term_code, user, params=params, dry_run=dry_run, source=item.source)
    path = await _store(db, job, item, full_load=full_load)
    run = _runner(kind, path, item.filename, term_code, params)
    return await _start_job(db, job, run, term_code=term_code, dry_run=dry_run, upload=(item.filename, path))


@router.post("/planning-list", response_model=ImportJobOut, status_code=202)
async def import_planning(
    request: Request,
    db: DB,
    user: Planner,
    file: UploadFile | None = File(None),
    term_code: str = Form(...),
    week_count: int = Form(14),
    on_conflict: str = Form("keep", pattern="^(keep|take)$"),
    dry_run: bool = Form(False),
    upload_token: str | None = Form(None, max_length=2000),
    filename: str | None = Form(None, max_length=255),
) -> ImportJob:
    """Re-imports keep planner edits of fields the file also changed (``on_conflict=keep``, reported in
    ``summary.extra.conflicts``) or apply the file (``take``).
    ``dry_run=true``: a preview (RF-06), see ``POST /imports/{id}/apply``.
    ``upload_token`` (HB-23b): the file the helper read, instead of ``file`` (``summary.source = "helper"``)."""
    item = await incoming(request, user, file, upload_token, filename)
    params = {"week_count": week_count, "on_conflict": on_conflict}
    return await _upload_job(db, user, "planning-list", item, term_code, params, dry_run=dry_run)


@router.post("/exam-list", response_model=ImportJobOut, status_code=202)
async def import_exams(
    request: Request,
    db: DB,
    user: Planner,
    file: UploadFile | None = File(None),
    term_code: str = Form(...),
    on_conflict: str = Form("keep", pattern="^(keep|take)$"),
    dry_run: bool = Form(False),
    upload_token: str | None = Form(None, max_length=2000),
    filename: str | None = Form(None, max_length=255),
) -> ImportJob:
    """Re-imports keep admin edits and archived rows (RF-06); a field the file changed too is a conflict, kept
    (``on_conflict=keep``) or taken (``take``) and listed in ``summary.extra.conflicts``.
    ``dry_run=true``: a preview (RF-06), see ``POST /imports/{id}/apply``."""
    item = await incoming(request, user, file, upload_token, filename)
    return await _upload_job(db, user, "exam-list", item, term_code, {"on_conflict": on_conflict}, dry_run=dry_run)


@router.post("/weekly-grid", response_model=ImportJobOut, status_code=202)
async def import_grid(
    request: Request,
    db: DB,
    user: Planner,
    file: UploadFile | None = File(None),
    term_code: str = Form(...),
    year: int = Form(...),
    term_kind: str | None = Form(None),
    dry_run: bool = Form(False),
    upload_token: str | None = Form(None, max_length=2000),
    filename: str | None = Form(None, max_length=255),
) -> ImportJob:
    """A term's room board; weeks an admin edited keep their kind and label (RF-06).
    ``dry_run=true``: a preview (RF-06), see ``POST /imports/{id}/apply``."""
    item = await incoming(request, user, file, upload_token, filename)
    params = {"year": year, "term_kind": term_kind}
    return await _upload_job(db, user, "weekly-grid", item, term_code, params, dry_run=dry_run, full_load=True)


RoomsEditor = Annotated[User, Depends(require_permission("planning.edit", "setup.rooms"))]
_ROOM_MASTER_TYPES = (".csv", ".txt", ".xlsx", ".xlsm")


@router.post("/room-master", response_model=ImportJobOut, status_code=202)
async def import_room_master_endpoint(
    request: Request,
    db: DB,
    user: RoomsEditor,
    file: UploadFile | None = File(None),
    dry_run: bool = Form(False),
    upload_token: str | None = Form(None, max_length=2000),
    filename: str | None = Form(None, max_length=255),
) -> ImportJob:
    """The room master (``code, capacity, exam_capacity, tags, building, floor, bookable[, notes]``) as CSV
    (UTF-8 or Windows-1254, ``;`` or ``,``) or ``.xlsx`` (first sheet).  Values it sets are never overwritten
    by a later workbook import.  Needs ``planning.edit`` or ``setup.rooms``.
    ``dry_run=true``: a preview (RF-06), see ``POST /imports/{id}/apply``."""
    item = await incoming(request, user, file, upload_token, filename)
    if not (item.filename or "").lower().endswith(_ROOM_MASTER_TYPES):
        raise HTTPException(400, "the room master must be a .csv or .xlsx file")
    return await _upload_job(db, user, "room-master", item, None, {}, dry_run=dry_run)


class ApplyIn(BaseModel):
    #: planning / exam lists: override the preview's choice (``keep`` the admins' edits or ``take`` the file)
    on_conflict: Literal["keep", "take"] | None = None
    #: single conflicts answered otherwise: the ``choice`` key of a conflict in the preview's diff -> keep / take
    choices: dict[str, Literal["keep", "take"]] = Field(default_factory=dict, max_length=1000)


@router.post("/{job_id}/apply", response_model=ImportJobOut, status_code=202)
async def apply_preview(job_id: int, body: ApplyIn, db: DB, access: CurrentAccess) -> ImportJobOut:
    """RF-06: import the file of a finished preview (``dry_run``) with its parameters, once. The new job records
    ``summary.preview_of``; the preview records ``summary.applied_job_id``. Same permissions as the upload."""
    preview = await db.get(ImportJob, job_id)
    if preview is None:
        raise HTTPException(404, "import job not found")
    allowed = "planning.edit" in access.perms or (preview.kind == "room-master" and "setup.rooms" in access.perms)
    if not allowed:
        raise forbidden("planning.edit")
    summary = dict(preview.summary or {})
    if not summary.get("dry_run"):
        raise problem(409, "not_a_preview", "Bu içe aktarma bir önizleme değil.", "this import job is not a preview")
    if summary.get("applied_job_id"):
        raise problem(
            409,
            "preview_already_applied",
            "Bu önizleme zaten uygulandı.",
            "this preview was applied already",
            applied_job_id=summary["applied_job_id"],
        )
    if preview.status != "DONE":
        raise problem(409, "preview_not_ready", "Önizleme henüz hazır değil.", "the preview has not finished")
    files = _job_files(preview.id)
    if not files:
        raise problem(
            410,
            "preview_file_gone",
            "Önizlemenin dosyası artık yok; dosyayı yeniden yükleyin.",
            "the previewed file is no longer stored; upload it again",
        )
    params = dict(summary.get("params") or {})
    if body.on_conflict is not None:
        params["on_conflict"] = body.on_conflict
    if body.choices:
        params["conflict_choices"] = dict(body.choices)
    if preview.term_code is not None:
        await _refuse_if_locked(preview.term_code)
    job = await _new_job(
        db, preview.kind, preview.filename, preview.term_code, access.user, params=params, preview_of=preview.id
    )
    path = import_jobs.keep_file(job.id, files[0], preview.filename)
    preview.summary = {**summary, "applied_job_id": job.id}
    await db.commit()
    run = _runner(job.kind, path, preview.filename, preview.term_code, params)
    await _start_job(db, job, run, term_code=preview.term_code)
    return _out(job, access, await _names(db, [job]))


UNDO_REFUSALS = {
    "not_last_import": (
        "Yalnızca son içe aktarma geri alınabilir.",
        "Only the last import can be undone.",
    ),
    "import_running": (
        "Bir içe aktarma sürüyor; bitince yeniden deneyin.",
        "An import is running; try again when it has finished.",
    ),
    "bookings_moved": (
        "Bu içe aktarma rezervasyonları başka dersliğe taşıdı; geri alınamaz. Rezervasyonları takvimden düzenleyin.",
        "This import moved bookings to another room, so it cannot be undone. Edit the bookings in the calendar.",
    ),
    "later_edits": (
        "İçe aktarmadan sonra bu veriler üzerinde çalışılmış; geri alınırsa bu değişiklikler kaybolur.",
        "Somebody worked on this data after the import; undoing it would lose those changes.",
    ),
}


@router.post("/{job_id}/undo", response_model=ImportJobOut)
async def undo_import(job_id: int, db: DB, access: CurrentAccess) -> ImportJobOut:
    """Take the last workbook import back: its new rows go, changed and deleted rows get their old values. Refused
    with 409 and nothing changed when later work would be lost (``code=later_edits``; ``blocked`` lists the rows with
    ``reason`` changed / removed / in_use). Same permissions as the import."""
    job = await db.get(ImportJob, job_id)
    if job is None:
        raise HTTPException(404, "import job not found")
    if not ("planning.edit" in access.perms or (job.kind == "room-master" and "setup.rooms" in access.perms)):
        raise forbidden("planning.edit")
    try:
        if job.term_code is None:
            await import_undo.undo(db, job, access.user)
        else:
            async with term_lock.term_write_lock(term_lock.term_key(job.term_code), f"import undo:{job.id}"):
                await import_undo.undo(db, job, access.user)
    except term_lock.TermLocked as exc:
        raise locked_409(exc) from exc
    except import_undo.UndoBlocked as exc:
        tr, en = UNDO_REFUSALS[exc.code]
        raise problem(409, exc.code, tr, en, blocked=exc.blocked, blocked_total=exc.total) from exc
    await db.refresh(job)
    return _out(job, access, await _names(db, [job]))


@router.post("/crbs", response_model=ImportJobOut, status_code=202)
async def import_crbs_endpoint(
    request: Request,
    db: DB,
    user: Planner,
    dsn: str | None = Form(None),
    files: list[UploadFile] = File(default=[]),
    upload_token: str | None = Form(None),
    upload_tokens: list[str] = Form(default=[], description="deprecated alias of upload_token (at most one)"),
) -> ImportJob:
    """Either a MySQL DSN (``mysql://user:pass@host/db``) or one or more SQL dump files. A live DSN is for
    planning admins and allow-listed hosts only (``crbs_dsn.check_dsn``, review D16); dumps never connect.
    ``upload_token`` (HB-23b / HB-23d N5): the one dump the helper read (a person has one live stage at a time).
    The token is checked first, the DSN rules next, and the token is consumed only after both passed."""
    from app.api.v1.helper_files import one_token
    from app.importers.crbs_legacy import import_crbs
    from app.services import crbs_dsn

    token = one_token(upload_token, upload_tokens)
    if not dsn and not files and not token:
        raise HTTPException(400, "provide a dsn or SQL dump files")
    if dsn and token:
        raise problem(
            422,
            "dsn_or_token",
            "Bağlantı adresi (DSN) ile yardımcıdan gelen dosya birlikte gönderilemez; birini seçin.",
            "Send either a connection address (DSN) or the helper's file, not both.",
        )
    handed = await incoming(request, user, None, token, None) if token else None  # owner, session, expiry
    if dsn:
        await crbs_dsn.check_dsn(db, dsn, user)  # 403 / 422 before any job or connection exists
    items = [Incoming(f.filename, upload=f) for f in files]
    if handed is not None:
        items.append(await _resolve(handed))  # consumed only now, after every check passed
    job = await _new_job(
        db,
        "crbs",
        ", ".join(i.filename or "?" for i in items) if items else dsn.split("@")[-1] if dsn else None,
        None,
        user,
        source="helper" if handed is not None else "upload",
    )
    paths = [await _store(db, job, i) for i in items]
    source: Any = dsn if dsn else paths
    return await _start_job(db, job, lambda s: import_crbs(s, source, filename=job.filename))


#: summary keys a viewer may read: counts and job state, no parsed rows / warnings / notes (KVKK, council D13)
_COUNT_KEYS = frozenset(
    {
        "rows_total",
        "rows_imported",
        "rows_skipped_count",
        "warnings_count",
        "warnings_shown",
        "warnings_truncated",
        "created",
        "updated",
        "progress",
        "phase",
        "detected_kind",
        "expected_kind",
        "source",
        "dry_run",
        "applied_job_id",
        "preview_of",
        "undone_at",
        "undone",
    }
)


def _out(
    job: ImportJob,
    access: Any,
    names: dict[int, str] | None = None,
    undoable: tuple[int, dict[str, int]] | None = None,
) -> ImportJobOut:
    """The job as the caller may see it: parsed rows, warnings and the report's ``extra`` (instructor names,
    notes, conflicts) need ``planning.edit`` - or ``setup.rooms`` for a room-master job; others get counts.
    ``actor`` / ``created_by_id`` / ``created_by_name`` / ``source`` say who imported (RF-08)."""
    out = ImportJobOut.model_validate(job)
    out.source = str((job.summary or {}).get("source") or ("upload" if job.created_by_id else "")) or None
    if job.created_by_id is not None:
        out.created_by_name = (names or {}).get(job.created_by_id)
    full = "planning.edit" in access.perms or (job.kind == "room-master" and "setup.rooms" in access.perms)
    if full and undoable is not None and undoable[0] == job.id:
        out.undo = undoable[1]
    if not full:
        out.summary = {k: v for k, v in out.summary.items() if k in _COUNT_KEYS} | {"redacted": True}
    return out


async def _names(db: DB, jobs: list[ImportJob]) -> dict[int, str]:
    ids = {j.created_by_id for j in jobs if j.created_by_id is not None}
    if not ids:
        return {}
    users = (await db.execute(select(User).where(User.id.in_(ids)))).scalars()
    return {u.id: audit.user_label(u) or f"#{u.id}" for u in users}


@router.get("", response_model=list[ImportJobOut])
async def list_jobs(
    db: DB,
    access: CurrentAccess,
    limit: int = 50,
    kind: Literal["planning-list", "exam-list", "weekly-grid", "room-master", "crbs"] | None = None,
) -> list[ImportJobOut]:
    """Newest first. ``kind`` filters (the room wizard lists ``room-master``). Planners (``planning.view``)
    list every kind; a room administrator (``setup.rooms``) lists the room-master imports only."""
    if "planning.view" not in access.perms and not (kind == "room-master" and "setup.rooms" in access.perms):
        raise HTTPException(403, "requires permission planning.view")
    q = select(ImportJob)
    if kind is not None:
        q = q.where(ImportJob.kind == kind)
    jobs = list((await db.execute(q.order_by(ImportJob.id.desc()).limit(max(1, min(limit, 500))))).scalars())
    names = await _names(db, jobs)
    undoable = await import_undo.available(db)
    return [_out(j, access, names, undoable) for j in jobs]


@router.get("/{job_id}", response_model=ImportJobOut)
async def get_job(job_id: int, db: DB, access: CurrentAccess) -> ImportJobOut:
    """Planners see every job; a room administrator (``setup.rooms``) sees the room-master imports."""
    job = await db.get(ImportJob, job_id)
    viewer = "planning.view" in access.perms
    if not viewer and not ("setup.rooms" in access.perms and job is not None and job.kind == "room-master"):
        if "setup.rooms" not in access.perms:
            raise HTTPException(403, "requires permission planning.view")
        raise HTTPException(404, "import job not found")
    if job is None:
        raise HTTPException(404, "import job not found")
    out = _out(job, access, await _names(db, [job]), await import_undo.available(db))
    st = get_queue().state(f"import:{job.id}")
    if st and job.status in {"QUEUED", "RUNNING"}:
        out.summary = {**out.summary, "progress": st.progress, "phase": st.phase}
    return out


@router.get("/{job_id}/file")
async def get_job_file(job_id: int, db: DB, _: Planner, index: int = 0) -> FileResponse:
    """Download the workbook / dump uploaded for an import job (planners only; never public)."""
    job = await db.get(ImportJob, job_id)
    if job is None:
        raise HTTPException(404, "import job not found")
    files = _job_files(job_id)
    if not 0 <= index < len(files):
        raise HTTPException(404, "no uploaded file for this job")
    path = files[index]
    return FileResponse(path, filename=path.name.split("_", 1)[1], media_type="application/octet-stream")


def utcnow() -> datetime:
    return import_jobs.utcnow()
