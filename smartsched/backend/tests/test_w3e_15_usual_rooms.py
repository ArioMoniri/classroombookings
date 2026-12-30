"""W3E-15 (ROADMAP): "Genellikle kullandığınız" on /reserve: ``POST /rooms/find`` with ``usual`` names up to three rooms
the caller books most often, from the caller's own bookings only, and only when they are free for the search.

Real Bahar 2026 data (``tests/crbs_env``; clock Monday 16 Feb 2026 08:00). Wednesday 18 Feb P3-P5 is free in A 201,
A 202 and A 203 (``test_wave1_find_room``); the history is written straight into the table."""

from __future__ import annotations

from collections.abc import Iterable
from datetime import date, timedelta

import pytest
from app.api.v1 import find_room as find_api
from app.core import db as dbmod
from app.models import Booking, Faculty, Room
from sqlalchemy import update

from tests.crbs_env import env  # noqa: F401

FIND = "/api/v1/rooms/find"
WED = date(2026, 2, 18)
BODY = {"date": WED.isoformat(), "start": 3, "end": 5, "headcount": 90, "include_busy": False, "usual": True}


@pytest.fixture(autouse=True)
def _no_throttle() -> None:
    find_api.FIND_LIMIT.reset()


async def _history(env, user_id: int, room: str, days: Iterable[int], *, status: str = "BOOKED", periods=(1,)) -> None:  # noqa: F811
    """One booking per period on each ``days`` ago (negative: ahead)."""
    async with dbmod.get_session_factory()() as s:
        for ago in days:
            for p in periods:
                s.add(
                    Booking(
                        room_id=env.rooms[room],
                        date=date(2026, 2, 16) - timedelta(days=ago),
                        start_period=p,
                        end_period=p,
                        period_id=env.periods[f"P{p}"],
                        term_id=env.term_id,
                        user_id=user_id,
                        status=status,
                    )
                )
        await s.commit()


async def _usual(env, headers, **extra) -> list[str]:  # noqa: F811
    r = await env.client.post(FIND, json={**BODY, **extra}, headers=headers)
    assert r.status_code == 200, r.text
    out = r.json()
    codes = {v: k for k, v in env.rooms.items()}
    listed = {x["room_id"] for x in out["results"] if x["status"] in ("free", "requestable")}
    assert set(out["usual"]) <= listed  # never a room that is not in the free list
    return [codes[i] for i in out["usual"]]


async def test_no_history_and_only_other_peoples_history_name_nothing(env):  # noqa: F811
    ayse, h_ayse = await env.user("ayse.yilmaz@uni.edu.tr")
    other, h_other = await env.user("ali.demir@uni.edu.tr")
    assert await _usual(env, h_ayse) == []
    await _history(env, other, "A203", range(7, 40, 7))
    assert await _usual(env, h_ayse) == []
    assert await _usual(env, env.admin) == []  # an administrator sees every booking, but these are not theirs
    assert await _usual(env, h_other) == ["A203"]
    # not asked for: not computed
    out = (await env.client.post(FIND, json={**BODY, "usual": False}, headers=h_other)).json()
    assert out["usual"] == []
    # the flag is no search term: it is not kept in the recent searches
    recent = (await env.client.get(f"{FIND}/recent", headers=h_other)).json()
    assert recent and all("usual" not in x for x in recent)


async def test_most_used_first_by_days_not_periods_and_free_ones_only(env):  # noqa: F811
    ayse, headers = await env.user("ayse.yilmaz@uni.edu.tr")
    await _history(env, ayse, "A203", (7, 14, 21))
    await _history(env, ayse, "A201", (8, 15), periods=(1, 2, 3))  # six rows, two days
    await _history(env, ayse, "A204", (1, 2, 3, 4, 5, 6))  # the most used, but a class holds it on Wednesday P3-P5
    await _history(env, ayse, "A101", (1, 2, 3, 4, 5, 6))  # too small for 90 people
    await _history(env, ayse, "A202", (3,))  # once is not a habit
    assert await _usual(env, headers) == ["A203", "A201"]
    # it survives a cut of the list, and the list keeps its own order
    out = (await env.client.post(FIND, json={**BODY, "limit": 1}, headers=headers)).json()
    assert out["usual"] == [env.rooms["A203"], env.rooms["A201"]]
    assert [x["code"] for x in out["results"]] == ["A201", "A203"]


async def test_cancelled_and_old_bookings_do_not_count_and_three_is_the_limit(env):  # noqa: F811
    ayse, headers = await env.user("ayse.yilmaz@uni.edu.tr")
    await _history(env, ayse, "A203", (7, 14, 21), status="CANCELLED")
    await _history(env, ayse, "A202", (400, 407, 414))
    assert await _usual(env, headers) == []
    small = {"headcount": 0, "start": 17, "end": 17}
    free = (await env.client.post(FIND, json={**BODY, **small, "limit": 200}, headers=headers)).json()["results"]
    codes = [x["code"] for x in free if x["status"] == "free"][:5]
    assert len(codes) == 5
    for n, code in enumerate(codes):
        await _history(env, ayse, code, range(30, 30 + 2 + n))
    assert await _usual(env, headers, **small) == codes[:1:-1]


async def test_a_room_the_caller_may_no_longer_use_is_not_named(env):  # noqa: F811
    ayse, headers = await env.user("ayse.yilmaz@uni.edu.tr")
    await _history(env, ayse, "A203", (7, 14))
    await _history(env, ayse, "A201", (7, 14))
    assert sorted(await _usual(env, headers)) == ["A201", "A203"]
    async with dbmod.get_session_factory()() as s:
        fac = Faculty(name="Başka Fakülte", canonical_name="başka fakülte")
        s.add(fac)
        await s.flush()
        await s.execute(update(Room).where(Room.id == env.rooms["A203"]).values(owner_faculty_id=fac.id))
        await s.execute(update(Room).where(Room.id == env.rooms["A201"]).values(is_bookable=False))
        await s.commit()
    assert await _usual(env, headers) == []
