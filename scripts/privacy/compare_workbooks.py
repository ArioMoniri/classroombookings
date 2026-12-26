#!/usr/bin/env python3
"""Check that ``pseudonymise_fixtures.py`` changed names only.

    python scripts/privacy/compare_workbooks.py OLD_DIR NEW_DIR

For every ``.xlsx`` of ``OLD_DIR``: the same zip parts in the same order; the same XML markup in every part; and every
text or attribute that differs has the same words count, separators, titles and digits, with only invented words
(``NEW_DIR/invented_names.json``) in the changed places. Equal markup means equal sheets, merged ranges, styles, data
validations, widths, formulas and cell addresses, because all of them are markup or attributes of those parts; comparing
the XML also needs far less memory than loading two copies of a workbook with 16 000 formatted columns.
Prints counts, never a value; exits 1 when something else changed.
"""

from __future__ import annotations

import json
import re
import sys
import zipfile
from pathlib import Path

WORD = re.compile(r"[^\W\d_]+")
VALUE = re.compile(r'(?<=>)[^<]+(?=<)|(?<=")[^"<>]*(?=")')
PHONE = re.compile(r"(?<!\d)\d{4}(?!\d)")


def lower_tr(s: str) -> str:
    return s.replace("I", "ı").replace("İ", "i").lower()


def only_names(old: str, new: str, invented: set[str]) -> bool:
    if WORD.sub("w", old) != WORD.sub("w", new) and PHONE.sub("n", WORD.sub("w", old)) != PHONE.sub(
        "n", WORD.sub("w", new)
    ):
        return False
    pairs = list(zip(WORD.findall(old), WORD.findall(new), strict=True))
    # an initial ("K.") has one letter and is not listed; a glued title ("DrAli") keeps its title
    return all(
        a == b or len(b) == 1 or lower_tr(b) in invented or lower_tr(re.sub(r"^(Dr|Prof|Doç|Gör)", "", b)) in invented
        for a, b in pairs
    )


def compare_parts(old: Path, new: Path, invented: set[str]) -> tuple[int, int, list[str]]:
    parts = texts = 0
    bad: list[str] = []
    with zipfile.ZipFile(old) as a, zipfile.ZipFile(new) as b:
        if a.namelist() != b.namelist():
            return 0, 0, ["part list"]
        for name in a.namelist():
            x, y = a.read(name), b.read(name)
            if x == y:
                continue
            parts += 1
            s, t = x.decode("utf-8"), y.decode("utf-8")
            if VALUE.sub("", s) != VALUE.sub("", t):
                bad.append(f"{name}: markup")
                continue
            for u, v in zip(VALUE.findall(s), VALUE.findall(t), strict=True):
                if u != v:
                    texts += 1
                    if not only_names(u, v, invented):
                        bad.append(f"{name}: a text changed beyond names")
    return parts, texts, bad


def main(old_dir: str, new_dir: str) -> int:
    invented = set(json.loads((Path(new_dir) / "invented_names.json").read_text(encoding="utf-8"))["words"])
    failed = False
    for old in sorted(Path(old_dir).glob("*.xlsx")):
        parts, texts, bad = compare_parts(old, Path(new_dir) / old.name, invented)
        sheets = cells = merged = 0
        with zipfile.ZipFile(Path(new_dir) / old.name) as z:
            for name in z.namelist():
                if name.startswith("xl/worksheets/sheet"):
                    xml = z.read(name)
                    sheets, cells, merged = sheets + 1, cells + xml.count(b"<c "), merged + xml.count(b"<mergeCell ")
        failed |= bool(bad)
        print(
            f"{old.name}: {sheets} sheets, {cells} cells, {merged} merged ranges; "
            f"{parts} parts with {texts} renamed texts; {len(bad)} other differences {sorted(set(bad)) or ''}"
        )
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main(*sys.argv[1:3]))
