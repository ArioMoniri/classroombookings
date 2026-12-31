"""The personal data download reads for a second or two and then writes one audit row. When another request had written
meanwhile, SQLite refused that row at once, however long the busy wait: a transaction that began as a reader cannot
write over a newer state ("database is locked", browser test loop-r1-laneD 2)."""

from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest
import pytest_asyncio
from app.core import db as core_db
from app.models import AuditEvent, Base, DsrRequest, Setting, User
from app.models.base import utcnow
from app.services import kvkk
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker


@pytest_asyncio.fixture
async def engine(tmp_path: Path) -> AsyncIterator[AsyncEngine]:
    eng = core_db._make_engine(f"sqlite+aiosqlite:///{tmp_path / 'export.db'}")
    async with eng.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield eng
    await eng.dispose()


async def test_a_write_by_somebody_else_during_the_export_does_not_stop_it(
    engine: AsyncEngine, monkeypatch: pytest.MonkeyPatch
) -> None:
    factory = async_sessionmaker(engine, expire_on_commit=False)
    now = utcnow()
    async with factory() as s:
        user = User(email="p@example.edu.tr", username="p", full_name="P", role="TEACHER", password_hash="x")
        s.add(user)
        await s.flush()
        s.add(
            DsrRequest(
                user_id=user.id, kind="export", status="DONE", due_at=now, download_expires_at=now + timedelta(days=1)
            )
        )
        await s.commit()

    async def export_data(session: AsyncSession, _user: User) -> dict[str, Any]:
        # as the learned suggestions do: a savepoint that opens the transaction with a read and is rolled back
        nested = await session.begin_nested()
        await session.execute(select(User))
        async with factory() as other:
            other.add(Setting(key="somebody.else", value="1", is_secret=False))
            await other.commit()
        await nested.rollback()
        return {"profile": []}

    monkeypatch.setattr(kvkk, "export_data", export_data)
    async with factory() as s:
        me = (await s.execute(select(User))).scalar_one()
        req = (await s.execute(select(DsrRequest))).scalar_one()
        assert (await kvkk.export_zip(s, me, req.id)).startswith(b"PK")
        await s.commit()
        n = select(func.count()).select_from(AuditEvent).where(AuditEvent.action == "kvkk.dsr_download")
        assert (await s.execute(n)).scalar_one() == 1
