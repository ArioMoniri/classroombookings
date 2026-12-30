"""A file that still writes a merged department the old way finds its classes under the department that stayed (#359):
the setup wizard keyed a section by its programme's name of today, so such a file made every class a second time."""

from __future__ import annotations

from app.core.db import get_session_factory
from app.importers import normalize as n
from app.models import ExamRequest, MeetingRequest, Program, Section
from app.services import department_merge as dm
from sqlalchemy import func, select

from tests.api_fixtures import login
from tests.council.conftest import BAHAR_LIST, EN_CSV
from tests.council.test_formats_api import upload
from tests.council.test_reupload import BODY, _dry, _n


async def test_the_old_spelling_makes_no_second_class_after_a_merge(client) -> None:  # type: ignore[no-untyped-def]
    h = await login(client)
    first = await upload(client, h, (BAHAR_LIST.name, BAHAR_LIST.read_bytes()), ai="false")
    r = await client.post(f"/api/v1/council/jobs/{first['id']}/commit", headers=h, json=BODY)
    assert r.status_code == 200, r.text
    async with get_session_factory()() as s:
        q = select(Section.program_id).where(Section.program_id.is_not(None)).group_by(Section.program_id)
        gone = await s.get(Program, (await s.execute(q.order_by(func.count().desc()).limit(1))).scalar_one())
        assert gone is not None
        name = f"{gone.name} Programı"
        assert n.program_spelling(name) == n.program_spelling(gone.name) and n.program_key(name) != gone.canonical_name
        keep = Program(name=name, canonical_name=n.program_key(name), is_evening=gone.is_evening)
        s.add(keep)
        await s.commit()
        keep_id, gone_id = keep.id, gone.id
        moved = (await dm.preview(s, keep_id, gone_id))["counts"]
        assert moved["classes"] > 20
        await dm.merge(s, None, keep_id, gone_id, moved)

    for name, data in ((BAHAR_LIST.name, BAHAR_LIST.read_bytes()), (EN_CSV.name, EN_CSV.read_bytes())):
        again = await _dry(client, h, (await upload(client, h, (name, data), ai="false"))["id"])
        for entity in ("programs", "sections", "meeting_requests", "exam_requests"):
            assert _n(again["counts"], entity, "create") == 0, (name, entity, again["counts"])
    async with get_session_factory()() as s:
        for model in (Section, ExamRequest):
            assert (await s.execute(select(func.count()).where(model.program_id == gone_id))).scalar_one() == 0
        assert (await s.execute(select(func.count(MeetingRequest.id)))).scalar_one() > 1300
