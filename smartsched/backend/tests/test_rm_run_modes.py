"""The run modes as studio draft switches (roadmap line 159): saved on the draft, checked there, used by the
pre-check's and the run's solver input."""

from __future__ import annotations

from app.core.db import get_session_factory
from app.models import ScheduleRun, StudioDraft
from app.services.studio import RUN_MODE_KEYS, build_solver_input_for_draft
from app.workers.queue import get_queue

from tests import studio_support

bahar = studio_support.bahar


async def test_run_modes_are_draft_switches(bahar, stub_solver):
    c, h, url = bahar.client, bahar.planner, f"/api/v1/terms/{bahar.term_id}/studio"
    draft = (await c.get(url, headers=h)).json()

    async def inp():
        async with get_session_factory()() as s:
            return await build_solver_input_for_draft(s, await s.get(StudioDraft, draft["draft_id"]))

    base = await inp()
    assert base.trust_locked_rooms and base.fixed_conflicts_as_warnings and base.best_effort
    assert any(e.locked for e in base.events)

    strict = {
        "trust_locked_rooms": False,
        "fixed_conflicts_as_warnings": False,
        "best_effort": False,
        "definitive_rooms": "ignore",
    }
    r = await c.put(
        url,
        json={"version": 1, "horizon": "WEEK", "horizon_params": {"weeks": [3]}, "params": {"seed": 1, **strict}},
        headers=h,
    )
    assert r.status_code == 200 and {k: r.json()["params"][k] for k in strict} == strict, r.text
    now = await inp()  # the pre-check's input
    assert not (now.trust_locked_rooms or now.fixed_conflicts_as_warnings or now.best_effort)
    assert not any(e.locked for e in now.events)

    r = await c.post(f"{url}/generate", json={"params": {"time_limit_s": 5}}, headers=h)
    assert r.status_code == 202, r.text
    await get_queue().wait_idle(timeout=300)
    async with get_session_factory()() as s:
        run = await s.get(ScheduleRun, r.json()["run_id"])
        assert {k: run.params[k] for k in strict} == strict

    # a wrong value is refused when the draft is saved; null = the default again
    bad = await c.put(url, json={"version": 2, "params": {"definitive_rooms": "never"}}, headers=h)
    assert bad.status_code == 422 and "definitive_rooms" in bad.text
    bad = await c.put(url, json={"version": 2, "params": {"best_effort": "yes"}}, headers=h)
    assert bad.status_code == 422
    r = await c.put(url, json={"version": 2, "params": dict.fromkeys(RUN_MODE_KEYS)}, headers=h)
    assert r.status_code == 200 and not set(RUN_MODE_KEYS) & set(r.json()["params"]), r.text
    assert (await inp()).best_effort
