"""Venue requests read with low confidence (ROADMAP: AI elicitation or review). Texts are real cells of the exam list
("Sıralar olan sınıf (kolçaklı sandalye olmasın)", "Derslik", "Ofis B5")."""

from __future__ import annotations

from app.ai.venue import is_unclear, unclear_requests
from app.core.db import get_session_factory
from app.models import ConstraintRow, MeetingRequest

from tests.ai.conftest import empty_params, empty_selector, enable_intake, proposal, tool
from tests.ai.test_api_ai import _seed
from tests.ai.test_elicit_ingest import _propose

WISH = "Sıralar olan sınıf (kolçaklı sandalye olmasın)"


def test_what_counts_as_unclear() -> None:
    for text in (WISH, "Ofis B5", "Toplam 102 öğrenci var.", "Tıp fakültesi ile beraber yapılacaktır."):
        assert is_unclear(text), text
    for text in (
        None,
        "-",
        "Derslik",
        "DERSLİK ",
        "Sınıf\xa0",
        "Evet",
        "A 204",
        "online",
        "PSI 431 ile aynı derslikte",
    ):
        assert not is_unclear(text), text


async def _with_text(sd, texts: dict[str, str]) -> None:
    async with get_session_factory()() as s:
        for code, text in texts.items():
            mr = await s.get(MeetingRequest, sd.mr[code])
            mr.requested_room_text, mr.source_row_index = text, 12
        await s.commit()


async def test_without_a_key_the_requests_are_listed_and_nothing_is_sent(client, fake_sdk):
    h, sd = await _seed(client, key=False)
    codes = list(sd.mr)[:2]
    await _with_text(sd, {codes[0]: WISH, codes[1]: f"{WISH} "})
    base = f"/api/v1/terms/{sd.term_id}/venue-requests/unclear"
    out = (await client.get(base, headers=h)).json()
    assert out["ai"] is False and len(out["items"]) == 1  # one text, both classes
    assert out["items"][0]["text"] == WISH and out["items"][0]["request_ids"] == sorted(sd.mr[c] for c in codes)
    assert (await client.post(f"{base}/read", headers=h)).status_code == 409
    assert (await client.get(base, params={"kind": "EXAM"}, headers=h)).json()["items"] == []
    assert not fake_sdk.calls


async def test_a_key_without_the_intake_consent_sends_nothing(client, fake_sdk):
    h, sd = await _seed(client)
    await _with_text(sd, {"PHAR240": WISH})
    base = f"/api/v1/terms/{sd.term_id}/venue-requests/unclear"
    assert (await client.get(base, headers=h)).json()["ai"] is False
    assert (await client.post(f"{base}/read", headers=h)).status_code == 409
    assert not fake_sdk.calls


async def test_with_ai_each_wish_becomes_a_proposal_for_its_own_class(client, fake_sdk):
    h, sd = await _seed(client)
    async with get_session_factory()() as s:
        await enable_intake(s)
    await _with_text(sd, {"PHAR240": "Mümkünse zemine yakın olsun, tel 0532 111 22 33"})
    other = next(c for c in sd.mr if c != "PHAR240")
    code = f"{other[:3]} {other[3:]}"
    fake_sdk.script = [
        tool(
            "propose_constraints",
            _propose(
                [
                    # the model names another course: the class of the cell is what counts
                    proposal(
                        "building_preference",
                        "soft",
                        selector=empty_selector(course_codes=[code]),
                        params=empty_params(buildings=["A"]),
                        weight=5,
                        nl_text="A blok",
                        source_ref=1,
                    )
                ]
            ),
        )
    ]
    base = f"/api/v1/terms/{sd.term_id}/venue-requests/unclear"
    assert (await client.get(base, headers=h)).json()["ai"] is True
    r = await client.post(f"{base}/read", headers=h)
    assert r.status_code == 200, r.text
    (p,) = r.json()["proposals"]
    assert p["params"]["event_ids"] == [sd.mr["PHAR240"]] and p["source"] == "UPLOAD"
    assert p["source_ref"]["row"] == 12
    sent = str(fake_sdk.calls[0]["messages"])
    assert "zemine yakın" in sent and "0532" not in sent  # personal data is masked before it leaves
    async with get_session_factory()() as s:
        assert not (await s.execute(ConstraintRow.__table__.select())).all()  # nothing applied by itself

    r = await client.post(f"/api/v1/terms/{sd.term_id}/elicit/accept", json={"proposals": [p]}, headers=h)
    assert r.status_code == 200 and len(r.json()["created"]) == 1, r.text
    async with get_session_factory()() as s:
        assert await unclear_requests(s, sd.term_id, False) == []  # decided: off the list
