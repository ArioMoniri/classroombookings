"""Round 9 findings of the privacy lane: the notice before sign-in (#220), section numbers on the public pages (#221),
dates in a person's request history (#226)."""

from __future__ import annotations

from datetime import date
from typing import Any

from app.core import db as dbmod
from app.core import throttle
from app.models import Assignment, Course, MeetingRequest, Section, SectionInstructor
from sqlalchemy import select

from tests.crbs_env import env  # noqa: F401
from tests.wave2_support import free_rooms

API = "/api/v1"
WED = date(2026, 2, 18)


async def _notice(c: Any, h: dict[str, str], lang: str, title: str, *, publish: bool) -> None:
    r = await c.post(
        f"{API}/admin/privacy-notices", json={"language": lang, "title": title, "body_md": title}, headers=h
    )
    assert r.status_code == 201, r.text
    if publish:
        r = await c.post(f"{API}/admin/privacy-notices/{r.json()['id']}/publish", headers=h)
        assert r.status_code == 200, r.text


async def test_the_sign_in_page_gets_the_published_notice_only(env):  # noqa: F811
    c, h = env.client, env.admin

    async def url() -> Any:
        return (await c.get(f"{API}/org/public")).json()["kvkk_notice_url"]

    async def shown(lang: str) -> Any:
        r = await c.get(f"{API}/public/privacy-notice", params={"lang": lang})
        return r.json()["title"] if r.status_code == 200 else r.status_code

    # nothing written, then only a draft: no link and no text
    assert await url() is None
    await _notice(c, h, "tr", "Taslak metin", publish=False)
    assert await url() is None
    assert await shown("tr") == 404 and await shown("en") == 404
    # published in Turkish: the link is there, an English reader gets the Turkish text
    await _notice(c, h, "tr", "Aydınlatma metni", publish=True)
    assert await url() == "/privacy-notice"
    assert await shown("tr") == await shown("en") == "Aydınlatma metni"
    # a newer draft stays invisible; a published English text is the English reader's
    await _notice(c, h, "en", "Draft notice", publish=False)
    assert await shown("en") == "Aydınlatma metni"
    await _notice(c, h, "en", "Privacy notice", publish=True)
    assert await shown("en") == "Privacy notice" and await shown("tr") == "Aydınlatma metni"

    # the institution's own address wins; only http(s) is taken, and an empty one gives the page back
    r = await c.put(f"{API}/org/settings", json={"kvkk_notice_url": "javascript:alert(1)"}, headers=h)
    assert r.status_code == 422, r.text
    r = await c.put(f"{API}/org/settings", json={"kvkk_notice_url": "https://uni.example/kvkk"}, headers=h)
    assert r.status_code == 200, r.text
    assert await url() == "https://uni.example/kvkk"
    assert (await c.get(f"{API}/org/settings", headers=h)).json()["kvkk_notice_url"] == "https://uni.example/kvkk"
    r = await c.put(f"{API}/org/settings", json={"kvkk_notice_url": ""}, headers=h)
    assert r.status_code == 200, r.text
    assert await url() == "/privacy-notice"


async def test_public_pages_never_read_a_section_number_as_a_course(env):  # noqa: F811
    throttle.PUBLIC_PER_ADDRESS.reset()
    c = env.client
    room, other = (await free_rooms(WED, 13, 13))[:2]
    async with dbmod.get_session_factory()() as s:
        # a class as the solver writes it: no label and no codes, only its request; the section is called "80"
        mr, section, course = (
            await s.execute(
                select(MeetingRequest, Section, Course)
                .join(Section, Section.id == MeetingRequest.section_id)
                .join(Course, Course.id == Section.course_id)
                .where(Section.term_id == env.term_id, Course.code.like("PHAR%"))
                .order_by(MeetingRequest.id)
                .limit(1)
            )
        ).one()
        section.label = "80"
        shown = course.display_code
        common = {"run_id": env.run_id, "day": 3, "date": WED, "start_period": 13, "end_period": 13}
        s.add(Assignment(**common, meeting_request_id=mr.id, room_ids=[env.rooms[room]]))
        # a joint lecture names every course it holds
        joint = {"label": "HEM 421 80", "course_codes": ["HEM421", "HEM333"]}
        s.add(Assignment(**common, **joint, room_ids=[env.rooms[other]]))
        await s.commit()
    r = await c.put(f"{API}/public-schedule/admin/settings", json={"enabled": True}, headers=env.admin)
    assert r.status_code == 200, r.text

    async def labels(code: str) -> list[str]:
        r = await c.get(f"{API}/public/schedule/rooms/{code}", params={"date": WED.isoformat()})
        assert r.status_code == 200, r.text
        return [x["label"]["tr"] for x in r.json()["items"] if x["start_period"] == 13]

    assert await labels(room) == [shown]
    assert await labels(other) == ["HEM 421 / HEM 333"]
    b = await c.get(f"{API}/public/schedule/buildings/{room[0]}", params={"date": WED.isoformat()})
    mine = next(x for x in b.json()["rooms"] if x["code"] == room)
    assert [x["label"]["en"] for x in mine["items"] if x["start_period"] == 13] == [shown]


async def test_history_says_when_each_request_was_recorded(env):  # noqa: F811
    async with dbmod.get_session_factory()() as s:
        iid, rid, made = (
            await s.execute(
                select(SectionInstructor.instructor_id, MeetingRequest.id, MeetingRequest.created_at)
                .join(MeetingRequest, MeetingRequest.section_id == SectionInstructor.section_id)
                .where(MeetingRequest.archived.is_(False))
                .order_by(MeetingRequest.id)
                .limit(1)
            )
        ).one()
    r = await env.client.get(f"{API}/moderation/people/{iid}/history", headers=env.planner)
    assert r.status_code == 200, r.text
    items = {it["request_id"]: it for g in r.json()["terms"] for it in g["items"]}
    assert items[rid]["recorded_at"] == made.isoformat(timespec="seconds") + "Z"
