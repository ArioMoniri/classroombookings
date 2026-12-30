"""Login failure limiter (review MINOR 5): too many failed logins for one identifier from one client address, or from
one address overall, within a window answer 429 until the window passes.

The failures are rows of ``login_failures`` (alembic 0055), so every worker counts the same ones and a restart forgets
none. A row holds a keyed hash of the address and name, never the values, and goes with the first failure after its
window. Attempts that run at the same moment may each pass the check before one of them is counted: the cap is exact
to within the number of parallel requests, which is enough against guessing.
"""

from __future__ import annotations

import hashlib
import hmac
from datetime import timedelta

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models import LoginFailure
from app.models.base import utcnow

WINDOW_S = 300
MAX_PER_IDENTIFIER = 10
MAX_PER_ADDRESS = 50


def _key(text: str) -> str:
    return hmac.new(get_settings().app_secret.encode(), f"login-failure:{text}".encode(), hashlib.sha256).hexdigest()


def address_key(address: str) -> str:
    return _key(f"ip:{address}")


def identifier_key(address: str, identifier: str) -> str:
    return _key(f"id:{address}|{identifier.strip().casefold()}")


async def retry_after(session: AsyncSession, address: str, identifier: str) -> int:
    """Seconds until the next attempt is allowed (0 = allowed now)."""
    now = utcnow()
    waits = [0]
    for key, cap in (
        (identifier_key(address, identifier), MAX_PER_IDENTIFIER),
        (address_key(address), MAX_PER_ADDRESS),
    ):
        # the cap-th newest failure in the window: when it leaves, one attempt is free again
        at = await session.scalar(
            select(LoginFailure.at)
            .where(LoginFailure.key == key, LoginFailure.at > now - timedelta(seconds=WINDOW_S))
            .order_by(LoginFailure.at.desc())
            .offset(cap - 1)
            .limit(1)
        )
        if at is not None:
            waits.append(int(WINDOW_S - (now - at).total_seconds()) + 1)
    return max(waits)


async def failure(session: AsyncSession, address: str, identifier: str) -> None:
    """Count one failed login. Whatever the refused login left unsaved in ``session`` is dropped."""
    await session.rollback()
    now = utcnow()
    await session.execute(delete(LoginFailure).where(LoginFailure.at <= now - timedelta(seconds=WINDOW_S)))
    session.add_all(LoginFailure(key=k, at=now) for k in (identifier_key(address, identifier), address_key(address)))
    await session.commit()


async def success(session: AsyncSession, address: str, identifier: str) -> None:
    await session.execute(delete(LoginFailure).where(LoginFailure.key == identifier_key(address, identifier)))
    await session.commit()
