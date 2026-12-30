"""#190: two plans that differ in the weeks only say so; a board row carries no date, a solved one does."""

from __future__ import annotations

from datetime import date
from typing import Any

import pytest
from app.models import Assignment
from app.services.scenario_compare import _classify


def _row(rid: int, *, exam: bool = False, **kw: Any) -> Assignment:
    base: dict[str, Any] = {"id": rid, "day": 1, "start_period": 3, "end_period": 4, "room_ids": [7], "weeks": [1, 2]}
    ref = {"exam_request_id": 1} if exam else {"meeting_request_id": 1}
    return Assignment(**{**base, **ref, **kw})


def _change(a: Assignment, b: Assignment) -> dict[str, Any]:
    # another class held all term in both plans: both speak about every week (weeks only one plan has are not compared)
    term = _row(9, weeks=list(range(1, 15)), meeting_request_id=2)
    (moved,) = _classify([1, 2], {1: "X 101", 2: "X 102"}, {1: [a], 2: [term]}, {1: [b], 2: [term]}, {})["moved"]
    return moved


@pytest.mark.parametrize("date_b", [date(2026, 9, 21), None])
@pytest.mark.parametrize("date_a", [date(2026, 9, 28), None])
def test_other_weeks_are_not_another_time(date_a: date | None, date_b: date | None) -> None:
    row = _change(_row(1, date=date_a), _row(2, date=date_b, weeks=list(range(1, 15)), origin="SOLVER"))
    assert row["change"] == "weeks" and row["change_text"]["tr"] == "Haftalar değişti"
    assert row["a"]["weeks"] == [1, 2] and row["b"]["weeks"] == list(range(1, 15))


def test_another_time_or_room_stays_what_it_is() -> None:
    dated = date(2026, 9, 21)
    a = _row(1)
    assert _change(a, _row(2, start_period=5, end_period=6, date=dated, weeks=[1]))["change"] == "time"
    assert _change(a, _row(2, room_ids=[8], date=dated))["change"] == "room"
    assert _change(a, _row(2, day=2, room_ids=[8], date=dated))["change"] == "time_room"


def test_an_exam_on_another_date_has_another_time() -> None:
    a = _row(1, exam=True, date=date(2027, 1, 4), weeks=[1])
    assert _change(a, _row(2, exam=True, date=date(2027, 1, 11), weeks=[2]))["change"] == "time"
    assert _change(a, _row(2, exam=True, date=None, weeks=[2]))["change"] == "weeks"
