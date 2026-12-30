"""The login failure cap is shared by all workers (alembic 0055), and an LDAP answer does not tell a disabled or unknown
account by its speed: the directory is asked for every name."""

from __future__ import annotations

from datetime import timedelta

import pytest
from app.core import db as dbmod
from app.core import ratelimit
from app.models import LoginFailure, User
from app.services import admin_password_reset, bookings_ldap
from sqlalchemy import func, select, update

from tests.crbs_env import env  # noqa: F401
from tests.pg_support import pg_server, pg_url  # noqa: F401
from tests.test_crbs_users import FakeDirectory

LOGIN = "/api/v1/auth/login"
WHO = ("203.0.113.7", "Işıl.İnce")


async def _fail(n: int, address: str = WHO[0], name: str = WHO[1]) -> None:
    for _ in range(n):  # a session each, as separate requests on separate workers have
        async with dbmod.get_session_factory()() as s:
            await ratelimit.failure(s, address, name)


async def _wait(address: str = WHO[0], name: str = WHO[1]) -> int:
    async with dbmod.get_session_factory()() as s:
        return await ratelimit.retry_after(s, address, name)


async def _age(seconds: int) -> None:
    async with dbmod.get_session_factory()() as s:
        for row in (await s.execute(select(LoginFailure))).scalars():
            row.at -= timedelta(seconds=seconds)
        await s.commit()


async def _cap_and_window() -> None:
    await _fail(9)
    assert await _wait() == 0
    await _fail(1)
    assert 295 <= await _wait() <= 301
    assert await _wait(name="başka.kişi") == 0 and await _wait("198.51.100.9") == 0  # others are free
    async with dbmod.get_session_factory()() as s:
        rows = (await s.execute(select(LoginFailure))).scalars().all()
        assert len(rows) == 20 and all(len(r.key) == 64 for r in rows)
        assert not any(WHO[0] in r.key or "nce" in r.key for r in rows)  # neither address nor name is stored
        await ratelimit.success(s, *WHO)
    assert await _wait() == 0
    await _fail(40, name="tahmin")  # 50 from the address, whatever the names
    assert await _wait(name="başka.kişi") > 0
    await _age(301)
    assert await _wait(name="başka.kişi") == 0
    await _fail(1)
    async with dbmod.get_session_factory()() as s:  # the old rows went with the next failure
        assert await s.scalar(select(func.count()).select_from(LoginFailure)) == 2


async def test_every_worker_counts_the_same_failures(session):
    await _cap_and_window()


async def test_on_postgresql(pg_url):  # noqa: F811
    dbmod.configure_engine(pg_url)
    try:
        await _cap_and_window()
    finally:
        await dbmod.dispose_engine()


async def test_the_login_uses_it_and_a_success_starts_again(env):  # noqa: F811
    c = env.client
    await env.user("isil.ince@uni.edu.tr", username="isil.ince")
    bad, good = ({"username": "isil.ince", "password": p} for p in ("yanlış-parola", "parola-1234"))
    for _ in range(2):  # 9 failures, a success, 9 failures: never blocked
        assert [(await c.post(LOGIN, json=bad)).status_code for _ in range(9)] == [401] * 9
        assert (await c.post(LOGIN, json=good)).status_code == 200
    assert [(await c.post(LOGIN, json=bad)).status_code for _ in range(11)] == [401] * 10 + [429]
    r = await c.post(LOGIN, json=good)
    assert r.status_code == 429 and 0 < int(r.headers["Retry-After"]) <= 301


async def test_the_operators_password_reset_also_ends_the_wait(session):
    session.add(User(email="yonetici@uni.edu.tr", role="ADMIN", is_active=True))
    await session.commit()
    await _fail(10, name="yonetici@uni.edu.tr")
    await admin_password_reset.reset_admin_password(session, "yonetici@uni.edu.tr")
    assert await _wait(name="yonetici@uni.edu.tr") == 0


@pytest.mark.parametrize("password", ["doğru-parola", "yanlış"])
async def test_the_directory_is_asked_for_disabled_and_unknown_people_too(env, monkeypatch, password):  # noqa: F811
    monkeypatch.setattr(bookings_ldap.ldap3, "Connection", FakeDirectory)
    monkeypatch.setitem(FakeDirectory.people, "yeni.kisi", {"givenName": "Yeni", "sn": "Kişi"})
    FakeDirectory.down, FakeDirectory.binds = False, []
    c = env.client
    cfg = {
        "enabled": True,
        "server": "ldap.uni.edu.tr",
        "port": 389,
        "bind_dn_format": "uid=:user,dc=uni",
        "base_dn": "dc=uni",
        "search_filter": "(uid=:user)",
        "create_users": True,
    }
    assert (await c.put("/api/v1/org/auth/ldap", json=cfg, headers=env.admin)).status_code == 200
    assert (await c.post(LOGIN, json={"username": "ilker.sahin", "password": "doğru-parola"})).status_code == 200
    async with dbmod.get_session_factory()() as s:
        await s.execute(update(User).where(User.username == "ilker.sahin").values(is_active=False, full_name="İ Ş"))
        await s.commit()
    assert (await c.put("/api/v1/org/auth/ldap", json={"create_users": False}, headers=env.admin)).status_code == 200
    FakeDirectory.binds = []
    for name in ("ilker.sahin", "yeni.kisi", "hiç.yok"):
        r = await c.post(LOGIN, json={"username": name, "password": password})
        assert (r.status_code, r.json()["detail"]) == (401, "invalid credentials")
    assert len(FakeDirectory.binds) == 3
    async with dbmod.get_session_factory()() as s:  # nothing of the disabled person was updated, nobody was created
        user = (await s.execute(select(User).where(User.username == "ilker.sahin"))).scalar_one()
        assert user.full_name == "İ Ş" and not user.is_active
        assert (await s.execute(select(User).where(User.username == "yeni.kisi"))).scalar_one_or_none() is None
