"""Alembic ``0060_request_source_ref``: ``source_ref`` on classes and exams; upgrade and downgrade on SQLite."""

from __future__ import annotations

import sqlite3

from alembic import command

from tests.test_crbs_migration import _run

REV, PREV = "0060_request_source_ref", "0058_channel_transfer"
TABLES = ("meeting_requests", "exam_requests")


def _has(path) -> list[bool]:  # type: ignore[no-untyped-def]
    con = sqlite3.connect(path)
    try:
        return ["source_ref" in {r[1] for r in con.execute(f"pragma table_info({t})")} for t in TABLES]
    finally:
        con.close()


def test_source_ref_round_trip(tmp_path) -> None:
    path = tmp_path / "m.db"
    url = f"sqlite+aiosqlite:///{path}"
    _run(url, command.upgrade, PREV)
    assert _has(path) == [False, False]
    _run(url, command.upgrade, REV)
    assert _has(path) == [True, True]
    _run(url, command.downgrade, PREV)
    assert _has(path) == [False, False]
