"""Several minimal conflict sets of an infeasible instance (roadmap line 74): up to three different sets, each
minimal, the events that alone resolve everything, the same answer on every solve, inside the diagnosis budget."""

from __future__ import annotations

from dataclasses import replace

from app.services.data_issues import TextContext, planner_text
from app.solver.build import Clock, prepare
from app.solver.cpsat import solve
from app.solver.diagnose import MAX_CONFLICT_SETS, core_diagnosis
from app.solver.model import SolverInput
from tests.solver.conftest import event, make_input, room

ROOMS = tuple(room(i, f"A10{i}", 58) for i in range(1, 7))


def _crammed(*groups: tuple[int, ...]) -> SolverInput:
    """Each group is one cohort whose two-period classes share the window P1-P4: two of them fit, three do not."""
    keys: dict[int, set[str]] = {}
    for g, ids in enumerate(groups):
        for i in ids:
            keys.setdefault(i, set()).add(f"PROG:G{g}:Y1")
    evs = tuple(event(i, duration=2, allowed_days=(1,), earliest=1, latest=4, cohort_keys=k) for i, k in keys.items())
    return make_input(ROOMS, (*evs, event(99, duration=2, day=2, start=1)), workers=1)


def _sets(inp: SolverInput) -> list[set[int]]:
    diags, _stats = core_diagnosis(prepare(inp), 20.0)
    return [set(d.event_ids) for d in diags]


def test_a_feasible_instance_has_no_conflict_set() -> None:
    assert core_diagnosis(prepare(_crammed((1, 2))), 10.0)[0] == []


def test_every_conflict_is_named_and_the_shared_class_is_enough() -> None:
    inp = _crammed((1, 2, 3), (3, 4, 5))
    diags, stats = core_diagnosis(prepare(inp), 20.0)
    assert {frozenset(d.event_ids) for d in diags} == {frozenset({1, 2, 3}), frozenset({3, 4, 5})}
    assert stats["core_sets"] == 2 and [d.params["set"] for d in diags] == [1, 2]
    assert all(d.params["minimal"] and "no_cohort_overlap" in d.constraint_kinds for d in diags)
    # class 3 sits in both: moving it out of the window is enough, no other single class is
    assert [d.params["enough_event_ids"] for d in diags] == [[3], [3]]
    assert diags[0].suggestions[0].startswith("changing one of these alone is enough: ")
    text = planner_text(
        {"code": "core", "event_ids": diags[0].event_ids, "params": diags[0].params},
        TextContext(labels={i: f"DERS {i}" for i in range(1, 6)}),
    )
    assert text["tr"].startswith("Çakışma grubu 1/2.") and text["tr"].endswith("yeter: DERS 3.")
    assert text["en"].startswith("Conflict group 1 of 2.") and text["en"].endswith("enough: DERS 3.")
    # each set is minimal and really a conflict: without any one of its classes the rest of the set fits
    for d in diags:
        ids = set(d.event_ids)
        assert _sets(replace(inp, events=tuple(e for e in inp.events if e.id in ids))) == [ids]
        for i in ids:
            assert _sets(replace(inp, events=tuple(e for e in inp.events if e.id in ids - {i}))) == []


def test_at_most_three_sets_the_same_on_every_solve() -> None:
    inp = _crammed((1, 2, 3), (4, 5, 6), (7, 8, 9), (10, 11, 12))
    first = _sets(inp)
    assert len(first) == MAX_CONFLICT_SETS == len({frozenset(s) for s in first})
    assert first == _sets(inp)
    res = solve(replace(inp, best_effort=True))
    cores = [d for d in res.diagnoses if d.code == "core"]
    assert len(cores) == 3 and all(d.params["enough_event_ids"] == [] for d in cores)  # independent conflicts
    assert res.stats["placed"] == 9 and res.stats["unplaced"] == 4  # the relaxation still has its time


def test_the_search_stays_inside_the_budget() -> None:
    inp = _crammed(*[(i, i + 1, i + 2) for i in range(1, 40, 3)])
    prep = prepare(inp)
    clock = Clock(prep.inp)
    core_diagnosis(prep, 1.0, clock)
    assert clock.elapsed() <= 1.5  # deterministic seconds (workers=1): the budget plus at most one probe
