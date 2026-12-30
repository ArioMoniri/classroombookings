"""AI endpoints: run chat (propose -> apply), constraint elicitation, preference-file upload, explain, catalogue.

Every endpoint needs PLANNER or ADMIN. Endpoints that call the model answer 409 when no Anthropic key
is configured (Settings > AI), 422 when the model declined the request and 502 on upstream errors.
Nothing the model proposes is applied without an explicit ``.../apply`` or ``.../accept`` call.
"""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import AsyncIterator
from pathlib import PurePath
from typing import Any, Literal

from fastapi import APIRouter, File, Form, HTTPException, Path, UploadFile
from fastapi.responses import JSONResponse, Response, StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai import catalog, upload_progress
from app.ai.chat import ChatError, apply_diff, chat_history, explain_run, handle_chat
from app.ai.client import AIClient, AIConfigError, AIRefusal, AIUpstreamError, get_client
from app.ai.edits import apply_section_edits
from app.ai.elicit import accept_proposals, elicit_constraints
from app.ai.ingest import MAX_FILE_BYTES, SUPPORTED, IngestError, extract_preferences
from app.ai.pipeline import AIGuardError
from app.ai.policy import PolicyError, ai_allowed, get_policy, set_policy
from app.ai.venue import read_unclear, unclear_requests
from app.api.deps import DB, Admin, Planner
from app.core.db import get_session_factory
from app.core.safe_files import UnsafeFileError, precheck_upload
from app.core.security import redact_keys
from app.models import ScheduleRun, Term
from app.schemas.ai import (
    AcceptIn,
    AcceptOut,
    AIPolicyIn,
    ApplyIn,
    ApplyOut,
    CatalogOut,
    ChatIn,
    ChatMessageOut,
    ChatOut,
    ElicitIn,
    ElicitOut,
    ExplainIn,
    ExplainOut,
    IngestOut,
    UploadStageOut,
)

router = APIRouter(tags=["ai"])
log = logging.getLogger(__name__)

#: how long ``/chat/stream`` waits for its first event before it commits to a 200 stream (F-VO-2). The guard runs
#: at the first model call, after the run's state and the history are loaded: 2 s was too short for a full-term run on
#: a loaded host (a spoken injection came back as 200 + an error event, vo-mounts 3 on pod CI, 2026-10-19). Nothing is
#: shown before the first event anyway, so the wait only moves the moment the headers go out.
PRE_STREAM_WAIT_S = 15.0
#: an upload's name, chosen by the browser
UPLOAD_ID = r"^[A-Za-z0-9-]{8,64}$"

NO_KEY = "No Anthropic API key is configured. An admin can add one under Settings > AI (Ayarlar > Yapay zekâ)."
#: where an administrator sees every gate and its repair (``GET /ai/admin/readiness``, the card on /admin/ai)
READINESS_HREF = "/admin/ai"


def not_configured(exc: AIConfigError) -> HTTPException:
    """409 with a coded, bilingual detail (the shape of ``AIGuardError`` / ``ai_admin._err``): which provider the
    feature resolves to, why it cannot serve (``no_key`` · ``disabled`` · ``provider``), who fixes it and where.
    Before, this was one English sentence about an Anthropic key, shown as-is in a Turkish UI even when the route
    pointed at another provider or the provider was merely switched off."""
    from app.ai.context import FEATURE_LABELS
    from app.ai.providers import PROVIDERS

    provider = exc.provider or "anthropic"
    spec = PROVIDERS.get(provider)
    label_tr, label_en = (spec.label_tr, spec.label_en) if spec else (provider, provider)
    feat_tr, feat_en = FEATURE_LABELS.get(exc.feature or "", ("Yapay zekâ", "AI"))
    texts = {
        "disabled": (
            f"{feat_tr} şu an kullanılamıyor: {label_tr} sağlayıcısı kapalı. "
            "Yöneticiniz Yönetim › Yapay zekâ'dan açar.",
            f"{feat_en} is not available: the provider {label_en} is switched off. "
            "Your administrator turns it on under Admin › AI.",
        ),
        "provider": (
            f"{feat_tr} şu an kullanılamıyor: {label_tr} sağlayıcısının ayarı hatalı. "
            "Yöneticiniz Yönetim › Yapay zekâ'dan düzeltir.",
            f"{feat_en} is not available: the provider {label_en} is misconfigured. "
            "Your administrator fixes it under Admin › AI.",
        ),
        "no_key": (
            f"{feat_tr} şu an kullanılamıyor: {label_tr} için kayıtlı anahtar yok. "
            "Yöneticiniz Yönetim › Yapay zekâ › Sağlayıcılar'dan ekler.",
            f"{feat_en} is not available: no key is saved for {label_en}. "
            "Your administrator adds one under Admin › AI › Providers.",
        ),
    }
    tr, en = texts.get(exc.cause, texts["no_key"])
    return HTTPException(
        409,
        {
            "code": "ai_not_configured",
            "message": en,
            "message_en": en,
            "message_tr": tr,
            "provider": provider,
            "feature": exc.feature,
            "cause": exc.cause,
            "who": "admin",
            "fix_href": READINESS_HREF,
            "detail_en": redact_keys(str(exc))[:200],
        },
    )


async def _client(db: AsyncSession) -> AIClient:
    try:
        return await get_client(db)
    except AIConfigError as exc:
        raise not_configured(exc) from exc


def _ai_error(exc: Exception) -> HTTPException:
    if isinstance(exc, AIRefusal):
        return HTTPException(422, f"The model declined this request ({exc.category or 'unspecified'}).")
    if isinstance(exc, AIConfigError):
        return not_configured(exc)
    if isinstance(exc, AIUpstreamError):  # our own short texts (client.py), never the upstream body
        return HTTPException(502, redact_keys(str(exc))[:300])
    return HTTPException(502, "the AI service failed; try again later")


async def _run(db: AsyncSession, run_id: int) -> ScheduleRun:
    run = await db.get(ScheduleRun, run_id)
    if run is None:
        raise HTTPException(404, "run not found")
    return run


async def _term(db: AsyncSession, term_id: int) -> Term:
    term = await db.get(Term, term_id)
    if term is None:
        raise HTTPException(404, "term not found")
    return term


# --------------------------------------------------------------------- run chat


@router.post("/runs/{run_id}/chat", response_model=ChatOut)
async def post_chat(run_id: int, body: ChatIn, db: DB, user: Planner) -> ChatOut:
    await _run(db, run_id)
    client = await _client(db)
    try:
        return await handle_chat(db, run_id, body.message, body.lang, client=client, user_id=user.id)
    except (AIRefusal, AIUpstreamError) as exc:
        raise _ai_error(exc) from exc
    except ChatError as exc:
        raise HTTPException(400, str(exc)) from exc


@router.post("/runs/{run_id}/chat/stream")
async def post_chat_stream(run_id: int, body: ChatIn, db: DB, user: Planner) -> Response:
    """Same as ``POST /runs/{id}/chat``, streamed as ``text/event-stream``: ``text`` deltas, ``tool_start`` /
    ``tool`` / ``retry`` events, then ``done`` (the :class:`ChatOut` body) or ``error`` (``status``, ``detail``).
    404 / 409 are answered before the stream starts. A refusal decided before the first event (guardrail 422,
    limit / rate 429, transfer basis 409, a bad message 400) is the HTTP answer itself, with the same JSON detail as
    ``POST /chat`` (F-VO-2: a spoken injection was 200 + an error event); only a failure after the stream has started
    is an ``error`` event. Nothing is applied."""
    await _run(db, run_id)
    client = await _client(db)
    user_id = user.id  # read before the rollback expires the ORM objects of this session
    await db.rollback()  # the stream writes through its own session; release this one's read transaction
    queue: asyncio.Queue[tuple[str, dict[str, Any]] | None] = asyncio.Queue()

    async def emit(event: dict[str, Any]) -> None:
        data = dict(event)
        await queue.put((str(data.pop("type")), data))

    async def work() -> None:
        try:
            async with get_session_factory()() as s:
                out = await handle_chat(
                    s, run_id, body.message, body.lang, client=client, user_id=user_id, on_event=emit
                )
            await queue.put(("done", out.model_dump(mode="json")))
        except AIGuardError as exc:  # guardrail 422 / limit 429 / transfer basis 409, like the non-stream routes
            await queue.put(("error", {"status": exc.status_code, "detail": exc.detail}))
        except (AIRefusal, AIUpstreamError) as exc:
            err = _ai_error(exc)
            await queue.put(("error", {"status": err.status_code, "detail": err.detail}))
        except ChatError as exc:
            await queue.put(("error", {"status": 400, "detail": str(exc)}))
        except Exception as exc:  # noqa: BLE001 - reported as an event, never with the key
            log.warning("chat stream failed: %s", redact_keys(type(exc).__name__))
            await queue.put(("error", {"status": 502, "detail": "the AI service failed; try again later"}))
        finally:
            await queue.put(None)

    task = asyncio.create_task(work())
    # the guard, the limits and the transfer basis run before the model is called (milliseconds): wait that long for
    # the first event, so a refusal is answered as its own status instead of 200 + an error event
    first = asyncio.ensure_future(queue.get())
    await asyncio.wait({first}, timeout=PRE_STREAM_WAIT_S)
    if first.done():
        item = first.result()
        if item is not None and item[0] == "error" and 400 <= int(item[1].get("status") or 0) < 500:
            await task
            return JSONResponse(status_code=int(item[1]["status"]), content={"detail": item[1].get("detail")})

    async def events() -> AsyncIterator[str]:
        try:
            item = await first
            while item is not None:
                kind, data = item
                yield f"event: {kind}\ndata: {json.dumps(data, ensure_ascii=False, default=str)}\n\n"
                item = await queue.get()
        finally:
            if not first.done():
                first.cancel()
            if not task.done():
                task.cancel()

    return StreamingResponse(
        events(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"}
    )


@router.post("/runs/{run_id}/chat/apply", response_model=ApplyOut)
async def post_chat_apply(run_id: int, body: ApplyIn, db: DB, user: Planner) -> ApplyOut:
    await _run(db, run_id)
    if body.diff_id is None and body.diff is None:
        raise HTTPException(422, "pass diff_id (from POST /runs/{id}/chat) or an edited diff")
    try:
        return await apply_diff(db, run_id, diff=body.diff, diff_id=body.diff_id, user_id=user.id, label=body.label)
    except ChatError as exc:
        status = 409 if "already applied" in str(exc) else 400
        raise HTTPException(status, str(exc)) from exc


@router.get("/runs/{run_id}/chat", response_model=list[ChatMessageOut])
async def get_chat(run_id: int, db: DB, _: Planner) -> list[ChatMessageOut]:
    await _run(db, run_id)
    return [
        ChatMessageOut(id=m.id, role=m.role, content=m.content, tool_calls=m.tool_calls or [], created_at=m.created_at)
        for m in await chat_history(db, run_id)
    ]


@router.post("/runs/{run_id}/explain", response_model=ExplainOut)
async def post_explain(run_id: int, body: ExplainIn, db: DB, _: Planner) -> ExplainOut:
    """TR/EN explanation of a run. Falls back to the deterministic template when no key is set."""
    await _run(db, run_id)
    client: AIClient | None = None
    if body.use_model:
        try:
            client = await get_client(db)
        except AIConfigError:
            client = None
    try:
        return await explain_run(db, run_id, body.lang, client=client)
    except (AIRefusal, AIUpstreamError):
        log.warning("explain: model unavailable; template rendering used")
        return await explain_run(db, run_id, body.lang, client=None)
    except AIGuardError as exc:  # no complete transfer entry: nothing was sent, the template needs no provider
        if exc.code != "ai_transfer_basis_missing":
            raise
        return await explain_run(db, run_id, body.lang, client=None)


# ------------------------------------------------------------------ elicitation


@router.post("/terms/{term_id}/elicit", response_model=ElicitOut)
async def post_elicit(term_id: int, body: ElicitIn, db: DB, _: Planner) -> ElicitOut:
    await _term(db, term_id)
    client = await _client(db)
    try:
        return await elicit_constraints(db, term_id, body.text, body.lang, client=client)
    except (AIRefusal, AIUpstreamError) as exc:
        raise _ai_error(exc) from exc


@router.post("/terms/{term_id}/elicit/accept", response_model=AcceptOut)
async def post_elicit_accept(term_id: int, body: AcceptIn, db: DB, user: Planner) -> AcceptOut:
    """Persist reviewed proposals (constraints, source AI/UPLOAD) and section edits; ids re-verified."""
    await _term(db, term_id)
    if body.run_id is not None:
        run = await _run(db, body.run_id)
        if run.term_id != term_id:
            raise HTTPException(400, "run belongs to another term")
    created, rejected = await accept_proposals(
        db, term_id, body.proposals, user_id=user.id, run_id=body.run_id, commit=False, declined=body.declined
    )
    applied, rejected_edits = await apply_section_edits(
        db, term_id, body.section_edits, commit=False, draft_user_id=user.id
    )
    await db.commit()
    return AcceptOut(
        created=created,
        rejected=rejected + [{**r, "section_edit": True} for r in rejected_edits],
        section_edits_applied=applied,
    )


@router.post("/terms/{term_id}/preferences/upload", response_model=IngestOut)
async def post_preferences_upload(
    term_id: int,
    db: DB,
    user: Planner,
    file: UploadFile = File(...),
    lang: str = Form("tr"),
    upload_id: str | None = Form(default=None, pattern=UPLOAD_ID),
) -> IngestOut:
    """Preference file (.xlsx/.csv/.docx/.pdf/.txt/.md) -> proposals + section edits with source refs. With an
    ``upload_id`` chosen by the client, ``GET …/preferences/uploads/{upload_id}`` tells what is being done."""
    await _term(db, term_id)
    if PurePath(file.filename or "").suffix.lower() not in SUPPORTED:
        raise HTTPException(400, "unsupported file type; use .xlsx, .csv, .docx, .pdf, .txt or .md")
    data = await file.read(MAX_FILE_BYTES + 1)
    if len(data) > MAX_FILE_BYTES:
        raise HTTPException(413, f"file too large (max {MAX_FILE_BYTES // (1024 * 1024)} MiB)")
    try:  # refuse zip bombs before anything else (no key needed to be rejected)
        await precheck_upload(data, file.filename)
    except UnsafeFileError as exc:
        raise HTTPException(exc.status, exc.message) from exc
    # D7 / P19-A1: with AI intake off (the default) no client is built and nothing leaves the server
    client = await _client(db) if await ai_allowed(db, "intake") else None
    uid = user.id
    upload_progress.report(uid, upload_id, "file")
    try:
        return await extract_preferences(
            db,
            term_id,
            data,
            file.filename or "upload",
            "en" if lang == "en" else "tr",
            client=client,
            on_part=lambda part, parts: upload_progress.report(uid, upload_id, "rules", part, parts),
        )
    except UnsafeFileError as exc:
        raise HTTPException(exc.status, exc.message) from exc
    except IngestError as exc:
        raise HTTPException(400, str(exc)) from exc
    except (AIRefusal, AIUpstreamError) as exc:
        raise _ai_error(exc) from exc
    finally:
        upload_progress.finish(uid, upload_id)


@router.get("/terms/{term_id}/preferences/uploads/{upload_id}", response_model=UploadStageOut)
async def get_preferences_upload(term_id: int, user: Planner, upload_id: str = Path(pattern=UPLOAD_ID)) -> Any:
    """The stage of the caller's own running upload; 404 once it has finished (its POST carries the result)."""
    now = upload_progress.read(user.id, upload_id)
    if now is None:
        raise HTTPException(404, "upload not found")
    return now


@router.get("/terms/{term_id}/venue-requests/unclear")
async def get_unclear_venues(
    term_id: int, db: DB, _: Planner, kind: Literal["COURSE", "EXAM"] = "COURSE"
) -> dict[str, Any]:
    """Venue requests of the lists that no rule could be read from, for review (no AI). ``ai``: the POST may be used."""
    await _term(db, term_id)
    items = await unclear_requests(db, term_id, kind == "EXAM")
    ready = await ai_allowed(db, "intake")
    if ready:
        try:
            await _client(db)
        except HTTPException:
            ready = False
    return {"items": [x.out() for x in items], "ai": ready}


@router.post("/terms/{term_id}/venue-requests/unclear/read", response_model=ElicitOut)
async def post_read_unclear_venues(
    term_id: int,
    db: DB,
    _: Planner,
    kind: Literal["COURSE", "EXAM"] = "COURSE",
    lang: Literal["tr", "en"] = "tr",
) -> ElicitOut:
    """The same requests read by the AI into proposals for review; nothing is applied. The texts come from an uploaded
    file, so the intake switch (KVKK) applies as it does to a preference file."""
    await _term(db, term_id)
    if not await ai_allowed(db, "intake"):
        raise HTTPException(409, "AI intake is switched off by the administrator")
    client = await _client(db)
    try:
        return await read_unclear(db, term_id, kind == "EXAM", lang, client=client)
    except (AIRefusal, AIUpstreamError) as exc:
        raise _ai_error(exc) from exc


# ------------------------------------------------------- AI intake policy (KVKK)


@router.get("/ai/policy")
async def get_ai_policy(db: DB, _: Planner) -> dict[str, Any]:
    """Effective intake / vision switches, the KVKK sign-off record and the notice texts (TR/EN)."""
    return await get_policy(db)


@router.put("/ai/policy")
async def put_ai_policy(body: AIPolicyIn, db: DB, user: Admin) -> dict[str, Any]:
    """Admin: switch AI intake / vision. Turning one on needs ``kvkk_ack``; every change is a new sign-off
    record and an ``ai.policy`` audit event."""
    try:
        return await set_policy(
            db,
            user,
            intake_enabled=body.intake_enabled,
            vision_enabled=body.vision_enabled,
            kvkk_ack=body.kvkk_ack,
            reason=body.reason,
        )
    except PolicyError as exc:
        raise HTTPException(422, str(exc)) from exc


# -------------------------------------------------------------------- catalogue


@router.get("/ai/catalog", response_model=CatalogOut)
async def get_catalog(_: Planner) -> CatalogOut:
    """Full TR/EN constraint catalogue + the strict tool schemas the model may use."""
    return CatalogOut.model_validate(catalog.catalog_dict())
