"""Failed logins, counted for all workers (app/core/ratelimit.py)

The login limiter kept its counts in each worker's memory, so two workers allowed twice the attempts and a restart
forgot them. ``login_failures`` holds one row per failure and key for five minutes; the key is a keyed hash of the
client address (and name), never the values. Additive, no backfill. Works on SQLite and PostgreSQL.

Revision ID: 0055_login_failures
Revises: 0058_channel_transfer
Create Date: 2026-12-30 03:30:00

"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0055_login_failures"
down_revision = "0058_channel_transfer"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "login_failures",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("key", sa.String(length=64), nullable=False),
        sa.Column("at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_login_failures_key_at", "login_failures", ["key", "at"])
    op.create_index("ix_login_failures_at", "login_failures", ["at"])


def downgrade() -> None:
    op.drop_index("ix_login_failures_at", table_name="login_failures")
    op.drop_index("ix_login_failures_key_at", table_name="login_failures")
    op.drop_table("login_failures")
