"""User theme (flow-loop round 3, #54: the appearance choice follows the account)

``users.theme`` (nullable ``String(16)``): ``system`` / ``light`` / ``dark``, or null when the person has not chosen
(the apps read null as ``system``). ``PUT /auth/profile`` writes it next to ``language``; ``GET /auth/profile``
returns it so a second device renders the same appearance. Additive, no backfill. Works on SQLite (batch mode)
and PostgreSQL.

Revision ID: 0050_user_theme
Revises: 0049_room_owner_faculty
Create Date: 2026-12-23 10:00:00

"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0050_user_theme"
down_revision = "0049_room_owner_faculty"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("theme", sa.String(length=16), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.drop_column("theme")
