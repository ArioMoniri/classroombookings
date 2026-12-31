"""Provider cleanup after a calendar was disconnected or its person erased is a durable job (alembic 0056): it survives a
restart, is tried again while the provider does not answer, and its row says nothing about the person."""

from __future__ import annotations

import asyncio
from datetime import timedelta
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from app.core import db as dbmod
from app.core import rls
from app.models import AuditEvent, CalendarCleanup, CalendarConnection, CalendarEventLink
from app.models.base import utcnow
from app.services import calendar_connectors as svc
from app.workers import integrations as worker
from sqlalchemy import delete, select, text

from tests.crbs_env import env  # noqa: F401
from tests.integrations_support import client_factory
from tests.pg_support import pg_server, pg_url  # noqa: F401
from tests.test_consent_gates import _erase, _google_connected, _rows


async def _jobs() -> list[CalendarCleanup]:
    async with dbmod.get_session_factory()() as s:
        return list((await s.execute(select(CalendarCleanup))).scalars())


def down(method: str, part: str, status: int = 503) -> tuple[str, str, httpx.Response]:
    return (method, part, httpx.Response(status, json={"error": {"code": status, "message": "Backend Error"}}))


async def _disconnected(env, monkeypatch, *failures):  # noqa: F811
    fake, uid, who = await _google_connected(env, monkeypatch, "ismail.isik@uni.edu.tr", "İsmail Işık")
    fake.fail_next += failures
    r = await env.client.delete("/api/v1/calendar/connectors/google", headers=who)
    assert r.status_code == 204, r.text
    await worker.wait_idle()
    return fake, uid, who


async def test_the_rest_of_an_erasure_survives_a_restart(env, monkeypatch):  # noqa: F811
    fake, uid, who = await _google_connected(env, monkeypatch, "ismail.isik@uni.edu.tr", "İsmail Işık")

    async def silent(_req: httpx.Request) -> httpx.Response:
        await asyncio.sleep(5)
        raise AssertionError("cancelled before")

    monkeypatch.setattr(svc, "WAIT_CLEANUP_S", 0.1)
    monkeypatch.setattr(svc, "http_client", client_factory(silent))
    monkeypatch.setattr(worker, "schedule_drain", lambda delay=0.0: None)  # the process stops right after the commit
    result = await _erase(env, who)
    assert result["calendar"][0]["revoke"] == "queued" and len(fake.events) == 1
    (job,) = await _jobs()
    assert job.status == "PENDING" and await _rows(uid) == {"connections": 0, "links": 0, "feeds": 0}
    assert all(
        x not in f"{job.payload_enc} {job.last_error}" for x in ("primary", "1//0gLk", "ismail", str(job.id) * 9)
    )

    # another worker had taken it and died: its lease ends, the timer knows when
    async with dbmod.get_session_factory()() as s:
        assert await worker.claim(s, CalendarCleanup, job.id, utcnow())
    assert await svc.drain_cleanups(utcnow(), 10) == 0
    due = await svc.next_cleanup_due()
    assert due is not None and timedelta(minutes=4) < due - utcnow() <= worker.LEASE
    monkeypatch.setattr(svc, "http_client", client_factory(fake))
    assert await svc.drain_cleanups(due + timedelta(seconds=1), 10) == 1
    assert fake.events == {} and len(fake.calls("POST", "oauth2.googleapis.com/revoke")) == 1
    assert await _jobs() == [] and await svc.next_cleanup_due() is None


async def test_a_provider_that_is_down_is_asked_again_and_the_grant_goes_last(env, monkeypatch):  # noqa: F811
    fake, _uid, _who = await _disconnected(env, monkeypatch, down("DELETE", "/events/"))
    (job,) = await _jobs()
    assert (job.attempts, job.status) == (1, "PENDING") and "503" in (job.last_error or "")
    assert len(fake.events) == 1 and fake.calls("POST", "oauth2.googleapis.com/revoke") == []  # still needed
    fake.fail_next.append(down("POST", "oauth2.googleapis.com/revoke"))
    await svc.drain_cleanups(utcnow() + timedelta(minutes=2), 10)
    assert fake.events == {} and (await _jobs())[0].attempts == 2
    deletes = len(fake.calls("DELETE", "/events/"))
    await svc.drain_cleanups(utcnow() + timedelta(hours=1), 10)
    assert len(fake.calls("DELETE", "/events/")) == deletes  # only the revoke was left
    assert len(fake.calls("POST", "oauth2.googleapis.com/revoke")) == 2 and await _jobs() == []


async def test_after_the_last_attempt_it_is_given_up_with_an_audit_row(env, monkeypatch):  # noqa: F811
    fake, _uid, _who = await _disconnected(env, monkeypatch, *[down("DELETE", "/events/")] * worker.MAX_ATTEMPTS)
    now = utcnow()
    for _ in range(worker.MAX_ATTEMPTS):
        now += timedelta(hours=7)
        await svc.drain_cleanups(now, 10)
    assert await _jobs() == []  # no credentials are kept
    assert len(fake.calls("POST", "oauth2.googleapis.com/revoke")) == 1  # the grant is revoked all the same
    async with dbmod.get_session_factory()() as s:
        q = select(AuditEvent).where(AuditEvent.action == "calendar.cleanup_failed")
        ev = (await s.execute(q)).scalar_one()
    assert ev.after["events_failed"] == 1 and ev.after["revoke"] == "done" and "ismail" not in str(ev.after).lower()


async def test_a_late_revoke_does_not_end_a_new_connection(env, monkeypatch):  # noqa: F811
    from app.models import CalendarConnection

    fake, uid, _who = await _disconnected(env, monkeypatch, down("DELETE", "/events/"))
    async with dbmod.get_session_factory()() as s:
        s.add(CalendarConnection(user_id=uid, provider="google", access_token_enc=None))
        await s.commit()
    await svc.drain_cleanups(utcnow() + timedelta(minutes=2), 10)
    assert fake.events == {} and fake.calls("POST", "oauth2.googleapis.com/revoke") == [] and await _jobs() == []


@pytest.mark.parametrize("how", ["request", "system"])
async def test_postgresql_closes_the_table_to_signed_in_people(pg_url, how):  # noqa: F811
    dbmod.configure_engine(pg_url)
    try:
        async with dbmod.get_session_factory()() as s:
            if how == "request":
                s.info[rls.INFO_KEY] = rls.RlsContext(
                    1, "ADMIN", frozenset({"setup.users", "setup.settings"}), system=False
                )
            work = svc._Cleanup(svc.PROVIDERS["google"], svc.CalendarConnection(provider="google"), None, [("c", "e")])
            await svc._queue_cleanup(s, work)
            seen = (await s.execute(text("select count(*) from calendar_cleanups"))).scalar_one()
            assert seen == (0 if how == "request" else 1)
            await s.commit()
        assert len(await _jobs()) == 1
    finally:
        await dbmod.dispose_engine()


async def test_rows_committed_while_the_timer_is_set_are_not_left_waiting(monkeypatch):
    """The end of a drain asks for the next due time; a wake-up that arrived meanwhile was lost until the timer."""
    drains, asked = [], []

    async def drained(now=None, limit=200):  # type: ignore[no-untyped-def]
        drains.append(1)
        return 0

    async def due_later():  # type: ignore[no-untyped-def]
        if not asked:
            asked.append(1)
            worker.schedule_drain()  # another request commits its rows now
        return None

    monkeypatch.setattr(worker, "drain", drained)
    monkeypatch.setattr(worker, "_next_due_fns", lambda: [due_later])
    worker.schedule_drain()
    await worker.wait_idle()
    assert len(drains) == 2


async def test_a_released_savepoint_does_not_start_the_work_before_the_commit(session, monkeypatch):
    """The erasure writes on in savepoints after it queued the cleanup."""
    kicks: list[str] = []
    monkeypatch.setattr(worker, "schedule_drain", lambda delay=0.0: kicks.append("kick"))
    await session.execute(text("SELECT 1"))
    worker.kick_after_commit(session)
    async with session.begin_nested():
        await session.execute(text("SELECT 1"))
    with pytest.raises(ValueError, match="x"):
        async with session.begin_nested():
            raise ValueError("x")
    assert kicks == []
    await session.commit()
    assert kicks == ["kick"]
    await session.commit()
    worker.kick_after_commit(session)
    await session.execute(text("SELECT 1"))
    await session.rollback()
    await session.commit()
    assert kicks == ["kick"]  # what was rolled back needs no drain


async def test_a_full_sync_pushes_its_bookings_in_the_same_run(env, monkeypatch):  # noqa: F811
    """Its booking jobs are due a moment after the pass started: they waited for the timer (or for luck)."""
    fake, uid, _ = await _google_connected(env, monkeypatch, "ismail.isik@uni.edu.tr", "İsmail Işık")
    async with dbmod.get_session_factory()() as s:
        conn = (await s.scalars(select(CalendarConnection).where(CalendarConnection.user_id == uid))).one()
        await s.execute(delete(CalendarEventLink).where(CalendarEventLink.connection_id == conn.id))
        fake.events.clear()
        assert await svc.queue_full_sync(s, conn) == 1
        await s.commit()
    await worker.wait_idle()
    assert len(fake.events) == 1


async def _reconnect(env, fake, who, *, scopes=("my_bookings",), works: bool = True) -> str:  # noqa: F811
    """'Daha az izinle yeniden bağlan' through the provider's page; returns where the browser lands."""
    r = await env.client.post(
        "/api/v1/calendar/connectors/google/connect",
        json={"return_path": "/profile", "scopes": list(scopes)},
        headers=who,
    )
    assert r.status_code == 200, r.text
    q = {k: v[0] for k, v in parse_qs(urlsplit(r.json()["authorize_url"]).query).items()}
    if works:
        fake.codes["4/0Ayeniden"] = q["code_challenge"]
    cb = await env.client.get(
        "/api/v1/calendar/connectors/google/callback", params={"code": "4/0Ayeniden", "state": q["state"]}
    )
    assert cb.status_code == 302, cb.text
    await worker.wait_idle()
    return str(cb.headers["location"])


async def _connection(uid: int) -> CalendarConnection:
    async with dbmod.get_session_factory()() as s:
        return (await s.scalars(select(CalendarConnection).where(CalendarConnection.user_id == uid))).one()


async def test_a_failed_reconnect_with_fewer_permissions_leaves_the_old_one_working(env, monkeypatch):  # noqa: F811
    fake, uid, who = await _google_connected(env, monkeypatch, "ismail.isik@uni.edu.tr", "İsmail Işık")
    before = await _connection(uid)
    assert "calendar=error" in await _reconnect(env, fake, who, works=False)
    after = await _connection(uid)
    assert (after.id, after.status, after.owned_calendar) == (before.id, "ACTIVE", False)
    assert len(fake.events) == 1 and await _jobs() == []
    assert fake.calls("POST", "oauth2.googleapis.com/revoke") == []


async def test_a_reconnect_the_institution_refuses_does_not_end_the_grant_in_use(env, monkeypatch):  # noqa: F811
    fake, uid, who = await _google_connected(env, monkeypatch, "ismail.isik@uni.edu.tr", "İsmail Işık")

    async def nobody(*_a, **_k):
        return svc.Verdict(None, "uni.edu.tr")

    monkeypatch.setattr(svc, "verify_account", nobody)
    assert "account_not_verified" in await _reconnect(env, fake, who)
    assert (await _connection(uid)).status == "ACTIVE" and len(fake.events) == 1
    assert fake.calls("POST", "oauth2.googleapis.com/revoke") == []  # Google knows one grant per person


async def test_a_reconnect_with_fewer_permissions_replaces_the_old_one_and_keeps_the_grant(env, monkeypatch):  # noqa: F811
    fake, uid, who = await _google_connected(env, monkeypatch, "ismail.isik@uni.edu.tr", "İsmail Işık")
    old = await _connection(uid)
    assert "calendar=connected" in await _reconnect(env, fake, who)
    new = await _connection(uid)
    assert not old.owned_calendar and new.owned_calendar and new.export_scopes == ["my_bookings"]
    exchanged = [x for x in fake.calls("POST", "oauth2.googleapis.com/token") if b"authorization_code" in x.content][-1]
    first_delete = fake.calls("DELETE", "/events/")[0]
    assert fake.requests.index(exchanged) < fake.requests.index(first_delete)  # nothing goes before the new one works
    assert fake.calls("POST", "oauth2.googleapis.com/revoke") == [] and await _jobs() == []


async def test_the_grant_of_another_account_is_still_given_back(env, monkeypatch):  # noqa: F811
    fake, uid, who = await _google_connected(env, monkeypatch, "ismail.isik@uni.edu.tr", "İsmail Işık")
    async with dbmod.get_session_factory()() as s:
        conn = (await s.scalars(select(CalendarConnection).where(CalendarConnection.user_id == uid))).one()
        conn.account_subject = "another-google-account"
        await s.commit()
    assert "calendar=connected" in await _reconnect(env, fake, who)
    assert len(fake.calls("POST", "oauth2.googleapis.com/revoke")) == 1
