"""Admin persona 2026-10-15 M-32: "Excel'e aktar" while week 4 is on screen must export week 4.

``GET /runs/{id}/export?format=xlsx&weeks=…`` exports exactly the weeks asked for (one sheet each, in week
order, duplicates once); weeks outside the term are a 422, not empty sheets; no ``weeks`` keeps the whole-term
export. The timetable's export menu sends the visible week (frontend diff in the hand-off). Runs on the real
Bahar 2026 weekly-grid import (``tests/crbs_env``: the published "Grid import" run).
"""

from __future__ import annotations

import io

import openpyxl
from app.importers.weekly_grid import LEGEND_SHEET, UNPLACED_SHEET, parse_weekly_grid

from tests.crbs_env import env  # noqa: F401

EXTRA = [LEGEND_SHEET, UNPLACED_SHEET]
WEEK4, WEEK5 = "23 Şubat-1 Mart 4. hafta", "2-8 Mart 5. hafta"  # L196: the planners' own naming, by date range


def _cells(ws) -> list[tuple]:  # type: ignore[no-untyped-def]
    return [tuple(c.value for c in row) for row in ws.iter_rows()]


async def _xlsx(env, **params):  # noqa: F811
    r = await env.client.get(
        f"/api/v1/runs/{env.run_id}/export", params={"format": "xlsx", **params}, headers=env.planner
    )
    return r


async def test_the_visible_week_exports_that_week_only(env):  # noqa: F811
    one = await _xlsx(env, weeks="4")
    assert one.status_code == 200, one.text
    wb = openpyxl.load_workbook(io.BytesIO(one.content))
    assert wb.sheetnames == [WEEK4, *EXTRA]
    week4 = _cells(wb[WEEK4])
    labels = [v for row in week4[2:] for v in row[1:] if v]
    assert labels, "the Bahar grid has classes in week 4"
    assert wb[WEEK4]["A1"].value == "2026-BAHAR"

    full = openpyxl.load_workbook(io.BytesIO((await _xlsx(env)).content))
    assert len(full.sheetnames) > 1 and WEEK4 in full.sheetnames  # no weeks = the whole term, unchanged
    assert _cells(full[WEEK4]) == week4

    rng = openpyxl.load_workbook(io.BytesIO((await _xlsx(env, weeks="5, 4,4")).content))
    assert rng.sheetnames == [WEEK4, WEEK5, *EXTRA]


async def test_a_term_run_keeps_the_plain_file_name(env):  # noqa: F811
    """R1-M-38: only a WEEK run is named ``…-hafta<n>``; the term board and csv stay ``smartsched-run<id>``."""
    for fmt, ext in (("xlsx", "xlsx"), ("csv", "csv")):
        r = await env.client.get(f"/api/v1/runs/{env.run_id}/export", params={"format": fmt}, headers=env.planner)
        assert r.status_code == 200
        assert r.headers["content-disposition"] == f'attachment; filename="smartsched-run{env.run_id}.{ext}"'


async def test_weeks_outside_the_term_are_refused(env):  # noqa: F811
    for bad in ("0", "99", "4,99"):
        r = await _xlsx(env, weeks=bad)
        assert r.status_code == 422, (bad, r.status_code, r.text[:200])


async def test_legend_and_unplaced_sheets_follow_the_weeks(env, tmp_path):  # noqa: F811
    """L196: the legend explains the colours the exported weeks use, and the export reads back as a weekly grid."""
    data = (await _xlsx(env, weeks="4")).content
    wb = openpyxl.load_workbook(io.BytesIO(data))
    legend = wb[LEGEND_SHEET]
    assert [c.value for c in legend[1]][1:] == ["Türkçe", "English"]
    explained = {c.fill.fgColor.rgb[-6:] for c in legend["A"] if c.fill.fill_type == "solid"}
    used = {
        c.fill.fgColor.rgb[-6:] for row in wb[WEEK4].iter_rows(min_row=3) for c in row if c.fill.fill_type == "solid"
    }
    assert used and explained == used
    path = tmp_path / "export.xlsx"
    path.write_bytes(data)
    parsed = parse_weekly_grid(path, 2026)
    assert [s.name for s in parsed.sheets] == [WEEK4]
    assert str(parsed.sheets[0].start_date) == "2026-02-23" and parsed.sheets[0].entries


def test_week_sheet_names():
    from datetime import date

    from app.importers.weekly_grid import week_start_from_name
    from app.services.exports import week_sheet_name

    assert week_sheet_name(date(2026, 2, 16), 1) == "16-22 Şubat 1. hafta"
    assert week_sheet_name(date(2026, 9, 28), 2) == "28 Eylül-4 Ekim 2. hafta"
    assert week_sheet_name(None, 3) == "Hafta 3"
    for monday in (date(2026, 2, 16), date(2026, 9, 28)):
        assert week_start_from_name(week_sheet_name(monday, 1), 2026) == monday
        assert len(week_sheet_name(monday, 14)) <= 31


async def test_the_unplaced_sheet_lists_what_the_run_card_counts(env):  # noqa: F811
    """L196: the same classes as ``stats.truth.unplaced_list``, with the run's reason in both languages."""
    from app.core.db import get_session_factory
    from app.models import MeetingRequest, ScheduleRun, Section
    from app.services.data_issues import unplaced_rows
    from app.services.exports import export_xlsx
    from sqlalchemy import select

    async with get_session_factory()() as s:
        mr = MeetingRequest(
            section_id=(await _hand_section(s, env.term_id)).id,
            day=2, days=[2], start_period=3, end_period=4, weeks=[4, 5], needs_room=True, status="PARSED",
        )  # fmt: skip
        s.add(mr)
        await s.flush()
        run = ScheduleRun(
            term_id=env.term_id, kind="COURSE", horizon="TERM", status="FEASIBLE_PARTIAL", stats={"placed": 0, "events_total": 1},
            diagnosis=[{"code": "no_room", "severity": "error", "event_ids": [mr.id], "message": "no room fits", "params": {"size": 40}}],
        )  # fmt: skip
        s.add(run)
        await s.commit()
        rows = [r for r in await unplaced_rows(s, run) if r["request_id"] == mr.id]
        assert len(rows) == 1 and rows[0]["course_code"] == "ZZZ 901" and rows[0]["why_tr"] and rows[0]["why_en"]
        assert not [r for r in await unplaced_rows(s, run, [9]) if r["request_id"] == mr.id]  # not a week 9 class
        wb = openpyxl.load_workbook(io.BytesIO(await export_xlsx(s, run, [4])))
        sheet = [tuple(c.value for c in row) for row in wb[UNPLACED_SHEET].iter_rows()]
        assert sheet[0][0] == "Ders / Course" and sheet[0][-2:] == ("Neden", "Reason")
        mine = next(r for r in sheet[1:] if r[0] == "ZZZ 901")
        assert mine[6] == "Salı / Tuesday" and mine[8] == "10:10-11:40" and mine[-2] == rows[0]["why_tr"]
        assert (await s.execute(select(Section.id).where(Section.source_key == "MAN:l196"))).scalar_one()


async def _hand_section(s, term_id: int):  # type: ignore[no-untyped-def]
    from app.models import Course, Section

    c = Course(code="ZZZ901", display_code="ZZZ 901", name="Deneme Dersi")
    s.add(c)
    await s.flush()
    sec = Section(term_id=term_id, course_id=c.id, enrolment=40, source_key="MAN:l196")
    s.add(sec)
    await s.flush()
    return sec
