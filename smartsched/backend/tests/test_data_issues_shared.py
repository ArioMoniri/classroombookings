"""The run page asks for ``/runs/{id}/data-issues`` and ``/runs/{id}/summary`` (which counts the same report) at once.
Each built the report itself: 7-9 s apiece on the seeded Bahar term, two pooled connections held all that time. They
share one computation now, and only while no row the report reads has changed."""

from __future__ import annotations

import asyncio
import sqlite3

import pytest
from app.core.db import get_engine, get_session_factory
from app.models import MeetingRequest
from app.services import data_issues, draft_cache
from sqlalchemy import select

from tests.ai.conftest import seed_small
from tests.api_fixtures import client, login  # noqa: F401


@pytest.fixture(autouse=True)
def _empty_cache():
    draft_cache.clear()
    yield
    draft_cache.clear()


@pytest.fixture
def builds(monkeypatch) -> list[int]:
    seen: list[int] = []
    real = data_issues.build_data_issues

    async def counted(session, run):  # type: ignore[no-untyped-def]
        seen.append(run.id)
        return await real(session, run)

    monkeypatch.setattr(data_issues, "build_data_issues", counted)
    return seen


def _write(sql: str, *params) -> None:  # type: ignore[no-untyped-def]
    """As another process would write: nothing in the application can remember to invalidate."""
    con = sqlite3.connect(get_engine().url.database, timeout=30)
    try:
        assert con.execute(sql, params).rowcount == 1
        con.commit()
    finally:
        con.close()


async def _pair(c, h, run_id: int):  # type: ignore[no-untyped-def]
    report, summary = await asyncio.gather(
        c.get(f"/api/v1/runs/{run_id}/data-issues", headers=h), c.get(f"/api/v1/runs/{run_id}/summary", headers=h)
    )
    assert report.status_code == summary.status_code == 200, (report.text, summary.text)
    assert summary.json()["data_issues"]["by_group"] == report.json()["totals"]["by_group"]
    return report.json()


async def test_report_and_summary_share_one_computation_until_a_row_changes(client, builds) -> None:  # noqa: F811
    h = await login(client)
    async with get_session_factory()() as s:
        seed = await seed_small(s)
        await s.commit()
        mr = (await s.execute(select(MeetingRequest).order_by(MeetingRequest.id))).scalars().first()
        request_id = mr.id
    await client.get(f"/api/v1/runs/{seed.run_id}/summary", headers=h)  # stores the run's verdict: a changed row
    builds.clear()
    before = await _pair(client, h, seed.run_id)
    assert len(builds) <= 1
    builds.clear()
    assert await _pair(client, h, seed.run_id) == before and builds == []

    wish = "Lütfen sessiz bir yer olsun"
    _write("UPDATE meeting_requests SET notes = ? WHERE id = ?", wish, request_id)
    after = await _pair(client, h, seed.run_id)
    assert builds == [seed.run_id]
    async with get_session_factory()() as s:
        run = await s.get(data_issues.ScheduleRun, seed.run_id)
        fresh = await data_issues.build_data_issues(s, run)
    assert after["totals"]["by_group"] == fresh["totals"]["by_group"]
    assert wish in str(after["groups"]) and wish not in str(before["groups"])


async def test_a_write_during_the_report_neither_voids_it_nor_hides_from_the_next_one(client, monkeypatch) -> None:  # noqa: F811
    """A sign-in during the 3 s of the report made both requests compute it, one after the other (25 s on the loaded
    e2e stack). The report is read from one state of the database: other writes do not matter, its own rows' do."""
    async with get_session_factory()() as s:
        seed = await seed_small(s)
        await s.commit()
    wish = "Lütfen sessiz bir yer olsun"
    during = [
        ("UPDATE users SET sessions_epoch = 7 WHERE id = ?", 1),
        ("UPDATE meeting_requests SET notes = ? WHERE id = ?", wish, seed.mr[min(seed.mr)]),
    ]
    built: list[int] = []
    real = data_issues.build_data_issues

    async def interrupted(session, run):  # type: ignore[no-untyped-def]
        built.append(run.id)
        await session.execute(select(MeetingRequest.id))
        if during:
            _write(*during.pop(0))
        return await real(session, run)

    monkeypatch.setattr(data_issues, "build_data_issues", interrupted)

    async def report() -> str:
        async with get_session_factory()() as s:
            out = str((await data_issues.data_issues_report(s, seed.run_id))["groups"])
            run = await s.get(data_issues.ScheduleRun, seed.run_id)
            run.stats = {**(run.stats or {})}  # the summary stores its verdict on this session afterwards
            await s.commit()
            return out

    first, second = await asyncio.gather(report(), report())
    assert built == [seed.run_id] and first == second and wish not in first
    draft_cache.clear()
    built.clear()
    assert wish not in await report()  # the note was written after this report began to read
    assert wish in await report() and len(built) == 2
