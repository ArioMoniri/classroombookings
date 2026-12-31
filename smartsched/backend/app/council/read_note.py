"""The one sentence a file's row says when the file was read and nothing came of it (#440).

A calendar whose days could not be read ended with "0 blocking", an empty diff and no word. English like every council
message; the Turkish pair is in :mod:`app.council.i18n`.
"""

from __future__ import annotations

from collections.abc import Iterable
from typing import Any

NOTHING_IN_CALENDAR = (
    "No usable row was found in this file: a calendar file needs, for every day off, a full date (day, month, year) "
    "and its name, for example 29.10.2026 Cumhuriyet Bayramı."
)
NOTHING_IN_FILE = "No usable row was found in this file."
NO_HOLIDAY = (
    "The calendar was read but none of its rows is a holiday: a row counts as one when its text says so, for example "
    '"tatil", "bayram" or "holiday".'
)
READ_NOTES = (NOTHING_IN_CALENDAR, NOTHING_IN_FILE, NO_HOLIDAY)


def read_note(records: list[dict[str, Any]], kinds: Iterable[str], fmt: str | None, rule_texts: int) -> str | None:
    """What a person should know about a file that was read and gives no question and nothing to write (#440)."""
    if not records:
        if rule_texts:
            return None
        return NOTHING_IN_CALENDAR if fmt == "ics" or {"calendar", "other"} & set(kinds) else NOTHING_IN_FILE
    if all(r.get("type") == "calendar" and r.get("kind") != "HOLIDAY" for r in records):
        return NO_HOLIDAY
    return None


__all__ = ["NOTHING_IN_CALENDAR", "NOTHING_IN_FILE", "NO_HOLIDAY", "READ_NOTES", "read_note"]
