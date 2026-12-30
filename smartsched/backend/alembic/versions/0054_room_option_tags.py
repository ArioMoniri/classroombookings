"""One solver tag per option of a choice feature (P19-T5; app/services/room_needs.py)

A class can ask its room for one option of a choice feature ("Yazılım: JASP" = ``SOFTWARE:JASP``). From now on
``rooms_features.mirror`` writes these tags when a room's values change; this migration writes them once for the
values the rooms have already. Data only: no table or column changes, and nothing to do without a choice feature that
has a solver tag. Works on SQLite and PostgreSQL.

Revision ID: 0054_room_option_tags
Revises: 0053_user_departments
Create Date: 2026-12-26 09:30:00

"""

from __future__ import annotations

import re

from alembic import op
import sqlalchemy as sa


revision = "0054_room_option_tags"
down_revision = "0053_user_departments"
branch_labels = None
depends_on = None

fields = sa.table(
    "room_custom_fields", sa.column("id", sa.Integer), sa.column("type", sa.String), sa.column("solver_tag", sa.String)
)
options = sa.table(
    "room_custom_field_options",
    sa.column("id", sa.Integer),
    sa.column("field_id", sa.Integer),
    sa.column("value", sa.String),
)
values = sa.table(
    "room_custom_field_values",
    sa.column("room_id", sa.Integer),
    sa.column("field_id", sa.Integer),
    sa.column("value", sa.String),
    sa.column("value_json", sa.JSON),
)
rooms = sa.table("rooms", sa.column("id", sa.Integer), sa.column("tags", sa.JSON))


def _tag(base: str, option: str) -> str:
    text = re.sub(r"\s+", " ", option.replace("\xa0", " ").replace("\u200b", "")).strip()
    return f"{base}:{text.replace('İ', 'I').replace('ı', 'I').upper().replace(' ', '_')}"


def upgrade() -> None:
    con = op.get_bind()
    bases = {
        int(i): str(tag)
        for i, kind, tag in con.execute(sa.select(fields.c.id, fields.c.type, fields.c.solver_tag))
        if tag and str(kind or "").strip().upper() in ("SELECT", "MULTISELECT")
    }
    if not bases:
        return
    option_tags = {
        int(i): (int(fid), _tag(bases[int(fid)], str(value or "")))
        for i, fid, value in con.execute(sa.select(options.c.id, options.c.field_id, options.c.value))
        if int(fid) in bases
    }
    chosen: dict[int, list[str]] = {}
    rows = con.execute(
        sa.select(values.c.room_id, values.c.field_id, values.c.value, values.c.value_json)
        .where(values.c.field_id.in_(sorted(bases)))
        .order_by(values.c.field_id)
    )
    for room_id, field_id, value, many in rows:
        for raw in many if isinstance(many, list) else [value]:
            option = option_tags.get(int(raw)) if str(raw or "").isdigit() else None
            if option and option[0] == int(field_id):
                chosen.setdefault(int(room_id), []).append(option[1])
    if not chosen:
        return
    for room_id, tags in con.execute(sa.select(rooms.c.id, rooms.c.tags).where(rooms.c.id.in_(sorted(chosen)))).all():
        new = list(dict.fromkeys([*(tags or []), *chosen[int(room_id)]]))
        if new != list(tags or []):
            con.execute(sa.update(rooms).where(rooms.c.id == room_id).values(tags=new))


def downgrade() -> None:
    con = op.get_bind()
    for room_id, tags in con.execute(sa.select(rooms.c.id, rooms.c.tags)).all():
        kept = [t for t in tags or [] if ":" not in str(t)]
        if len(kept) != len(tags or []):
            con.execute(sa.update(rooms).where(rooms.c.id == room_id).values(tags=kept))
