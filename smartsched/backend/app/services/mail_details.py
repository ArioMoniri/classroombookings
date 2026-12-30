"""The details card of a queued e-mail (docs/design/v3/emails.md §5.4): room, date, period and request number.

``notification_outbox.details`` (alembic 0061) keeps only the facts of the card, read from ``Notice.data``: the room,
the dates, the periods and the request number. No name, note, reason or address is stored there: the card says nothing
the mail's own text does not say, and the column holds no personal data beyond the row it sits in. The rows are worded
when the mail is sent, in its reader's language."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from app.services.channels import text as ctext

FACTS = ("room", "dates", "periods")
_PERIOD_KEYS = ("name", "start", "end", "start_period", "end_period")


def facts(data: Mapping[str, Any] | None) -> dict[str, Any] | None:
    """What the outbox stores of a notice's ``data``; ``None`` when it does not name one room with its dates."""
    data = data or {}
    dates, periods = data.get("dates"), data.get("periods")
    # several rooms in one submission: the mail's text lists each of them with its own times
    if not data.get("room") or not isinstance(dates, list) or not dates or len(data.get("rooms") or []) > 1:
        return None
    out: dict[str, Any] = {
        "room": str(data["room"])[:120],
        "dates": [str(d)[:10] for d in dates],
        "periods": [{k: p.get(k) for k in _PERIOD_KEYS} for p in periods or [] if isinstance(p, Mapping)],
    }
    ids = data.get("request_ids") or []
    if isinstance(data.get("request_id"), int) and len(ids) <= 1:
        out["request_id"] = data["request_id"]
    return out


def rows(details: Mapping[str, Any] | None, lang: str, strings: Mapping[str, str]) -> list[tuple[str, str]]:
    """``[("Derslik", "A 102"), ("Tarih", "19.02.2026"), ("Ders saati", "P1 08:30-09:10"), ("Talep no", "#7")]``."""
    if not details:
        return []
    when = ctext.what_label({"dates": details.get("dates")}, lang)
    span = ctext.what_label({"periods": details.get("periods")}, lang)
    number = details.get("request_id")
    date_key = "dates" if len(details.get("dates") or []) > 1 else "date"
    pairs = [
        ("room", str(details.get("room") or "")),
        (date_key, when),
        ("period", span),
        ("request_no", f"#{number}" if number else ""),
    ]
    return [(strings[f"layout.row.{key}"], value) for key, value in pairs if value]
