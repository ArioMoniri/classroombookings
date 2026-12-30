"""Roadmap channels: a department post goes to the channel of the room's department, and the admin page counts the
messages sent this month."""

from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any

from app.core import db as dbmod
from app.models import ChannelDelivery, Program
from app.models.base import utcnow
from app.models.catalog import Room
from app.services import kvkk
from app.services.channels import outbox
from sqlalchemy import select

from tests.crbs_env import env  # noqa: F401
from tests.test_channels_support import TEAMS_URL, drain, enable, enable_telegram, net  # noqa: F401

THU = date(2026, 2, 19)


async def _setup(env, targets: dict[int, str]) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    c = env.client
    await c.put("/api/v1/org/settings", json={"approval_mode": "all"}, headers=env.admin)
    await c.put(
        "/api/v1/calendar/admin/settings", json={"public_url": "https://smartsched.uni.edu.tr"}, headers=env.admin
    )
    await enable(c, env.admin, "teams")
    for dept, url in targets.items():
        r = await c.put(f"/api/v1/channels/admin/teams/departments/{dept}", json={"url": url}, headers=env.admin)
        assert r.status_code == 200, r.text


async def _two_departments() -> tuple[Program, Program]:
    async with dbmod.get_session_factory()() as s:
        rows = list((await s.execute(select(Program).order_by(Program.id))).scalars())
        a = rows[0]
        b = next(p for p in rows if p.faculty_id != a.faculty_id and p.faculty_id is not None)
        return a, b


async def _approver(env, email: str, dept: int) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    _, h = await env.user(
        email, role="ADMIN", firstname="G", lastname="A", approves_for=[{"type": "all"}], department_id=dept
    )
    r = await env.client.put(
        "/api/v1/me/notification-preferences", json={"events": {"approval.requested": {"teams": True}}}, headers=h
    )
    assert r.status_code == 200, r.text


async def _room(env, code: str, **values: Any) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    async with dbmod.get_session_factory()() as s:
        room = await s.get(Room, env.rooms[code])
        assert room is not None
        for k, v in values.items():
            setattr(room, k, v)
        await s.commit()


def _posts(net) -> list[str]:  # type: ignore[no-untyped-def]  # noqa: F811
    return [s[0] for s in net.sent if s[0].startswith("workflow")]


OTHER_URL = TEAMS_URL.replace("4f1c2b9a7d6e", "9a8b7c6d5e4f")


async def test_the_post_goes_to_the_rooms_department_not_the_approvers(env, net):  # noqa: F811
    mine, rooms_dept = await _two_departments()
    await _setup(env, {mine.id: TEAMS_URL, rooms_dept.id: OTHER_URL})
    await _approver(env, "onay1@uni.edu.tr", mine.id)
    keeper, _ = await env.user("sorumlu@uni.edu.tr", firstname="S", lastname="S", department_id=rooms_dept.id)
    await _room(env, "A102", owner_user_id=keeper)
    _, asker = await env.user("isteyen@uni.edu.tr", firstname="I", lastname="Y")
    assert (await env.book(asker, "A102", THU, "P1")).status_code == 202
    await drain()
    (post,) = _posts(net)
    assert "9a8b7c6d5e4f" in post and "4f1c2b9a7d6e" not in post
    # the monthly counter: one accepted Teams post, nothing on the other channels
    r = (await env.client.get("/api/v1/channels/admin", headers=env.admin)).json()
    counts = {c["kind"]: c["sent_this_month"] for c in r["channels"]}
    assert counts.pop("teams") == 1 and set(counts.values()) == {0}


async def test_a_faculty_room_posts_to_its_faculty_and_an_unmapped_one_nowhere(env, net):  # noqa: F811
    mine, other = await _two_departments()
    await _setup(env, {mine.id: TEAMS_URL, other.id: OTHER_URL})
    await _approver(env, "onay2@uni.edu.tr", mine.id)
    # only the faculty's own academicians may ask for its rooms
    _, asker = await env.user("isteyen2@uni.edu.tr", firstname="I", lastname="Y", department_id=other.id)
    await _room(env, "A102", owner_faculty_id=other.faculty_id)
    r = await env.book(asker, "A102", THU, "P1")
    assert r.status_code == 202, r.text
    await drain()
    (post,) = _posts(net)
    assert "9a8b7c6d5e4f" in post

    # the keeper's department has no channel: the approver's department must not read about it
    async with dbmod.get_session_factory()() as s:
        third = next(
            p
            for p in (await s.execute(select(Program).order_by(Program.id))).scalars()
            if p.id not in (mine.id, other.id)
        )
    keeper, _ = await env.user("sorumlu3@uni.edu.tr", firstname="S", lastname="S", department_id=third.id)
    await _room(env, "A102", owner_faculty_id=None, owner_user_id=keeper)
    assert (await env.book(asker, "A102", THU + timedelta(days=7), "P2")).status_code == 202
    await drain()
    assert len(_posts(net)) == 1


async def test_the_month_starts_on_the_first_in_istanbul(env, net):  # noqa: F811
    await enable_telegram(env.client, env.admin)
    async with dbmod.get_session_factory()() as s:
        for i, (status, at) in enumerate(
            [
                ("SENT", datetime(2026, 2, 28, 21, 30)),  # 1 March 00:30 in Istanbul
                ("SENT", datetime(2026, 2, 28, 20, 30)),  # 28 February 23:30
                ("FAILED", None),
                ("SENT", datetime(2026, 3, 10, 9, 0)),
            ]
        ):
            s.add(
                ChannelDelivery(
                    kind="telegram",
                    event="approval.approved",
                    dedupe_key=f"k{i}",
                    payload={},
                    status=status,
                    sent_at=at,
                    created_at=utcnow(),
                )
            )
        await s.flush()
        assert (await outbox.sent_this_month(s, datetime(2026, 3, 15, 12, 0)))["telegram"] == 2


async def test_the_export_lists_link_codes_without_the_code_or_the_number(env, net):  # noqa: F811
    from app.core.security import encrypt_secret
    from app.models import ChannelLinkCode, User

    uid, _ = await env.user("kisi@uni.edu.tr", firstname="K", lastname="K")
    async with dbmod.get_session_factory()() as s:
        s.add(
            ChannelLinkCode(
                user_id=uid,
                kind="sms",
                code_hash="h" * 64,
                address_enc=encrypt_secret("+905325550001"),
                expires_at=utcnow() + timedelta(minutes=10),
            )
        )
        await s.commit()
        user = await s.get(User, uid)
        assert user is not None
        (row,) = (await kvkk.export_data(s, user))["channel_link_codes"]
    assert row["kind"] == "sms" and "5550001" not in str(row) and "h" * 64 not in str(row)
