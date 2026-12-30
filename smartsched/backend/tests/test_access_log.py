"""Addresses that carry a token reach uvicorn's access log without it (app/core/access_log.py)."""

from __future__ import annotations

import logging

import app.main  # noqa: F401  (installs the filter)
import pytest
from uvicorn.logging import AccessFormatter


def _line(path: str) -> str:
    log = logging.getLogger("uvicorn.access")
    record = log.makeRecord(
        log.name, logging.INFO, __file__, 1, '%s - "%s %s HTTP/%s" %d', ("127.0.0.1:1", "GET", path, "1.1", 200), None
    )
    assert log.filter(record)
    return AccessFormatter('%(client_addr)s "%(request_line)s" %(status_code)s', use_colors=False).format(record)


@pytest.mark.parametrize(
    ("path", "logged"),
    [
        ("/api/v1/mail/off/u.7.booking.created.TOKENMAC", "/api/v1/mail/off/***"),
        ("/api/v1/mail/calendar/c.7.12.TOKENMAC.ics", "/api/v1/mail/calendar/***"),
        ("/api/v1/calendar/feeds/TOKENMAC/room/4.ics?x=1", "/api/v1/calendar/feeds/***/room/4.ics?x=1"),
        ("/api/v1/ics/TOKENMAC/user.ics", "/api/v1/ics/***/user.ics"),
    ],
)
def test_tokens_in_addresses_are_not_logged(path: str, logged: str):
    assert f'"GET {logged} HTTP/1.1" 200' in _line(path) and "TOKENMAC" not in _line(path)


def test_other_addresses_stay_readable():
    for path in ("/api/v1/mail/settings", "/api/v1/calendar/feeds/options", "/api/v1/bookings/12?week=3"):
        assert path in _line(path)
