"""W3E-15 under row-level security (docs/SECURITY.md §4): the ``bookings`` policy lets every booking-module member read
all rows, so the usual rooms must state the person themselves; an account outside the module gets its own rows only."""

from __future__ import annotations

from datetime import date, timedelta

from app.core import db as dbmod
from app.core import rls
from app.models import Booking, User
from app.services.bookings_perms import load_access
from app.services.find_room import usual_rooms
from sqlalchemy import func, select, text

from tests.pg_support import pg_server, pg_url  # noqa: F401
from tests.test_rm_sec_rls_links_postgres import _seed_links, pg  # noqa: F401

TODAY = date(2026, 12, 1)


async def test_usual_rooms_are_the_callers_own_as_the_rls_role(pg):  # type: ignore[no-untyped-def]  # noqa: F811
    ids = await _seed_links()
    async with dbmod.get_session_factory()() as s:
        for week in range(1, 4):
            s.add(
                Booking(
                    user_id=ids["b"],
                    room_id=ids["room"],
                    period_id=ids["period"],
                    term_id=ids["term"],
                    date=TODAY - timedelta(days=7 * week),
                    start_period=1,
                    end_period=1,
                    status="BOOKED",
                )
            )
        await s.commit()
    for key, want in (("a", []), ("b", [ids["room"]])):
        async with dbmod.get_session_factory()() as s:
            user = await s.get(User, ids[key])
            access = await load_access(s, user)
            await rls.bind_user(s, user, access.perms)
            assert (await s.execute(text("select current_user"))).scalar_one() == rls.RLS_ROLE
            # the policy alone does not hide the colleague's bookings from a member
            assert (await s.execute(select(func.count(Booking.id)))).scalar_one() == 3
            assert await usual_rooms(s, access, TODAY) == want, key
