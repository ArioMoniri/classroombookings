"""Row-level security on the link tables (alembic 0051_rls_links; docs/SECURITY.md §4, ROADMAP "R4, R5").

``calendar_connections`` (OAuth tokens), ``user_channels`` / ``channel_link_codes`` (phone numbers, chat ids),
``notice_acks``, ``multi_bookings`` + slots and ``booking_waits`` (0057): a signed-in user's SQL, run as the non-owner role ``smartsched_rls``,
reaches the own rows only; the administrators of the API rights and the background jobs still work, and so do the
steps that serve somebody else inside the actor's request (calendar push enqueue, channel fan-out).
"""

from __future__ import annotations

import os
from collections.abc import AsyncIterator
from datetime import date, datetime, time, timedelta

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import DBAPIError

if os.environ.get("SMARTSCHED_PG_URL"):
    os.environ.setdefault("TEST_POSTGRES_URL", os.environ["SMARTSCHED_PG_URL"])

from app.core import db as dbmod  # noqa: E402
from app.core import rls  # noqa: E402
from app.models import (  # noqa: E402
    BookingPeriod,
    BookingSchedule,
    BookingWait,
    Building,
    CalendarConnection,
    CalendarSyncJob,
    ChannelLinkCode,
    ConstraintRow,
    MultiBooking,
    MultiBookingSlot,
    NoticeAck,
    PrivacyNotice,
    Room,
    Term,
    User,
    UserChannel,
)
from app.services import booking_waits, calendar_connectors  # noqa: E402
from app.services.channels import adapters  # noqa: E402
from app.services.events import DomainEvent  # noqa: E402
from sqlalchemy import select  # noqa: E402

from tests.pg_support import pg_server, pg_url  # noqa: E402, F401
from tests.test_w3_sec_rls_postgres import _as, _seed_people  # noqa: E402

NOW = datetime(2026, 12, 1, 9, 0)
OWNED = (
    "calendar_connections",
    "user_channels",
    "channel_link_codes",
    "notice_acks",
    "multi_bookings",
    "booking_waits",  # 0057: the waiting list of full slots
)


@pytest.fixture
async def pg(pg_url) -> AsyncIterator[str]:  # noqa: F811
    dbmod.configure_engine(pg_url)
    yield pg_url
    await dbmod.dispose_engine()


async def _seed_links() -> dict[str, int]:
    ids = await _seed_people()
    async with dbmod.get_session_factory()() as s:
        term = Term(
            code="2026-GUZ", name="2026 Güz", kind="REGULAR", start_date=date(2026, 9, 21), end_date=date(2027, 1, 15)
        )
        building = Building(code="Z", name="Z Blok")
        schedule = BookingSchedule(name="Ders saatleri")
        notice = PrivacyNotice(version=1, language="tr", title="Aydınlatma", body_md="Metin", published_at=NOW)
        s.add_all([term, building, schedule, notice])
        await s.flush()
        room = Room(building_id=building.id, code="Z101", display_name="Z 101", capacity=40, exam_capacity=20)
        period = BookingPeriod(
            schedule_id=schedule.id,
            name="P1",
            time_start=time(9, 0),
            time_end=time(9, 50),
            start_period=1,
            end_period=1,
        )
        s.add_all([room, period])
        await s.flush()
        for key in ("a", "b"):
            uid = ids[key]
            s.add(CalendarConnection(user_id=uid, provider="google", status="ACTIVE", export_scopes=["my_classes"]))
            s.add(
                UserChannel(user_id=uid, kind="sms", address_enc="x", address_hash=f"{uid:064d}", display_hint="••33")
            )
            s.add(
                ChannelLinkCode(
                    user_id=uid, kind="sms", code_hash=f"{uid:064d}", expires_at=NOW + timedelta(minutes=10)
                )
            )
            s.add(NoticeAck(user_id=uid, notice_id=notice.id))
            mb = MultiBooking(user_id=uid, term_id=term.id)
            mb.slots.append(MultiBookingSlot(date=date(2026, 12, 7), period_id=period.id, room_id=room.id))
            s.add(mb)
            s.add(BookingWait(user_id=uid, term_id=term.id, date=date(2026, 12, 7), start_period=1, end_period=2))
        await s.commit()
        ids.update(term=term.id, period=period.id, room=room.id, notice=notice.id)
    return ids


async def test_own_rows_only_and_no_write_on_another_persons_rows(pg):  # type: ignore[no-untyped-def]
    ids = await _seed_links()
    a, b = ids["a"], ids["b"]
    s = await _as(a)
    try:
        assert (await s.execute(text("select current_user"))).scalar_one() == rls.RLS_ROLE  # not the table owner
        for table in OWNED:
            got = [r[0] for r in (await s.execute(text(f"select user_id from {table}"))).all()]
            assert got == [a], (table, got)
            assert (await s.execute(text(f"delete from {table} where user_id = :b"), {"b": b})).rowcount == 0, table
        # the slots follow their selection
        slots = (await s.execute(text("select count(*) from multi_booking_slots"))).scalar_one()
        assert slots == 1
        r = await s.execute(text("update user_channels set status = 'blocked' where user_id = :b"), {"b": b})
        assert r.rowcount == 0
        await s.rollback()
        with pytest.raises(DBAPIError, match="row-level security"):
            await s.execute(
                text("insert into multi_bookings (user_id, term_id, created_at) values (:b, :term, now())"), ids
            )
        await s.rollback()
        other = None
        async with rls.system_scope(s):
            other = (await s.execute(text("select id from multi_bookings where user_id = :b"), {"b": b})).scalar_one()
        with pytest.raises(DBAPIError, match="row-level security"):
            await s.execute(
                text(
                    "insert into multi_booking_slots (mb_id, date, period_id, room_id) "
                    "values (:m, '2026-12-08', :period, :room)"
                ),
                {"m": other, **ids},
            )
        await s.rollback()
        # an own row can be handed to nobody else
        with pytest.raises(DBAPIError, match="row-level security"):
            await s.execute(text("update calendar_connections set user_id = :b where user_id = :a"), ids)
        await s.rollback()
    finally:
        await s.close()


async def test_admin_and_background_jobs_see_everyone_and_no_context_sees_nothing(pg):  # type: ignore[no-untyped-def]
    ids = await _seed_links()
    everyone = {ids["a"], ids["b"]}
    s = await _as(ids["admin"])
    try:
        for table in OWNED:
            assert {r[0] for r in (await s.execute(text(f"select user_id from {table}"))).all()} == everyone, table
    finally:
        await s.close()
    async with dbmod.get_session_factory()() as worker:  # the outbox drains, nightly repair, retention purge
        for table in OWNED:
            assert (await worker.execute(text(f"select count(*) from {table}"))).scalar_one() == 2, table
        assert await calendar_connectors.queue_nightly(worker) in (0, 2)  # 0 while calendar sync is switched off
    eng = create_engine(pg)
    try:
        with eng.begin() as c:
            c.execute(text(f"set local role {rls.RLS_ROLE}"))
            for table in (*OWNED, "multi_booking_slots"):
                assert c.execute(text(f"select count(*) from {table}")).scalar_one() == 0, table
    finally:
        eng.dispose()


async def test_settings_admin_without_user_rights_is_not_let_into_acks_and_selections(pg):  # type: ignore[no-untyped-def]
    ids = await _seed_links()
    async with dbmod.get_session_factory()() as s:
        user = await s.get(User, ids["a"])
        await rls.bind_user(s, user, {"setup.settings"})
        for table, n in (
            ("calendar_connections", 2),  # the integrations page counts them
            ("user_channels", 2),  # switching web push off removes its subscriptions
            ("channel_link_codes", 1),
            ("notice_acks", 1),
            ("multi_bookings", 1),
            ("booking_waits", 1),
        ):
            assert (await s.execute(text(f"select count(*) from {table}"))).scalar_one() == n, table


async def test_an_actor_still_enqueues_the_calendar_push_of_somebody_else(pg, monkeypatch):  # type: ignore[no-untyped-def]
    ids = await _seed_links()

    async def on(_session) -> bool:  # type: ignore[no-untyped-def]
        return True

    monkeypatch.setattr(calendar_connectors.feeds, "sync_enabled", on)
    s = await _as(ids["a"])
    try:
        assert await calendar_connectors.queue_classes(s, user_ids={ids["b"]}) == 1
        await s.commit()
        assert (await s.execute(text("select count(*) from calendar_connections"))).scalar_one() == 1  # scoped again
    finally:
        await s.close()
    async with dbmod.get_session_factory()() as worker:
        owner = await worker.execute(
            select(CalendarConnection.user_id).join(
                CalendarSyncJob, CalendarSyncJob.connection_id == CalendarConnection.id
            )
        )
        assert owner.scalars().all() == [ids["b"]]


async def test_a_change_by_one_person_starts_the_sweep_for_another(pg):  # type: ignore[no-untyped-def]
    """W3E-23: only B waits; A, who cannot see that row, changes a booking. The sweep itself runs as system."""
    ids = await _seed_links()
    s = await _as(ids["a"])
    try:
        await s.execute(text("delete from booking_waits"))
        assert (await s.execute(text("select count(*) from booking_waits"))).scalar_one() == 0
        await booking_waits.on_domain_event(s, DomainEvent("booking.cancel", "booking", 1))
        assert s.sync_session.info.get(booking_waits.JOB_KEY) is True
        await s.rollback()
        assert booking_waits.JOB_KEY not in s.sync_session.info
    finally:
        await s.close()
    async with dbmod.get_session_factory()() as worker:
        assert (await booking_waits.sweep(worker))["ended"] == 2  # both slots are past; A's delete was rolled back


async def test_an_actor_notifies_the_linked_address_of_somebody_else(pg, monkeypatch):  # type: ignore[no-untyped-def]
    ids = await _seed_links()

    async def sender(_session, _kind):  # type: ignore[no-untyped-def]
        return object()

    monkeypatch.setattr(adapters.config, "sender_for", sender)
    s = await _as(ids["a"])
    try:
        b = await s.get(User, ids["b"])
        sms = next(x for x in adapters.ADAPTERS if x.name == "sms")
        assert await sms.available_for(s, b) is True
    finally:
        await s.close()


async def test_a_secretary_reads_other_peoples_wishes_only_through_the_department_filter(pg):  # type: ignore[no-untyped-def]
    """The policy on ``constraints`` stays as it is (planning.department is not in it): the route reads inside
    ``system_scope`` after its department check, a plain query of the same request does not."""
    from app.api.v1 import moderation as api
    from app.services.moderation import Scope

    ids = await _seed_links()
    async with dbmod.get_session_factory()() as s:
        s.add(
            ConstraintRow(
                term_id=ids["term"],
                kind="room_preference",
                source="TEACHER",
                created_by=ids["b"],
                enabled=False,
                params={"event_ids": [7]},
                source_ref={"review": "pending", "request_ids": [7]},
            )
        )
        await s.commit()
        user = await s.get(User, ids["a"])
        await rls.bind_user(s, user, {"planning.department", "room.view"})
        mine = await s.execute(text("select count(*) from constraints where term_id = :term"), ids)
        assert mine.scalar_one() == 0
        scope = Scope(False, frozenset(), "department", frozenset({1}))
        assert list(await api._wishes(s, ids["term"], scope)) == [7]
        again = await s.execute(text("select count(*) from constraints where term_id = :term"), ids)
        assert again.scalar_one() == 0  # scoped again
