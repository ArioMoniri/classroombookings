"""FastAPI application factory."""

from __future__ import annotations

import asyncio
import gc
import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, cast

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core import access_log
from app.core.config import app_version, assert_secure, get_settings
from app.core.db import create_all, dispose_engine, get_engine, get_session_factory
from app.services.seed import seed_admin
from app.workers.queue import get_queue, recover_interrupted

log = logging.getLogger("smartsched")


BACKEND_DIR = Path(__file__).resolve().parent.parent


def _alembic_upgrade(url: str) -> None:
    """``alembic upgrade head`` in-process (sync; alembic's env.py runs its own event loop)."""
    from alembic import command
    from alembic.config import Config

    cfg = Config()  # no ini file: keeps the app's logging configuration intact
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", url)
    previous = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = url  # alembic/env.py lets DATABASE_URL override the configured URL
    try:
        command.upgrade(cfg, "head")
    finally:
        if previous is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = previous


async def _schema_drift() -> list[str]:
    """Tables / columns of the ORM models missing in the database (human-readable)."""
    from sqlalchemy import inspect

    from app.models.base import Base

    def check(conn: Any) -> list[str]:
        insp: Any = inspect(conn)
        tables = set(insp.get_table_names())
        out: list[str] = []
        for name, table in Base.metadata.tables.items():
            if name not in tables:
                out.append(f"table {name}")
                continue
            have = {c["name"] for c in insp.get_columns(name)}
            out += [f"column {name}.{c.name}" for c in table.columns if c.name not in have]
        return out

    async with get_engine().connect() as conn:
        return await conn.run_sync(check)


async def init_database(url: str, environment: str) -> str:
    """Dev/test startup schema handling (F1: a dev DB created by ``create_all`` once silently lacked
    columns added later, and every run FAILED).

    * SQLite outside ``test``: a **new** database or one with an ``alembic_version`` table is migrated
      with ``alembic upgrade head``; a legacy ``create_all`` database (tables, no ``alembic_version``)
      gets ``create_all`` for missing tables and a loud warning listing missing columns with the fix.
    * ``test`` (fast in-memory DBs) and non-SQLite dev databases: ``create_all`` as before.

    Returns the strategy used (``migrate`` / ``create_all`` / ``legacy``)."""
    if environment == "test" or not url.startswith("sqlite") or ":memory:" in url:
        await create_all()
        return "create_all"
    from sqlalchemy import inspect

    async with get_engine().connect() as conn:
        tables = set(await conn.run_sync(lambda c: cast(Any, inspect(c)).get_table_names()))
    if not tables or "alembic_version" in tables:
        await asyncio.to_thread(_alembic_upgrade, url)  # alembic/env.py uses the async engine
        drift = await _schema_drift()
        if drift:
            log.warning("database schema differs from the models after migrations: %s", ", ".join(drift[:20]))
        return "migrate"
    await create_all()
    drift = await _schema_drift()
    if drift:
        log.warning(
            "dev database %s was created without migrations and lacks %s; delete it (it is recreated and "
            "migrated on the next start) or run `alembic stamp 0001 && alembic upgrade head`",
            url,
            ", ".join(drift[:20]),
        )
    return "legacy"


def relax_gc() -> None:
    """Fewer passes of the cyclic garbage collector over objects that are not garbage.

    One read of a term's classes builds tens of thousands of ORM rows. With Python's default (a pass every 700 new
    objects) the collector walked all of them, and every imported module, again and again: half of the CPU time of the
    matchings page and pauses of 0.2 to 0.4 s in which no request moved. The modules are set aside once here (they are
    never garbage) and a pass comes every 10 000 objects; reference counting still frees everything else at once."""
    gc.collect()
    gc.freeze()
    gc.set_threshold(10_000, 10, 10)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    assert_secure(settings)  # review M9: no default / short secrets in prod
    if settings.create_tables_on_startup and settings.environment != "prod":
        await init_database(settings.database_url, settings.environment)
    async with get_session_factory()() as session:
        await seed_admin(session)
    async with get_session_factory()() as session:
        await recover_interrupted(session)  # jobs of a dead process never finish: mark them FAILED
    async with get_session_factory()() as session:
        from app.services.invigilation import recover_interrupted_plans

        await recover_interrupted_plans(session)  # invigilation plans of a dead process, likewise
    async with get_session_factory()() as session:
        from app.services.term_weeks import complete_terms

        await complete_terms(session)  # #191: terms imported before get the weeks their board has no sheet for
    async with get_session_factory()() as session:
        from app.services.board_requests import complete_boards

        await complete_boards(session)  # FL-R13-ADM-002, #329: imported boards show every class and exam of the list
    from app.workers import integrations

    await integrations.on_startup()  # calendar push / webhook outbox rows left by a previous process
    from app.services import channels

    channels.register()  # notification channels (push, Telegram, WhatsApp, SMS, Teams/Slack) into notify_dispatch
    from app.services import learning, period_grid
    from app.workers import approvals_sweeper

    async with get_session_factory()() as session:
        await period_grid.refresh(session)  # RF-09: the admins' period grid, before the first request
    try:  # owner 2026-11-02: a key saved before the activation rule switches the AI on once (app/ai/activation.py)
        from app.ai import activation

        async with get_session_factory()() as session:
            await activation.activate_once(session)
    except Exception as exc:  # noqa: BLE001 - never blocks start-up; the next start retries
        log.warning("AI activation at start-up skipped: %s", type(exc).__name__)

    from app.ai.helper import files as helper_files

    helper_files.sweep()  # HB-23b: encrypted file stages near or past their 10 minutes go at start-up
    if settings.environment != "test":  # tests call the sweep directly; no timers inside the test loop
        approvals_sweeper.start()
        helper_files.start_sweeper()  # and every 15 s (HB-23d N1: no stage outlives 10 minutes)
        from app.workers import reminders

        reminders.start()  # RF-11: booking reminders before the start (bookings.reminder_lead_hours)
        learning.start_purge_job()  # P19-L4: daily purge of memory resets past their 30-day undo window
        from app.services import learning_versions

        learning_versions.start_nightly_job()  # AS-13: nightly learning refresh of the active term, 03:15 Istanbul
        from app.services import kvkk

        kvkk.start_purge_job()  # A4: daily KVKK retention (enabled policies only; every policy ships disabled)
        period_grid.start_refresh_job()  # RF-09: a grid changed through another worker reaches this one
    relax_gc()
    log.info("SmartSched backend ready (%s, %s)", settings.environment, settings.database_url.split("@")[-1])
    yield
    await approvals_sweeper.stop()
    await helper_files.stop_sweeper()
    from app.workers import reminders as reminder_jobs

    await reminder_jobs.stop()
    await learning.stop_purge_job()
    from app.services import learning_versions as learning_nightly

    await learning_nightly.stop_nightly_job()
    from app.services import kvkk as kvkk_jobs

    await kvkk_jobs.stop_purge_job()
    await period_grid.stop_refresh_job()
    from app.core import observability

    await observability.stop_relays()  # the Prometheus + integrations alert loops (started by the middleware)
    await integrations.shutdown()
    await get_queue().shutdown()
    await dispose_engine()


def _install_error_handlers(app: FastAPI) -> None:
    """A lost optimistic-concurrency race anywhere (``version_id_col`` rows) is a 409, never a 500."""
    from fastapi import Request
    from fastapi.responses import JSONResponse
    from sqlalchemy.exc import TimeoutError as PoolTimeoutError
    from sqlalchemy.orm.exc import StaleDataError

    from app.core import error_texts

    async def stale(_request: Request, _exc: Exception) -> JSONResponse:
        text = "the record changed since you loaded it; reload and retry"
        return JSONResponse({"detail": text, "message_tr": error_texts.turkish(text)}, status_code=409)

    app.add_exception_handler(StaleDataError, stale)

    async def busy(_request: Request, _exc: Exception) -> JSONResponse:
        from app.core import db as dbmod

        dbmod.log.error("no free database connection (PoolTimeoutError); held by: %s", dbmod.pool_holders())
        text = "the server is busy; try again in a moment"
        return JSONResponse(
            {"detail": text, "message_tr": error_texts.turkish(text)}, status_code=503, headers={"Retry-After": "5"}
        )

    app.add_exception_handler(PoolTimeoutError, busy)
    # L197: a refusal that has only an English sentence gets its Turkish one beside it
    error_texts.install(app)


def create_app() -> FastAPI:
    access_log.install()
    settings = get_settings()
    # Swagger UI / ReDoc / the OpenAPI schema only in dev and test (no-placeholder audit m6): production
    # does not advertise its route map. ``openapi_url=None`` also disables both UIs.
    docs = settings.is_relaxed
    app = FastAPI(
        title="SmartSched API",
        version=app_version(),
        description="AI classroom optimizer & scheduler: imports, CP-SAT runs, exports.",
        lifespan=lifespan,
        docs_url="/api/docs" if docs else None,
        redoc_url="/api/redoc" if docs else None,
        openapi_url="/api/openapi.json" if docs else None,
    )
    # W3-SEC (docs/SECURITY.md §5): rate limits, body-size fence, API security headers; inside CORS so a 429 / 413
    # still carries the CORS headers
    from app.core.security_http import SecurityMiddleware

    app.add_middleware(SecurityMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    _install_error_handlers(app)
    from app.core.observability import install as install_observability

    install_observability(app)  # W3-OPS: /metrics, /healthz, /readyz, request metrics, error events, Sentry
    app.include_router(api_router, prefix="/api/v1")
    # RFC 9116 /.well-known/security.txt + /security.txt from the admin's settings (nginx proxies both here)
    from app.api.v1.security_contact import public_router as security_txt_router

    app.include_router(security_txt_router)
    # Only room photos are public. Uploaded workbooks (uploads/imports: instructor names, enrolments)
    # are served through the authenticated ``GET /api/v1/imports/{id}/file``.
    photos = Path(settings.upload_dir) / "rooms"
    photos.mkdir(parents=True, exist_ok=True)
    # nosniff + CSP default-src 'none' on every upload response (CRBS parity audit B2)
    from app.core.images import SafeStaticFiles

    app.mount("/uploads/rooms", SafeStaticFiles(directory=str(photos)), name="room-photos")
    return app


app = create_app()
