"""FLT round 13: what each side sees after a decision (#311, #312, #313, #314, #315, #316, #318, #319).

Real Bahar 2026 data (``tests/crbs_env``; clock Monday 16 Feb 2026 08:00): A 102 is free on Thursday 19 Feb at P1;
A 201 (TIP) is free on Wednesday 18 Feb at P3-P5.
"""

from __future__ import annotations

from datetime import date

from app.core import db as dbmod
from app.models import InAppNotification, NotificationDelivery, NotificationOutbox
from app.services import slot_labels
from app.services.channels.text import what_label
from sqlalchemy import select

from tests.crbs_env import env  # noqa: F401

THU = date(2026, 2, 19)
WED = date(2026, 2, 18)
APPR = "/api/v1/approvals"


async def _setup(env):  # type: ignore[no-untyped-def]  # noqa: F811
    r = await env.client.put("/api/v1/org/settings", json={"approval_mode": "all"}, headers=env.admin)
    assert r.status_code == 200, r.text
    _, admin = await env.user(
        "g.a@uni.edu.tr", role="ADMIN", firstname="G", lastname="A", approves_for=[{"type": "all"}]
    )
    uid, teacher = await env.user("a.y@uni.edu.tr", firstname="A", lastname="Y")
    return admin, uid, teacher


async def _submit(env, headers, room="A102", day=THU, periods=("P1", "P2"), **choice):  # type: ignore[no-untyped-def]  # noqa: F811
    slots = [{"room_id": env.rooms[room], "date": day.isoformat(), "period_id": env.periods[p]} for p in periods]
    mb = (await env.client.post("/api/v1/bookings/multi", json={"slots": slots}, headers=headers)).json()
    body = {"type": "single", "slots": [{"mbs_id": s["mbs_id"], "create": True, **choice} for s in mb["slots"]]}
    r = await env.client.post(f"/api/v1/bookings/multi/{mb['id']}/create", json=body, headers=headers)
    assert r.status_code in (200, 201, 202), r.text
    return mb["id"]


async def _mine(env, headers):  # type: ignore[no-untyped-def]  # noqa: F811
    return (await env.client.get(f"{APPR}/mine", headers=headers)).json()


async def _inapp(uid: int) -> list[InAppNotification]:
    async with dbmod.get_session_factory()() as s:
        q = select(InAppNotification).where(InAppNotification.user_id == uid).order_by(InAppNotification.id)
        return list((await s.execute(q)).scalars())


async def _rooms(env, headers, request_id, **params):  # type: ignore[no-untyped-def]  # noqa: F811
    r = await env.client.get(f"{APPR}/{request_id}/rooms", params=params, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["rooms"]


# ------------------------------------------------------------------------------------------- #316: one formatter


def _p(start: int, end: int | None = None, name: str | None = None, t0: str = "10:10", t1: str = "10:50"):  # type: ignore[no-untyped-def]
    return {
        "name": f"P{start}" if name is None else name,
        "start": t0,
        "end": t1,
        "start_period": start,
        "end_period": end or start,
    }


def test_one_formatter_names_periods_and_ranges_in_words():
    one = {"room": "A 206", "dates": ["2027-02-08"], "periods": [_p(3)]}
    assert what_label(one, "tr") == "A 206, 08.02.2027 3. ders 10:10-10:50"
    assert what_label(one, "en") == "A 206, 8 Feb 2027 Period 3 10:10-10:50"
    two = {**one, "periods": [_p(3), _p(4, t0="11:00", t1="11:40")]}
    merged = {**one, "periods": [_p(3, 4, "P3-P4", t1="11:40")]}
    for facts in (two, merged):  # a range has one form, however it is stored
        assert what_label(facts, "tr") == "A 206, 08.02.2027 3.-4. ders 10:10-11:40"
        assert what_label(facts, "en") == "A 206, 8 Feb 2027 Periods 3-4 10:10-11:40"
    # a name the administrator gave stays; slots named by their time carry no name
    assert what_label({**one, "periods": [_p(5, name="Öğle arası")]}, "tr").endswith("Öğle arası 10:10-10:50")
    assert what_label({**one, "periods": [_p(3, name="")]}, "tr") == "A 206, 08.02.2027 10:10-10:50"
    assert slot_labels.span(3, 3, "tr") == "3. ders" and slot_labels.span(3, 5, "en") == "Periods 3-5"


async def test_rejection_with_a_suggestion_reads_as_sentences(env):  # noqa: F811
    admin, uid, teacher = await _setup(env)
    await env.book(teacher, "A102", THU, "P1")
    (req,) = await _mine(env, teacher)
    alt = (await _rooms(env, admin, req["id"]))[0]
    body = {
        "decision": "reject",
        "reason_code": "room_unavailable",
        "reason": "Bakım var",
        "alternative": {"room_id": alt["room_id"]},
    }
    r = await env.client.post(f"{APPR}/{req['id']}/decide", json=body, headers=admin)
    assert r.status_code == 200, r.text
    note = (await _inapp(uid))[-1]
    assert note.body.endswith(
        "Gerekçe: Derslik uygun değil: Bakım var.\n"
        f"Onaylayıcının önerisi: {alt['name']}, 19.02.2026 1. ders 08:30-09:10."
    )
    async with dbmod.get_session_factory()() as s:
        q = select(NotificationOutbox).where(NotificationOutbox.kind == "approval_rejected")
        mail = (await s.execute(q)).scalars().one()
    assert "2026-02-19" not in mail.body and "P1-P1" not in mail.body and "1. ders" in mail.body


# ------------------------------------------------------------------ #311: every free room, one decision for a group


async def test_rooms_lists_every_room_free_for_the_whole_submission(env):  # noqa: F811
    admin, _, teacher = await _setup(env)
    await _submit(env, teacher, periods=("P1", "P2"))
    reqs = await _mine(env, teacher)
    rooms = await _rooms(env, admin, reqs[0]["id"])
    assert len(rooms) > 8
    ids = {x["room_id"] for x in rooms}
    assert env.rooms["A102"] not in ids  # the requested room itself is no alternative
    # exactly the rooms the finder calls free for both periods
    find = {"date": THU.isoformat(), "start": 1, "end": 2, "limit": 200}
    found = (await env.client.post("/api/v1/rooms/find", json=find, headers=admin)).json()["results"]
    free = {x["room_id"] for x in found if x["status"] in ("free", "requestable") and len(x["period_ids"]) == 2}
    assert ids == free - {env.rooms["A102"]}
    # best fits first: rooms as big as the requested one come before smaller ones, the closest in size first
    fits = [x["fits"] for x in rooms]
    assert fits == sorted(fits, reverse=True)
    # one period alone may be free in more rooms than the whole submission
    alone = await _rooms(env, admin, reqs[0]["id"], whole=False)
    assert len(alone) >= len(rooms)
    # only whoever may decide the request asks for its rooms
    r = await env.client.get(f"{APPR}/{reqs[0]['id']}/rooms", headers=teacher)
    assert r.status_code == 403


async def test_group_rejection_with_a_suggestion_is_one_decision_and_one_notice(env):  # noqa: F811
    admin, uid, teacher = await _setup(env)
    gid = await _submit(env, teacher)
    reqs = await _mine(env, teacher)
    alt = (await _rooms(env, admin, reqs[0]["id"]))[0]
    before = len(await _inapp(uid))
    body = {"decision": "reject", "reason_code": "capacity", "alternative": {"room_id": alt["room_id"]}}
    r = await env.client.post(f"{APPR}/groups/{gid}/decide", json=body, headers=admin)
    assert r.status_code == 200, r.text
    assert [x["status"] for x in r.json()["results"]] == ["REJECTED", "REJECTED"]
    after = await _mine(env, teacher)
    assert {(x["suggestion"]["room_name"], x["suggestion"]["start_period"]) for x in after} == {
        (alt["name"], 1),
        (alt["name"], 2),
    }
    notes = (await _inapp(uid))[before:]
    assert len(notes) == 1
    assert notes[0].body.endswith(
        f"Gerekçe: Kapasite yetersiz.\nOnaylayıcının önerisi: {alt['name']}, 19.02.2026 1.-2. ders 08:30-10:00."
    )
    # a period of its own belongs to a single request
    bad = {**body, "alternative": {"room_id": alt["room_id"], "start_period": 3}}
    r = await env.client.post(f"{APPR}/groups/{gid}/decide", json=bad, headers=admin)
    assert r.status_code == 422 and r.json()["detail"]["message_tr"]


async def test_group_rejection_without_a_suggestion_names_rooms_free_for_all_periods(env):  # noqa: F811
    admin, uid, teacher = await _setup(env)
    gid = await _submit(env, teacher)
    reqs = await _mine(env, teacher)
    free = {x["name"] for x in await _rooms(env, admin, reqs[0]["id"])}
    body = {"decision": "reject", "reason_code": "capacity"}
    await env.client.post(f"{APPR}/groups/{gid}/decide", json=body, headers=admin)
    after = await _mine(env, teacher)
    named = [[a["name"] for a in x["suggestion"]["alternatives"]] for x in after]
    assert named[0] and named[0] == named[1] and set(named[0]) <= free
    assert ", ".join(named[0]) in (await _inapp(uid))[-1].body


async def test_group_approval_in_another_room_is_all_or_nothing(env):  # noqa: F811
    admin, _, teacher = await _setup(env)
    gid = await _submit(env, teacher)
    reqs = await _mine(env, teacher)
    first, second = (await _rooms(env, admin, reqs[0]["id"]))[:2]
    # somebody takes the second period of the first room meanwhile
    r = await env.client.post(
        "/api/v1/bookings",
        json={"room_id": first["room_id"], "date": THU.isoformat(), "period_id": env.periods["P2"]},
        headers=admin,
    )
    assert r.status_code == 201, r.text
    url = f"{APPR}/groups/{gid}/decide"
    body = {"decision": "approve", "alternative": {"room_id": first["room_id"]}}
    r = await env.client.post(url, json=body, headers=admin)
    assert r.status_code == 409 and first["name"] in r.json()["detail"]["message_tr"]
    assert {x["status"] for x in await _mine(env, teacher)} == {"PENDING"}
    body["alternative"]["room_id"] = second["room_id"]
    r = await env.client.post(url, json=body, headers=admin)
    assert r.status_code == 200, r.text
    after = await _mine(env, teacher)
    assert {x["status"] for x in after} == {"APPROVED"}
    assert {b["room_id"] for x in after for b in x["bookings"]} == {second["room_id"]}


# ------------------------------------------------------------------------- #312: request exactly what was suggested


async def test_the_suggested_room_is_requested_with_its_day_and_periods(env):  # noqa: F811
    admin, _, teacher = await _setup(env)
    gid = await _submit(env, teacher, notes="telafi dersi")
    reqs = await _mine(env, teacher)
    alt = (await _rooms(env, admin, reqs[0]["id"]))[0]
    body = {"decision": "reject", "reason_code": "capacity", "alternative": {"room_id": alt["room_id"]}}
    await env.client.post(f"{APPR}/groups/{gid}/decide", json=body, headers=admin)
    url = f"{APPR}/{reqs[0]['id']}/request-suggestion"
    # the approver cannot ask in the requester's place, and only a suggested room is taken this way
    assert (await env.client.post(url, json={"room_id": alt["room_id"]}, headers=admin)).status_code in (403, 404)
    r = await env.client.post(url, json={"room_id": env.rooms["A102"]}, headers=teacher)
    assert r.status_code == 422, r.text
    r = await env.client.post(url, json={"room_id": alt["room_id"]}, headers=teacher)
    assert r.status_code == 202, r.text
    created = r.json()["bookings"]
    assert {(b["room_id"], b["date"], b["start_period"]) for b in created} == {
        (alt["room_id"], THU.isoformat(), 1),
        (alt["room_id"], THU.isoformat(), 2),
    }
    pending = [x for x in await _mine(env, teacher) if x["status"] == "PENDING"]
    assert len(pending) == 2 and len({x["group_id"] for x in pending}) == 1 and pending[0]["group_id"]
    assert {b["notes"] for x in pending for b in x["bookings"]} == {"telafi dersi"}
    # pressing twice does not ask twice
    r = await env.client.post(url, json={"room_id": alt["room_id"]}, headers=teacher)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "duplicate_request"


async def test_a_suggested_room_that_was_taken_meanwhile_is_said_to_be_taken(env):  # noqa: F811
    admin, _, teacher = await _setup(env)
    await env.book(teacher, "A102", THU, "P1")
    (req,) = await _mine(env, teacher)
    alt = (await _rooms(env, admin, req["id"]))[0]
    body = {"decision": "reject", "reason_code": "capacity", "alternative": {"room_id": alt["room_id"]}}
    await env.client.post(f"{APPR}/{req['id']}/decide", json=body, headers=admin)
    slot = {"room_id": alt["room_id"], "date": THU.isoformat(), "period_id": env.periods["P1"]}
    assert (await env.client.post("/api/v1/bookings", json=slot, headers=admin)).status_code == 201
    r = await env.client.post(
        f"{APPR}/{req['id']}/request-suggestion", json={"room_id": alt["room_id"]}, headers=teacher
    )
    d = r.json()["detail"]
    assert r.status_code == 409 and d["code"] == "suggestion_taken"
    assert d["message_tr"].startswith(f"{alt['name']} artık boş değil") and "no longer free" in d["message_en"]
    assert d["alternatives"] and alt["room_id"] not in {a["room_id"] for a in d["alternatives"]}
    # one of the rooms offered instead is asked for the same way, at the request's own time
    other = d["alternatives"][0]["room_id"]
    r = await env.client.post(f"{APPR}/{req['id']}/request-suggestion", json={"room_id": other}, headers=teacher)
    assert r.status_code == 202, r.text
    (b,) = r.json()["bookings"]
    assert (b["room_id"], b["date"], b["start_period"]) == (other, THU.isoformat(), 1)


# ------------------------------------------------------------------- #313: a refused withdrawal names the real state


async def test_a_refused_group_withdrawal_names_what_became_of_it(env):  # noqa: F811
    admin, _, teacher = await _setup(env)
    gid = await _submit(env, teacher)
    await env.client.post(f"{APPR}/groups/{gid}/decide", json={"decision": "approve"}, headers=admin)
    r = await env.client.post(f"{APPR}/groups/{gid}/withdraw", headers=teacher)
    d = r.json()["detail"]
    assert r.status_code == 409 and d["code"] == "not_pending"
    assert "onaylanmış" in d["message_tr"] and "approved" in d["message"]


# ------------------------------------------------------------------- #314 / #315: the competing request


async def test_a_request_that_lost_the_slot_is_among_the_decided_ones(env):  # noqa: F811
    admin, _, teacher = await _setup(env)
    _, other = await env.user("m.o@uni.edu.tr", firstname="M", lastname="O")
    await env.book(teacher, "A102", THU, "P1", notes="telafi dersi")
    await env.book(other, "A102", THU, "P1", notes="seminer")
    inbox = (await env.client.get(f"{APPR}/inbox", headers=admin)).json()
    mine = next(x for x in inbox if x["requester_name"] == "A Y")
    (rival,) = mine["competing_requests"]
    assert rival["requester_name"] == "M O" and rival["notes"] == "seminer"
    assert rival["bookings"] == [
        {
            "date": THU.isoformat(),
            "start_period": 1,
            "end_period": 1,
            "time_start": "08:30",
            "time_end": "09:10",
        }
    ]
    assert rival["requested_at"] and mine["competing"] == [rival["id"]]
    # the requester learns nothing about the other person
    (own,) = await _mine(env, teacher)
    assert own["competing_requests"] == [] and own["competing"] == []
    r = await env.client.post(f"{APPR}/{mine['id']}/decide", json={"decision": "approve"}, headers=admin)
    assert r.status_code == 200, r.text
    decided = (await env.client.get(f"{APPR}/inbox", params={"status": "decided"}, headers=admin)).json()
    lost = next((x for x in decided if x["id"] == rival["id"]), None)
    assert lost is not None and lost["status"] == "REJECTED" and lost["reason_code"] == "slot_taken"


# --------------------------------------------------------------- #318: the person who made the booking hears of it


async def test_the_administrator_hears_in_the_bell_that_their_booking_was_cancelled(env):  # noqa: F811
    admin, uid, teacher = await _setup(env)
    aid = (await env.client.get("/api/v1/auth/me", headers=admin)).json()["id"]
    r = await env.book(admin, "A102", THU, "P1", user_id=uid)
    assert r.status_code == 201, r.text
    bid = r.json()["id"]
    r = await env.client.post(f"/api/v1/bookings/{bid}/cancel", json={"reason": "Ders ertelendi"}, headers=teacher)
    assert r.status_code == 200, r.text
    (note,) = [x for x in await _inapp(aid) if x.booking_id == bid]
    assert note.title == "Yaptığınız rezervasyon iptal edildi: A 102, 19.02.2026 1. ders 08:30-09:10"
    assert "Gerekçe: Ders ertelendi" in note.body and note.link
    async with dbmod.get_session_factory()() as s:
        q = select(NotificationDelivery.channel, NotificationDelivery.status).where(
            NotificationDelivery.user_id == aid, NotificationDelivery.event == "booking.cancelled"
        )
        assert [tuple(x) for x in (await s.execute(q)).all()] == [("in_app", "sent")]
    # nobody is told of their own cancellation
    r = await env.book(teacher, "A102", THU, "P2")
    before = len(await _inapp(aid)), len(await _inapp(uid))
    if r.status_code == 201:
        await env.client.post(f"/api/v1/bookings/{r.json()['id']}/cancel", json={}, headers=teacher)
        assert (len(await _inapp(aid)), len(await _inapp(uid))) == before


# ------------------------------------------------------------------------------------- #319: the room is closed


async def test_room_closed_is_a_reason(env):  # noqa: F811
    admin, uid, teacher = await _setup(env)
    await env.book(teacher, "A102", THU, "P1")
    (req,) = await _mine(env, teacher)
    body = {"decision": "reject", "reason_code": "room_closed"}
    r = await env.client.post(f"{APPR}/{req['id']}/decide", json=body, headers=admin)
    assert r.status_code == 200, r.text
    assert "Gerekçe: Derslik kapalı." in (await _inapp(uid))[-1].body
