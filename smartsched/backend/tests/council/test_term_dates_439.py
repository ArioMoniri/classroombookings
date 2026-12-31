"""#439: a board chosen for the wrong term does not move that term's weeks to another year unasked; the usual imports
(a term without dates, the same board again, a file a week or two longer, exam sheets after the lectures) go through."""

from __future__ import annotations

import io
from datetime import date, timedelta

import pytest
from app.core.db import get_session_factory
from app.council.term_dates import FileWeek, outside
from app.importers.normalize import PERIODS
from app.importers.weekly_grid import parse_weekly_grid
from app.models import AuditEvent, Term, Week
from openpyxl import Workbook
from sqlalchemy import select

from tests.api_fixtures import login
from tests.council.test_formats_api import upload

DAYS = ("Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar")
MONTHS = ("Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık")
ROOMS = ("A 101 (40)", "A 102 (40)", "A 103 (40)", "A 104 (40)", "A 105 (40)")


def board(first: date, weeks: int, exams: int = 0) -> bytes:
    """A weekly board (one sheet per week, the day headers "9 Şubat Pazartesi", no year anywhere)."""
    wb = Workbook()
    wb.remove(wb.active)
    for w in range(weeks + exams):
        monday = first + timedelta(weeks=w)
        sunday = monday + timedelta(days=6)
        name = f"{monday.day} {MONTHS[monday.month - 1]} - {sunday.day} {MONTHS[sunday.month - 1]}"
        ws = wb.create_sheet(f"{name} Final" if w >= weeks else name)
        for d in range(7):
            day, col = monday + timedelta(days=d), 2 + d * len(ROOMS)
            ws.cell(1, col, f"{day.day} {MONTHS[day.month - 1]} {DAYS[d]}")
            ws.merge_cells(start_row=1, end_row=1, start_column=col, end_column=col + len(ROOMS) - 1)
            for i, room in enumerate(ROOMS):
                ws.cell(2, col + i, room)
        for i, p in enumerate(PERIODS):
            ws.cell(3 + i, 1, f"{p.start:%H:%M}-{p.end:%H:%M}")
        ws.cell(4, 2, "PSI 101")
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


async def add_term(code: str, start: date | None, end: date | None, week_count: int = 14, weeks: bool = False) -> int:
    async with get_session_factory()() as s:
        t = Term(code=code, name=f"{code} adı", kind="REGULAR", week_count=week_count, start_date=start, end_date=end)
        s.add(t)
        await s.flush()
        for i in range(week_count if weeks and start else 0):
            assert start is not None
            s.add(Week(term_id=t.id, index=i + 1, kind="LECTURE", start_date=start + timedelta(weeks=i)))
        await s.commit()
        return t.id


async def state(tid: int) -> tuple:
    async with get_session_factory()() as s:
        t = await s.get(Term, tid)
        q = select(Week.index, Week.start_date, Week.label).where(Week.term_id == tid).order_by(Week.index)
        return (t.name, t.week_count, t.start_date, t.end_date), [tuple(r) for r in (await s.execute(q)).all()]


async def commit(client, h, job: dict, code: str, **extra):
    r = await client.post(
        f"/api/v1/council/jobs/{job['id']}/commit",
        headers=h,
        json={"group": 0, "term": {"code": code, "name": "Bahar 2026", "week_count": 15}, **extra},
    )
    return r.status_code, r.json()


async def test_a_board_of_another_year_is_refused_until_a_person_confirms(client):
    h = await login(client)
    tid = await add_term("2027-BAHAR", date(2027, 2, 1), date(2027, 5, 14), weeks=True)
    before = await state(tid)
    job = await upload(client, h, ("bahar_takvimi_2026.xlsx", board(date(2026, 2, 9), 15)))
    for dry in (True, False):
        status, body = await commit(client, h, job, "2027-BAHAR", dry_run=dry)
        assert status == 409, body
        d = body["detail"]
        assert d["code"] == "weeks_outside_term" and d["term_code"] == "2027-BAHAR" and d["weeks"] == 15
        assert (d["file_start"], d["file_end"]) == ("2026-02-09", "2026-05-24")
        assert (d["term_start"], d["term_end"]) == ("2027-02-01", "2027-05-14")
        assert "09.02.2026 - 24.05.2026" in d["message_tr"] and "01.02.2027 - 14.05.2027" in d["message_tr"]
        assert "09/02/2026 - 24/05/2026" in d["message"] and d["assumed_year"] is None
        assert await state(tid) == before  # nothing at all was written
    async with get_session_factory()() as s:
        assert (await s.execute(select(AuditEvent).where(AuditEvent.action == "council.commit"))).first() is None

    # confirmed: the dry run names what changes on the term itself, then the commit writes it
    status, dry_out = await commit(client, h, job, "2027-BAHAR", dry_run=True, confirm_outside_dates=True)
    assert status == 200, dry_out
    changed = [{"field": "week_count", "from": 14, "to": 15}]
    assert dry_out["result"]["term_changes"] == changed and await state(tid) == before
    status, out = await commit(client, h, job, "2027-BAHAR", confirm_outside_dates=True)
    assert status == 200 and out["term_changes"] == changed
    (name, weeks, start, end), rows = await state(tid)
    assert (name, weeks, start, end) == ("2027-BAHAR adı", 15, date(2027, 2, 1), date(2027, 5, 14))
    assert rows[0][1] == date(2026, 2, 9)


async def test_the_term_without_dates_and_the_same_board_again_are_not_asked(client):
    h = await login(client)
    tid = await add_term("2026-BAHAR", None, None)
    data = board(date(2026, 2, 9), 14, exams=2)
    job = await upload(client, h, ("bahar_takvimi_2026.xlsx", data))
    status, out = await commit(client, h, job, "2026-BAHAR")
    assert status == 200, out
    assert {c["field"] for c in out["term_changes"]} == {"start_date", "end_date"}  # it had none: said, not asked
    first = await state(tid)
    again = await upload(client, h, ("bahar_takvimi_2026.xlsx", data))
    status, out = await commit(client, h, again, "2026-BAHAR")
    assert status == 200 and out["term_changes"] == [] and await state(tid) == first
    new = await upload(client, h, ("bahar_takvimi_2026.xlsx", data))
    status, out = await commit(client, h, new, "2026-BAHAR-B")
    assert status == 200 and out["term_created"] and out["term_changes"] == []


async def test_a_file_two_weeks_longer_with_exam_sheets_after_the_lectures_goes_through(client):
    h = await login(client)
    await add_term("2026-BAHAR", date(2026, 2, 9), date(2026, 5, 17))
    job = await upload(client, h, ("bahar_takvimi_2026.xlsx", board(date(2026, 2, 9), 16, exams=3)))
    status, out = await commit(client, h, job, "2026-BAHAR")
    assert status == 200, out
    assert out["term_changes"] == [{"field": "week_count", "from": 14, "to": 16}]


async def test_a_file_that_names_no_year_says_which_one_was_taken(client):
    h = await login(client)
    await add_term("2031-BAHAR", date(2031, 2, 3), date(2031, 5, 11))
    job = await upload(client, h, ("bahar_takvimi.xlsx", board(date(2031, 2, 3), 2)), year_hint="")
    status, body = await commit(client, h, job, "2031-BAHAR", dry_run=True)
    assert status == 409 and body["detail"]["assumed_year"], body
    assert "Dosyada yıl yazmıyor" in body["detail"]["message_tr"]


def test_the_margins():
    span = (date(2026, 2, 9), date(2026, 5, 17))

    def out(d: date, kind: str = "LECTURE", exam_term: bool = False) -> bool:
        return bool(outside([FileWeek(1, d, kind)], span, exam_term=exam_term))

    assert not out(date(2026, 1, 26)) and out(date(2026, 1, 12))
    assert not out(date(2026, 5, 25)) and out(date(2026, 6, 1))
    assert not out(date(2026, 6, 22), "EXAM") and out(date(2026, 7, 20), "EXAM")
    assert out(date(2026, 6, 22), "EXAM", exam_term=True)
    assert not outside([FileWeek(1, None)], span, exam_term=False)


def test_an_autumn_board_goes_on_in_january_of_the_next_year(tmp_path):
    path = tmp_path / "guz.xlsx"
    path.write_bytes(board(date(2026, 12, 14), 5))
    starts = [s.start_date for s in parse_weekly_grid(path, 2026).sheets]
    assert starts == [date(2026, 12, 14) + timedelta(weeks=i) for i in range(5)]


@pytest.mark.parametrize("edited", [False, True])
async def test_weeks_an_admin_edited_are_not_counted(client, edited):
    h = await login(client)
    tid = await add_term("2027-BAHAR", date(2027, 2, 1), date(2027, 5, 14), weeks=True)
    async with get_session_factory()() as s:
        for w in (await s.execute(select(Week).where(Week.term_id == tid))).scalars():
            w.edited = edited
        await s.commit()
    job = await upload(client, h, ("bahar_takvimi_2026.xlsx", board(date(2026, 2, 9), 2)))
    status, _ = await commit(client, h, job, "2027-BAHAR", dry_run=True)
    assert status == (200 if edited else 409)
