"""Undo of the last workbook import (ROADMAP RF-13; app/services/import_undo.py)

``import_undo`` holds the journal of the most recent workbook import: per row the values before it and what it wrote.
One journal at a time: the next import replaces it, an undo removes it. Additive, no backfill (imports made before
this migration cannot be undone). Works on SQLite and PostgreSQL.

Revision ID: 0052_import_undo
Revises: 0051_rls_links
Create Date: 2026-12-25 23:40:00

"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0052_import_undo"
down_revision = "0051_rls_links"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "import_undo",
        sa.Column("job_id", sa.Integer(), sa.ForeignKey("import_jobs.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("created", sa.Integer(), nullable=False),
        sa.Column("updated", sa.Integer(), nullable=False),
        sa.Column("deleted", sa.Integer(), nullable=False),
        sa.Column("changes", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("import_undo")
