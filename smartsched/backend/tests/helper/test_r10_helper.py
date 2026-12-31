"""Round 10 (docs/testing/flows/rounds/r10-naive.md and r10-academician.md), the helper's server side.

#262 "Cancel my booking" lists a waiting request; #263 "Recent actions" says what became of a request; #266 own classes
and requests are found without ``planning.view`` and nobody else's are; #267 deleting notes is audited; #271 a missing
consent links Profil › Gizlilik; #274 English cards date like the English pages.
"""

from __future__ import annotations

from datetime import date
from typing import Any

from app.ai.helper import remember
from app.ai.helper.actions.common import day_label
from app.core import db as dbmod
from app.models import AuditEvent, Course, Instructor, Section, SectionInstructor
from sqlalchemy import select

from tests.crbs_env import env  # noqa: F401
from tests.helper.support import H, Persona, card, grant_ai_personal, personas

THU = date(2026, 2, 19)
FAR = date(2026, 5, 7)  # a Thursday of the same term, far more than 14 days ahead


async def _ask_first(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    r = await env.client.put("/api/v1/org/settings", json={"approval_mode": "all"}, headers=env.admin)
    assert r.status_code == 200, r.text


async def _confirmed(env, p: Persona, action: str, **args: Any) -> dict[str, Any]:  # type: ignore[no-untyped-def]  # noqa: F811
    c = await card(env, p, action, **args)
    assert c.status_code == 200 and c.json()["type"] == "confirm", c.text
    r = await env.client.post(f"{H}/actions/confirm", json={"token": c.json()["token"]}, headers=p.headers)
    assert r.status_code == 200, r.text
    return dict(r.json())


async def _recent(env, p: Persona) -> list[dict[str, Any]]:  # type: ignore[no-untyped-def]  # noqa: F811
    return list((await env.client.get(f"{H}/actions/recent", headers=p.headers)).json())


async def test_r10_cancel_my_booking_offers_to_withdraw_a_waiting_request(env) -> None:  # noqa: F811
    people = await personas(env)
    t, other = people["teacher"], people["approver"]
    await _ask_first(env)
    await _confirmed(env, t, "create_booking", room="A102", date=FAR.isoformat(), period_id=env.periods["P1"])
    for action in ("cancel_my_booking", "my_bookings"):
        c = (await card(env, t, action)).json()
        assert c["type"] == "list" and c["total"] == 1, c
        row = c["rows"][0]
        assert row["id"].startswith("request:")
        assert row["cells"]["status"] == {"tr": "Onay bekliyor", "en": "Waiting for approval"}
        assert "1 onay bekliyor" in c["title"]["tr"] and "1 waiting" in c["title"]["en"]
        assert [a["action"] for a in row["actions"]] == ["withdraw_my_request"]
    # nobody else sees it
    assert (await card(env, other, "cancel_my_booking")).json()["total"] == 0
    # its button withdraws it, then there really is nothing
    await _confirmed(env, t, "withdraw_my_request", **row["actions"][0]["args"])
    c = (await card(env, t, "cancel_my_booking")).json()
    assert c["total"] == 0 and "bekleyen talebiniz yok" in c["empty"]["tr"]


async def test_r10_a_booking_later_than_two_weeks_is_upcoming(env) -> None:  # noqa: F811
    t = (await personas(env))["teacher"]
    r = await env.book(t.headers, "A102", FAR, "P1")
    assert r.status_code == 201, r.text
    c = (await card(env, t, "cancel_my_booking")).json()
    assert [r["id"] for r in c["rows"]] == [f"booking:{r.json()['id']}"]
    week = (await card(env, t, "my_bookings", days=7)).json()
    assert week["total"] == 0 and "7 days" in week["empty"]["en"]


async def test_r10_recent_actions_say_what_became_of_a_request(env) -> None:  # noqa: F811
    people = await personas(env)
    t, a = people["teacher"], people["approver"]
    await _ask_first(env)
    await _confirmed(env, t, "create_booking", room="A102", date=THU.isoformat(), period_id=env.periods["P1"])
    row = (await _recent(env, t))[0]
    assert row["label"]["en"].startswith("Request sent: A 102 · 19 Feb 2026"), row
    assert row["label"]["tr"].startswith("Talep gönderildi: A 102 · 19.02.2026")
    assert row["state"] == {"tr": "Onay bekliyor", "en": "Waiting for approval"}
    asked = (await card(env, t, "cancel_my_booking")).json()["rows"][0]["actions"][0]["args"]["request_id"]
    r = await env.client.post(f"/api/v1/approvals/{asked}/decide", json={"decision": "approve"}, headers=a.headers)
    assert r.status_code == 200, r.text
    row = (await _recent(env, t))[0]
    assert row["label"]["tr"].startswith("Talep gönderildi: A 102") and row["state"]["tr"] == "Onaylandı"
    # a second one, withdrawn: both rows are true
    await _confirmed(env, t, "create_booking", room="A102", date=FAR.isoformat(), period_id=env.periods["P1"])
    asked = (await card(env, t, "cancel_my_booking")).json()["rows"][0]["actions"][0]["args"]["request_id"]
    await _confirmed(env, t, "withdraw_my_request", request_id=asked)
    # FL-R18-NAI-006: one withdrawal reads as one, and both rows name the day and the time
    rows = await _recent(env, t)
    assert [(x["label"]["en"].split(":")[0], x.get("state", {}).get("en")) for x in rows] == [
        ("Request withdrawn", None),
        ("Request sent", "Withdrawn"),
        ("Request sent", "Approved"),
    ]
    assert rows[0]["label"]["tr"].split(": ")[1] == rows[1]["label"]["tr"].split(": ")[1]
    # a rejected one says so where the others say "Done"
    await _confirmed(env, t, "create_booking", room="A102", date=FAR.isoformat(), period_id=env.periods["P1"])
    asked = (await card(env, t, "cancel_my_booking")).json()["rows"][0]["actions"][0]["args"]["request_id"]
    body = {"decision": "reject", "reason": "x"}
    r = await env.client.post(f"/api/v1/approvals/{asked}/decide", json=body, headers=a.headers)
    assert r.status_code == 200, r.text
    row = (await _recent(env, t))[0]
    assert row["label"]["tr"].startswith("Talep gönderildi") and row["state"]["tr"] == "Reddedildi"


async def _own_course(uid: int) -> tuple[Course, Course]:
    """(a course of the instructor linked to ``uid``, a course that is not theirs)."""
    async with dbmod.get_session_factory()() as s:
        ins = (
            await s.execute(
                select(Instructor)
                .join(SectionInstructor, SectionInstructor.instructor_id == Instructor.id)
                .order_by(Instructor.id)
            )
        ).scalars().first()  # fmt: skip
        assert ins is not None
        ins.user_id = uid
        own = (
            select(Section.course_id)
            .join(SectionInstructor, SectionInstructor.section_id == Section.id)
            .where(SectionInstructor.instructor_id == ins.id)
        )
        mine = (await s.execute(select(Course).where(Course.id.in_(own)).order_by(Course.id))).scalars().first()
        names = select(Course.code).where(Course.id.in_(own))
        foreign = (
            (
                await s.execute(
                    select(Course)
                    .join(Section, Section.course_id == Course.id)
                    .where(Course.id.not_in(own), Course.code.not_in(names))
                    .order_by(Course.id)
                )
            )
            .scalars()
            .first()
        )
        await s.commit()
        assert mine is not None and foreign is not None
        return mine, foreign


async def test_r10_search_finds_own_classes_and_requests_and_nobody_elses(env) -> None:  # noqa: F811
    people = await personas(env)
    t, other = people["teacher"], people["approver"]
    mine, foreign = await _own_course(t.uid)

    async def data(p: Persona, q: str) -> dict[str, Any]:
        r = await env.client.get(f"{H}/search", params={"q": q}, headers=p.headers)
        assert r.status_code == 200, r.text
        return dict(r.json()["data"])

    hits = (await data(t, mine.display_code))["my_classes"]
    assert (hits[0]["kind"], hits[0]["id"], hits[0]["label"]) == ("my_class", mine.id, mine.display_code)
    assert hits[0]["term_id"] and hits[0]["sub"]["tr"]
    assert (await data(t, mine.display_code.lower().replace(" ", "")))["my_classes"][0]["id"] == mine.id
    # never another person's class: not by its code, not by a wildcard, not for an account without a linked record
    assert "my_classes" not in await data(t, foreign.display_code)
    assert "my_classes" not in await data(other, mine.display_code)
    for q in ("%%", "__", "%a%", "' or 1=1 --"):
        ids = {x["id"] for x in (await data(t, q)).get("my_classes", [])}
        assert foreign.id not in ids
        assert "courses" not in await data(t, q) and "instructors" not in await data(t, q)
    # a waiting request of one's own, by its room
    await _ask_first(env)
    await _confirmed(env, t, "create_booking", room="A102", date=THU.isoformat(), period_id=env.periods["P1"])
    got = (await data(t, "a 102"))["my_requests"]
    assert len(got) == 1 and got[0]["label"].startswith("A 102")
    assert "my_requests" not in await data(other, "a 102")


async def test_r10_deleting_notes_is_audited_without_their_text(env) -> None:  # noqa: F811
    t = (await personas(env))["teacher"]
    await grant_ai_personal(env, t)
    for text in ("Tercih edilen bina: B blok", "Sabah dersi istemem"):
        r = await env.client.post(f"{H}/notes", json={"text": text, "source": "user_button"}, headers=t.headers)
        assert r.status_code == 201, r.text
    first = r.json()["id"]
    assert (await env.client.delete(f"{H}/notes/{first}", headers=t.headers)).status_code == 204
    assert (await env.client.delete(f"{H}/notes", headers=t.headers)).json() == {"notes": 1, "threads": 0}
    # nothing left to delete: nothing to write down
    assert (await env.client.delete(f"{H}/notes", headers=t.headers)).status_code == 200
    async with dbmod.get_session_factory()() as s:
        rows = (await s.execute(select(AuditEvent).where(AuditEvent.action == "helper.notes_deleted"))).scalars().all()
    assert [r.after for r in rows] == [{"notes": 1, "via": "helper"}, {"notes": 1, "threads": 0, "via": "helper"}]
    assert {r.actor_id for r in rows} == {t.uid} and "blok" not in str([r.after for r in rows])


async def test_r10_a_missing_consent_opens_the_privacy_section(env) -> None:  # noqa: F811
    from app.models import User
    from app.services.bookings_perms import load_access

    t = (await personas(env))["teacher"]
    async with dbmod.get_session_factory()() as s:
        user = await s.get(User, t.uid)
        assert user is not None
        access = await load_access(s, user)
        refused = await remember.card(s, access, "A blok tercih ederim")
        assert refused["code"] == "consent_missing"
        assert [n["feature_id"] for n in refused["fallback"]] == ["profile.privacy"]


def test_r10_english_cards_date_like_the_english_pages() -> None:
    assert day_label(date(2026, 12, 31)) == ("31.12.2026 Perşembe", "Thursday, 31 Dec 2026")
