"""Flow-loop round 5, lane BE-5 (GitHub #110, #112, #113).

* #110  ``POST /learning/reset {scope: "all"}`` and ``POST /learning/erase`` need the typed confirmation word
  (``confirm_word``: SIFIRLA or RESET after a Turkish casefold, so ``sıfırla`` passes and ``sifirla`` does not);
  a missing or wrong word is a coded 422 (``reset_word_mismatch`` with ``message_tr`` / ``message_en``) that hides
  nothing and writes no audit row. ``scope: person | term`` stay reason-only.
* #112  undoing an accepted suggestion deletes the LEARNED rule the acceptance wrote (no disabled leftover in
  ``GET /constraints``); accept → undo → accept leaves exactly one enabled LEARNED rule for the suggestion.
* #113  the booking label of notices and mails ("B 201, 25.12.2026 3. ders 10:10-10:50") follows the reader's language:
  EN "25 Dec 2026", TR "25.12.2026", ranges and the lead-time refusal likewise.

Fixtures: ``tests.test_p19_learning`` (Bahar 2026 + Güz 2026 planning lists, a copied 2027-BAHAR term) for the
learning tickets; ``tests.crbs_env`` (the published Bahar grid, clock Monday 16 Feb 2026) for the notices.
"""

from __future__ import annotations

import re
from datetime import date

import pytest
from app.core import db as dbmod
from app.models import AuditEvent, ConstraintRow, InAppNotification, LearningReset, NotificationOutbox, User
from app.services import approvals, learning
from app.services.channels import text
from sqlalchemy import func, select

from tests.crbs_env import env as crbs  # noqa: F401
from tests.test_p19_learning import (  # noqa: F401
    API,
    Env,
    _course_id,
    _next_bahar,
    _pick,
    _session,
    _suggestions,
    env,
)

DOTTED = re.compile(r"\d{2}\.\d{2}\.\d{4}")
THU = date(2026, 2, 19)


# --------------------------------------------------------------------------------------------------
# #110 the typed word is checked by the server
# --------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("word", ["SIFIRLA", "sıfırla", "Sıfırla", "RESET", "reset", "\xa0SIFIRLA "])
def test_110_confirm_word_accepts_the_word_after_a_turkish_casefold(word: str) -> None:
    learning.check_confirm_word(word)  # no exception


@pytest.mark.parametrize("word", [None, "", "sifirla", "Sifirla", "SİFİRLA", "SIFIRLA!", "evet", "sıfırla reset"])
def test_110_confirm_word_refuses_anything_else_with_a_bilingual_code(word: str | None) -> None:
    with pytest.raises(learning.LearningError) as info:
        learning.check_confirm_word(word)
    detail = info.value.detail
    assert info.value.status == 422 and isinstance(detail, dict)
    assert detail["code"] == "reset_word_mismatch"
    assert detail["message_tr"] and detail["message_en"] and detail["message_tr"] != detail["message_en"]


async def _memory_untouched() -> None:
    async with _session() as s:
        assert (await s.execute(select(func.count()).select_from(LearningReset))).scalar_one() == 0
        hidden = (
            await s.execute(select(func.count()).where(AuditEvent.action.in_(("learning.reset", "learning.erase"))))
        ).scalar_one()
        assert hidden == 0


async def test_110_reset_all_and_erase_need_the_typed_word_person_and_term_do_not(env: Env):  # noqa: F811
    term, _ = await _next_bahar(["SYS 19", "RAD 202"])
    await env.client.post(f"{API}/learning/refresh", json={}, headers=env.planner)
    before = (await env.client.get(f"{API}/learning/memory/summary", headers=env.admin)).json()
    assert before["observations"] > 0 and before["hidden_by_reset"] == 0

    url = f"{API}/learning/reset"
    for body in (
        {"scope": "all", "reason": "round 5 check"},
        {"scope": "all", "reason": "round 5 check", "confirm_word": "sifirla"},
        {"scope": "all", "reason": "round 5 check", "confirm_word": "Sifirla"},
        {"scope": "all", "reason": "round 5 check", "confirm_word": "evet"},
    ):
        r = await env.client.post(url, json=body, headers=env.admin)
        assert r.status_code == 422, (body, r.text)
        detail = r.json()["detail"]
        assert detail["code"] == "reset_word_mismatch" and detail["message_tr"] and detail["message_en"]
    await _memory_untouched()
    after = (await env.client.get(f"{API}/learning/memory/summary", headers=env.admin)).json()
    assert after["observations"] == before["observations"] and after["hidden_by_reset"] == 0

    # the KVKK erasure takes the same gate
    person = _pick(await _suggestions(env, term), "instructor", "building")
    pid = person["subject"]["id"]
    body = {"instructor_id": pid, "reason": "ayrıldı"}
    r = await env.client.post(f"{API}/learning/erase", json=body, headers=env.admin)
    assert r.status_code == 422 and r.json()["detail"]["code"] == "reset_word_mismatch", r.text
    r = await env.client.post(f"{API}/learning/erase", json={**body, "confirm_word": "sifirla"}, headers=env.admin)
    assert r.status_code == 422, r.text
    await _memory_untouched()

    # person and term resets stay as they are: a reason is enough
    r = await env.client.post(url, json={"scope": "person", "value": pid, "reason": "görev değişti"}, headers=env.admin)
    assert r.status_code == 201, r.text
    r = await env.client.post(url, json={"scope": "term", "value": env.guz, "reason": "tadilat"}, headers=env.admin)
    assert r.status_code == 201, r.text

    # the word in either language, Turkish casing honoured
    for word in ("SIFIRLA", "sıfırla", "RESET", "reset"):
        r = await env.client.post(
            url, json={"scope": "all", "reason": "yeni yönetmelik", "confirm_word": word}, headers=env.admin
        )
        assert r.status_code == 201, (word, r.text)
        rid = r.json()["id"]
        r = await env.client.post(f"{API}/learning/resets/{rid}/undo", headers=env.admin)
        assert r.status_code == 200, r.text
    r = await env.client.post(f"{API}/learning/erase", json={**body, "confirm_word": "SIFIRLA"}, headers=env.admin)
    assert r.status_code == 201 and r.json()["kind"] == "ERASURE", r.text


# --------------------------------------------------------------------------------------------------
# #112 undo deletes the LEARNED rule; accept → undo → accept leaves one rule
# --------------------------------------------------------------------------------------------------


async def _learned_rows(term: int, prior_id: int) -> list[ConstraintRow]:
    async with _session() as s:
        q = select(ConstraintRow).where(ConstraintRow.term_id == term, ConstraintRow.source == "LEARNED")
        return [r for r in (await s.execute(q)).scalars() if (r.source_ref or {}).get("prior_id") == prior_id]


async def test_112_undo_accept_deletes_the_rule_and_a_re_accept_adds_exactly_one(env: Env):  # noqa: F811
    term, _ = await _next_bahar(["SYS 19", "RAD 202"])
    sys19 = _pick(await _suggestions(env, term, course_id=await _course_id("SYS 19")), "course", "building", "SYS 19")
    accept = f"{API}/learning/suggestions/{sys19['id']}/accept"
    r = await env.client.post(accept, json={}, headers=env.planner)
    assert r.status_code == 201, r.text
    first = r.json()["constraint_id"]
    assert [c.id for c in await _learned_rows(term, sys19["id"])] == [first]

    r = await env.client.post(f"{API}/learning/suggestions/{sys19['id']}/restore", headers=env.planner)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["undone"] == "accepted" and out["state"] == "open"
    assert out["deleted_constraint_id"] == first and out["disabled_constraint_id"] is None
    assert await _learned_rows(term, sys19["id"]) == []  # neither enabled nor disabled
    listed = (await env.client.get(f"{API}/constraints", params={"term_id": term}, headers=env.planner)).json()
    assert [c for c in listed if c["source"] == "LEARNED"] == []
    async with _session() as s:
        ev = (await s.execute(select(AuditEvent).where(AuditEvent.action == "suggestion.restore"))).scalar_one()
        assert ev.after["deleted_constraint_id"] == first and ev.before["constraint_id"] == first
    # the suggestion is open again
    assert sys19["id"] in {i["id"] for i in await _suggestions(env, term)}

    r = await env.client.post(accept, json={}, headers=env.planner)
    assert r.status_code == 201, r.text
    second = r.json()["constraint_id"]
    rows = await _learned_rows(term, sys19["id"])
    assert [(c.id, c.enabled) for c in rows] == [(second, True)]
    listed = (await env.client.get(f"{API}/constraints", params={"term_id": term}, headers=env.planner)).json()
    learned = [c for c in listed if c["source"] == "LEARNED"]
    assert len(learned) == 1 and learned[0]["id"] == second and learned[0]["enabled"] is True


# --------------------------------------------------------------------------------------------------
# #113 the booking label follows the reader's language
# --------------------------------------------------------------------------------------------------

P3 = {"name": "P3", "start": "10:10", "end": "10:50", "start_period": 3, "end_period": 3}
P4 = {"name": "P4", "start": "11:00", "end": "11:40", "start_period": 4, "end_period": 4}


def test_113_label_lang_single_date_and_range():
    facts = {"room": "B 201", "dates": ["2026-12-25"], "periods": [P3]}
    assert text.what_label(facts, "en") == "B 201, 25 Dec 2026 Period 3 10:10-10:50"
    assert text.what_label(facts, "tr") == "B 201, 25.12.2026 3. ders 10:10-10:50"
    span = {"room": "B 201", "dates": ["2026-12-27", "2026-12-25", "2026-12-26"], "periods": [P3, P4]}
    assert text.what_label(span, "en") == "B 201, 25 Dec 2026 - 27 Dec 2026 (3 dates) Periods 3-4 10:10-11:40"
    assert text.what_label(span, "tr") == "B 201, 25.12.2026 - 27.12.2026 (3 tarih) 3.-4. ders 10:10-11:40"
    # the channel message (full mode) uses the same label in the row's language
    payload = {"event": "approval.approved", "lang": "en", "mode": "full", **facts}
    _title, body = text.render(payload)
    assert body == "Your room request was approved: B 201, 25 Dec 2026 Period 3 10:10-10:50" and not DOTTED.search(body)
    _title, body = text.render({**payload, "lang": "tr"})
    assert body == "Derslik talebiniz onaylandı: B 201, 25.12.2026 3. ders 10:10-10:50"


def test_113_label_lang_lead_time_refusal_follows_the_rule():
    en, tr = approvals.lead_time_messages(3, date(2026, 12, 25))
    assert en.endswith("(from 25 Dec 2026)") and "3 working day" in en and not DOTTED.search(en)
    assert tr.endswith("(25.12.2026 ve sonrası)") and "3 iş günü" in tr


async def _set_language(user_id: int, lang: str) -> None:
    async with dbmod.get_session_factory()() as s:
        u = await s.get(User, user_id)
        assert u is not None
        u.language = lang
        await s.commit()


async def _titles(user_id: int) -> list[str]:
    async with dbmod.get_session_factory()() as s:
        q = select(InAppNotification.title).where(InAppNotification.user_id == user_id).order_by(InAppNotification.id)
        return [str(t) for t in (await s.execute(q)).scalars()]


async def _subjects(user_id: int) -> list[str]:
    async with dbmod.get_session_factory()() as s:
        q = (
            select(NotificationOutbox.subject)
            .where(NotificationOutbox.user_id == user_id)
            .order_by(NotificationOutbox.id)
        )
        return [str(t) for t in (await s.execute(q)).scalars()]


async def test_113_label_lang_bell_and_mail_follow_the_reader(crbs):  # type: ignore[no-untyped-def]  # noqa: F811
    env = crbs  # noqa: F811
    r = await env.client.put("/api/v1/org/settings", json={"approval_mode": "all"}, headers=env.admin)
    assert r.status_code == 200, r.text
    gid, cantan = await env.user(
        "g.a@uni.edu.tr", role="ADMIN", firstname="G.", lastname="A.", approves_for=[{"type": "all"}]
    )
    aid, ayse = await env.user("a.y@uni.edu.tr", firstname="A.", lastname="Y.")
    bid, baris = await env.user("b.k@uni.edu.tr", firstname="B.", lastname="K.")
    await _set_language(aid, "en")
    await _set_language(gid, "en")
    await _set_language(bid, "tr")

    r = await env.book(ayse, "A102", THU, "P1")
    assert r.status_code == 202, r.text
    (req,) = (await env.client.get("/api/v1/approvals/mine", headers=ayse)).json()
    r = await env.client.post(f"/api/v1/approvals/{req['id']}/decide", json={"decision": "approve"}, headers=cantan)
    assert r.status_code == 200, r.text
    r = await env.book(baris, "A102", date(2026, 2, 26), "P1")  # the next Thursday (P3 is held by PSI 216)
    assert r.status_code == 202, r.text

    en_titles = await _titles(aid)
    assert any(
        t.startswith("Your room request was approved: A 102, 19 Feb 2026 Period 1 08:30-09:10") for t in en_titles
    ), en_titles
    assert not any(DOTTED.search(t) for t in en_titles), en_titles  # the receipt too
    assert any("A 102, 19 Feb 2026 Period 1" in t for t in await _subjects(aid)), await _subjects(aid)
    approver = await _titles(gid)
    assert any("Room request awaiting approval: A 102, 19 Feb 2026 Period 1 08:30-09:10" in t for t in approver), (
        approver
    )
    tr_titles = await _titles(bid)
    assert any("A 102, 26.02.2026 1. ders" in t for t in tr_titles), tr_titles
    assert any("A 102, 26.02.2026 1. ders" in s for s in await _subjects(bid)), await _subjects(bid)
