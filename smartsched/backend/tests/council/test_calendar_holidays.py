"""Holidays of an uploaded academic calendar: proposed in the review, added at commit when a person accepted them,
never by themselves. The calendar below is invented; its dates are the public ones."""

from __future__ import annotations

import io
from datetime import date

import pytest
from app.core.db import get_session_factory
from app.council import text as tx
from app.council.extract import calendar_kind, says_half_day
from app.models import AuditEvent, Holiday, Term, User
from app.services import bookings_perms as bp
from openpyxl import Workbook
from sqlalchemy import select

from tests.api_fixtures import login
from tests.council.conftest import BAHAR_LIST
from tests.council.test_formats_api import upload

ROWS: list[tuple] = [
    ("Başlangıç Tarihi", "Bitiş Tarihi", "Etkinlik"),
    ("21.09.2026", "", "Derslerin başlaması"),
    ("28.10.2026 13.00", "28.10.2026", "Cumhuriyet Bayramı arifesi (öğleden sonra)"),
    ("29.10.2026", "29.10.2026", "Cumhuriyet Bayramı"),
    ("09.11.2026", "15.11.2026", "Vize sınavları haftası"),
    ("30.12.2026", "02.01.2027", "Yılbaşı tatili"),
    ("05.01.2027", "04.01.2027", "Kar tatili"),
    ("01.12.2026", "30.12.2026", "Uzun tatil"),
    ("15.07.2027", "15.07.2027", "Demokrasi ve Millî Birlik Günü"),
]
GUZ = {"term": {"code": "2026-GUZ"}, "files": [0]}


def book(rows: list[tuple] = ROWS, title: str = "Takvim") -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = title
    for r in rows:
        ws.append(r)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


async def add_term(code: str = "2026-GUZ", start: date = date(2026, 9, 21), end: date = date(2027, 1, 10)) -> int:
    async with get_session_factory()() as s:
        term = Term(code=code, name=code, kind="REGULAR", week_count=16, start_date=start, end_date=end)
        s.add(term)
        await s.commit()
        return term.id


async def stored() -> list[tuple[str, str, str]]:
    async with get_session_factory()() as s:
        q = select(Term.code, Holiday.name, Holiday.date_start).join(Term, Term.id == Holiday.term_id)
        return [(c, n, d.isoformat()) for c, n, d in (await s.execute(q.order_by(Holiday.date_start))).all()]


async def review(client, h, job: dict, lang: str = "tr") -> dict[str, dict]:
    r = await client.get(f"/api/v1/council/jobs/{job['id']}/review", headers=h, params={"lang": lang})
    assert r.status_code == 200, r.text
    return {it["id"]: it for it in r.json()["items"] if it["kind"] == "holiday"}


async def decide(client, h, job: dict, *decisions: tuple) -> dict:
    body = {"decisions": [{"id": i, "action": a, "value": (v or [None])[0]} for i, a, *v in decisions]}
    r = await client.post(f"/api/v1/council/jobs/{job['id']}/review", headers=h, json=body, params={"lang": "tr"})
    assert r.status_code == 200, r.text
    return r.json()


async def commit(client, h, job: dict, body: dict | None = None, *, dry: bool = False) -> dict:
    body = {**(body or GUZ), "dry_run": dry}
    r = await client.post(f"/api/v1/council/jobs/{job['id']}/commit", headers=h, json=body)
    assert r.status_code == 200, r.text
    return r.json()


# --------------------------------------------------------------------------------------------------
# Reading the rows
# --------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("cell", "start", "end"),
    [
        ("29.10.2026", "2026-10-29", "2026-10-29"),
        ("29 EKİM 2026 PERŞEMBE", "2026-10-29", "2026-10-29"),
        ("28-29 Ekim 2026", "2026-10-28", "2026-10-29"),
        ("28 ve 29 Ekim 2026", "2026-10-28", "2026-10-29"),
        ("28 Ekim 2026 Çarşamba 13.00 – 29 Ekim 2026 Perşembe", "2026-10-28", "2026-10-29"),
        ("30 Aralık – 2 Ocak 2027", "2026-12-30", "2027-01-02"),
        ("30 Aralık 2026 - 2 Ocak", "2026-12-30", "2027-01-02"),
        ("19-22.03.2026", "2026-03-19", "2026-03-22"),
        ("19.03 - 22.03.2026", "2026-03-19", "2026-03-22"),
        ("19.03.2026-22.03.2026", "2026-03-19", "2026-03-22"),
        ("2026-03-19 to 2026-03-22", "2026-03-19", "2026-03-22"),
        ("Oct 28 to Oct 29, 2026", "2026-10-28", "2026-10-29"),
        ("29.10.2026 - 28.10.2026", "2026-10-29", "2026-10-28"),
    ],
)
def test_the_days_of_a_calendar_cell(cell, start, end):
    r = tx.date_range(cell, lambda _m: None)
    assert r is not None and (r.start.isoformat(), r.end.isoformat()) == (start, end)
    assert not r.assumed_year and not r.several


def test_two_separate_days_in_a_cell_are_not_a_range_and_a_missing_year_is_said():
    r = tx.date_range("23 Nisan, 1 Mayıs 2026", lambda _m: None)
    assert r is not None and r.several and r.start == r.end == date(2026, 4, 23)
    r = tx.date_range("29 Ekim", lambda m: 2026 if m >= 8 else 2027)
    assert r is not None and r.assumed_year and r.start == date(2026, 10, 29)
    assert tx.date_range("29 Ekim", lambda _m: None) is None and tx.date_range("Güz", lambda _m: 2026) is None


@pytest.mark.parametrize(
    ("label", "kind"),
    [
        ("Yılbaşı", "HOLIDAY"),
        ("1 Mayıs Emek ve Dayanışma Günü", "HOLIDAY"),
        ("RAMAZAN BAYRAMI", "HOLIDAY"),
        ("29 Ekim tatili telafi dersleri", "OTHER"),
        ("Final sınavları", "EXAM"),
        ("Ders kayıtları", "OTHER"),
    ],
)
def test_which_rows_are_holidays(label, kind):
    assert calendar_kind(label) == kind


@pytest.mark.parametrize(
    ("row", "half"),
    [
        ("28.10.2026 | Öğleden sonra tatil", True),
        ("ÖĞLEDEN SONRA", True),
        ("Kurban Bayramı 4,5 gün", True),
        ("Ramazan Bayramı Arifesi", True),
        ("28.10.2026 13:00", True),
        ("28.10.2026 saat 13'ten itibaren", True),
        ("28.10.2026 13.00", True),
        ("29.10.2026 | Cumhuriyet Bayramı", False),
        ("13.05.2026 - 15.05.2026 | Bahar şenliği tatili", False),
        ("2026-10-29 | 2026-10-29 | Tatil 1 gün", False),
    ],
)
def test_half_days_are_seen(row, half):
    assert says_half_day(row) is half


@pytest.mark.parametrize(
    "head",
    [
        ("TARİH", "AÇIKLAMA"),
        ("Tarihler", "Akademik Faaliyet"),
        ("Başlangıç", "Bitiş", "Açıklama"),
        ("Tarih", "Gün", "Resmî Tatil"),
    ],
)
def test_the_usual_headings_of_an_academic_calendar_are_known(head):
    from app.council.extract import extract
    from app.council.render import render_file
    from app.council.structure import analyze

    second = {"Bitiş": "29.10.2026", "Gün": "Perşembe"}
    row = ("29.10.2026", *(second[h] for h in head if h in second), "Cumhuriyet Bayramı")
    r = render_file(book([head, row, row]), "takvim.xlsx")
    records = extract(r, analyze(r), year_hint=None)
    assert [(x["type"], x["start_date"], x["end_date"], x["label"]) for x in records] == [
        ("calendar", "2026-10-29", "2026-10-29", "Cumhuriyet Bayramı")
    ] * 2


# --------------------------------------------------------------------------------------------------
# Review and commit
# --------------------------------------------------------------------------------------------------


async def test_the_rows_become_questions_and_nothing_is_added_without_an_answer(client):
    h = await login(client)
    await add_term()
    job = await upload(client, h, ("akademik_takvim_2026-2027.xlsx", book()), ai="false")
    assert job["status"] == "READY" and job["plan"]["groups"] == [] and job["plan"]["global_files"] == [0], job
    items = await review(client, h, job)
    assert {i: it["state"] for i, it in items.items()} == {
        "holiday:2026-10-28:2026-10-28:half": "new",
        "holiday:2026-10-29:2026-10-29": "new",
        "holiday:2026-12-01:2026-12-30": "new",
        "holiday:2026-12-30:2027-01-02": "new",
        "holiday:2027-01-05:2027-01-04": "reversed",
        "holiday:2027-07-15:2027-07-15": "outside",
    }
    assert not any(it["blocking"] for it in items.values())
    plain = items["holiday:2026-10-29:2026-10-29"]
    assert plain["title"] == "Cumhuriyet Bayramı: 29.10.2026 (2026-GUZ dönemi)" and plain["notes"] == []
    half = items["holiday:2026-10-28:2026-10-28:half"]
    assert [n["code"] for n in half["notes"]] == ["half_day"] and half["choices"][0][
        "label_tr"
    ] == "Bütün gün tatil yap"
    long = items["holiday:2026-12-01:2026-12-30"]
    assert [n["code"] for n in long["notes"]] == ["long"] and long["choices"][0]["label_tr"] == "30 günü ekle"
    assert items["holiday:2027-07-15:2027-07-15"]["choices"] == []

    out = await commit(client, h, job)
    assert await stored() == [] and out["changes"].get("holidays") is None
    assert out["calendar"]["counts"] == {
        **{"added": 0, "already": 0, "not_added": 2, "rejected": 0, "undecided": 4},
        **{"exam_rows": 1, "other_rows": 1},
    }


async def test_accepted_holidays_are_added_like_on_the_holidays_page(client):
    h = await login(client)
    tid = await add_term()
    job = await upload(client, h, ("akademik_takvim_2026-2027.xlsx", book()), ai="false")
    bayram, half, newyear = (
        "holiday:2026-10-29:2026-10-29",
        "holiday:2026-10-28:2026-10-28:half",
        "holiday:2026-12-30:2027-01-02",
    )
    res = await decide(
        client,
        h,
        job,
        (bayram, "accept"),
        (half, "reject"),
        (newyear, "accept"),
        ("holiday:2027-07-15:2027-07-15", "accept"),
        ("holiday:2027-01-05:2027-01-04", "accept"),
    )
    assert res["saved"] == 3 and res["errors"] == ["Bu tatil eklenemez."] * 2

    dry = await commit(client, h, job, dry=True)
    assert dry["counts"]["holidays"] == {"create": 2, "update": 0, "unchanged": 0, "conflict": 0}
    assert [r["key"] for r in dry["rows"] if r["entity"] == "holidays"] == ["Cumhuriyet Bayramı", "Yılbaşı tatili"]
    assert await stored() == []

    out = await commit(client, h, job)
    assert out["calendar"] == dry["result"]["calendar"] and out["changes"]["holidays"] == dry["counts"]["holidays"]
    assert out["calendar"]["added"][0] == {
        **{"name": "Cumhuriyet Bayramı", "start_date": "2026-10-29", "end_date": "2026-10-29"},
        "term": "2026-GUZ",
    }
    assert out["calendar"]["counts"]["rejected"] == 1 and out["calendar"]["counts"]["undecided"] == 1
    listed = (await client.get("/api/v1/holidays", headers=h, params={"term_id": tid})).json()
    assert [(x["name"], x["date_start"], x["date_end"]) for x in listed] == [
        ("Cumhuriyet Bayramı", "2026-10-29", "2026-10-29"),
        ("Yılbaşı tatili", "2026-12-30", "2027-01-02"),
    ]
    async with get_session_factory()() as s:
        events = (await s.execute(select(AuditEvent).where(AuditEvent.action == "holiday.create"))).scalars().all()
    assert len(events) == 2 and all(e.actor_id for e in events)

    # the same calendar again: nothing twice, and the review says so
    again = await upload(client, h, ("akademik_takvim_2026-2027 (1).xlsx", book()), ai="false")
    items = await review(client, h, again)
    assert items[bayram]["state"] == "there" and "Zaten var: 2026-GUZ" in items[bayram]["notes"][0]["tr"]
    assert (await decide(client, h, again, (bayram, "accept")))["saved"] == 0
    out = await commit(client, h, again)
    assert out["calendar"]["counts"]["already"] == 2 and out["changes"]["holidays"]["unchanged"] == 2
    assert len(await stored()) == 2


async def test_a_calendar_of_two_terms_goes_to_the_term_that_has_the_days(client):
    h = await login(client)
    await add_term()
    await add_term("2027-BAHAR", date(2027, 2, 8), date(2027, 6, 11))
    await add_term("2027-FINAL", date(2027, 5, 10), date(2027, 6, 11))
    rows = [("Tarih", "Etkinlik"), ("29 Ekim Cuma", "Cumhuriyet Bayramı"), ("23 Nisan", "Ulusal Egemenlik Bayramı")]
    rows += [("19 Mayıs", "Gençlik ve Spor Bayramı"), ("5-12 Şubat 2027", "Yarıyıl tatili")]
    job = await upload(client, h, ("2026-2027 takvim.xlsx", book(rows)), ai="false")
    items = await review(client, h, job, "en")
    ekim, nisan, mayis = (f"holiday:{d}:{d}" for d in ("2026-10-29", "2027-04-23", "2027-05-19"))
    assert items[ekim]["title"].endswith("(term 2026-GUZ)") and items[nisan]["title"].endswith("(term 2027-BAHAR)")
    assert [n["code"] for n in items[ekim]["notes"]] == ["year_assumed"]
    assert [t["code"] for t in items[mayis]["terms"]] == ["2027-BAHAR", "2027-FINAL"]
    assert items["holiday:2027-02-05:2027-02-12"]["state"] == "partly"
    res = await decide(client, h, job, (ekim, "accept"), (nisan, "accept"), (mayis, "accept"))
    assert res["errors"] == ["Bu tatilin ekleneceği dönemi seçin."]
    await decide(client, h, job, (mayis, "edit", {"term": "2027-FINAL"}))
    out = await commit(client, h, job)
    assert out["calendar"]["not_added"][0]["reason"] == "partly"
    assert [c for c, _, _ in await stored()] == ["2026-GUZ", "2027-BAHAR", "2027-FINAL"]


async def test_the_same_days_in_two_files_are_one_question_and_a_wider_holiday_covers_a_day(client):
    h = await login(client)
    await add_term()
    a = book([("Tarih", "Etkinlik"), ("29.10.2026", "Cumhuriyet Bayramı"), ("28-30 Ekim 2026", "Bayram tatili")])
    b = b"Date;Event\r\n29.10.2026;Republic Day holiday\r\n30.10.2026;Bridge day holiday\r\n"
    job = await upload(client, h, ("takvim.xlsx", a), ("calendar.csv", b), ai="false")
    items = await review(client, h, job)
    one = items["holiday:2026-10-29:2026-10-29"]
    assert len(items) == 3 and one["file_indexes"] == [0, 1] and one["title"].startswith("Cumhuriyet")
    await decide(client, h, job, *((i, "accept") for i in items))
    out = await commit(client, h, job, {**GUZ, "files": [0, 1]})
    assert out["calendar"]["counts"]["added"] == 1 and out["calendar"]["counts"]["already"] == 2
    assert await stored() == [("2026-GUZ", "Bayram tatili", "2026-10-28")]


async def test_a_planner_without_the_holidays_permission_adds_none_and_is_told(client):
    await add_term()
    async with get_session_factory()() as s:
        roles = await bp.ensure_permissions_and_roles(s)
        from app.core.security import hash_password

        u = User(email="p@example.com", full_name="P. P.", password_hash=hash_password("planner1234"), role="PLANNER")
        bp.set_user_role(u, roles["PLANNER"])
        s.add(u)
        await s.commit()
    h = await login(client, "p@example.com", "planner1234")
    job = await upload(client, h, ("takvim.xlsx", book()), ai="false")
    key = "holiday:2026-10-29:2026-10-29"
    assert [n["code"] for n in (await review(client, h, job))[key]["notes"]] == ["permission"]
    await decide(client, h, job, (key, "accept"))
    for dry in (True, False):
        out = await commit(client, h, job, dry=dry)
        cal = out["result"]["calendar"] if dry else out["calendar"]
        assert cal["counts"]["added"] == 0
        assert [x["reason"] for x in cal["not_added"] if x["name"] == "Cumhuriyet Bayramı"] == ["permission"]
    assert await stored() == []


async def test_a_rejected_row_asks_nothing_and_viewers_see_no_text(client):
    h = await login(client)
    await add_term()
    job = await upload(client, h, ("takvim.xlsx", book(ROWS[:4])), ai="false")
    body = {"decisions": [{"row_id": "row:0:2", "action": "reject"}], "confirm": False}
    assert (
        await client.post(f"/api/v1/council/jobs/{job['id']}/rows/decisions", headers=h, json=body)
    ).status_code == 200
    items = await review(client, h, job)
    assert list(items) == ["holiday:2026-10-28:2026-10-28:half"]
    from app.api.v1.council import _redact

    shown = _redact(next(iter(items.values())))
    assert shown["title"] == "Holiday" and "Cumhuriyet" not in str(shown)


async def test_a_calendar_next_to_a_list_does_not_change_the_lists_term(client):
    h = await login(client)
    await add_term("2026-BAHAR", date(2026, 2, 9), date(2026, 6, 12))
    rows = [("Tarih", "Etkinlik"), ("23.04.2026", "Ulusal Egemenlik ve Çocuk Bayramı")]
    files = ((BAHAR_LIST.name, BAHAR_LIST.read_bytes()), ("akademik takvim 2025-2026.xlsx", book(rows)))
    job = await upload(client, h, *files, ai="false")
    assert [g["files"] for g in job["plan"]["groups"]] == [[0]] and job["plan"]["global_files"] == [1]
    await decide(client, h, job, ("holiday:2026-04-23:2026-04-23", "accept"))
    out = await commit(client, h, job, {"group": 0, "term": {"code": "2026-BAHAR"}, "allow_pending": True})
    assert out["files"] == [0, 1] and out["changes"]["holidays"]["create"] == 1
    assert out["changes"]["meeting_requests"]["create"] > 1300


def test_a_name_from_the_file_is_one_the_holidays_page_takes():
    """The page refuses < and > and control characters (#392); a refusal while writing would stop half an import."""
    from app.council.holidays import holiday_name
    from app.schemas.crbs import HolidayIn

    for label in ("Ramazan Bayramı <2. gün>", "Kurban\x07 Bayramı", "<>", "x" * 400, "a<" + " uzun bir ad" * 30):
        HolidayIn(term_id=1, name=holiday_name(label), date_start=date(2026, 3, 20), date_end=date(2026, 3, 20))
    assert holiday_name("Ramazan Bayramı <2. gün>") == "Ramazan Bayramı 2. gün"
    assert holiday_name("<>") == "Tatil"
