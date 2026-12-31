"""Flow loop round 11 (#296): one department in two spellings is one department; the term is no department."""

from __future__ import annotations

import pytest
from app.core import db as dbmod
from app.importers import normalize as n
from app.importers.catalog import Catalog
from app.importers.report import ImportReport
from app.models import Program
from sqlalchemy import func, select

from tests.test_au_b_admin import API
from tests.test_crbs_fixes_org import env  # noqa: F401

NAME = "Deneme Laboratuvar Teknikleri"


@pytest.mark.parametrize(
    "other", [f"{NAME} İ.Ö.", f"{NAME}(İÖ)", f"{NAME.upper()} (İ.Ö)", f"{NAME} Programı (İkinci Öğretim)"]
)
def test_two_spellings_one_key(other: str) -> None:
    assert n.program_spelling(other) == n.program_spelling(f"{NAME} (İ.Ö.)") != n.program_spelling(NAME)
    parsed = n.canon_program(other)
    assert parsed is not None and parsed.is_evening


def test_different_departments_stay_different() -> None:
    names = [
        "Tıp",
        "Hemşirelik",
        "Hemşirelik (İ.Ö.)",
        "Fizyoterapi",
        "Fizyoterapi ve Rehabilitasyon",
        "Radyo",
        "Optisyenlik",
    ]
    assert len({n.program_spelling(x) for x in names}) == len(names)
    assert n.is_term_word("BAHAR") and n.is_term_word("Güz dönemi") and not n.is_term_word("Bahar Bakımı")


async def test_a_second_spelling_is_refused_and_the_existing_name_is_said(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    c, h = env.client, env.admin
    r = await c.post(f"{API}/departments", json={"name": f"{NAME} (İ.Ö.)"}, headers=h)
    assert r.status_code == 201, r.text
    first = r.json()["id"]
    r = await c.post(f"{API}/departments", json={"name": f"{NAME} İ.Ö."}, headers=h)
    assert r.status_code == 409 and f"{NAME} (İ.Ö.)" in r.text
    day = (await c.post(f"{API}/departments", json={"name": NAME}, headers=h)).json()[
        "id"
    ]  # daytime teaching is its own
    r = await c.put(f"{API}/departments/{day}", json={"name": f"{NAME} iö"}, headers=h)
    assert r.status_code == 409 and f"{NAME} (İ.Ö.)" in r.text
    # its own name in another spelling is a normal rename
    assert (await c.put(f"{API}/departments/{first}", json={"name": f"{NAME} İ.Ö."}, headers=h)).status_code == 200


async def test_doubles_that_are_stored_can_still_be_edited(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    async with dbmod.get_session_factory()() as s:
        two = [
            Program(name=x, canonical_name=n.program_key(x), is_evening=True)
            for x in (f"{NAME} (İ.Ö.)", f"{NAME} İ.Ö.")
        ]
        s.add_all(two)
        await s.commit()
        pid, name = two[1].id, two[1].name
    r = await env.client.put(f"{API}/departments/{pid}", json={"name": name, "description": "Eski"}, headers=env.admin)
    assert r.status_code == 200, r.text


async def test_an_import_finds_the_other_spelling_and_skips_the_term(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    async with dbmod.get_session_factory()() as s:
        cat = Catalog(s, ImportReport("test"))
        first = await cat.program(f"{NAME} (İ.Ö.)")
        assert first is not None and (await cat.program(f"{NAME} İ.Ö.")) is first
        assert await cat.program("Bahar") is None
        assert (await s.execute(select(func.count(Program.id)).where(Program.name.like(f"{NAME}%")))).scalar_one() == 1
