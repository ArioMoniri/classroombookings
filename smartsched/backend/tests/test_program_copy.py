"""P19-C6 (L525): "Önceki programdan kopyala" fills a wizard draft from a programme of an earlier term.

Real rows: the Moleküler Biyoloji ve Genetik Tezli Yüksek Lisans programme of the Bahar list (R182-R198), imported
into 2026-BAHAR as a file of their own, then copied into a draft for an empty 2027-BAHAR."""

from __future__ import annotations

from typing import Any

import pytest
from app.core.db import get_session_factory
from app.importers.planning_list import import_planning_list
from app.importers.room_master import import_room_master
from app.models import Course, Section
from app.services.program_copy import _weeks, theory_blocks
from httpx import AsyncClient
from openpyxl import Workbook
from sqlalchemy import func, select

from tests.api_fixtures import login
from tests.conftest import FIXTURES
from tests.crbs_support import make_user
from tests.test_p19_gaps_drafts import ROWS

API = "/api/v1"


@pytest.mark.parametrize(
    ("lengths", "tul", "blocks"),
    [([3], (3, 0, 0), [3]), ([2, 1, 2], (3, 2, 0), [2, 1]), ([2, 2], (2, 0, 2), [2]), ([3], (3, 2, 0), []), ([], (3, 0, 0), [])],
)  # fmt: skip
def test_theory_split(lengths: list[int], tul: tuple[int, int, int], blocks: list[int]) -> None:
    assert theory_blocks(lengths, *tul) == blocks


def test_weeks_follow_the_new_term() -> None:
    assert _weeks(range(1, 15), 14, 16) == "1-16"  # all of the old term is all of the new one
    assert _weeks([1, 2, 3, 7, 9, 10, 15], 16, 14) == "1-3, 7, 9-10"
    assert _weeks([], 14, 14) == "1-14"


async def test_copy_an_earlier_programme_into_a_draft(
    client: AsyncClient, parsed_bahar_list: Any, tmp_path: Any
) -> None:
    rows = {r.row: r for r in parsed_bahar_list.rows if r.row in ROWS}
    wb = Workbook()
    ws = wb.active
    assert ws is not None
    ws.title = "Sayfa1"
    ws.append(list(rows[188].raw))
    for number in ROWS:
        ws.append(list(rows[number].raw.values()))
    path = tmp_path / "mbg.xlsx"
    wb.save(path)

    h = await login(client)
    async with get_session_factory()() as s:
        await import_room_master(s, FIXTURES / "room_master.csv")
        await import_planning_list(s, path, "2026-BAHAR")
        await s.commit()
        courses_before = (await s.execute(select(func.count()).select_from(Course))).scalar_one()
    term = {"code": "2027-BAHAR", "name": "2027 Bahar", "week_count": 14}
    tid = (await client.post(f"{API}/terms", json=term, headers=h)).json()["id"]
    _, planner = await make_user(client, h, "koordinator@uni.edu.tr", role="PLANNER")
    _, viewer = await make_user(client, h, "izleyici@uni.edu.tr", role="VIEWER")
    draft = (await client.post(f"{API}/program-drafts", json={"term_id": tid}, headers=planner)).json()

    # the list: found without Turkish capitals in the way, one row per term
    r = await client.get(f"{API}/program-drafts/copy-sources", params={"q": "BİYOLOJİ tezli"}, headers=planner)
    assert r.status_code == 200, r.text
    (src,) = r.json()["items"]
    assert (src["term_code"], src["courses"], src["sections"]) == ("2026-BAHAR", len(ROWS), len(ROWS))
    none = await client.get(f"{API}/program-drafts/copy-sources", params={"q": "eczacılık"}, headers=planner)
    assert none.json()["items"] == []

    url = f"{API}/program-drafts/{draft['id']}/copy"
    params = {"program_id": src["program_id"], "term_id": src["term_id"]}
    assert (await client.get(url, params=params, headers=viewer)).status_code == 403
    empty = await client.get(url, params={**params, "term_id": tid}, headers=planner)
    assert empty.status_code == 404 and "dersi yok" in empty.json()["detail"]["message_tr"]
    r = await client.get(url, params=params, headers=planner)
    assert r.status_code == 200, r.text
    copied = r.json()
    assert copied["program"]["prefix"] == "MBG" and copied["program"]["faculty_id"]
    by_code = {c["code"]: c for c in copied["courses"]}
    row, c = rows[189], by_code["MBG 534"]
    assert (c["t"], c["u"], c["l"], c["ects"]) == (row.t, row.u, row.l, row.ects) and c["course_id"]
    assert c["pattern"] == {
        "theory_blocks": [3], "weekly_hours": None, "days": [5], "start": "10:10", "weeks": "1-14",
    }  # fmt: skip
    (sec,) = c["sections"]
    assert (sec["label"], sec["enrolment"], sec["enrolment_estimated"]) == ("1", 75, True)
    assert len(sec["instructors"]) == len(row.instructors) and all(p["id"] for p in sec["instructors"])
    assert by_code["MBG 598"]["pattern"]["weekly_hours"] == 1  # 0-0-0, meets one period
    same = await client.get(f"{API}/program-drafts/{draft['id']}", headers=planner)
    assert same.json()["version"] == draft["version"] and same.json()["payload"] == draft["payload"]  # nothing stored

    # the wizard adds them, the coordinator counts one class again and commits
    c["sections"][0] |= {"enrolment": 70, "enrolment_estimated": False}
    payload = {
        "program": {**copied["program"], "name": "Biyoteknoloji Tezli Yüksek Lisans", "level": "masterThesis"},
        "courses": copied["courses"],
        "cohorts": [],
        "rules": {},
    }
    r = await client.patch(f"{API}/program-drafts/{draft['id']}", json={"payload": payload}, headers=planner)
    assert r.status_code == 200, r.text
    assert [i for i in r.json()["validation"]["issues"] if i["level"] == "error"] == []
    r = await client.post(f"{API}/program-drafts/{draft['id']}/commit", json={"solve": "none"}, headers=planner)
    assert r.status_code == 201, r.text
    async with get_session_factory()() as s:
        assert (await s.execute(select(func.count()).select_from(Course))).scalar_one() == courses_before
        found = (
            await s.execute(
                select(Course.display_code, Section.enrolment, Section.enrolment_estimated)
                .join(Course, Course.id == Section.course_id)
                .where(Section.term_id == tid)
            )
        ).all()
    assert len(found) == len(ROWS)
    flags = {code: (enrolment, estimated) for code, enrolment, estimated in found}
    assert flags["MBG 534"] == (70, False) and flags["MBG 532"][1] is True
