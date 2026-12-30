"""Transfer register entry of a notification channel (W3E-04; app/services/transfer_register.py)

``notify_channel_configs.transfer``: where the channel's provider processes the data, the KVKK mechanism, zero data
retention and the dates of a standard contract. Null = not filled in, and a channel without a complete entry sends
nothing. Additive, no backfill: the product enters no legal fact.

Revision ID: 0058_channel_transfer
Revises: 0057_booking_waits
Create Date: 2026-12-30 12:00:00

"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0058_channel_transfer"
down_revision = "0057_booking_waits"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("notify_channel_configs", sa.Column("transfer", sa.JSON(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("notify_channel_configs") as batch:
        batch.drop_column("transfer")
