"""GET /runs/{id}/summary stores the verdict for the run list on the side: that write failing (the run was deleted or
written by the worker at the same moment) must not turn the report into an error (pod run 265: a 500 here)."""

from __future__ import annotations

import pytest
from app.core.db import get_session_factory
from app.models import ScheduleRun
from sqlalchemy import select
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.exc import StaleDataError

from tests.crbs_env import env  # noqa: F401


async def _drop_stored_verdict(run_id: int) -> None:
    async with get_session_factory()() as s:
        run = (await s.execute(select(ScheduleRun).where(ScheduleRun.id == run_id))).scalar_one()
        run.stats = {k: v for k, v in (run.stats or {}).items() if k != "truth"}
        await s.commit()


async def _stored(run_id: int) -> object:
    async with get_session_factory()() as s:
        run = (await s.execute(select(ScheduleRun).where(ScheduleRun.id == run_id))).scalar_one()
        return (run.stats or {}).get("truth")


@pytest.mark.parametrize(
    "error", [StaleDataError("0 rows matched"), OperationalError("UPDATE", {}, Exception("database is locked"))]
)
async def test_the_report_survives_a_failed_side_write(env, monkeypatch, error):  # noqa: F811
    url = f"/api/v1/runs/{env.run_id}/summary"
    await _drop_stored_verdict(env.run_id)
    good = (await env.client.get(url, headers=env.planner)).json()
    assert good["truth"]["verdict"] != "none" and good["stats"]["truth"] == good["truth"]
    assert await _stored(env.run_id) == good["truth"]

    await _drop_stored_verdict(env.run_id)
    commit = AsyncSession.commit

    async def failing(self: AsyncSession) -> None:
        if any(isinstance(x, ScheduleRun) for x in self.dirty):
            raise error
        await commit(self)

    monkeypatch.setattr(AsyncSession, "commit", failing)
    r = await env.client.get(url, headers=env.planner)
    assert r.status_code == 200, r.text
    assert r.json() == good
    monkeypatch.undo()
    assert await _stored(env.run_id) is None
