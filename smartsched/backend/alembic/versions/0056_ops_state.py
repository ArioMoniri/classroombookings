"""Durable provider cleanup (app/services/calendar_connectors.py)

``calendar_cleanups``: what is left to do at a calendar provider after a connection was removed (delete the pushed
events, revoke the grant). It was a task in memory that a restart lost, also after a KVKK erasure whose provider did
not answer in time. The payload is encrypted and names no person; on PostgreSQL signed-in people's SQL cannot reach
the table. Additive, no backfill. Works on SQLite and PostgreSQL.

Revision ID: 0056_ops_state
Revises: 0055_login_failures
Create Date: 2026-12-30 04:10:00

"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0056_ops_state"
down_revision = "0055_login_failures"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "calendar_cleanups",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("provider", sa.String(length=16), nullable=False),
        sa.Column("payload_enc", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=10), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("next_attempt_at", sa.DateTime(), nullable=False),
        sa.Column("locked_until", sa.DateTime(), nullable=True),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_calendar_cleanups_due", "calendar_cleanups", ["status", "next_attempt_at"])
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE calendar_cleanups ENABLE ROW LEVEL SECURITY")
        op.execute(
            "CREATE POLICY rls_system ON calendar_cleanups AS PERMISSIVE FOR ALL "
            "USING (smartsched_rls_system()) WITH CHECK (smartsched_rls_system())"
        )


def downgrade() -> None:
    op.drop_index("ix_calendar_cleanups_due", table_name="calendar_cleanups")
    op.drop_table("calendar_cleanups")
