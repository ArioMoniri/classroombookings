"""The import undo under row-level security (PostgreSQL): a row of somebody else that the actor cannot see still stops
the delete of the imported row it hangs on (foreign key cascades ignore row security)."""

from __future__ import annotations

from datetime import date, time

from app.core import db as dbmod
from app.models import BookingPeriod, BookingSchedule, MultiBooking, MultiBookingSlot, Room, Term
from sqlalchemy import func, select

from tests.api_fixtures import login
from tests.crbs_support import make_user
from tests.pg_support import pg_server  # noqa: F401
from tests.test_import_room_master import ROOM_MASTER
from tests.test_rf06_reimport import API, _upload
from tests.test_w3_sec_rls_postgres_api import client, pg_db, pg_template  # noqa: F401


async def _slots() -> int:
    async with dbmod.get_session_factory()() as s:
        return int((await s.execute(select(func.count()).select_from(MultiBookingSlot))).scalar_one())


async def test_another_persons_room_selection_stops_the_undo(client) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    h = await login(client)
    r = await client.post(f"{API}/roles", json={"name": "Derslik sorumlusu", "permissions": ["setup.rooms"]}, headers=h)
    assert r.status_code == 201, r.text
    _uid, rooms = await make_user(client, h, "derslik@example.edu.tr", role="VIEWER", role_id=r.json()["id"])
    other, _h = await make_user(client, h, "baska.kisi@example.edu.tr", role="TEACHER")
    job = await _upload(client, rooms, "room-master", ROOM_MASTER)
    assert job["status"] == "DONE" and job["undo"]["created"] > 0, job

    async with dbmod.get_session_factory()() as s:
        room = (await s.execute(select(Room).order_by(Room.id).limit(1))).scalar_one()
        term = Term(
            code="2026-GUZ", name="2026 Güz", kind="REGULAR", start_date=date(2026, 9, 21), end_date=date(2027, 1, 15)
        )
        schedule = BookingSchedule(name="Ders saatleri (deneme)")
        s.add_all([term, schedule])
        await s.flush()
        period = BookingPeriod(
            schedule_id=schedule.id,
            name="P1",
            time_start=time(9, 0),
            time_end=time(9, 50),
            start_period=1,
            end_period=1,
        )
        s.add(period)
        await s.flush()
        selection = MultiBooking(user_id=other, term_id=term.id)
        selection.slots.append(MultiBookingSlot(date=date(2026, 12, 7), period_id=period.id, room_id=room.id))
        s.add(selection)
        await s.commit()
        room_id, room_code, selection_id = room.id, room.code, selection.id

    r = await client.post(f"{API}/imports/{job['id']}/undo", headers=rooms)
    assert r.status_code == 409, r.text
    detail = r.json()["detail"]
    assert detail["code"] == "later_edits"
    hit = next(b for b in detail["blocked"] if b.get("used_by") == "multi_booking_slots")
    assert (hit["entity"], hit["id"], hit["reason"]) == ("rooms", room_id, "in_use")
    # what uses it is named by its kind only: no person, no id of their selection
    assert set(hit) == {"entity", "id", "label", "reason", "used_by"}
    assert "baska" not in r.text and f'"{other}"' not in r.text
    assert await _slots() == 1

    # once the selection is gone the same person can undo, and the rooms go
    async with dbmod.get_session_factory()() as s:
        await s.delete(await s.get(MultiBooking, selection_id))
        await s.commit()
    r = await client.post(f"{API}/imports/{job['id']}/undo", headers=rooms)
    assert r.status_code == 200, r.text
    async with dbmod.get_session_factory()() as s:
        assert (await s.execute(select(Room.id).where(Room.code == room_code))).first() is None
