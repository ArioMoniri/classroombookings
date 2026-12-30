"""The details card of queued e-mails: ``notification_outbox.details`` (room, dates, periods, request number)

Read from the notice when the mail is queued and worded when it is sent (``app/services/mail_details.py``). No name or
note is stored. Rows queued before keep ``NULL``: they go out without the card, as until now. Additive, no backfill.

Revision ID: 0061_outbox_details
Revises: 0060_request_source_ref
Create Date: 2026-12-30 18:00:00

"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0061_outbox_details"
down_revision = "0060_request_source_ref"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("notification_outbox", sa.Column("details", sa.JSON(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("notification_outbox") as batch:
        batch.drop_column("details")
