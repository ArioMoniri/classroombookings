"""#441: the questions about a sheet or a column, and their answers, are words in both languages, never codes."""

from __future__ import annotations

import re

from app.council import i18n
from app.council.lexicon import FIELDS
from app.council.structure import KINDS

from tests.api_fixtures import login
from tests.council.test_calendar_files_440 import xlsx
from tests.council.test_formats_api import upload


def test_every_sheet_type_and_field_has_a_name_and_a_question_in_both_languages():
    assert set(i18n.SHEET_KINDS) == set(i18n.SHEET_QUESTIONS) == set(KINDS)
    assert set(i18n.FIELD_NAMES) == {"", *FIELDS}
    for names in (i18n.SHEET_KINDS, i18n.SHEET_QUESTIONS, i18n.FIELD_NAMES):
        for tr, en in names.values():
            assert tr and en and "_" not in tr + en
    assert i18n.SHEET_QUESTIONS["room_list"] == ("bu bir derslik listesi mi?", "is this a room list?")
    assert "bir başka bir" not in " ".join(tr for tr, _ in i18n.SHEET_QUESTIONS.values())


async def test_the_questions_and_their_answers_are_words(client):
    h = await login(client)
    rows = [("Alan", "Bilgi"), ("mavi", "x1"), ("sarı", "x2"), ("yeşil", "x3")]
    job = await upload(client, h, ("liste.xlsx", xlsx(rows)))
    seen = set()
    for lang in ("tr", "en"):
        r = await client.get(f"/api/v1/council/jobs/{job['id']}/review", headers=h, params={"lang": lang})
        for it in r.json()["items"]:
            if it["kind"] not in ("classification", "mapping"):
                continue
            seen.add(it["kind"])
            assert set(it["option_labels"]) == set(it["options"])
            asked = it["title"].split(": ", 1)[1]
            assert not re.search(r"\w_\w", asked), asked
            if lang == "tr" and it["kind"] == "classification":
                assert asked == i18n.SHEET_QUESTIONS[it["current"]["kind"]][0]
    assert "classification" in seen
