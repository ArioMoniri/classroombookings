"""Shortcuts of the slow reads: each has to give what the long way gives."""

from __future__ import annotations

import random
from dataclasses import replace

from app.services.exports import _Merges
from app.solver import domains
from app.solver.model import Block, SolverInput
from openpyxl import Workbook

from tests.solver.conftest import event, make_input, room


def _crowded(rng: random.Random) -> SolverInput:
    rooms = tuple(room(i, f"R{i}", 30 + 10 * (i % 4)) for i in range(1, 8))
    events = []
    for i in range(1, 40):
        day, start = rng.randint(1, 5), rng.randint(1, 12)
        weeks = tuple(sorted(rng.sample(range(1, 7), rng.choice((2, 6)))))
        e = event(i, size=rng.randint(20, 60), weeks=weeks, day=day, start=start, label=f"K {i}")
        if rng.random() < 0.3:  # a flexible one: several days
            e = replace(e, fixed_day=None, fixed_start=None, allowed_days=frozenset({1, 3, 5}))
        events.append(e)
    blocks = []
    for week in (None, 1, 2, None, 3, 4) * 8:
        start = rng.randint(1, 10)
        end = start + rng.randint(1, 8)
        blocks.append(Block(room_id=rng.randint(1, 9), week=week, day=rng.randint(1, 5), start=start, end=end))
    return make_input(rooms, tuple(events), (), weeks=tuple(range(1, 7)), blocks=tuple(blocks))


def test_blocks_prune_the_same_options_as_a_pass_over_every_event() -> None:
    pruned = 0
    for seed in range(20):
        inp = _crowded(random.Random(seed))
        got = domains.build_domains(inp)
        want = domains.build_domains(replace(inp, blocks=()))
        for r in {b.room_id: None for b in inp.blocks}:
            for b in inp.blocks:
                if b.room_id == r and r in want.rooms_by_id:
                    for dom in want.by_event.values():
                        domains._prune_block(dom, b, inp)
        for i, dom in want.by_event.items():
            g = got.by_event[i]
            assert (g.times, g.rooms, g.room_reasons) == (dom.times, dom.rooms, dom.room_reasons)
            assert (g.excluded_pairs, g.pair_reasons) == (dom.excluded_pairs, dom.pair_reasons)
            pruned += len(dom.excluded_pairs)
    assert pruned > 50


def test_a_week_sheet_keeps_every_merged_range() -> None:
    wb = Workbook()
    quick, plain = wb.create_sheet("a"), wb.create_sheet("b")
    merges = _Merges(quick)
    for col in range(1, 9):
        for row in (1, 4, 9):
            for ws in (quick, plain):
                ws.cell(row, col, f"{row}.{col}")
            merges.add(row, col, row + 2, col)
            plain.merge_cells(start_row=row, start_column=col, end_row=row + 2, end_column=col)
    merges.close()
    assert len(quick.merged_cells.ranges) == 24
    assert quick.merged_cells == plain.merged_cells
    assert [[type(c) for c in r] for r in quick.iter_rows()] == [[type(c) for c in r] for r in plain.iter_rows()]
