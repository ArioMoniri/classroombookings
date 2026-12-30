"""A complete entry of the transfer register for tests (W3E-04): without one no personal data leaves."""

from __future__ import annotations

from typing import Any

#: test values only; the product itself never fills in an entry
ENTRY: dict[str, Any] = {
    "kvkk_mechanism": "standard_contract",
    "region": "test-region",
    "zdr": False,
    "retention": "30 test days",
    "contract_date": "2026-01-05",
    "notification_date": "2026-01-07",
}


async def allow_transfer(session, provider: str = "anthropic") -> None:  # type: ignore[no-untyped-def]
    from app.ai import gateway as gw

    await gw.put_json(session, f"ai.provider.{provider}.transfer", ENTRY)
    await session.commit()  # as settings_service.set_value does with the key
