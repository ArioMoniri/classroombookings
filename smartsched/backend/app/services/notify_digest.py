"""The periodic digest (notification hub A3): one summary a day or a week for each person who asked for it.

Off by default; the choice is ``Preferences.digest`` (``off`` / ``daily`` / ``weekly``) next to the switches of
:mod:`app.services.notify_dispatch`. From :data:`HOUR` institution time (weekly: on Mondays) the reminder worker
collects what lies ahead and what was missed: the person's own bookings of the day (weekly: of the next seven days)
and the bell's unread notices since the last digest. Nothing to say, nothing sent. Each notice still goes out on its
own as before; a person who wants only the digest by e-mail switches the single e-mails off.

It goes to the app and to e-mail (their master switches apply), never to a linked address, and it waits for the end of
the person's quiet hours like any other notice. A period is worked through once (the user setting :data:`LAST_KEY` and
the delivery ledger); a server that was down until :data:`LATEST` skips it.
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_session_factory
from app.models import Booking, InAppNotification, Setting, User
from app.models.base import utcnow
from app.models.booking import BOOKED
from app.services import notify_dispatch as nd
from app.services.bookings_settings import get_user_value, set_user_value

log = logging.getLogger(__name__)

LAST_KEY = "digest_last"  # settings row user.<id>.digest_last: the last period worked through
HOUR = 8  # institution time
LATEST = 12
MAX_ROWS = 10  # of each kind; the rest is a count


def period(every: str, now: datetime) -> str:
    """``daily:2026-02-18`` or ``weekly:2026-W08``: the ledger key of a digest."""
    if every == "weekly":
        year, week, _day = now.isocalendar()
        return f"weekly:{year}-W{week:02d}"
    return f"daily:{now.date().isoformat()}"


def is_due(every: str, now: datetime) -> bool:
    return HOUR <= now.hour < LATEST and (every == "daily" or (every == "weekly" and now.isoweekday() == 1))


async def chosen(session: AsyncSession, user_id: int, every: str) -> None:
    """The person changed the choice: the first digest is the next one, not one for a morning that has begun."""
    from app.services import bookings as bsvc

    now = await bsvc.now_local(session)
    if every != "off" and now.hour >= HOUR:
        await set_user_value(session, user_id, LAST_KEY, period(every, now))


async def _subscribers(session: AsyncSession) -> list[tuple[int, str]]:
    q = select(Setting.key, Setting.value).where(
        Setting.key.like(f"user.%.{nd.PREFS_KEY}"), Setting.value.like('%"digest"%')
    )
    out = []
    for key, value in (await session.execute(q)).all():
        every = nd.Preferences.parse(value).digest
        uid = key.split(".")[1]
        if every != "off" and uid.isdigit():
            out.append((int(uid), every))
    return sorted(out)


async def send(session: AsyncSession, user: User, every: str, now: datetime) -> bool:
    """Send ``user`` the digest of the period that holds at ``now`` (institution time); whether there was one."""
    from app.services import bookings_i18n, mail_senders
    from app.services.bookings_notify import _describe

    days = 7 if every == "weekly" else 1
    lang = await mail_senders._lang(session, user)
    fmt = await bookings_i18n.formatter(session, lang)
    words = ("Rezervasyon", "Okunmadı", "ve {n} tane daha") if lang == "tr" else ("Booking", "Unread", "and {n} more")
    mine = (
        Booking.user_id == user.id,
        Booking.status == BOOKED,
        Booking.date >= now.date(),
        Booking.date < now.date() + timedelta(days=days),
    )
    missed = (
        InAppNotification.user_id == user.id,
        InAppNotification.read_at.is_(None),
        InAppNotification.kind != nd.DIGEST_EVENT,
        InAppNotification.created_at >= utcnow() - timedelta(days=days),
    )
    n_booked = (await session.execute(select(func.count(Booking.id)).where(*mine))).scalar_one()
    n_missed = (await session.execute(select(func.count(InAppNotification.id)).where(*missed))).scalar_one()
    if not n_booked and not n_missed:
        return False
    items: list[str] = []
    q = select(Booking).where(*mine).order_by(Booking.date, Booking.start_period, Booking.id).limit(MAX_ROWS)
    for b in (await session.execute(q)).scalars().all():
        items.append(f"{words[0]}: {await _describe(session, b, fmt)}")
    if n_booked > MAX_ROWS:
        items.append(f"{words[0]}: {words[2].format(n=n_booked - MAX_ROWS)}")
    titles = select(InAppNotification.title).where(*missed).order_by(InAppNotification.id.desc()).limit(MAX_ROWS)
    items += [f"{words[1]}: {title}" for title in (await session.execute(titles)).scalars()]
    if n_missed > MAX_ROWS:
        items.append(f"{words[1]}: {words[2].format(n=n_missed - MAX_ROWS)}")
    out = await mail_senders.send(
        session,
        user,
        event=nd.DIGEST_EVENT,
        key=f"digest:{period(every, now)}",
        kind="notification_digest",
        link="/my-bookings",
        locale=lang,
        every=every,
        bookings=n_booked,
        unread=n_missed,
        items=items,
    )
    return mail_senders._delivered_any(out)


async def sweep_once() -> int:
    """Send the digests that are due, one transaction per person; the number sent."""
    from app.services import bookings as bsvc

    async with get_session_factory()() as session:
        now = await bsvc.now_local(session)
        due = [(uid, every) for uid, every in await _subscribers(session) if is_due(every, now)]
    sent = 0
    for uid, every in due:
        try:
            async with get_session_factory()() as session:
                key = period(every, now)
                user = await session.get(User, uid)
                if user is None or not user.is_active or await get_user_value(session, uid, LAST_KEY) == key:
                    continue
                sent += await send(session, user, every, now)
                await set_user_value(session, uid, LAST_KEY, key)
                await session.commit()
        except Exception:  # noqa: BLE001 - one person's digest never stops the others'
            log.exception("digest failed for user %s", uid)
    return sent
