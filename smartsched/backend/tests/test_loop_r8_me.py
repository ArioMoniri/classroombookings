"""Flow-loop round 8, naive user and academician. #214: between terms every page opens the same term (the running one, else the next to
start, else the most recent past one). #213: a link for every booking feed is listed with a name a person understands
and can be renewed and removed. #228: a joint lecture is one event.

Real Bahar 2026 data (``tests/crbs_env``; clock Monday 16 Feb 2026 08:00)."""

from __future__ import annotations

from datetime import date, datetime

import pytest
from app.core import db as dbmod
from app.models import Assignment, Course, MeetingRequest, Program, Section, Term
from app.services import calendar_classes as cc
from app.services import terms as terms_svc
from sqlalchemy import select

from tests.cal_support import IST, events, lint_ics, psy262
from tests.crbs_env import env  # noqa: F401
from tests.integrations_support import calendar_consent, kvkk_sign_off

CTX = "/api/v1/bookings/context"
SUBS = "/api/v1/calendar/subscriptions"


async def _open_term(env, code: str, start: str, end: str, *, selectable: bool = True) -> int:  # type: ignore[no-untyped-def]  # noqa: F811
    r = await env.client.post(
        "/api/v1/terms", json={"code": code, "name": code, "start_date": start, "end_date": end}, headers=env.admin
    )
    assert r.status_code == 201, r.text
    tid = r.json()["id"]
    r = await env.client.put(
        f"/api/v1/booking-admin/sessions/{tid}",
        json={"is_selectable": selectable, "default_schedule_id": env.schedule_id},
        headers=env.admin,
    )
    assert r.status_code == 200, r.text
    return tid


async def test_214_between_terms_the_next_term_to_start_is_the_default(env):  # noqa: F811
    c = env.client
    tid, teacher = await env.user("donem.arasi@uni.edu.tr")
    yaz = await _open_term(env, "2026-YAZ", "2026-07-06", "2026-08-28")
    guz = await _open_term(env, "2026-GUZ", "2026-09-21", "2027-01-08")
    r = await env.book(env.planner, "A102", date(2026, 7, 9), "P1", user_id=tid, confirm_unpublished=True)
    assert r.status_code == 201, r.text

    async def seen(headers) -> tuple[int | None, dict]:  # type: ignore[no-untyped-def]
        ctx = (await c.get(CTX, headers=headers)).json()
        return ctx["current_term_id"], (await c.get("/api/v1/bookings/dashboard", headers=headers)).json()["totals"]

    assert (await seen(teacher))[0] == env.term_id  # inside Bahar
    env.set_now(datetime(2026, 7, 1, 9, 0))  # Bahar is over, Yaz has not started
    current, totals = await seen(teacher)
    assert current == yaz  # not Güz, the furthest one
    assert totals["session_term"] == {"id": yaz, "code": "2026-YAZ"} and totals["session"] == 1
    env.set_now(datetime(2026, 9, 10, 9, 0))
    assert (await seen(teacher))[0] == guz
    env.set_now(datetime(2027, 3, 1, 9, 0))  # nothing comes: the most recent past one
    current, totals = await seen(teacher)
    assert current == guz and totals["session_term"]["code"] == "2026-GUZ"


async def test_214_a_closed_next_term_is_no_default_for_a_user_who_cannot_open_it(env):  # noqa: F811
    _, teacher = await env.user("kapali.donem@uni.edu.tr")
    await _open_term(env, "2026-YAZ", "2026-07-06", "2026-08-28", selectable=False)
    guz = await _open_term(env, "2026-GUZ", "2026-09-21", "2027-01-08")
    env.set_now(datetime(2026, 7, 1, 9, 0))
    assert (await env.client.get(CTX, headers=teacher)).json()["current_term_id"] == guz


@pytest.mark.parametrize(
    ("on", "want"),
    [
        (date(2026, 10, 5), "GUZ"),
        (date(2026, 12, 30), "BAHAR"),
        (date(2027, 6, 1), "FAR"),
        (date(2028, 6, 1), "FAR"),
    ],
)
def test_214_one_rule_by_dates(on: date, want: str) -> None:
    rows = [
        Term(id=1, code="GUZ", start_date=date(2026, 9, 21), end_date=date(2026, 12, 27), is_active=False),
        Term(id=2, code="BAHAR", start_date=date(2027, 2, 1), end_date=date(2027, 5, 15), is_active=False),
        Term(id=3, code="FAR", start_date=date(2027, 9, 20), end_date=date(2027, 12, 26), is_active=False),
    ]
    current = terms_svc.current_term(rows, on)
    assert current is not None and current.code == want


async def test_213_a_link_for_every_booking_feed_has_a_name_and_can_be_renewed_and_removed(env):  # noqa: F811
    await kvkk_sign_off(env)
    c = env.client
    _, user = await env.user("baglanti@uni.edu.tr")
    await calendar_consent(c, user)
    old = (await c.post("/api/v1/calendar/feeds/tokens", json={"label": "SmartSched"}, headers=user)).json()
    (link,) = (await c.get(SUBS, headers=user)).json()["links"]
    # one token serves my bookings, every room and every department: no single scope describes it
    assert link["scope_kind"] is None
    assert link["scope_label"] == "Rezervasyon, derslik ve bölüm takvimleri"
    assert link["scope_label_en"] == "Booking, room and department calendars"
    made = await c.post(f"{SUBS}/{link['id']}/rotate", headers=user)
    assert made.status_code == 201, made.text
    room = env.rooms["A102"]
    feeds = "/api/v1/calendar/feeds"
    assert (await c.get(f"{feeds}/{old['token']}/mine.ics")).status_code == 404
    for path in ("mine.ics", f"room/{room}.ics"):  # the renewed link serves the same feeds
        assert (await c.get(f"{feeds}/{made.json()['token']}/{path}")).status_code == 200, path
    assert (await c.delete(f"{SUBS}/{made.json()['id']}", headers=user)).status_code == 204
    assert (await c.get(SUBS, headers=user)).json()["links"] == []


async def _join_programmes(env, p) -> list[int]:  # type: ignore[no-untyped-def]  # noqa: F811
    """PSY 262 as the planning list writes a joint lecture: one section, request and plan row per programme, all in
    the same room at the same time (week 5). The new programmes' ids."""
    async with dbmod.get_session_factory()() as s:
        course = (await s.execute(select(Course).where(Course.code == "PSY262"))).scalar_one()
        others = (await s.execute(select(Program).where(Program.id != p.program_id).order_by(Program.id))).scalars()
        added: list[int] = []
        a5 = await s.get(Assignment, p.week5_assignment_id)
        assert a5 is not None
        values = {c.key: getattr(a5, c.key) for c in Assignment.__table__.columns if c.key not in ("id", "source_key")}
        for prog in list(others)[:2]:
            sec = Section(
                course_id=course.id, term_id=env.term_id, label="1", program_id=prog.id, source_key=f"r8:{prog.id}"
            )
            s.add(sec)
            await s.flush()
            mr = MeetingRequest(section_id=sec.id)
            s.add(mr)
            await s.flush()
            s.add(Assignment(**{**values, "meeting_request_id": mr.id}))
            added.append(prog.id)
        await s.commit()
    return added


async def _week5(env, tok: str, path: str) -> list:  # type: ignore[no-untyped-def]  # noqa: F811
    r = await env.client.get(f"/api/v1/calendar/feeds/{tok}/{path}")
    assert r.status_code == 200, r.text
    lint_ics(r.text)
    at = datetime(2026, 3, 2, 13, 30, tzinfo=IST)
    return [e for e in events(r.text) if e.decoded("DTSTART") == at and "PSY 262" in str(e["SUMMARY"])]


async def test_228_a_joint_lecture_is_one_event_that_names_every_programme(env, monkeypatch):  # noqa: F811
    await kvkk_sign_off(env)
    p = await psy262(env)
    _, user = await env.user("ortak.ders@uni.edu.tr", department_id=p.program_id)
    await calendar_consent(env.client, user)
    tok = (await env.client.post("/api/v1/calendar/feeds/tokens", json={}, headers=user)).json()["token"]
    room = f"room/{p.room.id}.ics"
    added = await _join_programmes(env, p)

    # a calendar that subscribed before this change holds one event per programme
    with monkeypatch.context() as m:
        m.setattr(cc, "_lecture", lambda item: (item["a"].id, item["date"]))
        was = await _week5(env, tok, room)
    old = {str(e["UID"]): int(e["SEQUENCE"]) for e in was if str(e["STATUS"]) == "CONFIRMED"}
    assert len(old) == 3
    now = await _week5(env, tok, room)
    live = [e for e in now if str(e["STATUS"]) == "CONFIRMED"]
    assert len(live) == 1 and str(live[0]["UID"]) in old  # one of them goes on; the others are called off
    gone = {str(e["UID"]): int(e["SEQUENCE"]) for e in now if str(e["STATUS"]) == "CANCELLED"}
    ended = old.keys() - {str(live[0]["UID"])}
    assert ended <= gone.keys() and all(gone[u] > old[u] for u in ended)
    async with dbmod.get_session_factory()() as s:
        names = set((await s.execute(select(Program.name).where(Program.id.in_([p.program_id, *added])))).scalars())
    assert all(name in str(live[0]["DESCRIPTION"]) for name in names) and len(names) == 3
    # the same event, the same UID, in the department feed
    dep = [e for e in await _week5(env, tok, f"department/{p.program_id}.ics") if str(e["STATUS"]) == "CONFIRMED"]
    assert [str(e["UID"]) for e in dep] == [str(live[0]["UID"])]
    # a programme that joins later is named by the same event: the UID does not change
    late = {"key": "r:900", "idx": 0}
    first = {"key": "r:7", "idx": 0}
    assert min([late, {"key": "c:PSY262", "idx": 0}, first], key=lambda x: (cc._lead(x["key"]), x["idx"])) is first


async def test_229_a_person_without_a_department_is_told_so(env):  # noqa: F811
    await kvkk_sign_off(env)
    _, user = await env.user("bolumsuz@uni.edu.tr")
    out = (await env.client.get("/api/v1/calendar/export/options", headers=user)).json()
    dep = next(x for x in out["scopes"] if x["kind"] == "department_classes")
    assert dep["available"] is False and dep["departments"] == []
    assert dep["reason"]["code"] == "no_department"
    assert dep["reason"]["message_tr"] == "Hesabınız bir bölüme bağlı değil; planlama ofisine başvurun."
