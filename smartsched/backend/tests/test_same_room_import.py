"""L84: "SBES 508 ile aynı derslik" in the request column becomes a soft ``same_room_group`` rule. Real Bahar rows."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from app.importers.planning_list import import_planning_list
from app.models import ConstraintRow, MeetingRequest, ScheduleRun
from app.services.solver_bridge import build_solver_input
from sqlalchemy import select

from tests.conftest import BAHAR_LIST
from tests.test_importer_followups import subset

TERM = "2026-BAHAR"


async def _import(session: Any, tmp_path: Path, rows: list[int]) -> tuple[Any, dict[int, int], list[ConstraintRow]]:
    """The rows' file is short, so ``row`` counts from 2 in ``rows`` order; returns {Bahar row: request id}."""
    rows = sorted(rows)
    report = await import_planning_list(session, subset(BAHAR_LIST, rows, tmp_path / "l.xlsx"), TERM)
    ids = {
        rows[int(m.source_row_index or 0) - 2]: m.id for m in (await session.execute(select(MeetingRequest))).scalars()
    }
    q = select(ConstraintRow).where(ConstraintRow.kind == "same_room_group").order_by(ConstraintRow.id)
    return report, ids, list((await session.execute(q)).scalars())


async def test_two_rows_that_name_each_other_are_one_soft_rule(session: Any, tmp_path: Path) -> None:
    # 515 SBES 516 "Evet (SBES 508 ile aynı derslik)", 516 SBES 508 "Evet (SBES 516 ile aynı derslik)"
    _, ids, rules = await _import(session, tmp_path, [515, 516])
    assert len(rules) == 1
    rule = rules[0]
    assert set(rule.params["event_ids"]) == {ids[515], ids[516]} and rule.params["kinds"] == ["course"]
    assert (rule.hardness, rule.source, rule.enabled) == ("soft", "FILE", True)
    assert "SBES" in (rule.nl_text or "") and rule.source_ref["review"] == "auto"
    # the same file again: the same rule, a planner's switch-off stays
    rule.enabled = False
    await session.commit()
    _, _, again = await _import(session, tmp_path, [515, 516])
    assert [r.id for r in again] == [rule.id] and again[0].enabled is False


async def test_the_class_at_the_same_time_is_meant(session: Any, tmp_path: Path) -> None:
    """1169 MEG 312 (Tuesday P7-P9) names BME 312, which has P4-P5 (1165) and P7-P9 (1166) that day; 1131 ANS 252 names
    two courses; 201 BME 558 names EMED 213, which the list does not have."""
    report, ids, rules = await _import(session, tmp_path, [201, 1061, 1079, 1131, 1165, 1166, 1169])
    groups = {frozenset(r.params["event_ids"]) for r in rules}
    assert groups == {
        frozenset({ids[1169], ids[1166]}),
        frozenset({ids[1061], ids[1079]}),
        frozenset({ids[1131], ids[1061], ids[1079]}),
    }
    assert any("EMED213" in line for line in report.info)


async def test_the_solver_gets_the_rule_for_a_course_run_only(session: Any, tmp_path: Path) -> None:
    _, ids, rules = await _import(session, tmp_path, [515, 516])
    mr = await session.get(MeetingRequest, ids[515])
    run = ScheduleRun(term_id=rules[0].term_id, kind="COURSE", horizon="TERM", status="QUEUED", params={})
    exam = ScheduleRun(term_id=rules[0].term_id, kind="EXAM", horizon="TERM", status="QUEUED", params={})
    session.add_all([run, exam])
    await session.flush()
    assert mr is not None
    inp, _ = await build_solver_input(session, run)
    got = [c for c in inp.constraints if c.kind == "same_room_group"]
    assert [set(c.params["event_ids"]) for c in got] == [{ids[515], ids[516]}] and not got[0].hard
    inp, _ = await build_solver_input(session, exam)
    assert not [c for c in inp.constraints if c.kind == "same_room_group"]
