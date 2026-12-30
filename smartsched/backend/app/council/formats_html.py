"""Tables of a page saved from the browser (``.html`` / ``.htm``), and the ``.xls`` files of student information
systems that are really such a page.

Read with :mod:`html.parser` only: nothing is run and nothing is loaded (scripts, styles and form lists are skipped,
links and pictures are never followed), and there are no custom entities to expand (a ``<!ENTITY>`` of the document
type is not looked at). Every table with at least two rows and two columns becomes one grid like the other sheet
formats: ``rowspan`` / ``colspan`` are filled like merged cells, a small table used only to lay out one cell stays text
of that cell, a table around other tables is dropped, and the caption, the heading above the table or the sheet name
Excel wrote names the grid. The sheet caps apply (413).

Encoding (:func:`decode_html`): a byte-order mark, then strict UTF-8, then the page's own ``charset``, else
Windows-1254. A page that says ISO-8859-9, ISO-8859-1 or Windows-1252 is read as Windows-1254 too: the codes that
differ are İ ş ğ.
"""

from __future__ import annotations

import codecs
import html
import re
from html.parser import HTMLParser
from typing import Any

from app.council import text as tx
from app.council.formats import FormatLimits, FormatSpec, MiB, Probe, register
from app.council.formats_sheets import _finish_grid, _too_big
from app.council.formats_text import _BOMS, decode_text
from app.council.render import Rendered, RenderError

#: said on the file when the name promises a workbook
SAVED_AS_XLS = "this file is a web page saved with an Excel name; its tables were read"
NO_TABLE = (
    "the web page has no table to read; if Excel saved it, its sheets are in the folder next to the page: "
    "save the workbook as .xlsx instead"
)

_CHARSET = re.compile(rb"<meta[^>]{0,400}?charset\s*=\s*[\"']?\s*([A-Za-z0-9_.:-]{2,40})", re.I)
#: single-byte code pages a page may name; anything else falls back to :func:`decode_text`
_CODEPAGE = re.compile(r"^(?:cp125\d|iso8859-\d{1,2}|koi8-[ru]|mac-turkish|cp857)$")
_LIKE_TURKISH = frozenset({"iso8859-9", "iso8859-1", "cp1252"})
_START = re.compile(
    r"<(?:!doctype\s+html|html|head|body|table|thead|tbody|meta|title|style|div|center|font|link)\b", re.I
)
_BEFORE = re.compile(r"(?:\s|\ufeff|<!--.*?-->|<\?xml[^>]*\?>)*", re.S)
_SHEET_NAME = re.compile(r"<x:Name>([^<]{1,80})</x:Name>", re.I)
_HIDDEN = re.compile(r"display\s*:\s*none|visibility\s*:\s*hidden", re.I)
_FILL = re.compile(r"background(?:-color)?\s*:\s*([^;]+)", re.I)
_NO_FILL = ("", "white", "#fff", "#ffffff", "transparent", "none", "inherit", "initial", "window", "auto")
#: "29.10.2026": the page writes dates and numbers the Turkish way (formats.typed)
_TURKISH_DATE = re.compile(r"^\d{2}\.\d{2}\.\d{4}(?: \d{2}:\d{2})?$")

_SKIP = frozenset({"script", "style", "template", "select", "textarea", "title"})
_LINES = frozenset({"br", "p", "div", "li", "h1", "h2", "h3", "h4", "h5", "h6"})
_HEADINGS = frozenset({"caption", "h1", "h2", "h3", "h4", "h5", "h6"})
_VOID = frozenset({"br", "hr", "img", "input", "col", "link", "meta", "wbr", "area", "base", "embed", "source"})


def decode_html(data: bytes) -> tuple[str, str]:
    if any(data.startswith(bom) for bom, _ in _BOMS):
        return decode_text(data)
    text, enc = decode_text(data)
    if enc == "utf-8":
        return text, enc
    m = _CHARSET.search(data[:8192])
    if m:
        try:
            named = codecs.lookup(m.group(1).decode("ascii")).name
        except LookupError:
            named = ""
        if named not in _LIKE_TURKISH and _CODEPAGE.match(named):
            return data.decode(named, "replace"), named
    return text, enc


def _span(attrs: dict[str, str | None], name: str) -> int:
    m = re.match(r"\s*(\d{1,9})", attrs.get(name) or "")
    return max(1, int(m.group(1))) if m else 1


def _text(parts: list[str]) -> str:
    """The cell as a person sees it: runs of blanks (line ends of the source too) are one space, ``<br>`` is a line."""
    lines = (re.sub(r"[ \t\r\n\f\xa0]+", " ", ln).strip() for ln in "".join(parts).split("\0"))
    return tx.cell_text("\n".join(ln for ln in lines if ln))


class _Table:
    def __init__(self, name: str) -> None:
        self.name = name
        self.rows: list[list[str]] = []
        self.merges: list[tuple[int, int, int, int]] = []
        self.taken: dict[int, int] = {}  # column -> rows below that a rowspan still covers
        self.next: dict[int, int] = {}  # the same, begun by the row being read
        self.cell: list[str] | None = None
        self.at = (0, 0, 1, 1)  # row, column, rows, columns of the open cell
        self.col = 0
        self.filled = False
        self.fills = False  # a coloured cell below the two header rows (Rendered.lost)
        self.holds_tables = False


class _Reader(HTMLParser):
    def __init__(self, lim: FormatLimits) -> None:
        super().__init__(convert_charrefs=True)
        self.lim = lim
        self.open: list[_Table] = []
        self.done: list[_Table] = []
        self.sheet_names: list[str] = []
        self.heading = ""
        self.head_parts: list[str] | None = None
        self.cells = self.tags = 0
        self.skip: tuple[str, int] | None = None  # (element whose text is not read, its depth)

    # -- structure

    def _count(self, cells: int) -> None:
        self.cells += cells
        if self.cells > self.lim.max_cells:
            raise _too_big(f"the web page has more than {self.lim.max_cells} table cells")

    def _end_cell(self) -> None:
        t = self.open[-1]
        if t.cell is None:
            return
        value = _text(t.cell)
        t.cell = None
        r, c, rows, cols = t.at
        if not value:  # an empty cell only moves the next one along (Excel's fillers span the whole sheet)
            cols = min(cols, self.lim.max_cols)
        elif c + cols > self.lim.max_cols:
            raise _too_big(f"a table of the web page has more than {self.lim.max_cols} columns")
        if rows > 1:
            for k in range(c, min(c + cols, self.lim.max_cols)):
                t.next[k] = rows - 1
        t.col = c + cols
        if not value:
            return
        row = t.rows[r]
        row.extend([""] * (c + 1 - len(row)))
        row[c] = value
        if rows > 1 or cols > 1:
            t.merges.append((r, c, r + rows - 1, c + cols - 1))
        t.fills = t.fills or (t.filled and r >= 2 and c >= 1)

    def _end_row(self) -> None:
        t = self.open[-1]
        self._end_cell()
        if t.col >= 0:
            self._count(len(t.rows[-1]))
            t.taken = {c: n - 1 for c, n in t.taken.items() if n > 1} | t.next
            t.next = {}
            t.col = -1

    def _start_row(self) -> None:
        t = self.open[-1]
        if t.rows:
            self._end_row()
        if len(t.rows) >= self.lim.max_rows:
            raise _too_big(f"a table of the web page has more than {self.lim.max_rows} rows")
        t.rows.append([])
        t.col = 0

    def _start_cell(self, attrs: dict[str, str | None]) -> None:
        t = self.open[-1]
        if not t.rows or t.col < 0:
            self._start_row()
        self._end_cell()
        while t.taken.get(t.col):
            t.col += 1
        t.at = (len(t.rows) - 1, t.col, _span(attrs, "rowspan"), _span(attrs, "colspan"))
        m = _FILL.search(attrs.get("style") or "")
        colour = (attrs.get("bgcolor") or (m.group(1) if m else "")).strip().lower()
        t.filled = colour not in _NO_FILL
        t.cell = []

    def _end_table(self) -> None:
        t = self.open[-1]
        if t.rows:
            self._end_row()
        self.open.pop()
        last = len(t.rows) - 1
        t.merges = [(r1, c1, min(r2, last), c2) for r1, c1, r2, c2 in t.merges]
        self._count(sum((r2 - r1 + 1) * (c2 - c1 + 1) for r1, c1, r2, c2 in t.merges))
        self._count(max((len(r) for r in t.rows), default=0) * len(t.rows))  # every row is as wide as the widest
        used = [r for r in t.rows if any(r)]
        table = len(used) >= 2 and any(sum(1 for v in r if v) >= 2 for r in used)
        parent = self.open[-1] if self.open else None
        if table and not (t.holds_tables and sum(1 for r in used if sum(1 for v in r if v) >= 2) < 2):
            self.done.append(t)
            for outer in self.open:
                outer.holds_tables = True
        elif parent is not None and parent.cell is not None and not t.holds_tables:  # it only laid out one cell
            parent.cell.append(" " + "\0".join(" ".join(v for v in r if v) for r in used) + " ")

    # -- parser events

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.tags += 1
        if self.tags > self.lim.max_elements:
            raise _too_big(f"the web page has more than {self.lim.max_elements} elements")
        if self.skip is not None and tag not in ("table", "tr", "td", "th"):
            if tag == self.skip[0]:
                self.skip = (tag, self.skip[1] + 1)
            return
        self.skip = None  # a table part ends an element nobody closed
        if tag in ("table", "tr", "td", "th"):
            self.head_parts = None
        at = dict(attrs)
        hidden = "hidden" in at or bool(_HIDDEN.search(at.get("style") or ""))
        if tag in _SKIP or (hidden and tag not in _VOID and tag not in ("table", "tr", "td", "th", "tbody", "thead")):
            self.skip = (tag, 1)
        elif tag == "table":
            if len(self.open) >= self.lim.max_depth:
                raise _too_big(f"the web page nests tables deeper than {self.lim.max_depth}")
            self.open.append(_Table(self.heading))
            self.heading = ""
        elif tag in _HEADINGS and (not self.open or tag == "caption"):
            self.head_parts = []
        elif self.open and tag == "tr":
            self._start_row()
        elif self.open and tag in ("td", "th"):
            self._start_cell(at)
        elif self.open and tag in ("thead", "tbody", "tfoot") and self.open[-1].rows:
            self._end_row()
        elif tag in _LINES:
            self._add("\0")

    def handle_endtag(self, tag: str) -> None:
        if self.skip is not None:
            if tag == self.skip[0]:
                self.skip = (tag, self.skip[1] - 1) if self.skip[1] > 1 else None
                return
            if tag not in ("table", "tr", "td", "th"):
                return
            self.skip = None
        if tag in _HEADINGS and self.head_parts is not None:
            name = " ".join(_text(self.head_parts).split())[:80]
            self.head_parts = None
            if tag == "caption" and self.open:
                self.open[-1].name = name or self.open[-1].name
            else:
                self.heading = name
        elif self.open and tag == "table":
            self._end_table()
        elif self.open and tag == "tr" and self.open[-1].rows:
            self._end_row()
        elif self.open and tag in ("td", "th"):
            self._end_cell()
        elif tag in _LINES and tag != "br":
            self._add("\0")

    def handle_data(self, data: str) -> None:
        if self.skip is None:
            self._add(data.replace("\0", ""))

    def handle_comment(self, data: str) -> None:
        self.sheet_names += [html.unescape(m) for m in _SHEET_NAME.findall(data)]

    def _add(self, data: str) -> None:
        if self.head_parts is not None:
            self.head_parts.append(data)
        elif self.open and self.open[-1].cell is not None:
            self.open[-1].cell.append(data)

    def finish(self) -> list[_Table]:
        self.close()
        while self.open:
            self._end_table()
        return self.done


def _tables(data: bytes, lim: FormatLimits) -> tuple[list[_Table], str]:
    text, enc = decode_html(data)
    reader = _Reader(lim)
    try:
        reader.feed(text)
        tables = reader.finish()
    except AssertionError as exc:  # html.parser on a broken "<![...": not a page a browser saved
        raise RenderError("the web page is damaged and cannot be read") from exc
    if not tables:
        raise RenderError(NO_TABLE)
    if len(reader.sheet_names) == len(tables):
        for t, name in zip(tables, reader.sheet_names, strict=True):
            t.name = name
    return tables, enc


def _render_html(data: bytes, out: Rendered, lim: FormatLimits) -> None:
    tables, _enc = _tables(data, lim)
    if out.filename.lower().endswith((".xls", ".xlsx")):
        out.warnings.append(SAVED_AS_XLS)
    for i, t in enumerate(tables, start=1):
        before = len(out.grids)
        _finish_grid(out, t.name or f"Table {i}", t.rows, t.merges, {"table": i}, kind="table")
        for g in out.grids[before:]:
            if any(_TURKISH_DATE.match(v) for row in g.cells for v in row):
                g.decimal = ","
        if t.fills:
            out.lost.add("fills")


def _precheck_html(data: bytes, lim: FormatLimits) -> None:
    _tables(data, lim)


def _sniff_html(p: Probe) -> float:
    if p.family != "text":
        return 0.0
    m = _BEFORE.match(p.text)
    if not _START.match(p.text, m.end() if m else 0):
        return 0.0
    # XHTML is a page, but a document that calls itself .xml and starts with <table> or <title> may be plain data
    return 0.95 if p.ext != ".xml" or re.search(r"<html\b", p.text[:4096], re.I) else 0.5


_SPEC: dict[str, Any] = {"max_bytes": 15 * MiB, "max_elements": 1_000_000}
register(
    FormatSpec(
        "html",
        "web page",
        "text",
        (".html", ".htm"),
        "structured",
        _sniff_html,
        _render_html,
        FormatLimits(**_SPEC),
        _precheck_html,
    )
)

__all__ = ["NO_TABLE", "SAVED_AS_XLS", "decode_html"]
