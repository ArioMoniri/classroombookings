"""Flow-loop round 4, lane BE (GitHub #85, #86, #87, re-fix of #37).

* #85  ``GET /bookings/export.csv?mine=1`` exports the caller's own bookings (``Booking.user_id == me``, the rows
  Taleplerim / ``/bookings/mine`` list) with no permission beyond the session; the admin-wide export without ``mine``
  keeps ``system.export_bookings``. ``lang=tr`` (or a Turkish profile language on the own export) writes the header
  row and the Type / Status / Weekday cells in Turkish; the default stays the CRBS English columns.
* #86  ``weeks=`` of the xlsx export accepts every week in ``1..max(term.week_count, max(Week.index))`` (the rule
  ``services/exports.py`` already used): a Güz term whose grid import carried two calendar weeks still exports week 3
  of its 14. ``publish_guard.run_weeks`` returns that same range for a TERM run; a WEEK run keeps its own weeks.
* #87  a 0-byte upload is refused as a coded 400 (``empty_file``) with ``message_tr`` "… dosya boş" and
  ``message_en`` "… the file is empty" instead of the English-only "empty file" string.
* #37  (reopened) with ``include_busy: false`` (the screen's default) a head count above every room's capacity
  returned no ``too_small`` row, so the "largest rooms" hint had nothing to show: the three largest ``too_small`` rows
  stay in ``results`` when nothing is free, and ``largest`` lists them for every query with a head count.

Real Bahar 2026 data (``tests/crbs_env``; clock Monday 16 Feb 2026): A 102 is free at P1-P2 on Thursday 19 Feb 2026 and
A 204 (156 seats) is the largest room. The small ``client`` fixture (bare DB) for the week-table and the upload tests.
"""

from __future__ import annotations

import csv
import io
from datetime import date

import openpyxl
from app.api.v1 import find_room as find_api
from app.core.db import get_session_factory
from app.models import ScheduleRun, Term, Week
from app.services import publish_guard

from tests.api_fixtures import client, login  # noqa: F401
from tests.crbs_env import env  # noqa: F401

API = "/api/v1"
EXPORT = f"{API}/bookings/export.csv"
FIND = f"{API}/rooms/find"
THU = date(2026, 2, 19)


def _rows(r) -> list[dict[str, str]]:  # type: ignore[no-untyped-def]
    return list(csv.DictReader(io.StringIO(r.content.decode("utf-8-sig"))))


# --- #85 ------------------------------------------------------------------------------------------------------------


async def test_85_staff_exports_her_own_bookings_without_the_admin_permission(env):  # noqa: F811
    c = env.client
    _, ayse = await env.user("ayse.yilmaz@uni.edu.tr")  # TEACHER: book_single.create, no system.export_bookings
    _, bora = await env.user("bora.kaya@uni.edu.tr")
    mine_a = (await env.book(ayse, "A102", THU, "P1", notes="Seminer")).json()
    mine_b = (await env.book(ayse, "A102", THU, "P2")).json()
    other = (await env.book(bora, "A106", THU, "P1")).json()
    r = await c.post(f"{API}/bookings/{mine_b['id']}/cancel", json={}, headers=ayse)
    assert r.status_code == 200, r.text

    # the admin-wide export still needs the permission
    r = await c.get(EXPORT, headers=ayse)
    assert r.status_code == 403 and r.json()["detail"]["permission"] == "system.export_bookings"

    # the own export: the session is enough, UTF-8 BOM, CRBS columns, exactly her rows (ungrouped rooms included)
    r = await c.get(EXPORT, params={"mine": 1}, headers=ayse)
    assert r.status_code == 200, r.text
    assert r.headers["content-type"].startswith("text/csv")
    assert r.headers["content-disposition"] == 'attachment; filename="my-bookings.csv"'
    assert r.content.startswith("\ufeff".encode())
    rows = _rows(r)
    assert [x["Booking ID"] for x in rows] == [str(mine_a["id"])]
    assert rows[0]["Room"] == "A 102" and rows[0]["Notes"] == "Seminer" and rows[0]["Weekday"] == "Thursday"
    assert str(other["id"]) not in {x["Booking ID"] for x in rows}

    # include_cancelled honoured; term filter too
    rows = _rows(await c.get(EXPORT, params={"mine": 1, "include_cancelled": "true"}, headers=ayse))
    assert sorted(x["Booking ID"] for x in rows) == sorted([str(mine_a["id"]), str(mine_b["id"])])
    assert sorted(x["Status"] for x in rows) == ["Booked", "Cancelled"]
    r = await c.get(EXPORT, params={"mine": 1, "term_id": env.term_id}, headers=ayse)
    assert r.status_code == 200 and 'filename="my-bookings-2026-BAHAR.csv"' in r.headers["content-disposition"]
    r = await c.get(EXPORT, params={"mine": 1, "term_id": env.term_id + 999}, headers=ayse)
    assert r.status_code == 404 and r.json()["detail"]["code"] == "term_not_found"
    assert r.json()["detail"]["message_tr"] and r.json()["detail"]["message_en"]

    # Turkish header row and labels on request
    r = await c.get(EXPORT, params={"mine": 1, "lang": "tr"}, headers=ayse)
    header = next(csv.reader(io.StringIO(r.content.decode("utf-8-sig"))))
    assert header[0] == "Rezervasyon No" and "Derslik" in header and "Booking ID" not in header
    (row,) = _rows(r)
    assert row["Durum"] == "Rezerve" and row["Tür"] == "Tek" and row["Gün"] == "Perşembe"

    # an English reader's own file names a building as the English screens do; the CRBS export keeps the stored name
    body = {"name": "A Blok", "room_ids": [env.rooms["A102"]]}
    assert (await c.post(f"{API}/room-admin/groups", json=body, headers=env.admin)).status_code < 300
    r = await c.get(EXPORT, params={"mine": 1, "lang": "en"}, headers=ayse)
    assert _rows(r)[0]["Room Group"] == "Block A"
    r = await c.get(EXPORT, params={"mine": 1, "lang": "tr"}, headers=ayse)
    assert _rows(r)[0]["Derslik grubu"] == "A Blok"

    # the admin export without ``mine`` is unchanged: every booker's rows, English columns
    await c.put(f"{API}/org/settings", json={"export_ungrouped_rooms": True}, headers=env.admin)
    r = await c.get(EXPORT, params={"term_id": env.term_id}, headers=env.admin)
    assert r.status_code == 200
    ids = {x["Booking ID"] for x in _rows(r)}
    assert {str(mine_a["id"]), str(other["id"])} <= ids and "Booking ID" in r.text


# --- #86 ------------------------------------------------------------------------------------------------------------


async def _guz_with_two_week_rows() -> tuple[int, int]:
    """Güz 2026-27 as the grid import leaves it: ``week_count`` 14, ``Week`` rows 1 and 2 only; one TERM run."""
    async with get_session_factory()() as s:
        term = Term(code="2026-GUZ", name="2026-2027 Güz", week_count=14)
        s.add(term)
        await s.flush()
        s.add_all(
            [
                Week(term_id=term.id, index=1, start_date=date(2026, 9, 28), kind="LECTURE", label="28 Eylül"),
                Week(term_id=term.id, index=2, start_date=date(2026, 10, 5), kind="LECTURE", label="5 Ekim"),
            ]
        )
        run = ScheduleRun(term_id=term.id, kind="COURSE", horizon="TERM", status="FEASIBLE", hard_score=100)
        s.add(run)
        await s.commit()
        return term.id, run.id


async def test_86_week_export_accepts_every_week_up_to_week_count(client):  # noqa: F811
    h = await login(client)
    _, rid = await _guz_with_two_week_rows()
    url = f"{API}/runs/{rid}/export"
    r = await client.get(url, params={"format": "xlsx", "weeks": "3"}, headers=h)
    assert r.status_code == 200, r.text
    wb = openpyxl.load_workbook(io.BytesIO(r.content))
    assert wb.sheetnames[0] == "Hafta 3"  # the term has no date for week 3
    r = await client.get(url, params={"format": "xlsx", "weeks": "14"}, headers=h)
    assert r.status_code == 200, r.text
    r = await client.get(url, params={"format": "xlsx", "weeks": "15"}, headers=h)
    assert r.status_code == 422, r.text
    d = r.json()["detail"]
    assert d["code"] == "weeks" and "1-14" in d["message_tr"] and "1-14" in d["message_en"]
    assert d["message_tr"] == "15. hafta dönemin dışında (1-14. haftalar)"


async def test_86_run_weeks_of_a_term_run_covers_the_whole_term(client):  # noqa: F811
    tid, _ = await _guz_with_two_week_rows()
    async with get_session_factory()() as s:
        assert await publish_guard.run_weeks(s, ScheduleRun(term_id=tid, horizon="TERM")) == list(range(1, 15))
        # a WEEK run keeps its own weeks
        one = ScheduleRun(term_id=tid, horizon="WEEK", horizon_params={"weeks": [3]})
        assert await publish_guard.run_weeks(s, one) == [3]
        # a week table that reaches past week_count (exam weeks) still counts: max of both
        s.add(Week(term_id=tid, index=16, kind="EXAM", label="Final"))
        await s.flush()
        assert await publish_guard.run_weeks(s, ScheduleRun(term_id=tid, horizon="TERM")) == list(range(1, 17))


# --- #87 ------------------------------------------------------------------------------------------------------------


async def test_87_empty_upload_is_refused_in_the_uploaders_language(client):  # noqa: F811
    h = await login(client)
    r = await client.post(
        f"{API}/council/jobs",
        files=[("files", ("bos.csv", b"", "text/csv"))],
        data={"ai": "false", "lang": "tr"},
        headers=h,
    )
    assert r.status_code == 400, r.text
    d = r.json()["detail"]
    assert d["code"] == "empty_file"
    assert d["message_tr"] == "bos.csv: dosya boş" and "empty file" not in d["message_tr"]
    assert d["message_en"] == "bos.csv: the file is empty" and d["message"] == d["message_en"]


# --- #37 ------------------------------------------------------------------------------------------------------------


async def test_37_largest_rooms_survive_the_default_include_busy_false(env):  # noqa: F811
    find_api.FIND_LIMIT.reset()
    _, ayse = await env.user("ayse.yilmaz@uni.edu.tr")
    body = {"date": THU.isoformat(), "start": "10.10", "end": "12:30", "headcount": 200, "include_busy": False}
    r = await env.client.post(FIND, json=body, headers=ayse)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["summary"]["free"] == 0
    # the three largest too-small rooms stay in ``results`` (the screen's ``largestTooSmall`` reads them)
    small = [x for x in out["results"] if x["status"] == "too_small"]
    assert [x["capacity"] for x in small] == sorted((x["capacity"] for x in small), reverse=True)
    assert len(small) == 3 and small[0]["capacity"] == 156 and small[0]["code"] == "A204"
    assert small[0]["action"] == "none" and "200 kişi sığmaz" in small[0]["reason"]["tr"]
    # and ``largest`` names them directly
    assert [x["capacity"] for x in out["largest"]] == [x["capacity"] for x in small]
    assert out["largest"][0]["room_id"] == small[0]["room_id"] and out["largest"][0]["status"] == "too_small"

    # unchanged when rooms are free: no too-small row is mixed into the free list; ``largest`` still names the
    # biggest rooms that do not seat 60 (the 58-seat rooms), capacity descending
    body = {**body, "headcount": 60}
    out = (await env.client.post(FIND, json=body, headers=ayse)).json()
    assert out["summary"]["free"] > 0
    assert not [x for x in out["results"] if x["status"] == "too_small"]
    caps = [x["capacity"] for x in out["largest"]]
    assert len(caps) == 3 and caps == sorted(caps, reverse=True) and caps[0] == 58
    # include_busy: true keeps every too-small row as before
    every = (await env.client.post(FIND, json={**body, "headcount": 200, "include_busy": True}, headers=ayse)).json()
    assert len([x for x in every["results"] if x["status"] == "too_small"]) > 3
