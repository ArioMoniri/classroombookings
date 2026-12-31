"""KVKK: the repository is public, so the committed workbooks carry invented staff names only.  These tests fail when
another name appears in them, e.g. when an original export is committed again (how: ``tests/fixture_names.py``)."""

from __future__ import annotations

import pytest
from openpyxl import Workbook
from openpyxl.comments import Comment

from tests import fixture_names as fx

KNOWN = fx.invented_words()
WORKBOOKS = sorted(fx.FIXTURES.rglob("*.xlsx"))
OTHER_FILES = sorted(p for p in fx.FIXTURES.rglob("*") if p.suffix in {".csv", ".docx", ".pdf"})
HELP = (
    "these words are not on the list of invented names. If a workbook was replaced, run "
    "scripts/privacy/pseudonymise_fixtures.py on it first; never add a real name to a list."
)


def _rel(p) -> str:  # type: ignore[no-untyped-def]
    return str(p.relative_to(fx.FIXTURES))


@pytest.mark.parametrize("name", sorted(fx.NAME_COLUMNS))
def test_instructor_columns_carry_only_invented_names(name: str) -> None:
    cells = list(fx.column_cells(fx.FIXTURES / name, fx.NAME_COLUMNS[name]))
    assert len(cells) > 800  # the columns are really read
    unknown = fx.unknown_words(cells, KNOWN)
    assert not unknown, f"{name}: {len(unknown)} words; {HELP}"


@pytest.mark.parametrize("path", WORKBOOKS, ids=_rel)
def test_notes_comments_and_owners_carry_only_invented_names(path) -> None:  # type: ignore[no-untyped-def]
    owners, texts = fx.workbook_people(path)
    unknown = fx.unknown_words([*owners, *(n for t in texts for n in fx.named_in(t))], KNOWN | {"openpyxl"})
    assert texts and not unknown, f"{path.name}: {len(unknown)} words; {HELP}"


@pytest.mark.parametrize("path", OTHER_FILES, ids=_rel)
def test_derived_files_carry_only_invented_names(path) -> None:  # type: ignore[no-untyped-def]
    unknown = fx.unknown_words((n for t in fx.file_text(path) for n in fx.named_in(t)), KNOWN)
    assert not unknown, f"{path.name}: {len(unknown)} words; {HELP}"


def test_the_guard_sees_a_name_that_is_not_invented(tmp_path) -> None:  # type: ignore[no-untyped-def]
    wb = Workbook()
    ws = wb.active
    ws.append(["Kod"] + [""] * 17 + ["Öğretim elemanı", "Yardımcı"])
    ws.append(["MAT 101"] + [""] * 17 + ["Dr. Öğr. Üyesi DENEME\xa0ÖRNEKOĞLU", "Uzem"])
    ws["A3"] = "Örnekbey Hoca salonu değiştirdi"
    ws["A3"].comment = Comment("Prof. Dr. Hayali Kişioğlu istedi", "Yazan Örnekgil")
    path = tmp_path / "bahar_derslik_planlama_listesi_v5.xlsx"
    wb.save(path)
    assert fx.unknown_words(fx.column_cells(path, ("S", "T")), KNOWN) == {"deneme", "ornekoglu"}
    owners, texts = fx.workbook_people(path)
    assert {"yazan", "ornekgil"} <= fx.unknown_words(owners, KNOWN)
    named = fx.unknown_words((n for t in texts for n in fx.named_in(t)), KNOWN)
    assert {"deneme", "ornekoglu", "ornekbey", "hayali", "kisioglu"} <= named
