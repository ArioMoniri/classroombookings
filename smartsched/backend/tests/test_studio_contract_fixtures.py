"""The studio answers the frontend's ``contract.test.ts`` parses (``frontend/src/lib/api/__fixtures__/real/studio_*.json``)
are this backend's: recorded from the real Bahar term, and this test fails when a field appears or disappears.

    RECORD_CONTRACT=1 pytest tests/test_studio_contract_fixtures.py     # writes the files again

Lists are cut to a few rows and people's names to initials, their notes to a word, before anything is written."""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

import pytest
from app.core.db import get_session_factory
from app.models import Instructor, User
from sqlalchemy import select

from tests import studio_support

bahar = studio_support.bahar

FIXTURES = Path(__file__).resolve().parents[2] / "frontend/src/lib/api/__fixtures__/real"
ROWS = 4


def _cut(value: Any) -> Any:
    """The first rows of every list, deep enough for each shape to appear once."""
    if isinstance(value, dict):
        return {k: _cut(v) for k, v in value.items()}
    if not isinstance(value, list):
        return value
    kept, seen = [], set()
    for row in value:
        shape = json.dumps(sorted(_paths(row)))
        if shape not in seen and len(kept) < ROWS:
            seen.add(shape)
            kept.append(_cut(row))
    return kept


def _paths(value: Any, at: str = "") -> set[str]:
    """Every field path; ids used as keys and list positions read the same."""
    out = {at}
    if isinstance(value, dict):
        for k, v in value.items():
            out |= _paths(v, f"{at}.{'#' if re.fullmatch(r'[0-9]+|.*[:-][0-9].*', str(k)) else k}")
    elif isinstance(value, list):
        for v in value:
            out |= _paths(v, f"{at}[]")
    return out


async def _initials() -> dict[str, str]:
    async with get_session_factory()() as s:
        names = [n for n in (await s.execute(select(Instructor.full_name))).scalars() if n]
        names += [n for u in (await s.execute(select(User))).scalars() for n in (u.full_name, u.email) if n]
    return {n: " ".join(f"{w[0]}." for w in re.findall(r"\w+", n.split("@")[0])) for n in sorted(names, key=len)[::-1]}


async def _answers(b: Any) -> dict[str, Any]:
    c, h, term = b.client, b.planner, f"/api/v1/terms/{b.term_id}/studio"

    async def call(method: str, url: str, **kw: Any) -> Any:
        r = await c.request(method, url, headers=h, **kw)
        assert r.status_code in (200, 201), (url, r.text)
        return r.json()

    out = {
        "meta": await call("GET", "/api/v1/studio/meta"),
        "draft": await call("GET", term),
        "summary": await call("GET", f"{term}/summary"),
        "classes": await call("GET", f"{term}/classes", params={"kind": "COURSE", "limit": 200}),
        "rules": await call("GET", f"{term}/rules"),
        "precheck": await call("POST", f"{term}/precheck", json={}),
    }
    first = out["classes"]["items"][0]["id"]
    out["bulk_edit"] = await call(
        "PUT", "/api/v1/studio/meetings/bulk", json={"ids": [first], "patch": {"enrolment": 45}}
    )
    return out


@pytest.mark.skipif(not FIXTURES.is_dir(), reason="the frontend is not in this checkout")
async def test_recorded_studio_answers_are_the_ones_this_backend_gives(bahar):
    names = await _initials()
    stale = []
    for name, answer in (await _answers(bahar)).items():
        text = json.dumps(_cut(answer), ensure_ascii=False, indent=1)
        text = re.sub(r'("nl_text": )"(?:[^"\\]|\\.)*"', r'\1"Not"', text)  # a planner's own words
        for full, short in names.items():
            text = text.replace(json.dumps(full, ensure_ascii=False)[1:-1], short)
        live, path = json.loads(text), FIXTURES / f"studio_{name}.json"
        if os.environ.get("RECORD_CONTRACT"):
            path.write_text(text + "\n", encoding="utf-8")
        kept = json.loads(path.read_text(encoding="utf-8"))
        if moved := _paths(live) ^ _paths(kept):
            stale.append((path.name, sorted(moved)[:8]))
    assert not stale, f"record again (RECORD_CONTRACT=1) and check frontend/src/lib/api/contract.test.ts: {stale}"
