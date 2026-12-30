"""L641 (M-46): a room of a block that is not listed asks before it adds the block."""

from __future__ import annotations

from app.core import db as dbmod
from app.models import Building
from sqlalchemy import func, select

from tests import studio_support

bahar = studio_support.bahar


async def test_a_room_of_an_unlisted_block_asks_before_it_adds_the_block(bahar):  # noqa: F811
    c, h = bahar.client, bahar.planner

    async def blocks() -> int:
        async with dbmod.get_session_factory()() as s:
            q = select(func.count()).select_from(Building).where(Building.code == "Y")
            return int((await s.execute(q)).scalar_one())

    r = await c.post("/api/v1/rooms", json={"code": "Y 101", "capacity": 20}, headers=h)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "building_missing", r.text
    assert "Y Blok" in r.json()["detail"]["message_tr"] and await blocks() == 0
    r = await c.post("/api/v1/rooms", json={"code": "Y 101", "capacity": 20, "create_building": True}, headers=h)
    assert r.status_code == 201 and await blocks() == 1, r.text
    # the block is there now: the next room does not ask
    assert (await c.post("/api/v1/rooms", json={"code": "Y 102"}, headers=h)).status_code == 201
