"""Open streams must not keep a pooled database connection (pod run 265: ``QueuePool limit of size 5 overflow 10
reached`` answered 500 to a sign-in, a save and a report). FastAPI closes ``Depends(get_db)`` only after the last
byte of a streamed answer, so a stream that waits for a solver run held its connection for the whole solve."""

from __future__ import annotations

import asyncio
from typing import Any

import pytest
from app.core import db as dbmod
from app.main import app
from app.models import CouncilJob, ScheduleRun, Term

from tests.api_fixtures import client, login  # noqa: F401


class OpenStream:
    """One GET on the real app that stays open after its first chunk, like a browser's EventSource."""

    def __init__(self, path: str, headers: dict[str, str]) -> None:
        self.first = asyncio.Event()
        self.gone = asyncio.Event()
        self.status = 0
        scope: dict[str, Any] = {
            "type": "http",
            "asgi": {"version": "3.0", "spec_version": "2.3"},
            "http_version": "1.1",
            "method": "GET",
            "scheme": "http",
            "path": path,
            "raw_path": path.encode(),
            "query_string": b"",
            "root_path": "",
            "headers": [(k.lower().encode(), v.encode()) for k, v in {"host": "test", **headers}.items()],
            "client": ("127.0.0.1", 1234),
            "server": ("test", 80),
        }
        self.task = asyncio.create_task(app(scope, self._receive, self._send))
        self._sent = False

    async def _receive(self) -> dict[str, Any]:
        if not self._sent:
            self._sent = True
            return {"type": "http.request", "body": b"", "more_body": False}
        await self.gone.wait()
        return {"type": "http.disconnect"}

    async def _send(self, message: Any) -> None:
        if message["type"] == "http.response.start":
            self.status = message["status"]
        elif message.get("body"):
            self.first.set()

    async def close(self) -> None:
        self.gone.set()
        await asyncio.wait_for(self.task, 10)


async def _rows() -> tuple[int, int]:
    async with dbmod.get_session_factory()() as s:
        term = Term(code="2026-BAHAR", name="Bahar")
        s.add(term)
        await s.flush()
        run = ScheduleRun(term_id=term.id, kind="COURSE", status="RUNNING", stats={"progress": 10})
        job = CouncilJob(status="RUNNING")
        s.add_all([run, job])
        await s.commit()
        return run.id, job.id


@pytest.mark.parametrize("which", ["run", "council"])
async def test_an_open_stream_holds_no_connection(client, which):  # noqa: F811
    h = await login(client)
    run_id, job_id = await _rows()
    path = f"/api/v1/runs/{run_id}/events" if which == "run" else f"/api/v1/council/jobs/{job_id}/events"
    pool = dbmod.get_engine().pool
    streams = [OpenStream(path, h) for _ in range(4)]
    try:
        for s in streams:
            await asyncio.wait_for(s.first.wait(), 10)
        assert {s.status for s in streams} == {200}
        held = []
        for _ in range(20):  # a poll of the stream itself may borrow one for a moment
            await asyncio.sleep(0.02)
            held.append(pool.checkedout())  # type: ignore[attr-defined]
        assert min(held) == 0, held
    finally:
        for s in streams:
            await s.close()
    assert pool.checkedout() == 0  # type: ignore[attr-defined]


async def test_no_free_connection_is_a_503_that_names_the_holders(client, tmp_path, monkeypatch, caplog):  # noqa: F811
    from app.core.config import get_settings
    from app.core.db import request_scope
    from httpx import ASGITransport, AsyncClient

    monkeypatch.setattr(get_settings(), "db_pool_size", 1)
    monkeypatch.setattr(get_settings(), "db_max_overflow", 1)
    dbmod.configure_engine(str(dbmod.get_engine().url))
    monkeypatch.setattr(dbmod.get_engine().pool, "_timeout", 0.05)
    h = await login(client)
    term_path = {"type": "http", "method": "GET", "path": "/api/v1/terms", "endpoint": login}
    token = request_scope.set(term_path)
    a = dbmod.get_session_factory()()
    await a.get(Term, 1)
    request_scope.reset(token)
    b = dbmod.get_session_factory()()
    await b.get(Term, 1)
    assert dbmod.pool_holders().count(" x1 (longest 0 s)") == 2
    try:
        async with AsyncClient(transport=ASGITransport(app=app, raise_app_exceptions=False), base_url="http://t") as c:
            r = await c.get("/api/v1/terms", headers=h)
        assert r.status_code == 503 and r.headers["retry-after"] == "5", r.text
        assert r.json()["message_tr"] == "Sunucu şu an yoğun; birazdan yeniden deneyin."
        line = next(m for m in caplog.messages if m.startswith("no free database connection"))
        assert "GET /api/v1/terms x1" in line and "background x1" in line
    finally:
        await a.close()
        await b.close()
    assert dbmod.pool_holders() == "nobody"
    assert (await client.get("/api/v1/terms", headers=h)).status_code == 200


async def test_pause_gives_the_connection_back_and_keeps_objects_and_unwritten_changes(client):  # noqa: F811
    pool = dbmod.get_engine().pool
    run_id, _job = await _rows()
    async with dbmod.get_session_factory()() as s:
        run = await s.get(ScheduleRun, run_id)
        assert pool.checkedout() == 1  # type: ignore[attr-defined]
        await dbmod.pause(s)
        assert pool.checkedout() == 0 and run.stats == {"progress": 10}  # type: ignore[attr-defined]
        run.stats = {"progress": 20}
        await dbmod.pause(s)  # nothing may be stored before the caller says so
        assert s.dirty and (await _stats(run_id)) == {"progress": 10}


async def _stats(run_id: int) -> Any:
    async with dbmod.get_session_factory()() as s:
        run = await s.get(ScheduleRun, run_id)
        return run.stats if run else None
