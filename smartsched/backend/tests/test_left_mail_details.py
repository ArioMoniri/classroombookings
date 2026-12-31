"""Roadmap "details-card rows on wired mails": the outbox keeps the facts of the card (alembic 0061), the mail shows
them in its reader's language, and neither the column nor the card names a person or repeats a note."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime

import pytest
from alembic import command
from app.core import db as dbmod
from app.emails.strings import shipped
from app.models import User
from app.services import kvkk, mail_details
from app.workers import integrations as worker

from tests.crbs_env import env  # noqa: F401
from tests.test_crbs_migration import _run
from tests.test_w3b_mail_wiring import APPR, THU, _parts, _rows, _sent_to, _smtp

DATA = {
    "room": "A 102",
    "dates": ["2026-02-19"],
    "periods": [{"name": "P1", "start": "08:30", "end": "09:10", "start_period": 1, "end_period": 1, "x": "y"}],
    "request_id": 7,
    "request_ids": [7],
    "requester": {"id": 3, "name": "Ayşe Yılmaz"},
    "note": "özel not",
    "reason": "Kapasite yetersiz",
}


@pytest.fixture(autouse=True)
async def _stop_worker():
    yield
    await worker.wait_idle()
    await worker.shutdown()


def test_facts_keep_no_person_and_no_note() -> None:
    f = mail_details.facts(DATA)
    assert f is not None and set(f) == {"room", "dates", "periods", "request_id"}
    assert "Ayşe" not in json.dumps(f, ensure_ascii=False) and "not" not in f and "x" not in f["periods"][0]
    assert mail_details.facts({"booking_ids": [1], "room_id": 4}) is None and mail_details.facts(None) is None
    # several rooms in one submission: one card cannot say which time belongs to which room
    assert mail_details.facts({**DATA, "rooms": [{}, {}]}) is None


def test_rows_read_in_both_languages() -> None:
    f = mail_details.facts(DATA)
    assert mail_details.rows(f, "tr", shipped("tr")) == [
        ("Derslik", "A 102"),
        ("Tarih", "19.02.2026"),
        ("Ders saati", "1. ders 08:30-09:10"),
        ("Talep no", "#7"),
    ]
    en = mail_details.rows(f, "en", shipped("en"))
    assert en[1] == ("Date", "19 Feb 2026") and en[3] == ("Request no", "#7")
    many = mail_details.facts({**DATA, "dates": ["2026-02-19", "2026-02-26"], "request_ids": [7, 8]})
    rows = mail_details.rows(many, "tr", shipped("tr"))
    assert rows[1] == ("Tarihler", "19.02.2026 - 26.02.2026 (2 tarih)") and len(rows) == 3
    assert mail_details.rows(None, "tr", shipped("tr")) == []


async def test_approval_mails_carry_the_card_and_the_export_covers_it(env, monkeypatch):  # noqa: F811
    await _smtp(env, monkeypatch)
    c = env.client
    assert (await c.put("/api/v1/org/settings", json={"approval_mode": "all"}, headers=env.admin)).status_code == 200
    gid, _ = await env.user(
        "onayci@uni.edu.tr", role="ADMIN", firstname="Cantan", lastname="Kuzudizen", approves_for=[{"type": "all"}]
    )
    aid, ayse = await env.user("talep@uni.edu.tr", firstname="Ayşe", lastname="Yılmaz")
    assert (await env.book(ayse, "A102", THU, "P1")).status_code == 202
    (req,) = (await c.get(f"{APPR}/mine", headers=ayse)).json()
    await worker.wait_idle()
    (row,) = await _rows("approval_requested")
    assert row.details["room"] == "A 102" and row.details["dates"] == ["2026-02-19"]
    assert "Ayşe" not in json.dumps(row.details, ensure_ascii=False)
    (receipt_row,) = await _rows("approval_submitted")
    assert receipt_row.details == row.details
    for msg in (*_sent_to("onayci@uni.edu.tr"), *_sent_to("talep@uni.edu.tr")):
        plain, html = _parts(msg)
        assert 'data-block="details"' in html and html.count('data-block="details"') == 1
        assert f"Derslik: A 102\nTarih: 19.02.2026\nDers saati: 1. ders 08:30-09:10\nTalep no: #{req['id']}" in plain
    async with dbmod.get_session_factory()() as s:
        user = await s.get(User, aid)
        assert user is not None
        out = await kvkk.export_data(s, user)
        approver = await s.get(User, gid)
        assert approver is not None
        theirs = await kvkk.export_data(s, approver)
    # the approver's own mail names the requester; the export shows a role instead
    (asked,) = [m for m in theirs["emails"] if m["kind"] == "approval_requested"]
    assert asked["details"]["room"] == "A 102" and "Yılmaz" not in str(asked)
    (mail,) = [m for m in out["emails"] if m["kind"] == "approval_submitted"]
    assert mail["details"]["room"] == "A 102" and all("Cantan" not in str(m) for m in out["emails"])


def test_migration_round_trip(tmp_path) -> None:
    path = tmp_path / "m.db"
    url = f"sqlite+aiosqlite:///{path}"

    def cols() -> set[str]:
        con = sqlite3.connect(path)
        try:
            return {r[1] for r in con.execute("pragma table_info(notification_outbox)")}
        finally:
            con.close()

    _run(url, command.upgrade, "0060_request_source_ref")
    con = sqlite3.connect(path)
    con.execute(
        "insert into notification_outbox (id, kind, subject, body, status, attempts, created_at) "
        "values (5, 'booking_created', 'Konu', 'Metin', 'UNSENT', 0, '2026-02-16 08:00:00')"
    )
    con.commit()
    con.close()
    assert "details" not in cols()
    _run(url, command.upgrade, "0061_outbox_details")
    assert "details" in cols()
    con = sqlite3.connect(path)
    assert con.execute("select body, details from notification_outbox where id = 5").fetchone() == ("Metin", None)
    con.close()
    _run(url, command.downgrade, "0060_request_source_ref")
    assert "details" not in cols()


async def test_reminder_carries_the_card(env, monkeypatch):  # noqa: F811
    from app.models import Booking
    from app.services import mail_senders

    await _smtp(env, monkeypatch)
    uid, _ = await env.user("hatice@uni.edu.tr", firstname="Hatice", lastname="Öztürk")
    r = await env.book(env.planner, "A102", THU, "P1", user_id=uid)
    assert r.status_code == 201, r.text
    async with dbmod.get_session_factory()() as s:
        b = await s.get(Booking, r.json()["id"])
        assert b is not None
        b.created_at = datetime(2026, 1, 5, 9, 0)
        await s.commit()
        assert await mail_senders.send_due_reminders(s, datetime(2026, 2, 18, 12, 0)) == 1
        await s.commit()
    (row,) = await _rows("booking_reminder")
    assert (
        row.details["room"] == "A 102" and row.details["periods"][0]["name"] == "P1" and "request_id" not in row.details
    )
