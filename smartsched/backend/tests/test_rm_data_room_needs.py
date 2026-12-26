"""Typed room needs (P19-T5): the feature catalogue is what rooms have and what classes ask for. Bahar 2026 fixture:
PHAR 240 is locked in A 206; rows 1119/1120 of the list ask for JASP / JAMOVI, row 609 for a room near the ground
floor ("Giriş Kata Yakın Olmasını rica etti hocamız")."""

from __future__ import annotations

import json
import sqlite3

from alembic import command
from app.core.db import get_session_factory
from app.models import ConstraintRow, MeetingRequest, RoomCustomField, RoomCustomFieldOption, StudioDraft, User
from app.services import room_needs
from app.services.studio import build_draft_input
from sqlalchemy import select

from tests import studio_support
from tests.studio_support import meeting_id, room
from tests.test_crbs_migration import _run
from tests.test_preference_text import BAHAR_LIST, subset
from tests.test_studio_precheck import _items_for, _precheck

bahar = studio_support.bahar
FEAT = "/api/v1/room-admin/features"


async def _feature(b, name, tag, options=None, type_="BOOLEAN"):
    body = {"name": name, "type": type_, "solver_tag": tag, "options": options or []}
    r = await b.client.post(FEAT, json=body, headers=b.admin)
    assert r.status_code in (200, 201), r.text
    return r.json()


async def _give(b, code, values):
    rid = (await room(code)).id
    r = await b.client.put(f"/api/v1/room-admin/rooms/{rid}/features", json=values, headers=b.admin)
    assert r.status_code == 200, r.text
    return r.json()["tags"]


async def _ask(b, ids, tags):
    return await b.client.put(
        "/api/v1/studio/meetings/bulk", json={"ids": ids, "patch": {"requested_tags": tags}}, headers=b.planner
    )


async def _input():
    async with get_session_factory()() as s:
        uid = (await s.execute(select(User.id).where(User.email == "planner@example.com"))).scalar_one()
        draft = (await s.execute(select(StudioDraft).where(StudioDraft.user_id == uid))).scalar_one()
        return (await build_draft_input(s, draft)).inp


async def test_a_class_asks_for_one_option_and_the_solver_gets_it_as_a_must(bahar):
    await _precheck(bahar)
    before = await _input()
    soft = await _feature(bahar, "Yazılım", "SOFTWARE", ["JASP", "SPSS", "R Studio"], "MULTISELECT")
    a206 = await _give(bahar, "A206", {"Yazılım": ["JASP", "R Studio"]})
    a103 = await _give(bahar, "A103", {"Yazılım": ["SPSS"]})
    assert {"SOFTWARE:JASP", "SOFTWARE:R_STUDIO"} <= set(a206) and "SOFTWARE:SPSS" in a103 and "PC" in a103
    # the catalogue alone changes no class
    now = await _input()
    assert [e.required_tags for e in now.events] == [e.required_tags for e in before.events]

    r = await bahar.client.get("/api/v1/rooms/needs", headers=bahar.planner)
    needs = {x["tag"]: x for x in r.json()}
    assert needs["SOFTWARE:JASP"] == {"tag": "SOFTWARE:JASP", "label": "Yazılım: JASP", "category": None, "rooms": 1}
    assert "SOFTWARE" not in needs

    phar = await meeting_id("PHAR 240", day=1, start=1)
    r = await _ask(bahar, [phar], ["SOFTWARE:JASP"])
    assert r.status_code == 200 and r.json()["updated"] == 1, r.text
    ev = next(e for e in (await _input()).events if e.id == phar)
    assert ev.required_tags == {"SOFTWARE:JASP"}
    r = await _ask(bahar, [phar], ["SOFTWARE:WORD"])  # not in the catalogue
    assert r.status_code == 422 or r.json()["updated"] == 0

    # taking the option away under a class that needs it asks first
    r = await bahar.client.put(
        f"{FEAT}/{soft['id']}",
        json={"name": "Yazılım", "type": "MULTISELECT", "solver_tag": "SOFTWARE", "options": ["SPSS"]},
        headers=bahar.admin,
    )
    assert r.status_code == 409 and r.json()["detail"]["code"] == "solver_tag_impact", r.text
    # a room master edit of the plain tags keeps what the typed values say; clearing the value takes the tag away
    rid = (await room("A206")).id
    r = await bahar.client.put(f"/api/v1/rooms/{rid}", json={"tags": ["LAB"]}, headers=bahar.planner)
    assert r.status_code == 200 and set(r.json()["tags"]) == {"LAB", "SOFTWARE:JASP", "SOFTWARE:R_STUDIO"}
    assert set(await _give(bahar, "A206", {"Yazılım": ["R Studio"]})) == {"LAB", "SOFTWARE", "SOFTWARE:R_STUDIO"}
    # nobody has JASP now: the pre-check says it by its name
    item = next(it for it in _items_for(await _precheck(bahar), phar) if "JASP" in it["message"]["tr"])
    assert "Yazılım: JASP" in item["message"]["tr"] and "SOFTWARE" not in item["message"]["en"]


async def test_step_free_reaches_the_solver_as_the_tag_no_lock_waives(bahar):
    await _precheck(bahar)
    await _feature(bahar, "Engelli erişimi", "STEP_FREE")
    await _give(bahar, "A101", {"Engelli erişimi": True})
    assert not any("ACCESSIBLE" in r.tags for r in (await _input()).rooms)  # nobody asks: rooms as they were
    phar = await meeting_id("PHAR 240", day=1, start=1)  # locked in A 206, which is not step-free
    assert (await _ask(bahar, [phar], ["STEP_FREE"])).json()["updated"] == 1
    inp = await _input()
    assert {r.code for r in inp.rooms if "ACCESSIBLE" in r.tags} == {"A101"}
    assert next(e for e in inp.events if e.id == phar).required_tags == {"ACCESSIBLE"}
    items = _items_for(await _precheck(bahar), phar)
    assert any(it["severity"] == "error" for it in items), items
    assert not any(f["option"] == "drop_tag" for it in items for f in it["fixes"])


async def test_record_only_and_removed_tags_do_not_bind():
    enforced = frozenset({"PC", "STEP_FREE", "ACCESSIBLE", "SOFTWARE:JASP"})
    assert room_needs.required(["LAB", "TIP", "AMPHI", "OLD", "PC"], enforced) == {"PC"}
    assert room_needs.required(["STEP_FREE", "SOFTWARE:JASP"], enforced) == {"ACCESSIBLE", "SOFTWARE:JASP"}


async def test_free_text_wishes_name_the_option_or_the_floor(session, tmp_path) -> None:
    from app.importers.planning_list import import_planning_list

    soft = RoomCustomField(name="Yazılım", type="MULTISELECT", solver_tag="SOFTWARE")
    soft.options = [RoomCustomFieldOption(value="SPSS", pos=0), RoomCustomFieldOption(value="JASP", pos=1)]
    session.add_all(
        [
            soft,
            RoomCustomField(name="Engelli erişimi", type="BOOLEAN", solver_tag="STEP_FREE"),
            RoomCustomField(name="Giriş katı", type="BOOLEAN", solver_tag="GROUND_FLOOR"),
        ]
    )
    await session.commit()
    await import_planning_list(session, subset(BAHAR_LIST, [609, 1119], tmp_path / "x.xlsx"), "T-NEEDS")
    rows = list((await session.execute(select(ConstraintRow).order_by(ConstraintRow.id))).scalars())
    assert sorted((c.params["required_tags"], c.hardness) for c in rows if c.kind == "room_tags") == [
        (["GROUND_FLOOR"], "soft"),
        (["SOFTWARE:JASP"], "soft"),
    ]
    # free text never becomes a Must on the class itself
    asked = [t for m in (await session.execute(select(MeetingRequest))).scalars() for t in m.requested_tags or []]
    assert not {"GROUND_FLOOR", "SOFTWARE:JASP"} & set(asked)


def test_migration_0054_gives_the_rooms_their_option_tags_once(tmp_path):
    path = tmp_path / "m.db"
    url = f"sqlite+aiosqlite:///{path}"
    _run(url, command.upgrade, "0053_user_departments")
    con = sqlite3.connect(path)
    con.execute(
        "insert into rooms (id, code, display_name, capacity, exam_capacity, tags, is_bookable, custom_fields, pos, "
        "created_at, updated_at) values (3, 'A103', 'A 103', 47, 33, '[\"PC\"]', 1, '{}', 0, '2026-10-01', '2026-10-01'), "
        "(10, 'A201', 'A 201', 96, 48, '[\"TIP\"]', 1, '{}', 0, '2026-10-01', '2026-10-01')"
    )
    con.execute(
        "insert into room_custom_fields (id, name, type, pos, solver_tag) values (90, 'Yazılım', 'MULTISELECT', 1, "
        "'SOFTWARE'), (91, 'Zemin', 'SELECT', 2, 'FLOOR'), (92, 'Renk', 'SELECT', 3, null)"
    )
    con.execute(
        "insert into room_custom_field_options (id, field_id, value, pos) values (1, 90, 'JASP', 0), "
        "(2, 90, 'Çizim programı', 1), (3, 91, 'Halı', 0), (4, 92, 'Mavi', 0)"
    )
    con.execute(
        "insert into room_custom_field_values (room_id, field_id, value, value_json) values (3, 90, null, '[1, 2]'), "
        "(3, 91, '3', null), (3, 92, '4', null)"
    )
    con.commit()
    con.close()

    def tags():
        with sqlite3.connect(path) as c:
            return [json.loads(t) for (t,) in c.execute("select tags from rooms order by id")]

    _run(url, command.upgrade, "head")
    expected = ["PC", "SOFTWARE:JASP", "SOFTWARE:ÇIZIM_PROGRAMI", "FLOOR:HALI"]
    assert tags() == [expected, ["TIP"]]
    from app.services.rooms_features import option_tag

    assert option_tag("SOFTWARE", "Çizim programı") == expected[2]  # the same spelling as the running code
    _run(url, command.downgrade, "0053_user_departments")
    assert tags() == [["PC"], ["TIP"]]
