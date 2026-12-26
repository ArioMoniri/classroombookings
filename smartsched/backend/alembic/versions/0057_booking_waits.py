"""Waiting list of full booking slots (W3E-23; app/services/booking_waits.py)

One row = one person waiting for one slot: a room, or any room that fits the search. ``offered_*`` and ``offer_until``
hold the running offer. Rows go when the offer runs out, the slot starts, or the person books or leaves. On PostgreSQL
the same per-user fence as ``multi_bookings`` (0051_rls_links): the owner, ``setup.users`` (data requests) and the
background jobs. Additive, no backfill.

Revision ID: 0057_booking_waits
Revises: 0053_user_departments
Create Date: 2026-12-26 12:00:00

"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0057_booking_waits"
down_revision = "0053_user_departments"
branch_labels = None
depends_on = None

OWNER = (
    "smartsched_rls_system() OR user_id = smartsched_rls_uid() OR smartsched_rls_any(ARRAY['setup.users']::text[])"
)


def upgrade() -> None:
    op.create_table(
        "booking_waits",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("term_id", sa.Integer(), sa.ForeignKey("terms.id", ondelete="CASCADE"), nullable=False),
        sa.Column("room_id", sa.Integer(), sa.ForeignKey("rooms.id", ondelete="CASCADE"), nullable=True),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("start_period", sa.Integer(), nullable=False),
        sa.Column("end_period", sa.Integer(), nullable=False),
        sa.Column("headcount", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("features", sa.JSON(), nullable=True),
        sa.Column("buildings", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("offered_room_id", sa.Integer(), sa.ForeignKey("rooms.id", ondelete="SET NULL"), nullable=True),
        sa.Column("offered_at", sa.DateTime(), nullable=True),
        sa.Column("offer_until", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_booking_waits_user_id", "booking_waits", ["user_id"])
    op.create_index("ix_booking_waits_date", "booking_waits", ["date"])
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE booking_waits ENABLE ROW LEVEL SECURITY")
        op.execute(
            "CREATE POLICY rls_owner ON booking_waits AS PERMISSIVE FOR ALL "
            f"USING ({OWNER}) WITH CHECK ({OWNER})"
        )


def downgrade() -> None:
    if op.get_bind().dialect.name == "postgresql":
        op.execute("DROP POLICY IF EXISTS rls_owner ON booking_waits")
    op.drop_index("ix_booking_waits_date", table_name="booking_waits")
    op.drop_index("ix_booking_waits_user_id", table_name="booking_waits")
    op.drop_table("booking_waits")
