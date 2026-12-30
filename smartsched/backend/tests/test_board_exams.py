"""#329: the cells of an imported exam board are matched to the exam list, every exam without a cell is named with its
reason, and the readers of the linked rows count an exam once. Real masked Final 2026 workbooks and small hand-made
boards for the single rules."""

from __future__ import annotations

from collections import defaultdict
from datetime import date
from typing import Any

from app.importers.exam_list import import_exam_list
from app.importers.normalize import course_key
from app.importers.weekly_grid import import_weekly_grid
from app.models import Assignment, ExamRequest, Room, ScheduleRun, Term, Week
from app.services import board_exams, board_requests, planner_check
from app.services.assignment_links import merge_board_cells
from app.services.grid import enrich_assignments
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from tests.conftest import EXAM_LIST, FINAL_GRID

FINAL = "2026-FINAL"
DAY = date(2026, 6, 1)  # a Monday


async def _run(s: AsyncSession) -> ScheduleRun:
    q = select(ScheduleRun).where(ScheduleRun.kind == "EXAM", ScheduleRun.parent_run_id.is_(None))
    return (await s.execute(q)).scalars().one()


async def _rows(s: AsyncSession, run: ScheduleRun) -> list[Assignment]:
    q = select(Assignment).where(Assignment.run_id == run.id, Assignment.archived.is_(False))
    return list((await s.execute(q.order_by(Assignment.id))).scalars())


async def _exams(s: AsyncSession) -> dict[int, ExamRequest]:
    q = select(ExamRequest).where(ExamRequest.archived.is_(False))
    return {e.id: e for e in (await s.execute(q)).scalars()}


def _by_exam(rows: list[Assignment]) -> dict[int, list[Assignment]]:
    out: dict[int, list[Assignment]] = defaultdict(list)
    for a in rows:
        if a.exam_request_id is not None:
            out[a.exam_request_id].append(a)
    return out


def _named(run: ScheduleRun) -> dict[int, str]:
    return {i: d["code"] for d in run.diagnosis if d["code"] in board_exams.REASONS for i in d["event_ids"]}


# ------------------------------------------------------------------------------------- the real Final workbooks


async def _import(s: AsyncSession, *, list_first: bool) -> tuple[Any, Any]:
    if list_first:
        rep_l = await import_exam_list(s, EXAM_LIST, FINAL)
        return rep_l, await import_weekly_grid(s, FINAL_GRID, FINAL, year=2026)
    rep_g = await import_weekly_grid(s, FINAL_GRID, FINAL, year=2026)
    return await import_exam_list(s, EXAM_LIST, FINAL), rep_g


async def test_every_exam_of_the_real_final_has_a_place_or_a_reason(session: AsyncSession) -> None:
    result = {}
    for order in ("list", "board"):
        for t in reversed(Assignment.metadata.sorted_tables):
            await session.execute(t.delete())
        await session.commit()
        session.expunge_all()
        await _import(session, list_first=order == "list")
        run, exams = await _run(session), await _exams(session)
        rows = _by_exam(await _rows(session, run))
        named = _named(run)
        need = {i for i, e in exams.items() if e.needs_room and not e.no_exam}
        assert need == {i for i in rows if exams[i].needs_room} | set(named)
        assert not set(rows) & set(named)
        for i, cells in rows.items():
            e = exams[i]
            for a in cells:  # course, date and period
                assert a.date == e.date and a.start_period <= e.end_period and e.start_period <= a.end_period
                assert course_key(e.course_code) in {course_key(c) for c in a.course_codes}
        check = await planner_check.check_run(session, run)
        assert not [f.request_ids for f in check.findings if f.rule == "unplaced" and not f.reported]
        reasons = defaultdict(int)
        for c in named.values():
            reasons[c] += 1
        result[order] = (len([i for i in rows if exams[i].needs_room]), dict(reasons), check.summary())
    assert result["list"] == result["board"]
    placed, reasons, check = result["list"]
    assert (placed, sum(reasons.values())) == (608, 108)  # 716 exams need a room
    assert (check["requests_placed"], check["requests_total"]) == (608, 711)  # five have no date or time in the list
    assert reasons["board_exam_no_time"] == 5


async def test_the_real_board_is_read_once_per_exam(session: AsyncSession) -> None:
    """The readers of the linked rows: seats, sessions to staff, events and lines count an exam once."""
    from app.services import calendar_views, exports, invigilation
    from app.services.utilisation import sized_rows

    await _import(session, list_first=False)
    run, exams = await _run(session), await _exams(session)
    rows = await _rows(session, run)
    cells = [a for a in rows if board_requests.is_cell(a)]
    assert len(rows) > len(cells)  # programmes of joint exams
    by_exam = _by_exam(rows)

    # statistics: one placement per exam, date and time with all of its rooms
    sized = [(a.exam_request_id, n) for _r, a, n in await sized_rows(session, [run])]
    assert len(sized) == len({e for e, _n in sized}) == len([i for i in by_exam if (exams[i].enrolment or 0) > 0])

    # invigilation: one session per exam, no seat twice
    built = await invigilation.build_input(session, run, {})
    in_post = [(e, p.room_id) for p in built.inp.posts for e in p.exam_ids]
    assert {e for e, _r in in_post} == set(by_exam) and len(in_post) == len(set(in_post))
    slots, _undated = invigilation._slots(rows, exams, {}, {})
    assert len(slots) == len(by_exam)

    # exports: a line per cell of the workbook, whoever sits in it
    assert len(await exports._rows(session, run)) == len(board_requests.unique_cells(cells))

    # the class list: every linked exam placed in all of its rooms, a finding of it once
    term = await session.get(Term, run.term_id)
    listed = await calendar_views.classes(session, term, kind="exams", run=run)
    placed = {r.id: r for r in listed.items if r.placement}
    assert set(placed) == set(by_exam)
    for i, r in placed.items():
        assert set(r.placement.room_ids) == {x for a in by_exam[i] for x in a.room_ids}
        texts = [x.text.tr for x in r.issues]
        assert len(texts) == len(set(texts))


async def test_a_new_list_moves_the_links_and_archives_what_left(session: AsyncSession) -> None:
    await _import(session, list_first=False)
    run = await _run(session)
    before = [(a.id, a.exam_request_id) for a in await _rows(session, run)]
    r = await board_exams.relink_exams(session, run.term_id)
    assert r.partners == 0 and [(a.id, a.exam_request_id) for a in await _rows(session, run)] == before
    rep = await import_exam_list(session, EXAM_LIST, FINAL)
    assert rep.extra["relinked_exams"]["partners"] == 0
    assert [(a.id, a.exam_request_id) for a in await _rows(session, run)] == before


# ------------------------------------------------------------------------------------------- one rule at a time


async def _board(
    s: AsyncSession, exams: list[dict[str, Any]], cells: list[tuple[str, str, int, int]], *, link: bool = True
) -> dict[str, Any]:
    """``cells``: (codes separated by "/", room, first period, last period) on :data:`DAY`."""
    term = Term(code="T-EXAM", name="Final", kind="FINAL", week_count=1, start_date=DAY)
    rooms = {
        c: Room(code=c, display_name=c, capacity=2 * n, exam_capacity=n, is_bookable=True)
        for c, n in (("A101", 40), ("A102", 60), ("B201", 100))
    }
    s.add_all([term, *rooms.values()])
    await s.flush()
    s.add(Week(term_id=term.id, index=1, kind="EXAM", label="1", start_date=DAY))
    reqs = []
    for i, e in enumerate(exams):
        e = dict(e)
        own = [rooms[c].id for c in e.pop("rooms", [])]
        base = {"date": DAY, "start_period": 2, "end_period": 3, "enrolment": 30, "needs_room": True}
        reqs.append(
            ExamRequest(
                term_id=term.id, source_key=f"T:{i}", source_row_index=i, definitive_room_ids=own,
                **{**base, **e},
            )
        )  # fmt: skip
    s.add_all(reqs)
    run = ScheduleRun(
        term_id=term.id, kind="EXAM", horizon="TERM", status="FEASIBLE", params={"source": "GRID_IMPORT"},
        label="Grid import: final.xlsx",
    )  # fmt: skip
    s.add(run)
    await s.flush()
    out = []
    for i, (codes, room, start, end) in enumerate(cells):
        out.append(
            Assignment(
                run_id=run.id, week=1, weeks=[1], day=1, date=DAY, start_period=start, end_period=end, origin="IMPORT",
                room_ids=[rooms[room].id], label=codes, course_codes=codes.split("/"), source_key=f"GRID:T:b:1:C{i}:1",
            )
        )  # fmt: skip
    s.add_all(out)
    await s.flush()
    if link:
        await board_exams.relink_exams(s, term.id)
    return {"term": term, "run": run, "reqs": reqs, "cells": out, "rooms": rooms}


async def test_a_joint_exam_has_a_row_per_programme_and_its_seats_add_up(session: AsyncSession) -> None:
    joint = {"course_code": "BME 102", "merge_key": "T:BME102:1:0900"}
    b = await _board(
        session,
        [{**joint, "enrolment": 30, "rooms": ["A101"]}, {**joint, "enrolment": 25}],
        [("BME 102", "A101", 2, 2), ("BME 102", "A101", 3, 3)],
    )
    rows = await _rows(session, b["run"])
    ids = [e.id for e in b["reqs"]]
    assert {i: [a.start_period for a in v] for i, v in _by_exam(rows).items()} == {ids[0]: [2, 3], ids[1]: [2, 3]}
    assert b["run"].stats["event_members"] == {str(ids[0]): ids}
    enrich = await enrich_assignments(session, b["run"], rows, all_rows=rows)
    assert {r for e in enrich.values() for r in e.conflict_reasons} == {"capacity: 55 > 40"}
    check = await planner_check.check_run(session, b["run"])
    found = [f for f in check.findings if f.rule == "capacity"]
    assert len(found) == 1 and found[0].cause == "imported" and found[0].request_ids == ids
    assert check.requests_placed == check.requests_total == 2


async def test_an_exam_in_several_rooms_is_one_exam(session: AsyncSession) -> None:
    b = await _board(
        session,
        [{"course_code": "ING 101", "enrolment": 95, "rooms": ["A101", "A102"]}],
        [("ING 101", "A101", 2, 2), ("ING 101", "A102", 2, 2), ("ING 101", "A101", 3, 3), ("ING 101", "A102", 3, 3)],
    )
    rows = await _rows(session, b["run"])
    assert {a.exam_request_id for a in rows} == {b["reqs"][0].id} and len(rows) == 4
    one = merge_board_cells(rows)
    assert len(one) == 1 and (one[0].start_period, one[0].end_period) == (2, 3) and len(one[0].room_ids) == 2
    enrich = await enrich_assignments(session, b["run"], rows, all_rows=rows)
    assert not any(e.conflict_reasons for e in enrich.values()) and {e.capacity for e in enrich.values()} == {100}
    check = await planner_check.check_run(session, b["run"])
    assert check.findings == [] and check.requests_placed == 1

    from app.services import calendar_views as cv

    index = await cv.calendar_index(session, b["run"])
    assert {(a.size, a.cap) for a in index.assignments} == {(95, 100)}
    d = await cv.class_detail(session, b["term"], b["reqs"][0].id, kind="exams", run=b["run"])
    assert {c["key"]: c["state"] for c in d.checks if c["key"] in ("capacity", "room_free")} == {
        "capacity": "ok",
        "room_free": "ok",
    }
    assert [h.room_codes for h in d.history] == [["A101", "A102"]]


async def test_the_planners_rooms_are_read_over_all_cells(session: AsyncSession) -> None:
    """An exam too large for the two rooms its LOCKED list row names: one finding, and it says who chose the rooms."""
    from app.services import calendar_views as cv

    b = await _board(
        session,
        [{"course_code": "ING 101", "enrolment": 130, "rooms": ["A101", "A102"], "status": "LOCKED"}],
        [("ING 101", "A101", 2, 2), ("ING 101", "A102", 2, 2)],
    )
    rows = await _rows(session, b["run"])
    enrich = await enrich_assignments(session, b["run"], rows, all_rows=rows)
    assert [e.planner_lock for e in enrich.values()] == [True, True]
    listed = await cv.classes(session, b["term"], kind="exams", run=b["run"])
    said = "Sınav kapasitesi aşılıyor: 100 yer, 130 öğrenci; dersliği planlayıcı seçti"
    assert [x.text.tr for r in listed.items for x in r.issues] == [said]
    d = await cv.class_detail(session, b["term"], b["reqs"][0].id, kind="exams", run=b["run"])
    assert [c["text"]["tr"] for c in d.checks if c["key"] == "capacity"] == [said]


async def test_each_reason_is_named(session: AsyncSession) -> None:
    b = await _board(
        session,
        [
            {"course_code": "AAA 101"},  # nowhere
            {"course_code": "BBB 101", "date": date(2026, 6, 2)},  # the board has it a day earlier
            {"course_code": "CCC 101", "start_period": 8, "end_period": 9},  # the board has it in the morning
            {"course_code": "DDD 101", "rooms": ["A101"]},
            {"course_code": "DDD 101", "rooms": ["B201"]},
            {"course_code": "DDD 101", "rooms": ["A102"]},  # the two cells belong to the others
            {"course_code": "EEE 101", "start_period": None, "end_period": None},
            {"course_code": "FFF 101", "needs_room": False},  # online: nothing to place
        ],
        [("BBB 101", "A102", 2, 3), ("CCC 101", "A102", 2, 3), ("DDD 101", "A101", 2, 3), ("DDD 101", "B201", 2, 3)],
    )
    ids = [e.id for e in b["reqs"]]
    assert _named(b["run"]) == {
        ids[0]: "board_exam_no_cell",
        ids[1]: "board_exam_other_date",
        ids[2]: "board_exam_other_time",
        ids[5]: "board_exam_group_unclear",
        ids[6]: "board_exam_no_time",
    }
    d = next(d for d in b["run"].diagnosis if d["code"] == "board_exam_other_date")
    assert d["event_labels"] == ["BBB 101"] and "tarih" in d["text"]["tr"] and "date" in d["text"]["en"]


async def test_other_rooms_and_cells_of_several_courses(session: AsyncSession) -> None:
    b = await _board(
        session,
        [
            {"course_code": "MOV 101", "rooms": ["A101"]},  # the board gives it another room
            {"course_code": "ONE 101", "rooms": ["A101"]},  # and this one a room more than the list
            {"course_code": "TWO 101", "rooms": ["B201"]},  # has its own cell: the shared one is not its
        ],
        [
            ("MOV 101", "B201", 2, 3), ("ONE 101", "A101", 2, 3), ("ONE 101", "A102", 2, 3),
            ("TWO 101", "B201", 2, 3), ("TWO 101/XYZ 900", "A102", 2, 3),
        ],
    )  # fmt: skip
    ids = [e.id for e in b["reqs"]]
    assert [a.exam_request_id for a in b["cells"]] == [ids[0], ids[1], ids[1], ids[2], None]


async def test_a_changed_list_is_matched_anew_and_a_moved_cell_stays(session: AsyncSession) -> None:
    joint = {"course_code": "BME 102", "merge_key": "T:BME102:1:0900"}
    b = await _board(
        session, [{**joint, "rooms": ["A101"]}, joint], [("BME 102", "A101", 2, 2), ("BME 102", "A101", 3, 3)]
    )
    first, second = b["reqs"]
    partner = next(a for a in await _rows(session, b["run"]) if board_requests.is_partner(a))
    partner.origin, partner.room_ids = "MANUAL", [b["rooms"]["B201"].id]
    first.archived = True  # the next list has the second programme only
    await session.flush()
    await board_exams.relink_exams(session, b["term"].id)
    rows = await _rows(session, b["run"])
    assert {a.exam_request_id for a in rows} == {second.id}
    assert partner in rows and partner.room_ids == [b["rooms"]["B201"].id]
    second.date = date(2026, 6, 2)
    await session.flush()
    await board_exams.relink_exams(session, b["term"].id)
    assert [a for a in b["cells"] if a.exam_request_id is not None] == []


async def test_only_the_uploaded_board_is_linked_and_start_up_does_it_once(session: AsyncSession) -> None:
    b = await _board(session, [{"course_code": "ING 101"}], [("ING 101", "A101", 2, 3)], link=False)
    child = ScheduleRun(
        term_id=b["term"].id, kind="EXAM", horizon="TERM", status="FEASIBLE", params={"source": "GRID_IMPORT"},
        parent_run_id=b["run"].id,
    )  # fmt: skip
    session.add(child)
    await session.flush()
    copy = Assignment(run_id=child.id, week=1, weeks=[1], day=1, date=DAY, start_period=2, end_period=3,
                      room_ids=[b["rooms"]["A101"].id], course_codes=["ING 101"], origin="IMPORT")  # fmt: skip
    session.add(copy)
    await session.commit()
    await board_requests.complete_boards(session)
    assert b["cells"][0].exam_request_id == b["reqs"][0].id and copy.exam_request_id is None
    assert b["run"].stats[board_exams.STATS_KEY] == board_exams.VERSION
    b["cells"][0].exam_request_id = None  # the next start does nothing
    await session.commit()
    assert await board_requests.complete_boards(session) == 0
    await session.refresh(b["cells"][0])
    assert b["cells"][0].exam_request_id is None


async def test_seats_of_two_exams_in_one_room(session: AsyncSession) -> None:
    """30 of 60 students sit in A 102 (an exam over two rooms fills them by their seats): no clash with 20 others;
    with 40 others the room is over."""
    for others, clash in ((20, set()), (40, {"seats: A102 76 > 60"})):
        b = await _board(
            session,
            [
                {"course_code": "ING 101", "enrolment": 60, "rooms": ["A101", "A102"]},
                {"course_code": "FIZ 101", "enrolment": others, "rooms": ["A102"]},
            ],
            [
                ("ING 101", "A101", 2, 3),
                ("ING 101", "A102", 2, 2),
                ("ING 101", "A102", 3, 3),
                ("FIZ 101", "A102", 2, 3),
            ],
        )
        rows = await _rows(session, b["run"])
        enrich = await enrich_assignments(session, b["run"], rows, all_rows=rows)
        assert {r for e in enrich.values() for r in e.conflict_reasons} == clash
        await session.rollback()


async def test_the_owners_calendar_has_one_event_for_an_exam_in_two_rooms(session: AsyncSession) -> None:
    from app.importers.normalize import canon_person_name
    from app.models import Instructor
    from app.services import invigilation
    from app.services.calendar_duties import _clock, term_occurrences

    b = await _board(
        session,
        [{"course_code": "ING 101", "enrolment": 95, "rooms": ["A101", "A102"], "instructor_text": "Deneme Hoca"}],
        [("ING 101", "A101", 2, 2), ("ING 101", "A102", 2, 2)],  # the board shows the first hour only
    )
    who = canon_person_name("Deneme Hoca")
    assert who is not None
    session.add(Instructor(full_name=who.full_name, canonical_name=who.canonical))
    await session.flush()
    out = await term_occurrences(session, b["term"].id, b["run"], None)
    assert [(o.label.split(" ")[0], o.rooms) for o in out] == [("Sınav", ("A101", "A102"))]
    assert [(o.start.time(), o.end.time()) for o in out] == [_clock(2, 3)]  # as long as the list says
    slots, _undated = invigilation._slots(await _rows(session, b["run"]), {b["reqs"][0].id: b["reqs"][0]}, {}, {})
    assert [(x.start, x.end, x.size, len(x.room_ids)) for x in slots] == [(2, 3, 95, 2)]


async def test_a_programme_the_board_does_not_show_takes_no_seat(session: AsyncSession) -> None:
    joint = {"course_code": "EHM 212", "merge_key": "T:EHM212:1:1100", "enrolment": 30}
    b = await _board(session, [{**joint, "rooms": ["A101"]}, {**joint, "rooms": ["A102"]}], [("EHM 212", "A101", 2, 3)])
    rows = await _rows(session, b["run"])
    enrich = await enrich_assignments(session, b["run"], rows, all_rows=rows)
    assert [(e.size, e.capacity, e.conflict_reasons) for e in enrich.values()] == [(30, 40, [])]
    assert _named(b["run"]) == {b["reqs"][1].id: "board_exam_group_unclear"}
