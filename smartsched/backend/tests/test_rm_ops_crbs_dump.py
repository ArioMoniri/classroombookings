"""``POST /imports/crbs``: an uploaded dump is parsed in the isolated child, like the upgrade path, and a dump that is
too large for it fails the job with a sentence instead of taking the API process down (ROADMAP "CRBS SQL dumps")."""

from __future__ import annotations

import os
import tempfile
from pathlib import Path

from app.core import safe_files
from app.importers import crbs_legacy
from app.workers.queue import get_queue

from tests.api_fixtures import login
from tests.test_import_crbs import DATA, STRUCTURE


async def _import(client, headers):
    files = [("files", (p.name, Path(p).read_bytes(), "application/sql")) for p in (STRUCTURE, DATA)]
    r = await client.post("/api/v1/imports/crbs", files=files, headers=headers)
    assert r.status_code == 202, r.text
    await get_queue().wait_idle()
    return (await client.get(f"/api/v1/imports/{r.json()['id']}", headers=headers)).json()


async def test_an_uploaded_dump_is_parsed_in_the_child(client, monkeypatch):
    seen: list[str] = []
    real = safe_files.run_isolated

    async def spy(fn, *args, **kwargs):  # type: ignore[no-untyped-def]
        seen.append(fn.__name__)
        return await real(fn, *args, **kwargs)

    def here(*_a, **_k):  # type: ignore[no-untyped-def]
        raise AssertionError(f"parsed in the API process {os.getpid()}")

    monkeypatch.setattr(safe_files, "run_isolated", spy)
    monkeypatch.setattr(crbs_legacy, "load_dump_into_sqlite", here)  # the child imports its own copy
    headers = await login(client)
    before = set(Path(tempfile.gettempdir()).glob("crbs-dump-*"))
    job = await _import(client, headers)
    assert job["status"] == "DONE", job
    assert seen == ["_load_dump_to_file"] and sum(job["summary"]["created"].values()) > 0
    assert set(Path(tempfile.gettempdir()).glob("crbs-dump-*")) <= before  # the parsed copy is gone

    async def too_big(*_a, **_k):  # type: ignore[no-untyped-def]
        raise safe_files.UnsafeFileError(413, "the file needs too much memory to read")

    monkeypatch.setattr(safe_files, "run_isolated", too_big)
    job = await _import(client, headers)
    assert job["status"] == "FAILED" and "too much memory" in job["error"]
