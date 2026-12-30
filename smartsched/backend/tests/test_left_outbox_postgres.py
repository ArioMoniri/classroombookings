"""Alembic 0061 on PostgreSQL: the details column of the outbox, there and back, with a queued row kept. Skipped
without a local PostgreSQL or ``TEST_POSTGRES_URL`` (tests/pg_support.py)."""

from __future__ import annotations

from alembic import command
from sqlalchemy import create_engine, inspect, text

from tests.pg_support import pg_server, pg_url  # noqa: F401
from tests.test_crbs_migration import _run

INS = (
    "insert into notification_outbox (kind, subject, body, status, attempts, created_at{col}) "
    "values ('approval_requested', 'Konu', 'Metin', 'PENDING', 0, now(){val})"
)


def test_0061_round_trip_on_postgres(pg_url):  # noqa: F811
    eng = create_engine(pg_url)

    def has_details() -> bool:
        return "details" in {c["name"] for c in inspect(eng).get_columns("notification_outbox")}

    try:
        assert has_details()
        with eng.begin() as c:
            c.execute(text(INS.format(col=", details", val=', \'{"room": "A 102"}\'')))
            assert c.execute(text("select details ->> 'room' from notification_outbox")).scalar_one() == "A 102"
        _run(pg_url, command.downgrade, "0060_request_source_ref")
        assert not has_details()
        with eng.begin() as c:
            c.execute(text(INS.format(col="", val="")))
        _run(pg_url, command.upgrade, "head")
        with eng.connect() as c:
            assert c.execute(text("select body, details from notification_outbox")).all() == [("Metin", None)] * 2
    finally:
        eng.dispose()
