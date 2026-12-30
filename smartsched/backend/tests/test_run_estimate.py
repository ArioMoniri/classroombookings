"""The run time of the pre-check comes from earlier finished runs like this one, or it is not given (L104)."""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

import pytest
from app.core import db as dbmod
from app.models import Base, ScheduleRun, Term
from app.services.run_estimate import PastRun, from_history, run_estimate

T0 = datetime(2026, 3, 2, 9, 0)


def test_too_few_runs_of_this_size_give_no_figure() -> None:
    past = [PastRun(700, 60, 40), PastRun(700, 60, 50), PastRun(100, 60, 3), PastRun(700, 300, 200)]
    est = from_history(past, 720, 60)
    assert est["low"] is None and est["high"] is None and est["runs"] == 2
    assert "not enough" in est["words"]["en"] and "yeterli" in est["words"]["tr"]
    assert from_history([], 0, 60)["low"] is None


def test_the_figure_is_the_range_of_the_newest_runs() -> None:
    est = from_history([PastRun(700, 60, 90), PastRun(690, 60, 100), PastRun(1000, 60, 200)], 720, 60)
    assert (est["low"], est["high"], est["runs"]) == (90, 200, 3)
    assert est["words"] == {"tr": "yaklaşık 2 dakika (en fazla 3)", "en": "about 2 minutes (at most 3)"}
    many = [PastRun(700, 60, 30)] * 10 + [PastRun(700, 60, 3000)]
    assert from_history(many, 700, 60)["high"] == 30


@pytest.fixture
async def session(tmp_path):
    eng = dbmod.configure_engine(f"sqlite+aiosqlite:///{tmp_path}/e.db")
    async with eng.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with dbmod.get_session_factory()() as s:
        yield s
    await dbmod.dispose_engine()


async def test_only_whole_solver_runs_of_the_same_kind_count(session) -> None:
    term = Term(code="T1", name="T1", kind="REGULAR")
    session.add(term)
    await session.flush()

    def run(n: int, seconds: float, **kw: Any) -> ScheduleRun:
        stats = {"solver": "app.solver.cpsat", "events": 300, **kw.pop("stats", {})}
        start = kw.pop("start", T0 + timedelta(hours=n))
        base = {"kind": "COURSE", "horizon": "TERM", "status": "FEASIBLE", "params": {"time_limit_s": 60}, **kw}
        end = start + timedelta(seconds=seconds)
        return ScheduleRun(term_id=term.id, stats=stats, started_at=start, finished_at=end, **base)

    session.add_all(
        [
            run(1, 20),
            run(2, 30),
            run(3, 30, start=T0 + timedelta(hours=2)),  # a copy: the same times as the run it was made from
            run(4, 500, kind="EXAM"),
            run(5, 500, horizon="WEEK"),
            run(6, 500, status="CANCELLED"),
            run(7, 500, stats={"solver": "stub-greedy"}),
            run(8, 1, stats={"edited_from": 1}),
            run(9, 1, params={"time_limit_s": 60, "scenario": {"scope": "all"}}),
        ]
    )
    await session.flush()
    ask = {"kind": "COURSE", "horizon": "TERM", "n_events": 320, "limit_s": 60.0}
    assert (await run_estimate(session, **ask))["runs"] == 2
    session.add(run(10, 41))
    await session.flush()
    est = await run_estimate(session, **ask)
    assert (est["low"], est["high"], est["runs"]) == (20, 41, 3)
