"""Round 15: a holiday (one date or a whole week) is a holiday on every surface, on the real Bahar 2026 plan.

* ACA-001: the classes of that date leave "Derslerim", the class feeds (CANCELLED), the files and the room pages; the
  other weeks and a make-up on another date stay; the day carries the holiday's name;
* ACA-002: "Derslerim" past the term's end says the term is over, and how far one can page;
* ADM-001: a holiday says which bookings it covers before it is saved; they stay, listed and marked;
* ADM-002: the timetable knows the closed days and refuses a move onto one, except with an administrator's reason;
* ADM-004 / ADM-005: a closed week without a name is not called one; a series lists the dates it skips and why.

PSY 262: Mondays 13:30-15:50 in weeks 1-15; clock Monday 16 February 2026 (week 3)."""

from __future__ import annotations

from datetime import date, datetime

import pytest
from app.core import db as dbmod
from app.models import Assignment, Booking, Term, Week
from sqlalchemy import select

from tests.cal_support import IST, by_start, events, link_instructor, psy262
from tests.crbs_env import env  # noqa: F401
from tests.integrations_support import calendar_consent, kvkk_sign_off

W5_MON, W6_MON, W6_TUE = date(2026, 3, 2), date(2026, 3, 9), date(2026, 3, 10)
NAME = "Resmî tatil"


async def _holiday(env, first: date, last: date | None = None, name: str = NAME) -> int:  # type: ignore[no-untyped-def]  # noqa: F811
    body = {"term_id": env.term_id, "name": name, "date_start": f"{first}", "date_end": f"{last or first}"}
    r = await env.client.post("/api/v1/holidays", json=body, headers=env.admin)
    assert r.status_code == 201, r.text
    return int(r.json()["id"])


async def _close_week(env, index: int, label: str | None = None) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    r = await env.client.patch(
        f"/api/v1/terms/{env.term_id}/weeks/{index}", json={"kind": "HOLIDAY", "label": label or ""}, headers=env.admin
    )
    assert r.status_code == 200, r.text


async def _teacher(env):  # type: ignore[no-untyped-def]  # noqa: F811
    p = await psy262(env)
    uid, h = await env.user("a.y@uni.edu.tr", full_name="A. Y.")
    await link_instructor(uid, p.instructor_id)
    return p, h


async def _week(env, h, day: date) -> dict:  # type: ignore[no-untyped-def]  # noqa: F811
    r = await env.client.get("/api/v1/me/classes/week", params={"date": f"{day}"}, headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def _on(week: dict, day: date) -> list[dict]:
    return [c for c in week["classes"] if c["date"] == f"{day}"]


# --------------------------------------------------------------------------------------------------- ACA-001


async def test_aca_001_a_holiday_takes_its_classes_off_derslerim_and_names_the_day(env):  # noqa: F811
    _, h = await _teacher(env)
    before = await _week(env, h, W6_MON)
    assert _on(before, W6_MON) and before["holidays"] == []
    hid = await _holiday(env, W6_MON)
    after = await _week(env, h, W6_MON)
    assert _on(after, W6_MON) == []
    assert after["holidays"] == [{"date": f"{W6_MON}", "name": NAME}]
    assert [c for c in before["classes"] if c["date"] != f"{W6_MON}"] == after["classes"]
    assert _on(await _week(env, h, W5_MON), W5_MON)
    # the holiday was a mistake: the classes come back
    assert (await env.client.delete(f"/api/v1/holidays/{hid}", headers=env.admin)).status_code in (200, 204)
    assert _on(await _week(env, h, W6_MON), W6_MON) == _on(before, W6_MON)


async def test_aca_001_a_closed_week_has_no_classes_at_all(env):  # noqa: F811
    _, h = await _teacher(env)
    await _close_week(env, 6)
    week = await _week(env, h, W6_MON)
    assert week["classes"] == []
    # nobody named the week: no invented name, the page says "Tatil" / "Holiday" itself
    assert len(week["holidays"]) == 7 and {d["name"] for d in week["holidays"]} == {""}


async def test_aca_001_a_make_up_on_another_date_stays(env):  # noqa: F811
    p, h = await _teacher(env)
    async with dbmod.get_session_factory()() as s:
        a = await s.get(Assignment, p.week6_assignment_id)
        assert a is not None
        a.day, a.date = 2, W6_TUE
        await s.commit()
    await _holiday(env, W6_MON)
    week = await _week(env, h, W6_MON)
    assert _on(week, W6_MON) == [] and any("PSY 262" in c["codes"] for c in _on(week, W6_TUE))


async def test_aca_001_the_subscribed_calendar_gets_a_cancellation(env):  # noqa: F811
    await kvkk_sign_off(env)
    _, h = await _teacher(env)
    await calendar_consent(env.client, h)
    r = await env.client.post("/api/v1/calendar/subscriptions", json={"scope_kind": "my_classes"}, headers=h)
    assert r.status_code == 201, r.text
    url = f"/api/v1/calendar/feeds/{r.json()['token']}/classes.ics"
    at5, at6 = (datetime(d.year, d.month, d.day, 13, 30, tzinfo=IST) for d in (W5_MON, W6_MON))
    first = events((await env.client.get(url)).text)
    uid = str(by_start(first, at6)[0]["UID"])
    await _holiday(env, W6_MON)
    then = events((await env.client.get(url)).text)
    gone = [e for e in then if str(e["UID"]) == uid]
    assert [str(e["STATUS"]) for e in gone] == ["CANCELLED"]
    assert not [e for e in by_start(then, at6) if str(e.get("STATUS")) != "CANCELLED"]
    assert str(by_start(then, at5)[0]["UID"]) == str(by_start(first, at5)[0]["UID"])
    assert str(by_start(then, at5)[0].get("STATUS")) != "CANCELLED"


async def test_aca_001_the_room_is_free_in_the_files_and_the_run_export_too(env):  # noqa: F811
    p, _ = await _teacher(env)
    r = await env.client.get(f"/api/v1/runs/{env.run_id}/export?format=ics", headers=env.planner)
    assert r.status_code == 200, r.text
    before = r.text.count("DTSTART;TZID=Europe/Istanbul:20260309T") + r.text.count("DTSTART:20260309T")
    assert before
    await _holiday(env, W6_MON)
    r = await env.client.get(f"/api/v1/runs/{env.run_id}/export?format=ics", headers=env.planner)
    assert "20260309T" not in r.text and "20260302T" in r.text
    from app.services.bookings import timetable_occupancy

    async with dbmod.get_session_factory()() as s:
        occ = await timetable_occupancy(s, {p.room.id}, W5_MON, W6_MON)
    assert {d for _, d in occ} >= {W5_MON} and W6_MON not in {d for _, d in occ}


# --------------------------------------------------------------------------------------------------- ACA-002


async def test_aca_002_derslerim_knows_where_the_term_ends(env):  # noqa: F811
    _, h = await _teacher(env)
    now = await _week(env, h, date(2026, 2, 16))
    assert now["outside"] is None
    lo, hi = date.fromisoformat(now["min_week"]), date.fromisoformat(now["max_week"])
    async with dbmod.get_session_factory()() as s:
        term = await s.get(Term, env.term_id)
        assert term is not None
        name = term.name
    past, early = await _week(env, h, hi), await _week(env, h, lo)
    assert past["outside"]["state"] == "ended" and past["outside"]["term"] == name
    assert early["outside"]["state"] == "not_started"
    # the last page of the term is the one before
    last = await _week(env, h, date.fromisoformat(past["prev"]))
    assert last["outside"] is None and last["week_start"] <= past["outside"]["date"] <= last["week_end"]


async def test_r18_aca_005_a_week_of_a_term_without_a_timetable_names_that_term(env):  # noqa: F811
    """The published term is over, the next one exists: its weeks name it instead of the old one, and Next goes there."""
    _, h = await _teacher(env)
    before = await _week(env, h, date(2026, 2, 16))
    async with dbmod.get_session_factory()() as s:
        old = await s.get(Term, env.term_id)
        assert old is not None
        s.add(Term(code="2027-GUZ", name="Güz 2026-27", start_date=date(2026, 9, 21), end_date=date(2026, 12, 27)))
        # an exam period is no term classes are published for
        s.add(
            Term(code="2027-FIN", name="Final", kind="FINAL", start_date=date(2027, 1, 4), end_date=date(2027, 1, 15))
        )
        old_name = old.name
        await s.commit()
    inside = await _week(env, h, date(2026, 10, 14))
    assert inside["outside"] == {"state": "unpublished", "term": "Güz 2026-27", "date": "2026-09-21"}
    assert inside["max_week"] == "2026-12-21" and inside["min_week"] == before["min_week"]
    # between the two terms the old one is over
    summer = await _week(env, h, date(2026, 8, 12))
    assert summer["outside"]["state"] == "ended" and summer["outside"]["term"] == old_name
    # a week of the published term stays as it was, although another term lies ahead
    assert (await _week(env, h, date(2026, 2, 16)))["outside"] is None
    assert (await _week(env, h, date(2027, 1, 6)))["outside"]["state"] == "ended"


# --------------------------------------------------------------------------------------------------- ADM-001


async def test_adm_001_a_holiday_says_which_bookings_it_covers_and_cancels_none(env):  # noqa: F811
    _, h = await env.user("b.c@uni.edu.tr", full_name="B. C.")
    thu = date(2026, 3, 12)
    made = await env.book(h, "A102", thu, "P1", notes="Telafi")
    assert made.status_code == 201, made.text
    q = {"term_id": env.term_id, "date_start": f"{thu}", "date_end": f"{thu}"}
    r = await env.client.get("/api/v1/holidays/impact", params=q, headers=env.admin)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["count"] == 1 and out["bookings"][0]["date"] == f"{thu}" and out["bookings"][0]["user_name"] == "B. C."
    assert (await env.client.get("/api/v1/holidays/impact", params=q, headers=h)).status_code == 403
    # nothing on another day
    r = await env.client.get(
        "/api/v1/holidays/impact", params={**q, "date_start": "2026-03-13", "date_end": "2026-03-13"}, headers=env.admin
    )
    assert r.json() == {"count": 0, "bookings": []}

    url = "/api/v1/bookings/conflicts/closed-days"
    assert (await env.client.get(url, headers=env.planner)).json() == {"count": 0, "days": []}
    await _holiday(env, thu)
    listed = (await env.client.get(url, headers=env.planner)).json()
    assert listed["count"] == 1 and listed["days"][0]["name"] == NAME and listed["days"][0]["date"] == f"{thu}"
    assert [b["id"] for b in listed["days"][0]["bookings"]] == [out["bookings"][0]["id"]]
    assert (await env.client.get(url, headers=h)).status_code == 403
    mine = (await env.client.get("/api/v1/bookings/mine", headers=h)).json()
    assert [(b["status"], b["closed"]["reason"], b["closed"]["tr"]) for b in mine] == [
        ("BOOKED", "holiday", f"Tatil: {NAME}")
    ]
    async with dbmod.get_session_factory()() as s:
        assert {b.status for b in (await s.execute(select(Booking))).scalars()} == {"BOOKED"}


async def test_adm_001_a_closed_week_marks_its_bookings_too(env):  # noqa: F811
    _, h = await env.user("d.e@uni.edu.tr", full_name="D. E.")
    assert (await env.book(h, "A102", date(2026, 3, 12), "P1")).status_code == 201
    assert (await env.client.get("/api/v1/bookings/mine", headers=h)).json()[0]["closed"] is None
    await _close_week(env, 6)
    closed = (await env.client.get("/api/v1/bookings/mine", headers=h)).json()[0]["closed"]
    assert (closed["tr"], closed["en"]) == ("Tatil", "Holiday")  # ADM-004
    listed = (await env.client.get("/api/v1/bookings/conflicts/closed-days", headers=env.planner)).json()
    assert listed["count"] == 1


# --------------------------------------------------------------------------------------------------- ADM-002


async def test_adm_002_the_timetable_names_the_closed_days(env):  # noqa: F811
    await _holiday(env, W6_MON)
    await _close_week(env, 7)
    r = await env.client.get(f"/api/v1/runs/{env.run_id}/calendar-index", headers=env.planner)
    assert r.status_code == 200, r.text
    days = r.json()["holidays"]
    assert days[0] == {"date": f"{W6_MON}", "week": 6, "day": 1, "name": NAME, "kept": []}
    assert [(d["week"], d["day"], d["name"]) for d in days[1:]] == [(7, i, "") for i in range(1, 8)]


async def test_adm_002_a_move_onto_a_holiday_is_refused_unless_an_administrator_says_why(env):  # noqa: F811
    p, h = await _teacher(env)
    await _holiday(env, W6_TUE)
    c, base = env.client, f"/api/v1/runs/{env.run_id}/assignments"
    one = {"aid": p.week6_assignment_id, "day": 2, "start_period": 16, "scope": "week", "week": 6}
    r = await c.post(f"{base}/bulk-move", json={"moves": [one]}, headers=env.planner)
    assert r.status_code == 200, r.text
    item = r.json()["items"][0]
    text = next(i["text"] for i in item["hard"] if i["code"] == "holiday")
    assert not r.json()["applied"] and "10.03.2026" in text["tr"] and NAME in text["tr"] and "holiday" in text["en"]
    single = {"day": 2, "start_period": 16, "week": 6}
    r = await c.post(f"{base}/{p.week6_assignment_id}/move", json=single, headers=env.planner)
    assert r.status_code == 200 and r.json()["ok"] is False
    assert "holiday" in [x["kind"] for x in r.json()["conflicts"]]
    forced = {**single, "force": True}
    assert (await c.post(f"{base}/{p.week6_assignment_id}/move", json=forced, headers=env.planner)).status_code == 403
    assert (await c.post(f"{base}/{p.week6_assignment_id}/move", json=forced, headers=env.admin)).status_code == 422
    r = await c.post(
        f"{base}/{p.week6_assignment_id}/move", json={**forced, "reason": "Bölüm başkanı onayı"}, headers=env.admin
    )
    assert r.status_code == 200 and r.json()["ok"], r.text
    draft = r.json()["draft_run_id"]
    assert draft
    r = await c.post(
        f"/api/v1/runs/{draft}/activate",
        json={"confirm_forced_breaks": True, "confirm_scope_reduction": True},
        headers=env.admin,
    )
    assert r.status_code == 200, r.text
    # the class an administrator put there does meet; the others of that Tuesday do not
    week = await _week(env, h, W6_MON)
    assert [x["codes"] for x in _on(week, W6_TUE)] == [["PSY 262"]]


async def test_adm_002_a_whole_term_move_is_not_refused_for_one_holiday(env):  # noqa: F811
    p, _ = await _teacher(env)
    await _holiday(env, W6_TUE)
    r = await env.client.post(
        f"/api/v1/runs/{env.run_id}/assignments/bulk-move",
        json={"moves": [{"aid": p.week5_assignment_id, "day": 2, "start_period": 16, "scope": "all"}], "dry_run": True},
        headers=env.planner,
    )
    assert r.status_code == 200, r.text
    item = r.json()["items"][0]
    assert len(item["weeks"]) == 15 and "holiday" not in [i["code"] for i in item["hard"]]
    note = next(i for i in item["soft"] if i["code"] == "holiday")
    assert note["weeks"] == [6] and "10.03.2026" in note["text"]["tr"]


async def test_adm_002_another_room_on_the_holiday_is_no_move_onto_it(env):  # noqa: F811
    p, _ = await _teacher(env)
    await _holiday(env, W6_MON)
    r = await env.client.post(
        f"/api/v1/runs/{env.run_id}/assignments/bulk-move",
        json={
            "moves": [{"aid": p.week6_assignment_id, "start_period": 16, "scope": "week", "week": 6}],
            "dry_run": True,
        },
        headers=env.planner,
    )
    item = r.json()["items"][0]
    assert "holiday" not in [i["code"] for i in [*item["hard"], *item["soft"]]]


async def test_adm_002_the_heatmap_counts_no_class_on_a_holiday(env):  # noqa: F811
    async def cells() -> dict[tuple[int, int], dict]:
        r = await env.client.get(f"/api/v1/runs/{env.run_id}/heat", headers=env.planner)
        assert r.status_code == 200, r.text
        return {(c["week"], c["day"]): c for c in r.json()["cells"]}

    before = await cells()
    assert before[(6, 1)]["occupied"]
    await _holiday(env, W6_MON)
    after = await cells()
    assert after[(6, 1)]["occupied"] == 0 and after[(6, 1)]["holiday"] == NAME
    assert after[(5, 1)] == before[(5, 1)]


# --------------------------------------------------------------------------------------- ADM-004 / ADM-005


@pytest.mark.parametrize("label", [None, "Bahar arası"])
async def test_adm_005_a_series_lists_the_closed_week_it_skips(env, label):  # noqa: F811
    await _holiday(env, date(2026, 4, 23), name="23 Nisan")
    await _close_week(env, 6, label)
    body = {
        "room_id": env.rooms["A102"],
        "period_id": env.periods["P1"],
        "date": "2026-02-19",
        "start": "2026-02-19",
        "end": "2026-04-30",
        "notes": "PSİ 216 ek ders",
    }
    r = await env.client.post("/api/v1/bookings/recurring/preview", json=body, headers=env.planner)
    assert r.status_code == 200, r.text
    out = r.json()
    assert "2026-03-12" not in [i["date"] for i in out["instances"]]
    assert [(x["date"], x["reason"], x["label"]["tr"], x["label"]["en"]) for x in out["skipped"]] == [
        ("2026-03-12", "holiday", f"Tatil: {label}" if label else "Tatil", f"Holiday: {label}" if label else "Holiday"),
        ("2026-04-23", "holiday", "Tatil: 23 Nisan", "Holiday: 23 Nisan"),
    ]


async def test_adm_004_a_booking_on_an_unnamed_closed_week_is_refused_in_plain_words(env):  # noqa: F811
    await _close_week(env, 6)
    async with dbmod.get_session_factory()() as s:
        q = select(Week).where(Week.term_id == env.term_id, Week.index == 6)
        assert (await s.execute(q)).scalar_one().kind == "HOLIDAY"
    r = await env.book(env.planner, "A102", date(2026, 3, 12), "P1")
    assert r.status_code == 409, r.text
    d = r.json()["detail"]
    assert d["message_tr"] == "12.03.2026 tatil" and d["message_en"] == "12/03/2026 is a holiday"
