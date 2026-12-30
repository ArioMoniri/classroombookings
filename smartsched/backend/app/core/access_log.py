"""Tokens that are part of an address stay out of uvicorn's access log: subscription feeds
(``/calendar/feeds/<token>/…``, ``/ics/<token>/…``) and the signed links of e-mails (``/mail/off/<token>``,
``/mail/calendar/<token>.ics``). Whoever reads a log must not be able to open them. nginx does not log these addresses
at all (deploy/nginx/default.conf)."""

from __future__ import annotations

import logging
import re

_TOKEN = re.compile(r"(/api/v1/(?:mail/(?:off|calendar)|calendar/feeds(?=/[^/]+/[^?]*\.ics)|ics)/)[^/?]+")


def without_token(path: str) -> str:
    return _TOKEN.sub(r"\1***", path)


class _HideTokens(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        # uvicorn logs '%s - "%s %s HTTP/%s" %d' with (client, method, path with query, version, status)
        if isinstance(record.args, tuple):
            record.args = tuple(without_token(a) if isinstance(a, str) else a for a in record.args)
        return True


_FILTER = _HideTokens()


def install() -> None:
    """uvicorn configures its loggers before it imports the application, in every worker, so the filter stays."""
    logging.getLogger("uvicorn.access").addFilter(_FILTER)  # adding the same filter twice adds it once
