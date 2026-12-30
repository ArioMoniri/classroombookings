"""The cross-border transfer register (KVKK Art. 9; W3E-04): one entry per AI provider and per messaging channel.

An entry says where the recipient processes the data, on which mechanism it goes there, whether the recipient agreed
to keep nothing (zero data retention) or how long it keeps it, and, for a standard contract, when it was signed and
notified to the Board. Personal data goes to a recipient only while its entry is complete (:func:`missing` is empty):
:func:`app.ai.gateway.transfer_ok` for the AI providers, ``ChannelConfig.missing`` for the channels.

The product fills in nothing: a field nobody answered stays missing, and ``zdr`` is unanswered, yes or no.
"""

from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Any

from pydantic import BaseModel, Field, field_validator

MECHANISMS = ("adequacy", "standard_contract", "binding_rules", "explicit_consent", "incidental", "domestic")
#: the entry's fields in the order the admin pages ask for them
FIELDS = ("kvkk_mechanism", "region", "zdr", "retention", "contract_date", "notification_date")


class TransferIn(BaseModel):
    """An entry as an administrator types it; it replaces the stored one."""

    region: str | None = Field(default=None, max_length=64)
    #: zero data retention agreed with the recipient; null = not answered
    zdr: bool | None = None
    retention: str | None = Field(default=None, max_length=200)
    kvkk_mechanism: str | None = Field(default=None, max_length=40)
    contract_date: str | None = Field(default=None, max_length=20)
    notification_date: str | None = Field(default=None, max_length=20)
    note: str | None = Field(default=None, max_length=500)

    @field_validator("*", mode="before")
    @classmethod
    def _blank_is_empty(cls, value: Any) -> Any:
        return (value.strip() or None) if isinstance(value, str) else value

    @field_validator("contract_date", "notification_date")
    @classmethod
    def _iso_day(cls, value: str | None) -> str | None:
        return date.fromisoformat(value).isoformat() if value else None


def known_mechanism(value: Any) -> bool:
    return value in (None, "", "none", *MECHANISMS)


def entry(body: TransferIn, user_id: int) -> dict[str, Any]:
    """What is stored: the answered fields, who recorded them and when."""
    out = {k: v for k, v in body.model_dump().items() if v not in (None, "")}
    return {**out, "recorded_by": user_id, "recorded_at": datetime.now(UTC).isoformat(timespec="seconds")}


def missing(record: dict[str, Any] | None) -> list[str]:
    """The fields that still have to be filled in; empty = complete."""
    r = record or {}
    out: list[str] = []
    if r.get("kvkk_mechanism") not in MECHANISMS:
        out.append("kvkk_mechanism")
    if not r.get("region"):
        out.append("region")
    if not isinstance(r.get("zdr"), bool):
        out.append("zdr")
    if r.get("zdr") is not True and not r.get("retention"):  # nothing is kept under zero data retention
        out.append("retention")
    if r.get("kvkk_mechanism") == "standard_contract":
        out += [k for k in ("contract_date", "notification_date") if not r.get(k)]
    return out


__all__ = ["FIELDS", "MECHANISMS", "TransferIn", "entry", "known_mechanism", "missing"]
