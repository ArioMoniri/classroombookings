"""ROADMAP L2640: the booking API holds ``booking.slot_display.min_length`` (it was offered by the simple surfaces only).
A shorter span is refused with a Turkish sentence on every route a person books through; planners are not held to it."""

from __future__ import annotations

from datetime import date

import pytest

from tests.crbs_env import Env, env  # noqa: F401
from tests.test_crbs_fixes_bookings import _custom_role

API = "/api/v1"
ROOM = "A101"
DAY = date(2026, 2, 21)  # a Saturday: no classes in the published timetable


async def _shortest(env: Env, **values: object) -> None:  # noqa: F811
    extra = {f"booking.slot_display.{k}": v for k, v in values.items()}
    r = await env.client.put(f"{API}/settings", json={"extra": extra}, headers=env.admin)
    assert r.status_code == 200, r.text


async def _multi(env: Env, headers: dict[str, str], *periods: str, kind: str = "single", dry: bool = False):  # type: ignore[no-untyped-def]  # noqa: F811
    slots = [{"room_id": env.rooms[ROOM], "date": DAY.isoformat(), "period_id": env.periods[p]} for p in periods]
    sel = await env.client.post(f"{API}/bookings/multi", json={"slots": slots}, headers=headers)
    assert sel.status_code == 201, sel.text
    body = {"type": kind, "dry_run": dry, "slots": [{"mbs_id": s["mbs_id"]} for s in sel.json()["slots"]]}
    return await env.client.post(f"{API}/bookings/multi/{sel.json()['id']}/create", json=body, headers=headers)


def _refused(r, least: int, words: str) -> None:  # type: ignore[no-untyped-def]
    assert r.status_code == 409, r.text
    detail = r.json()["detail"]
    assert detail["code"] == "min_length" and detail["min_length"] == least
    assert words in detail["message_tr"] and detail["message_tr"].endswith("Daha uzun bir süre seçin.")


@pytest.fixture
async def teacher(env: Env) -> dict[str, str]:  # noqa: F811
    r = await env.client.put(f"{API}/org/settings", json={"approval_mode": "rules"}, headers=env.admin)
    assert r.status_code == 200, r.text
    return (await env.user("ml-t@example.edu"))[1]


async def test_one_is_no_minimum(env: Env, teacher: dict[str, str]) -> None:  # noqa: F811
    await _shortest(env, unit="blocks", block_minutes=60)
    assert (await env.book(teacher, ROOM, DAY, "P1")).status_code in (201, 202)


async def test_a_shorter_span_is_refused_in_turkish(env: Env, teacher: dict[str, str]) -> None:  # noqa: F811
    await _shortest(env, min_length=2, quick_span=4)
    _refused(await env.book(teacher, ROOM, DAY, "P1"), 2, "art arda 2 ders saati")
    # the same rule for one lesson of a selection, two lessons apart, and the dry run that the form shows first
    _refused(await _multi(env, teacher, "P1"), 2, "art arda 2 ders saati")
    _refused(await _multi(env, teacher, "P1", "P4", dry=True), 2, "art arda 2 ders saati")
    _refused(await _multi(env, teacher, "P1", "P2", "P5"), 2, "art arda 2 ders saati")
    ok = await _multi(env, teacher, "P1", "P2")
    assert ok.status_code in (200, 202) and len(ok.json()["created"]) == 2, ok.text


async def test_blocks_count_minutes(env: Env, teacher: dict[str, str]) -> None:  # noqa: F811
    await _shortest(env, unit="blocks", block_minutes=30, min_length=3, quick_span=4)  # 90 minutes
    _refused(await env.book(teacher, ROOM, DAY, "P1"), 3, "90 dakika")
    _refused(await _multi(env, teacher, "P1"), 3, "90 dakika")
    assert (await _multi(env, teacher, "P1", "P2")).status_code in (200, 202)  # 08:30-10:00


async def test_a_series_is_held_to_it_and_planners_are_not(env: Env, teacher: dict[str, str]) -> None:  # noqa: F811
    await _shortest(env, min_length=2, quick_span=2)
    rid = await _custom_role(env, "Seri rezervasyoncu", ["room.view", "book_recur.create"])
    _, secretary = await env.user("ml-s@example.edu", role_id=rid)
    one = {"room_id": env.rooms[ROOM], "date": DAY.isoformat(), "period_id": env.periods["P7"]}
    for path in ("recurring/preview", "recurring"):
        r = await env.client.post(f"{API}/bookings/{path}", json=one, headers=secretary)
        _refused(r, 2, "art arda 2 ders saati")
    assert (await env.book(env.planner, ROOM, DAY, "P8")).status_code in (201, 202)
    assert (await env.book(env.admin, ROOM, DAY, "P9")).status_code == 201


async def test_moving_a_booking_is_not_held_to_it(env: Env, teacher: dict[str, str]) -> None:  # noqa: F811
    """A booking made before the rule keeps its own length when it moves."""
    made = await env.book(teacher, ROOM, DAY, "P1")
    assert made.status_code in (201, 202), made.text
    await _shortest(env, min_length=2, quick_span=2)
    r = await env.client.put(
        f"{API}/bookings/{made.json()['id']}",
        params={"scope": "one"},
        json={"period_id": env.periods["P3"]},
        headers=env.admin,
    )
    assert r.status_code == 200, r.text
