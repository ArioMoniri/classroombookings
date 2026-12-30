"""Where a class or exam was read: ``source_ref`` = {file, sheet, row} (L450)

Written by every import. Rows imported before keep ``NULL``: the class panel then shows the last import job's file, as
until now. Additive, no backfill.

Revision ID: 0060_request_source_ref
Revises: 0058_channel_transfer
Create Date: 2026-12-30 07:00:00

"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0060_request_source_ref"
down_revision = "0058_channel_transfer"
branch_labels = None
depends_on = None

TABLES = ("meeting_requests", "exam_requests")


def upgrade() -> None:
    for table in TABLES:
        op.add_column(table, sa.Column("source_ref", sa.JSON(), nullable=True))


def downgrade() -> None:
    for table in TABLES:
        with op.batch_alter_table(table) as batch:
            batch.drop_column("source_ref")
