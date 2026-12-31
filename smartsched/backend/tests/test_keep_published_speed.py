"""``keep_published`` took about 35 s on a full term: every candidate move rebuilt the week segments and evaluated the
whole timetable, soft rules included.  It now counts the hard violations of the changed classes and the classes that can
clash with them, before and after.  That difference has to be the full count, for every kind of change it tries."""

from __future__ import annotations

import importlib
import random
from dataclasses import replace

import pytest
from app.solver.model import Assignment, Block, Constraint, Event, SolverInput, SolverResult

from tests.solver.conftest import event, make_input, room

rp = importlib.import_module("app.solver.repair")  # the package re-exports the function under this name

W = tuple(range(1, 7))
Rows = dict[int, list[Assignment]]


def _term(rng: random.Random, n: int = 90, *, hard: tuple[Constraint, ...] = ()) -> tuple[SolverInput, Rows]:
    """A crowded little term: planner locks (some on a room that is blocked in one week), fixed times, cohorts and
    instructors shared by several classes, rooms used twice at once, and classes whose room changes between weeks."""
    rooms = tuple(room(i, f"R{i}", 30 + 10 * (i % 5), tags=("PC",) if i % 4 == 0 else ()) for i in range(1, 11))
    events: list[Event] = []
    rows: Rows = {}
    for i in range(1, n + 1):
        day, start, rid = rng.randint(1, 3), rng.randint(1, 10), rng.randint(1, 10)
        weeks = frozenset(rng.sample(W, rng.choice((1, 3, 6, 6))))
        lock = Assignment(i, day, start, start + 1, (rid,), weeks) if rng.random() < 0.3 else None
        e = event(
            i,
            size=rng.randint(20, 80),
            weeks=tuple(sorted(weeks)),
            day=day,
            start=start,
            label=f"K {i}",
            locked=lock,
            cohort_keys=(f"PROG:{rng.randint(1, 8)}",),
            instructor_keys=(f"INS:{rng.randint(1, 12)}",),
        )
        events.append(replace(e, lock_trusted=rng.random() < 0.7, share_room=rng.random() < 0.1))
        rows[i] = _rows(rng, i, day, start, rid, weeks)
    blocks = []
    for _ in range(12):
        s = rng.randint(1, 9)
        blocks.append(Block(room_id=rng.randint(1, 10), week=rng.choice(W), day=rng.randint(1, 3), start=s, end=s + 2))
    rules = (
        Constraint("room_closed", {"room_ids": [3], "days": [2], "periods": [1, 2, 3]}, True, id=1),
        Constraint("room_forbid", {"event_ids": [2, 4, 6, 8], "room_ids": [1, 2, 3], "weeks": [1, 2]}, True, id=2),
        Constraint("day_window", {"cohort": "PROG:3", "latest": 6}, True, id=3),
        *hard,
    )
    return make_input(
        rooms,
        tuple(events),
        rules,
        weeks=W,
        blocks=tuple(blocks),
        workers=1,
        best_effort=True,
        trust_locked_rooms=True,
        fixed_conflicts_as_warnings=rng.random() < 0.5,
    ), rows


def _rows(rng: random.Random, i: int, day: int, start: int, rid: int, weeks: frozenset[int]) -> list[Assignment]:
    if len(weeks) < 2 or rng.random() < 0.7:
        return [Assignment(i, day, start, start + 1, (rid,), weeks)]
    cut = sorted(weeks)
    at = rng.randint(1, len(cut) - 1)
    return [
        Assignment(i, day, start, start + 1, (rid,), frozenset(cut[:at])),
        Assignment(i, day, start, start + 1, (rid % 10 + 1,), frozenset(cut[at:])),
    ]


def _full(inp: SolverInput, rows: Rows) -> int:
    """The count as it was made for every candidate: new week segments, every rule, every class."""
    view = rp.segment_view(inp, [a for k in sorted(rows) for a in rows[k]])
    return rp._hard_count(view.inp, view.current)


def _change(rng: random.Random, inp: SolverInput, rows: Rows) -> Rows:
    """What ``keep_published`` tries: a few classes put back, dropped or placed again in one step."""
    out = dict(rows)
    for e in rng.sample(list(inp.events), rng.randint(1, 4)):
        if e.id in out and rng.random() < 0.3:
            del out[e.id]
        else:
            out[e.id] = _rows(rng, e.id, rng.randint(1, 3), rng.randint(1, 10), rng.randint(1, 10), e.weeks)
    return out


GROUP_RULE = Constraint("same_room_group", {"event_ids": [1, 2, 3, 4, 5]}, True, id=9)


@pytest.mark.parametrize("hard", [(), (GROUP_RULE,)], ids=["pair rules", "a hard rule over a group"])
def test_the_difference_of_the_changed_classes_is_the_full_count(hard: tuple[Constraint, ...]) -> None:
    seen: set[int] = set()
    for seed in range(12):
        rng = random.Random(seed)
        inp, rows = _term(rng, hard=hard)
        check = rp._RowsCheck(inp, None)
        assert check.local is not bool(hard)
        v = check.count(rows)
        assert v == _full(inp, rows)
        for _ in range(15):
            trial = _change(rng, inp, rows)
            after = check.count_after(rows, v, trial)
            assert after == _full(inp, trial), seed
            seen.add(after - v)
            rows, v = trial, after
    assert len(seen) > 5 and min(seen) < 0 < max(seen)  # the changes did add and remove violations


def test_the_whole_timetable_is_counted_once_not_once_per_candidate(monkeypatch: pytest.MonkeyPatch) -> None:
    """Ten published classes the solve moved although their cells are free: all go back, one full count."""
    rooms = tuple(room(i, f"R{i}", 60) for i in range(1, 4))
    events = tuple(event(i, size=30, weeks=W, day=i % 5 + 1, start=(i // 5) * 2 + 1, label=f"K {i}") for i in range(30))
    published = [Assignment(e.id, e.fixed_day, e.fixed_start, e.fixed_start + 1, (1,), e.weeks) for e in events]
    moved = [replace(a, room_ids=(2,)) if a.event_id < 10 else a for a in published]
    inp = make_input(rooms, events, weeks=W, workers=1, best_effort=True)
    sizes: list[int] = []
    splits: list[int] = []
    real_count, real_split = rp._hard_count, rp.split_blocked_weeks
    monkeypatch.setattr(rp, "_hard_count", lambda i, a: (sizes.append(len(a)), real_count(i, a))[1])
    monkeypatch.setattr(rp, "split_blocked_weeks", lambda *a, **k: (splits.append(1), real_split(*a, **k))[1])
    res = SolverResult("FEASIBLE", list(moved), 100, 90, {}, [], {})
    out = rp.keep_published(inp, published, res, scope=set())
    assert out["reverted"] == list(range(10)) and res.assignments == published
    assert len(splits) == 1
    assert sorted(sizes)[-1] == 30 and sum(1 for n in sizes if n > 5) == 1
