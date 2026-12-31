"""Further departments of an account (academician needs Q11; app/services/department_scope.py)

``users.department_id`` names one programme, but a department secretary usually serves several (the Turkish and English
programme, the evening one). ``user_departments`` holds the others; only the ``planning.department`` permission reads
it. Additive, no backfill. Works on SQLite and PostgreSQL.

Revision ID: 0053_user_departments
Revises: 0052_import_undo
Create Date: 2026-12-25 23:50:00

"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0053_user_departments"
down_revision = "0052_import_undo"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "user_departments",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("program_id", sa.Integer(), sa.ForeignKey("programs.id", ondelete="CASCADE"), primary_key=True),
    )
    op.create_index("ix_user_departments_program_id", "user_departments", ["program_id"])


def downgrade() -> None:
    op.drop_index("ix_user_departments_program_id", table_name="user_departments")
    op.drop_table("user_departments")
