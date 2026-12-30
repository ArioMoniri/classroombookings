"""Where a suggestion was read in a table: its header, its row and one row on each side.

The answer of an upload carries these beside the proposals (``source_rows``), never inside ``source_ref``: a stored
rule keeps the file, the row number and the excerpt, not its neighbours' data. Nothing here reaches the model.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from typing import Any

from app.ai.sanitize import strip_controls
from app.schemas.ai import SourceRow, SourceRows

MAX_COLS = 12
MAX_CELL = 80
#: rows in one answer; a longer list keeps the first ones and the rest shows its excerpt only
MAX_ROWS = 600


@dataclass
class SourceTable:
    sheet: str | None
    header: list[str]
    #: (1-based row number, cells) below the header, empty rows included
    rows: list[tuple[int, list[str]]]


def source_rows(tables: Iterable[SourceTable], refs: Iterable[Mapping[str, Any] | None]) -> list[SourceRows]:
    """The rows named by ``refs`` (``source_ref`` with ``row`` and maybe ``sheet``) with their neighbours."""
    wanted: dict[str | None, set[int]] = {}
    for ref in refs:
        if ref and isinstance(ref.get("row"), int):
            wanted.setdefault(ref.get("sheet"), set()).add(ref["row"])
    out: list[SourceRows] = []
    left = MAX_ROWS
    for t in tables:
        hits = wanted.get(t.sheet)
        filled = [(n, cells) for n, cells in t.rows if any(cells)]
        if not hits or not filled:
            continue
        keep = {j for i, (n, _) in enumerate(filled) if n in hits for j in (i - 1, i, i + 1)}
        rows = [r for i, r in enumerate(filled) if i in keep][:left]
        left -= len(rows)
        width = max((len(c) for _, c in rows), default=0)
        cols = [i for i in range(width) if any(i < len(c) and c[i] for _, c in rows)][:MAX_COLS]

        def pick(cells: list[str], cols: list[int] = cols) -> list[str]:
            return [strip_controls(cells[i])[:MAX_CELL] if i < len(cells) else "" for i in cols]

        if rows:
            out.append(
                SourceRows(
                    sheet=t.sheet,
                    header=pick(t.header) if t.header else [],
                    rows=[SourceRow(row=n, cells=pick(c)) for n, c in rows],
                )
            )
    return out
