"""#191: a term whose board has sheets for some weeks only (the real Güz 2026-27 board: 2 of 14) has every week of the
term, and its plan stays what it was."""

from __future__ import annotations

from datetime import date
from typing import Any

import openpyxl
from app.core.db import get_session_factory
from app.council.commit import Writer
from app.importers.weekly_grid import import_weekly_grid
from app.models import Holiday, ImportedSnapshot, Room, ScheduleRun, Term, Week
from app.services.assignment_links import relink_assignments
from app.services.calendar_views import calendar_index, heat
from app.services.exports import export_crbs
from app.services.planner_check import store_check
from app.services.seasons import load_periods
from app.services.solver_bridge import build_solver_input
from app.services.term_weeks import add_missing_weeks, complete_terms, weeks_without_sheet
from sqlalchemy import delete, func, select

from tests.api_fixtures import client, login  # noqa: F401
from tests.as_support import add_meeting
from tests.conftest import FINAL_GRID, GUZ_GRID

ADDED = list(range(3, 15))


async def _term(s: Any, code: str = "2026-GUZ") -> Term:
    return (await s.execute(select(Term).where(Term.code == code))).scalar_one()


async def _weeks(s: Any, term: Term) -> list[Week]:
    q = select(Week).where(Week.term_id == term.id).order_by(Week.index)
    return list((await s.execute(q.execution_options(populate_existing=True))).scalars())


async def _as_before(s: Any, term: Term) -> None:
    """The rows an import wrote before #191: one per sheet."""
    ids = select(Week.id).where(Week.term_id == term.id, Week.index > 2)
    await s.execute(
        delete(ImportedSnapshot).where(ImportedSnapshot.entity == "week", ImportedSnapshot.entity_id.in_(ids))
    )
    await s.execute(delete(Week).where(Week.term_id == term.id, Week.index > 2))
    await s.commit()


async def test_a_two_sheet_board_gives_the_term_its_fourteen_weeks(session) -> None:  # type: ignore[no-untyped-def]
    rep = await import_weekly_grid(session, GUZ_GRID, "2026-GUZ", year=2026)
    term = await _term(session)
    rows = await _weeks(session, term)
    assert [w.index for w in rows] == list(range(1, 15)) and term.week_count == 14
    assert rows[2].start_date == date(2026, 10, 5) and rows[13].start_date == date(2026, 12, 21)
    assert {w.kind for w in rows} == {"LECTURE"} and not any(w.edited for w in rows)
    # told apart from the imported ones; the report's own figures stay the sheets'
    assert await weeks_without_sheet(session, rows) == set(ADDED)
    assert rep.extra["missing_weeks"] == rep.extra["weeks_added"] == ADDED and rep.created["weeks"] == 2
    again = await import_weekly_grid(session, GUZ_GRID, "2026-GUZ", year=2026)
    assert again.extra["weeks_added"] == [] and len(await _weeks(session, term)) == 14


async def test_a_later_sheet_fills_the_added_week(session, tmp_path) -> None:  # type: ignore[no-untyped-def]
    await import_weekly_grid(session, GUZ_GRID, "2026-GUZ", year=2026)
    wb = openpyxl.load_workbook(GUZ_GRID)
    ws = wb.copy_worksheet(wb.worksheets[1])
    ws.title = "5 - 11 Ekim"
    path = tmp_path / GUZ_GRID.name
    wb.save(path)
    await import_weekly_grid(session, path, "2026-GUZ", year=2026)
    rows = await _weeks(session, await _term(session))
    assert rows[2].label == "5 - 11 Ekim" and rows[2].start_date == date(2026, 10, 5)
    assert await weeks_without_sheet(session, rows) == set(ADDED[1:])


async def test_the_other_importer_fills_and_completes_too(session) -> None:  # type: ignore[no-untyped-def]
    """The AI import writes its weeks through ``council/commit.py``."""
    await import_weekly_grid(session, GUZ_GRID, "2026-GUZ", year=2026)
    term = await _term(session)
    await Writer(session, term, 1, []).weeks({"weeks": [{"index": 3, "label": "5 Ekim", "start_date": "2026-10-05"}]})
    rows = await _weeks(session, term)
    assert rows[2].label == "5 Ekim" and await weeks_without_sheet(session, rows) == set(ADDED[1:])
    fresh = Term(code="2027-GUZ", name="Güz", week_count=14, start_date=date(2027, 9, 20))
    session.add(fresh)
    await session.flush()
    await Writer(session, fresh, 1, []).weeks(
        {"weeks": [{"index": 1, "label": "1. hafta", "start_date": "2027-09-20"}]}
    )
    assert [w.index for w in await _weeks(session, fresh)] == list(range(1, 15))


async def test_the_plan_and_the_feeds_of_the_term_do_not_change(engine, parsed_guz_list) -> None:  # type: ignore[no-untyped-def]
    """Solver input, planner check, export (one line per meeting date) and heat with 2 week rows and with 14."""
    async with get_session_factory()() as s:
        await import_weekly_grid(s, GUZ_GRID, "2026-GUZ", year=2026)
        term = await _term(s)
        rooms = {r.code: r.id for r in (await s.execute(select(Room))).scalars()}
        timed = [
            r
            for r in parsed_guz_list.rows
            if r.day.days and r.periods.start_period and r.periods.end_period and r.enrolment
        ]
        for row in timed[:12]:
            await add_meeting(s, term, row, rooms)
        assert (
            await relink_assignments(s, term.id)
        ).linked  # the board's cells know their classes: a re-solve starts there
        board = (
            await s.execute(select(ScheduleRun).where(ScheduleRun.term_id == term.id, ScheduleRun.kind == "COURSE"))
        ).scalars()
        board_id, tid = next(r.id for r in board if r.params.get("source")), term.id
        runs = [
            ScheduleRun(term_id=tid, kind="COURSE", horizon="TERM", params={}, parent_run_id=p)
            for p in (None, board_id)
        ]
        s.add_all(runs)
        await s.commit()
        run_id, again_id = [r.id for r in runs]

    async def answers() -> dict[str, Any]:
        async with get_session_factory()() as s:
            run, again, board = [await s.get(ScheduleRun, i) for i in (run_id, again_id, board_id)]
            assert run is not None and again is not None and board is not None
            inp, members = await build_solver_input(s, run)
            resolve, _ = await build_solver_input(s, again)
            assert any(len(p.weeks) == 14 for p in resolve.previous)  # the board's class goes on in weeks 3-14
            stats = {k: v for k, v in run.stats.items() if k != "timing"}
            await store_check(s, board)
            scores = (board.hard_score, board.soft_score, board.stats["planner_check"])
            h = await heat(s, board)
            return {
                "input": (inp, members, stats),
                "resolve": resolve,
                "scores": scores,
                "csv": await export_crbs(s, board),
                "heat": [c for c in h.cells if c.week in (1, 2)],
            }

    after = await answers()
    async with get_session_factory()() as s:
        await _as_before(s, await _term(s))
    before = await answers()
    assert after["input"][0].events and after["csv"].count("\n") > 100
    assert before == after

    async with get_session_factory()() as s:  # a server that imported the board earlier: at its start
        assert await complete_terms(s) == 12
        assert await complete_terms(s) == 0
        assert [w.index for w in await _weeks(s, await s.get(Term, tid))] == list(range(1, 15))
    assert await answers() == before


async def test_the_timetable_index_lists_every_week(session) -> None:  # type: ignore[no-untyped-def]
    await import_weekly_grid(session, GUZ_GRID, "2026-GUZ", year=2026)
    board = (await session.execute(select(ScheduleRun).where(ScheduleRun.kind == "COURSE"))).scalar_one()
    idx = await calendar_index(session, board)
    assert [w.index for w in idx.weeks] == list(range(1, 15))
    assert [w.index for w in idx.weeks if w.no_sheet] == ADDED


async def test_a_holiday_in_a_week_without_a_sheet_is_seen(session) -> None:  # type: ignore[no-untyped-def]
    """What does change: 29 October lies in week 6. Without a row for it the solver planned classes on the holiday."""
    await import_weekly_grid(session, GUZ_GRID, "2026-GUZ", year=2026)
    term = await _term(session)
    day = date(2026, 10, 29)
    session.add(Holiday(term_id=term.id, name="Cumhuriyet Bayramı", date_start=day, date_end=day))
    run = ScheduleRun(term_id=term.id, kind="COURSE", horizon="TERM", params={})
    session.add(run)
    await session.commit()
    await build_solver_input(session, run)
    assert run.stats["holiday_dates"] == [[6, 4, "2026-10-29", "Cumhuriyet Bayramı"]]
    assert [(p.kind, p.week_from, p.week_to) for p in await load_periods(session, term)] == [
        ("LECTURE", 1, 14),
        ("HOLIDAY", 6, 6),
    ]


async def test_exam_and_summer_terms_keep_their_own_length(session) -> None:  # type: ignore[no-untyped-def]
    await import_weekly_grid(session, FINAL_GRID, "2026-FINAL", year=2026)
    final = await _term(session, "2026-FINAL")
    final.week_count = 5
    assert await add_missing_weeks(session, final) == [] and len(await _weeks(session, final)) == 3
    for code, kind, count, want in (
        ("2026-BUT", "BUT", 14, []),
        ("2026-YAZ", "SUMMER", 14, []),  # 14 is the column's default: nobody gave the summer term a length
        ("2027-YAZ", "SUMMER", 7, [3, 4, 5, 6, 7]),
    ):
        term = Term(code=code, name=code, kind=kind, week_count=count, start_date=date(2026, 7, 6))
        session.add(term)
        await session.flush()
        for i in (1, 2):
            session.add(Week(term_id=term.id, index=i, kind="LECTURE", label=f"Sayfa {i}"))
        await session.flush()
        assert await add_missing_weeks(session, term) == want, code
    empty = Term(code="2028-GUZ", name="Güz", week_count=14)
    session.add(empty)
    await session.flush()
    assert await add_missing_weeks(session, empty) == []  # no week row at all: every reader takes 1..week_count


async def test_the_weeks_api_marks_them_and_follows_the_length(client) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    admin_headers = await login(client)
    async with get_session_factory()() as s:
        await import_weekly_grid(s, GUZ_GRID, "2026-GUZ", year=2026)
        tid = (await _term(s)).id
    url = f"/api/v1/terms/{tid}/weeks"
    rows = (await client.get(url, headers=admin_headers)).json()
    assert [w["index"] for w in rows if w["no_sheet"]] == ADDED
    r = await client.patch(f"{url}/9", json={"kind": "HOLIDAY"}, headers=admin_headers)
    assert r.status_code == 200 and r.json()["edited"] and r.json()["no_sheet"]
    assert (await client.put(f"/api/v1/terms/{tid}", json={"week_count": 12}, headers=admin_headers)).status_code == 200
    assert [w["index"] for w in (await client.get(url, headers=admin_headers)).json()] == list(range(1, 13))
    assert (await client.put(f"/api/v1/terms/{tid}", json={"week_count": 16}, headers=admin_headers)).status_code == 200
    assert [w["index"] for w in (await client.get(url, headers=admin_headers)).json()] == list(range(1, 17))
    async with get_session_factory()() as s:
        assert (await s.execute(select(func.count()).select_from(Week))).scalar_one() == 16
