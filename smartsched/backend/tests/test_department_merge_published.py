"""What a merge of two departments leaves alone (#359), on the real spring 2026 board: the published run, and the
calendar somebody subscribed to under the merged department's address."""

from __future__ import annotations

import json

from app.core import db as dbmod
from app.importers import normalize as n
from app.models import Program
from app.services import department_merge as dm

from tests.cal_support import events, psy262
from tests.crbs_env import env  # noqa: F401
from tests.integrations_support import calendar_consent, kvkk_sign_off


async def test_the_published_run_and_the_subscribed_calendar_stay(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    p = await psy262(env)
    await kvkk_sign_off(env)
    await env.client.put(
        "/api/v1/calendar/admin/settings", json={"public_url": "https://rezervasyon.uni.edu.tr"}, headers=env.admin
    )
    _uid, teacher = await env.user("dm.takvim@uni.edu.tr", department_id=p.program_id)
    await calendar_consent(env.client, teacher)
    r = await env.client.post(
        "/api/v1/calendar/subscriptions",
        json={"scope_kind": "department_classes", "scope_id": p.program_id},
        headers=teacher,
    )
    assert r.status_code == 201, r.text
    feed = f"/api/v1/calendar/feeds/{r.json()['token']}/department-classes/{p.program_id}.ics"

    async def state() -> tuple[object, object, set[tuple[str, str, str, str]]]:
        run = await env.client.get(f"/api/v1/runs/{env.run_id}", headers=env.admin)
        board = await env.client.get(f"/api/v1/runs/{env.run_id}/assignments", headers=env.admin)
        ics = await env.client.get(feed)
        assert (run.status_code, board.status_code, ics.status_code) == (200, 200, 200)
        seen = {
            (str(e["UID"]), str(e["DTSTART"].dt), str(e["SUMMARY"]), str(e.get("LOCATION"))) for e in events(ics.text)
        }
        return run.json(), board.json(), seen

    before = await state()
    assert before[1] and before[2]
    async with dbmod.get_session_factory()() as s:
        gone = await s.get(Program, p.program_id)
        assert gone is not None
        name = f"{gone.name} Programı"
        keep = Program(name=name, canonical_name=n.program_key(name), is_evening=gone.is_evening)
        s.add(keep)
        await s.commit()
        counts = (await dm.preview(s, keep.id, gone.id))["counts"]
        assert counts["classes"] and counts["people"] == 1 and counts["calendar_links"] == 1
        old_name = gone.name
        await dm.merge(s, None, keep.id, gone.id, counts)
    run, board, seen = await state()
    # the same rows, days, hours and rooms; only the department's name is the kept one's
    assert name in json.dumps(board, ensure_ascii=False)
    assert json.loads(json.dumps(board, ensure_ascii=False).replace(f'"{name}"', f'"{old_name}"')) == before[1]
    assert (run, seen) == (before[0], before[2])
