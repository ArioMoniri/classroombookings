"""The studio's class list reads plain columns; every row must say what the loaded objects say."""

from __future__ import annotations

from app.core.db import get_engine, get_session_factory
from app.models import MeetingRequest, Section, User
from app.services import studio_classes as sc
from sqlalchemy import event, select

from tests import studio_support
from tests.studio_support import meeting_id
from tests.test_studio_classes import _classes

bahar = studio_support.bahar


async def _rows_from_objects(ids):
    async with get_session_factory()() as s:
        user = (await s.execute(select(User).where(User.email == "planner@example.com"))).scalar_one()
        return {r["id"]: r | {"rule_ids": []} for r in await sc.rows_for(s, ids, user)}


async def test_the_list_says_what_the_loaded_classes_say(bahar):
    phar = await meeting_id("PHAR 240", day=1, start=1)
    async with get_session_factory()() as s:
        other = (
            await s.execute(select(MeetingRequest.id).where(MeetingRequest.id != phar).order_by(MeetingRequest.id))
        ).scalars()
        ids = [phar, *list(other)[::9]]  # every ninth class of the real list
    r = await bahar.client.put(
        "/api/v1/studio/meetings/bulk",
        json={"ids": [phar], "patch": {"enrolment": 41, "requested_building": "C"}},
        headers=bahar.planner,
    )
    assert r.json()["updated"] == 1

    reads: list[str] = []
    engine = get_engine().sync_engine

    def seen(_c, _cur, statement, *_):
        reads.append(statement)

    event.listen(engine, "before_cursor_execute", seen)
    try:
        page = await _classes(bahar, limit=2000)
    finally:
        event.remove(engine, "before_cursor_execute", seen)
    listed = {x["id"]: x | {"rule_ids": []} for x in page["items"]}
    want = await _rows_from_objects(ids)
    fields = want[phar].keys()
    assert len(want) > 150 and all({k: listed[i][k] for k in fields} == row for i, row in want.items())
    assert {c["field"] for c in listed[phar]["changed_fields"]} == {"enrolment", "requested_building"}
    # the imported source row (the largest column) is read for the one edited section only
    with_source = [q for q in reads if q.startswith("SELECT sections.id, sections.source_row")]
    assert len(with_source) == 1 and with_source[0].count("?") == 1

    async with get_session_factory()() as s:  # the list was imported again with another row: the snapshot is stale
        sec_id = (await s.get(MeetingRequest, phar)).section_id
        sec = await s.get(Section, sec_id)
        sec.source_row = {**(sec.source_row or {}), "Kontenjan": "42"}
        await s.commit()
    row = next(x for x in (await _classes(bahar, limit=2000))["items"] if x["id"] == phar)
    assert row["changed_fields"] == [] and (await _rows_from_objects([phar]))[phar]["changed_fields"] == []
