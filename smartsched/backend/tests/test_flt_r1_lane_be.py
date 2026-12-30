"""Flow-loop round 1, lane BE (GitHub #10, #16, #21).

* #10  ``GET /bookings/dates?term_id=<id>`` answers 200 with that term's range even when today lies outside the
  term: a given ``term_id`` makes the date a hint that is clamped into the term, never a reason to refuse. The
  refusal for a date no term covers (no ``term_id``) stays a 409 and now carries ``message_tr`` / ``message_en``.
* #16  ``POST /approvals/groups/{group_id}/withdraw`` withdraws every open request of one submission in one
  transaction and sends ONE requester notice and ONE approver notice / mail naming the span (P3-P4).
* #21  ``GET /audit/export.csv`` fills the ``diff`` column for create / delete rows from ``after`` / ``before``
  (what the screen shows), and the ``entity_type=booking`` filter also lists the approval decisions
  (``approval.approve`` / ``approval.reject`` rows on ``approval_request``) of the bookings.

Real Bahar 2026 data (``tests/crbs_env``; clock Monday 16 Feb 2026 08:00): A 102 is free at P1 every Thursday,
A 201 is a TIP room free on Wednesday 18 Feb 2026 at P3-P5.
"""

from __future__ import annotations

import csv
import io
import json
from datetime import UTC, date, datetime, timedelta

from app.core import db as dbmod
from app.models import InAppNotification, NotificationOutbox
from sqlalchemy import select

from tests.crbs_env import env  # noqa: F401

THU = date(2026, 2, 19)
WED = date(2026, 2, 18)
APPR = "/api/v1/approvals"
AUDIT = "/api/v1/audit"


async def _inapp(user_id: int, kind: str) -> list[InAppNotification]:
    async with dbmod.get_session_factory()() as s:
        q = select(InAppNotification).where(InAppNotification.user_id == user_id, InAppNotification.kind == kind)
        return list((await s.execute(q.order_by(InAppNotification.id))).scalars())


async def _outbox(user_id: int, kind: str) -> list[NotificationOutbox]:
    async with dbmod.get_session_factory()() as s:
        q = select(NotificationOutbox).where(NotificationOutbox.user_id == user_id, NotificationOutbox.kind == kind)
        return list((await s.execute(q.order_by(NotificationOutbox.id))).scalars())


# --------------------------------------------------------------------------------------------------
# #10 bookings/dates with a term_id outside today
# --------------------------------------------------------------------------------------------------


async def _future_term(env) -> int:  # type: ignore[no-untyped-def]  # noqa: F811
    """A Güz term that starts seven months after the fixture clock, open for bookings."""
    r = await env.client.post(
        "/api/v1/terms",
        json={"code": "2026-GUZ", "name": "2026-2027 Güz", "start_date": "2026-09-21", "end_date": "2027-01-08"},
        headers=env.admin,
    )
    assert r.status_code == 201, r.text
    tid = r.json()["id"]
    r = await env.client.put(f"/api/v1/booking-admin/sessions/{tid}", json={"is_selectable": True}, headers=env.admin)
    assert r.status_code == 200, r.text
    return tid


async def test_10_dates_with_term_id_clamp_today_into_the_term(env):  # noqa: F811
    tid = await _future_term(env)
    _, teacher = await env.user("guz@uni.edu.tr")
    r = await env.client.get("/api/v1/bookings/dates", params={"term_id": tid}, headers=teacher)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["term_id"] == tid and out["today"] == "2026-02-16"
    assert out["dates"][0]["date"] == "2026-09-21" and out["dates"][-1]["date"] == "2027-01-08"
    # next_open = the first open day of the term on or after today (today is before the term: its first open day)
    assert out["next_open"] == "2026-09-21"
    # an explicit window inside the term is unchanged
    r = await env.client.get(
        "/api/v1/bookings/dates",
        params={"term_id": tid, "from": "2026-10-05", "to": "2026-10-11"},
        headers=teacher,
    )
    assert r.status_code == 200, r.text
    assert [d["date"] for d in r.json()["dates"]][::6] == ["2026-10-05", "2026-10-11"]
    # the same for the active term when the asked window lies before it: clamped, not refused
    r = await env.client.get(
        "/api/v1/bookings/dates", params={"term_id": env.term_id, "from": "2025-12-01"}, headers=teacher
    )
    assert r.status_code == 200, r.text
    assert r.json()["term_id"] == env.term_id


async def test_10_a_date_no_term_covers_keeps_its_409_in_both_languages(env):  # noqa: F811
    _, teacher = await env.user("bosluk@uni.edu.tr")
    r = await env.client.get("/api/v1/bookings/dates", params={"from": "2031-01-05"}, headers=teacher)
    assert r.status_code == 409, r.text
    detail = r.json()["detail"]
    assert detail["code"] == "calendar"
    assert detail["message_tr"] == "05.01.2031 hiçbir dönemin içinde değil."
    assert detail["message_en"] == "No term covers 05.01.2031."
    # an unknown term id is still refused, in both languages
    r = await env.client.get("/api/v1/bookings/dates", params={"term_id": 9999}, headers=teacher)
    assert r.status_code == 409 and r.json()["detail"]["message_tr"] == "Dönem bulunamadı."


# --------------------------------------------------------------------------------------------------
# #16 group withdraw: one call, one notice per side
# --------------------------------------------------------------------------------------------------


async def _two_period_request(env):  # type: ignore[no-untyped-def]  # noqa: F811
    c = env.client
    gid, cantan = await env.user(
        "cantan.kuzudizen@uni.edu.tr", role="ADMIN", firstname="Cantan", lastname="Kuzudizen",
        approves_for=[{"type": "tag", "tag": "tip"}],
    )  # fmt: skip
    r = await c.post(
        "/api/v1/approval-rules",
        json={"name": "TIP derslikleri", "entity_type": "tag", "tag": "TIP"},
        headers=env.admin,
    )
    assert r.status_code == 201, r.text
    aid, ayse = await env.user("ayse.yilmaz@uni.edu.tr", firstname="Ayşe", lastname="Yılmaz")
    slots = [{"date": WED.isoformat(), "period_id": env.periods[p], "room_id": env.rooms["A201"]} for p in ("P3", "P4")]
    mb = (await c.post("/api/v1/bookings/multi", json={"slots": slots}, headers=ayse)).json()
    r = await c.post(
        f"/api/v1/bookings/multi/{mb['id']}/create",
        json={"type": "single", "slots": [{"mbs_id": s["mbs_id"], "notes": "Telafi"} for s in mb["slots"]]},
        headers=ayse,
    )
    assert r.status_code in (200, 201, 202), r.text
    return gid, cantan, aid, ayse, mb["id"]


async def test_16_group_withdraw_closes_both_periods_with_one_notice_per_side(env):  # noqa: F811
    c = env.client
    gid, cantan, aid, ayse, group = await _two_period_request(env)
    mine = (await c.get(f"{APPR}/mine", headers=ayse)).json()
    assert len(mine) == 2 and {x["group_id"] for x in mine} == {group}
    before_inapp, before_mail = (
        len(await _inapp(gid, "approval.withdrawn")),
        len(await _outbox(gid, "approval_withdrawn")),
    )

    # someone else may not withdraw it
    _, other = await env.user("onur.kaya@uni.edu.tr")
    r = await c.post(f"{APPR}/groups/{group}/withdraw", headers=other)
    assert r.status_code == 404, r.text  # nothing of theirs in this group

    r = await c.post(f"{APPR}/groups/{group}/withdraw", headers=ayse)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["group_id"] == group
    assert sorted(x["id"] for x in out["requests"]) == sorted(x["id"] for x in mine)
    assert {x["status"] for x in out["requests"]} == {"WITHDRAWN"}
    mine = (await c.get(f"{APPR}/mine", headers=ayse)).json()
    assert {x["status"] for x in mine} == {"WITHDRAWN"}

    # the approver: one bell item and one mail naming the span, not one per period
    notes = await _inapp(gid, "approval.withdrawn")
    assert len(notes) - before_inapp == 1, [n.title for n in notes]
    note = notes[-1]
    assert "A 201" in note.title and "3.-4. ders" in note.title, note.title
    assert note.data is not None and sorted(note.data["request_ids"]) == sorted(x["id"] for x in mine)
    assert note.data["group_id"] == group and note.data["decision"] == "withdrawn"
    mails = await _outbox(gid, "approval_withdrawn")
    assert len(mails) - before_mail == 1
    # the requester: one record (stored read, T-R1-15), naming both periods
    own = await _inapp(aid, "approval.withdrawn")
    assert (
        len(own) == 1
        and own[0].read_at is not None
        and "3.-4. ders" in own[0].title
        and own[0].data["group_id"] == group
    )
    # the approver's decided box shows the submission as one entry
    decided = (await c.get(f"{APPR}/inbox", params={"status": "decided", "grouped": True}, headers=cantan)).json()
    assert [(e["group_id"], e["status"], len(e["requests"])) for e in decided] == [(group, "WITHDRAWN", 2)]
    # R15 ADM-006: a decision that comes too late is refused in a sentence of its own
    r = await c.post(f"{APPR}/{mine[0]['id']}/decide", json={"decision": "approve"}, headers=cantan)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "not_pending", r.text
    assert "The request is already withdrawn." in r.text and "Bu talep zaten geri çekilmiş." in r.text, r.text
    # a second call has nothing left to withdraw
    r = await c.post(f"{APPR}/groups/{group}/withdraw", headers=ayse)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "not_pending", r.text
    assert "message_tr" in r.json()["detail"]


# --------------------------------------------------------------------------------------------------
# #21 audit CSV diff for create rows; booking filter lists the decisions
# --------------------------------------------------------------------------------------------------


def _since() -> str:
    return (datetime.now(UTC).date() - timedelta(days=1)).isoformat()


async def test_21_csv_export_fills_diff_for_create_rows(env):  # noqa: F811
    c = env.client
    r = await env.book(env.admin, "A102", THU, "P1", notes="Toplantı")
    assert r.status_code == 201, r.text
    bid = r.json()["id"]
    r = await c.get(f"{AUDIT}/export.csv", params={"entity_type": "booking", "from": _since()}, headers=env.admin)
    assert r.status_code == 200, r.text
    rows = list(csv.DictReader(io.StringIO(r.text)))
    (row,) = [x for x in rows if x["action"] == "booking.create" and x["entity_id"] == str(bid)]
    assert row["diff"], "the CSV carries what the screen shows"
    d = json.loads(row["diff"])
    assert d["room_id"] == [None, env.rooms["A102"]] and d["date"] == [None, THU.isoformat()]
    assert d["start_period"] == [None, 1]


async def test_21_booking_filter_lists_the_approval_decisions(env):  # noqa: F811
    c = env.client
    assert (await env.book(env.admin, "A201", WED, "P3")).status_code == 201  # the direct booking of the scenario
    await c.put("/api/v1/org/settings", json={"approval_mode": "all"}, headers=env.admin)
    _, cantan = await env.user("cantan.kuzudizen@uni.edu.tr", role="ADMIN", approves_for=[{"type": "all"}])
    _, ayse = await env.user("ayse.yilmaz@uni.edu.tr")
    assert (await env.book(ayse, "A102", THU, "P1")).status_code == 202
    assert (await env.book(ayse, "A102", THU, "P2")).status_code == 202
    first, second = sorted((await c.get(f"{APPR}/mine", headers=ayse)).json(), key=lambda x: x["id"])
    r = await c.post(f"{APPR}/{first['id']}/decide", json={"decision": "approve"}, headers=cantan)
    assert r.status_code == 200, r.text
    r = await c.post(f"{APPR}/{second['id']}/decide", json={"decision": "reject", "note": "Dolu"}, headers=cantan)
    assert r.status_code == 200, r.text

    items = (await c.get(AUDIT, params={"entity_type": "booking", "from": _since()}, headers=env.admin)).json()["items"]
    actions = {(x["action"], x["entity_type"], x["entity_id"]) for x in items}
    assert ("approval.approve", "approval_request", str(first["id"])) in actions, sorted(actions)
    assert ("approval.reject", "approval_request", str(second["id"])) in actions
    assert ("booking.create", "booking") in {(x["action"], x["entity_type"]) for x in items}
    # the decision of one booking is reachable from that booking's row filter
    bid = first["booking_id"]
    items = (await c.get(AUDIT, params={"entity_type": "booking", "entity_id": str(bid)}, headers=env.admin)).json()[
        "items"
    ]
    assert {x["action"] for x in items} >= {"approval.approve"}
    assert all(x["entity_type"] == "booking" or x["entity_id"] == str(first["id"]) for x in items)
    # other entity filters are untouched
    items = (await c.get(AUDIT, params={"entity_type": "approval_request"}, headers=env.admin)).json()["items"]
    assert {x["entity_type"] for x in items} == {"approval_request"}
    # the CSV export follows the same filter
    r = await c.get(f"{AUDIT}/export.csv", params={"entity_type": "booking", "from": _since()}, headers=env.admin)
    assert "approval.reject" in r.text and "approval.approve" in r.text
