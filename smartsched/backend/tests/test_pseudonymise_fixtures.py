"""scripts/privacy/pseudonymise_fixtures.py on synthetic people: who is one person, and what the new spellings keep."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "scripts" / "privacy"))
import pseudonymise_fixtures as pf  # noqa: E402

CELLS = [
    "Dr. Öğr. Üyesi Örnekcan Deneme KURGULU",
    "Örnekcan Kurgulu",  # middle name missing
    "Ornekcan KURGULU",  # typed without Turkish letters
    "Örnekcan Kurgulı",  # one letter wrong
    "Prof. Dr. Hayalnaz Kurgulu, Öğr.Gör.Dr. Masalhan Öykücü",  # namesake; two people in one cell
    "Ö. D. Kurgulu",
    "Yabancı Diller Bölümü",
]


def _people(salt: bytes = b"test") -> pf.People:
    people = pf.People(salt, {})
    for cell in CELLS:
        people.collect(cell)
    people.build()
    people.choose()
    return people


def test_spellings_of_one_person_are_grouped_and_units_are_left_out() -> None:
    people = _people()
    assert len(people.members) == 3
    assert people.replace("Yabancı Diller Bölümü") == "Yabancı Diller Bölümü"


def test_titles_separators_case_and_spelling_variants_are_kept() -> None:
    people = _people()
    full = people.replace(CELLS[0])
    assert full.startswith("Dr. Öğr. Üyesi ")
    first, middle, surname = full.removeprefix("Dr. Öğr. Üyesi ").split(" ")
    assert surname.isupper() and first.istitle() and not {"Örnekcan", "Deneme", "KURGULU"} & {first, middle, surname}
    given, sur = people.replace(CELLS[1]).split(" ")
    assert given == first and pf.lower_tr(sur) == pf.lower_tr(surname)
    assert people.replace(CELLS[2]).split(" ")[0] == pf.recase(pf.fold(first), "Ornekcan")
    typo = people.replace(CELLS[3]).split(" ")[1]
    assert typo != sur and pf.distance(pf.lower_tr(typo), pf.lower_tr(sur)) == 1
    two = people.replace(CELLS[4])
    assert two.startswith("Prof. Dr. ") and ", Öğr.Gör.Dr. " in two and two.split(",")[0].endswith(" " + sur)
    assert people.replace(CELLS[5]) == f"{first[0]}. {middle[0]}. {sur}"


def test_the_choice_depends_on_the_salt_only() -> None:
    a, b = _people(), _people()
    assert [a.replace(c) for c in CELLS] == [b.replace(c) for c in CELLS]
    assert [a.replace(c) for c in CELLS] != [_people(b"another").replace(c) for c in CELLS]


def test_words_beside_the_name_and_markup_stay() -> None:
    people = _people()
    assert people.replace("MAT 101 Örnekcan&nbsp;x B 207").startswith("MAT 101 ")
    xml = "<si><r><t>Örnekcan </t></r><r><t>Kurgulu</t></r></si>"
    new = pf.edit_group(xml, people)
    assert "Kurgulu" not in new and new.count("<t>") == 2 and new.startswith("<si><r><t>")


@pytest.mark.parametrize("option", ["--salt-file", "--extra", "--review"])
def test_salt_and_name_lists_are_refused_inside_the_repository(option: str, tmp_path, capsys) -> None:  # type: ignore[no-untyped-def]
    args = {"--salt-file": str(tmp_path / "salt"), option: str(pf.ROOT / "salt")}
    with pytest.raises(SystemExit):
        pf.main([x for kv in args.items() for x in kv])
    assert "outside the repository" in capsys.readouterr().err and not (pf.ROOT / "salt").exists()


def test_fixtures_that_already_carry_invented_names_are_not_processed_again(tmp_path, capsys) -> None:  # type: ignore[no-untyped-def]
    with pytest.raises(SystemExit):
        pf.main(["--salt-file", str(tmp_path / "salt")])
    assert "already carry invented names" in capsys.readouterr().err
