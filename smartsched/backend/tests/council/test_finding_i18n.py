"""Every finding of the critic has a Turkish sentence.

A user read "117 pair(s) of requests hold the same room at overlapping times…" in the Turkish onboarding: the
catalogue of :mod:`app.council.i18n` knew only some of the critic's messages. The test takes the messages from
:func:`critic.check` itself, so a changed sentence fails here."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from app.council import critic, i18n, reconcile

from tests.council.test_intake_i18n import english


def _meeting(code: str, room: str, start: str, end: str, **kw: Any) -> dict[str, Any]:
    source = {"file": "liste.xlsx", "row": 1}
    return {
        "type": "meeting",
        "course_code": code,
        "rooms": [room],
        "days": [3],
        "start": start,
        "end": end,
        "weeks": [1, 2],
        "enrolment": 20,
        "needs_room": True,
        "source": source,
        "warnings": [],
        **kw,
    }


def _issues() -> dict[str, dict[str, Any]]:
    recs = [
        _meeting("ABC101", "A101", "09:00", "10:00"),
        _meeting("DEF202", "A101", "09:30", "10:30"),
        _meeting("GHI303", "A101", "13:00", "14:00", enrolment=90),
        _meeting("JKL404", "B999", "13:00", "14:00"),
        _meeting("MNO505", "A101", "16:00", "15:00", warnings=["end 15:00 is not after start 16:00"]),
        {**_meeting("PRS606", "A101", "09:00", "10:00"), "type": "exam", "date": "2026-04-18"},
    ]
    dataset = {
        "rooms": [{"key": reconcile.room_key("A101"), "code": "A 101", "capacity": 40, "sources": []}],
        "conflicts": [{"room": "A 101", "values": [40, 45], "chosen": 40, "sources": []}],
    }
    return {i["code"]: i for i in critic.check(dataset, {0: recs}, None)}


def test_every_finding_of_the_critic_reads_in_turkish():
    issues = _issues()
    assert set(issues) == {
        "time_order",
        "unknown_room",
        "capacity",
        "source_double_booking",
        "exam_weekend",
        "room_capacity_conflict",
    }
    for code, issue in issues.items():
        said = i18n.localize(issue["message"], "tr") or ""
        assert said != issue["message"], code
        assert english(said, []) == [], (code, said)
        assert i18n.localize(issue["message"], "en") == issue["message"]
    clash = i18n.localize(issues["source_double_booking"]["message"], "tr")
    assert clash == (
        "Kaynak dosyalarda 1 ders çifti aynı derslikte aynı saatlere yazılmış; örnek: "
        "A 101 Çarşamba: ABC101 09:00-10:00 ile DEF202 09:30-10:30"
    )


def test_the_model_judge_finding_reads_in_turkish():
    said = i18n.localize(
        "liste.xlsx: the model judge found 2 of 8 sampled records disagreeing with their source row "
        "(e.g. enrolment: satırda 40 yazıyor)",
        "tr",
    )
    assert said == (
        "liste.xlsx: model denetimi, bakılan 8 kayıttan 2 tanesinin dosyadaki satırıyla uyuşmadığını buldu "
        "(örnek: satırda 40 yazıyor)"
    )


def test_every_code_of_the_static_checker_has_a_turkish_name():
    from app.solver import diagnose

    source = Path(diagnose.__file__).read_text(encoding="utf-8")
    body = source[source.index("def static_check") : source.index("class _PlacedIndex")]
    codes = set(re.findall(r'"(?:error|warning|info)",\s*\n\s*"([a-z_]+)"', body)) | {
        "lock_accessibility",
        "locked_ineligible",
    }
    assert len(codes) >= 14 and codes <= set(i18n.PRECHECK_TR), codes - set(i18n.PRECHECK_TR)
