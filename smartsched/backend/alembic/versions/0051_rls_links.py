"""Row-level security on the link tables (ROADMAP "R4, R5"; docs/SECURITY.md §4, app/core/rls.py)

Adds the tables 0035 left out to the same per-user fence: ``calendar_connections`` (encrypted OAuth tokens),
``user_channels`` / ``channel_link_codes`` (phone numbers, chat ids), ``notice_acks`` and ``multi_bookings`` with its
slots. The helper functions and the ``smartsched_rls`` role are those of 0035. The administrators let in are the ones
the API already serves: ``setup.users`` (data requests: export and erase) and, for calendar connections and channel
addresses, ``setup.settings`` (the integrations pages count, re-queue and remove them).

SQLite: nothing to do, the upgrade and the downgrade are no-ops.

Revision ID: 0051_rls_links
Revises: 0050_user_theme
Create Date: 2026-12-25 23:30:00

"""

from __future__ import annotations

from alembic import op


revision = "0051_rls_links"
down_revision = "0050_user_theme"
branch_labels = None
depends_on = None


def _owner_or(*perms: str) -> str:
    listed = ", ".join(f"'{p}'" for p in perms)
    return f"smartsched_rls_system() OR user_id = smartsched_rls_uid() OR smartsched_rls_any(ARRAY[{listed}]::text[])"


#: (table, policy name, USING = WITH CHECK expression)
POLICIES: tuple[tuple[str, str, str], ...] = (
    ("calendar_connections", "rls_owner", _owner_or("setup.users", "setup.settings")),
    ("user_channels", "rls_owner", _owner_or("setup.users", "setup.settings")),
    ("channel_link_codes", "rls_owner", _owner_or("setup.users")),
    ("notice_acks", "rls_owner", _owner_or("setup.users")),
    ("multi_bookings", "rls_owner", _owner_or("setup.users")),
    # a slot has no person of its own: it is visible with its selection (the sub-select runs under that policy)
    (
        "multi_booking_slots",
        "rls_parent",
        "smartsched_rls_system() OR EXISTS (SELECT 1 FROM multi_bookings m WHERE m.id = mb_id)",
    ),
)


def upgrade() -> None:
    if op.get_bind().dialect.name != "postgresql":
        return
    for table, name, using in POLICIES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"CREATE POLICY {name} ON {table} AS PERMISSIVE FOR ALL USING ({using}) WITH CHECK ({using})")


def downgrade() -> None:
    if op.get_bind().dialect.name != "postgresql":
        return
    for table, name, _using in reversed(POLICIES):
        op.execute(f"DROP POLICY IF EXISTS {name} ON {table}")
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
