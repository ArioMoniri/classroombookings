"""Undo of the last workbook import (ROADMAP RF-13).

While an import runs, :class:`Journal` notes every row it touches (flush events and bulk statements) with the row's
values from before. When the import is done, :func:`store` adds the values it left behind and keeps the result as the
``import_undo`` row of the job, replacing the previous import's: only the last import can be undone.

:func:`undo` puts the old values back, removes the rows the import created and brings back the ones it deleted, in one
transaction. It changes nothing and raises :class:`UndoBlocked` with the rows in the way when somebody worked on the
imported data since:

* ``changed``: a value the import wrote was edited afterwards (the edit would be lost);
* ``removed``: a row the import updated was deleted afterwards;
* ``in_use``: a row the import created is used by a later row (a timetable, a booking, a rule, ...).
"""

from __future__ import annotations

import hashlib
import json
from collections import defaultdict
from collections.abc import Iterable, Iterator
from datetime import date, datetime, time
from decimal import Decimal
from typing import Any

import sqlalchemy as sa
from sqlalchemy import event, inspect
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import ORMExecuteState, Session

from app.core import rls
from app.models import ImportJob, User
from app.models.base import Base, utcnow
from app.models.system import ImportUndo
from app.services import audit

WORKBOOK_KINDS = ("planning-list", "exam-list", "weekly-grid", "room-master")
#: bookkeeping of the import itself: never restored
IGNORED = frozenset(
    {
        "import_jobs",
        "import_undo",
        "audit_events",
        "term_locks",
        "notification_outbox",
        "inapp_notifications",
        "notification_deliveries",
        "channel_deliveries",
        "webhook_deliveries",
        "calendar_sync_jobs",
        "calendar_event_revisions",
        "calendar_class_revisions",
    }
)
#: an import that moved bookings (a room merge) told people about it: putting it back is a booking change, not an undo
BOOKING_TABLES = frozenset({"bookings", "booking_slots", "booking_series"})
#: columns that move without an edit
VOLATILE = frozenset({"updated_at"})
#: JSON lists of room ids (no foreign key protects them)
ROOM_LISTS = (
    ("assignments", "room_ids"),
    ("meeting_requests", "requested_room_ids"),
    ("meeting_requests", "definitive_room_ids"),
    ("exam_requests", "requested_room_ids"),
    ("exam_requests", "definitive_room_ids"),
)
MAX_BLOCKED = 50
_CHUNK = 400
_LABELS = ("display_name", "display_code", "course_code", "full_name", "name", "label", "code", "kind", "alias")

Key = tuple[Any, ...]


class UndoBlocked(Exception):
    """The import cannot be undone. ``code`` says why; ``blocked`` names the rows, ``total`` counts them."""

    def __init__(self, code: str, blocked: list[dict[str, Any]] | None = None) -> None:
        super().__init__(code)
        self.code = code
        self.total = len(blocked or [])
        self.blocked = (blocked or [])[:MAX_BLOCKED]


# --------------------------------------------------------------------------------------------------
# rows as JSON
# --------------------------------------------------------------------------------------------------


def _encode(v: Any) -> Any:
    if isinstance(v, (datetime, date, time)):
        return v.isoformat()
    if isinstance(v, Decimal):
        return str(v)
    return v


def _decode(column: sa.Column[Any], v: Any) -> Any:
    if v is None:
        return sa.null()  # a plain None would be written into a JSON column as the JSON value null
    if not isinstance(v, str):
        return v
    t = column.type
    if isinstance(t, sa.DateTime):
        return datetime.fromisoformat(v)
    if isinstance(t, sa.Date):
        return date.fromisoformat(v)
    if isinstance(t, sa.Time):
        return time.fromisoformat(v)
    if isinstance(t, sa.Numeric) and not isinstance(t, sa.Float):
        return Decimal(v)
    return v


def _digest(row: dict[str, Any]) -> str:
    kept = {k: v for k, v in row.items() if k not in VOLATILE}
    return hashlib.sha256(json.dumps(kept, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def _table(name: str) -> sa.Table:
    return Base.metadata.tables[name]


def _pk(table: sa.Table) -> list[sa.Column[Any]]:
    return list(table.primary_key.columns)


def _chunks(items: Iterable[Any]) -> Iterator[list[Any]]:
    listed = list(items)
    for i in range(0, len(listed), _CHUNK):
        yield listed[i : i + _CHUNK]


def _where(table: sa.Table, keys: list[Key]) -> sa.ColumnElement[bool]:
    cols = _pk(table)
    if len(cols) == 1:
        return cols[0].in_([_decode(cols[0], k[0]) for k in keys])
    return sa.or_(*(sa.and_(*(c == _decode(c, v) for c, v in zip(cols, k, strict=True))) for k in keys))


def _read(conn: sa.Connection, name: str, keys: Iterable[Key]) -> dict[Key, dict[str, Any]]:
    """The rows as the database has them now, encoded, by primary key."""
    table = _table(name)
    names = [c.name for c in _pk(table)]
    out: dict[Key, dict[str, Any]] = {}
    for part in _chunks(keys):
        for r in conn.execute(sa.select(table).where(_where(table, part))).mappings():
            row = {k: _encode(v) for k, v in r.items()}
            out[tuple(row[n] for n in names)] = row
    return out


def _label(row: dict[str, Any]) -> str | None:
    return next((str(row[k])[:120] for k in _LABELS if row.get(k) not in (None, "")), None)


# --------------------------------------------------------------------------------------------------
# recording
# --------------------------------------------------------------------------------------------------


class Journal:
    """The rows one session touches: ``before[table][key]`` is the row before the import, ``None`` = it was new."""

    def __init__(self) -> None:
        self.before: dict[str, dict[Key, dict[str, Any] | None]] = defaultdict(dict)
        self._new: list[Any] = []

    def attach(self, session: AsyncSession) -> Journal:
        sync = session.sync_session
        event.listen(sync, "before_flush", self._before_flush)
        event.listen(sync, "after_flush", self._after_flush)
        event.listen(sync, "do_orm_execute", self._bulk)
        return self

    def detach(self, session: AsyncSession) -> None:
        sync = session.sync_session
        event.remove(sync, "before_flush", self._before_flush)
        event.remove(sync, "after_flush", self._after_flush)
        event.remove(sync, "do_orm_execute", self._bulk)

    @staticmethod
    def _ident(obj: Any) -> tuple[str, Key] | None:
        mapper = inspect(obj).mapper
        name = getattr(mapper.local_table, "name", None)
        if name is None or name in IGNORED:
            return None
        key = tuple(_encode(v) for v in mapper.primary_key_from_instance(obj))
        return None if any(v is None for v in key) else (str(name), key)

    def _note(self, conn: sa.Connection, wanted: dict[str, set[Key]]) -> None:
        for name, keys in wanted.items():
            seen = self.before[name]
            todo = [k for k in keys if k not in seen]
            if todo:
                found = _read(conn, name, todo)
                seen.update({k: found.get(k) for k in todo})

    def _before_flush(self, session: Session, _ctx: Any, _instances: Any) -> None:
        wanted: dict[str, set[Key]] = defaultdict(set)
        for obj in (*session.dirty, *session.deleted):
            ident = self._ident(obj)
            if ident is not None:
                wanted[ident[0]].add(ident[1])
        self._note(session.connection(), wanted)
        self._new.extend(session.new)

    def _after_flush(self, _session: Session, _ctx: Any) -> None:
        for obj in self._new:
            ident = self._ident(obj)
            if ident is not None:
                self.before[ident[0]].setdefault(ident[1], None)
        self._new.clear()

    def _bulk(self, state: ORMExecuteState) -> None:
        if not (state.is_update or state.is_delete):
            return
        stmt: Any = state.statement
        table = stmt.table
        if table.name in IGNORED:
            return
        conn = state.session.connection()
        q = sa.select(*_pk(table))
        if stmt.whereclause is not None:
            q = q.where(stmt.whereclause)
        keys = {tuple(_encode(v) for v in r) for r in conn.execute(q)}
        self._note(conn, {table.name: keys})

    def changes(self, conn: sa.Connection) -> list[dict[str, Any]]:
        """The net change per row: ``create`` (its fingerprint), ``update`` (only the changed columns) or ``delete``
        (the whole old row)."""
        out: list[dict[str, Any]] = []
        for name, rows in self.before.items():
            after = _read(conn, name, rows)
            for key, old in rows.items():
                new = after.get(key)
                if old is None and new is None:
                    continue
                entry: dict[str, Any] = {"t": name, "k": list(key), "label": _label(new or old or {})}
                if old is None:
                    assert new is not None
                    out.append({**entry, "op": "create", "digest": _digest(new)})
                elif new is None:
                    out.append({**entry, "op": "delete", "before": old})
                else:
                    diff = [c for c in old if old[c] != new.get(c) and c not in VOLATILE]
                    if diff:
                        entry |= {
                            "op": "update",
                            "before": {c: old[c] for c in diff},
                            "after": {c: new[c] for c in diff},
                        }
                        out.append(entry)
        return out


async def store(session: AsyncSession, job_id: int, journal: Journal) -> None:
    """Keep ``journal`` as the undo of ``job_id`` (and drop the previous import's). Commits."""
    changes = await (await session.connection()).run_sync(journal.changes)
    counts = {op: sum(1 for c in changes if c["op"] == op) for op in ("create", "update", "delete")}
    await session.execute(sa.delete(ImportUndo))
    session.add(
        ImportUndo(
            job_id=job_id,
            created=counts["create"],
            updated=counts["update"],
            deleted=counts["delete"],
            changes=changes,
        )
    )
    await session.commit()


async def forget(session: AsyncSession) -> None:
    """Drop the journal: an import that cannot be undone ran on top of it (CRBS, council), or a person was erased."""
    await session.execute(sa.delete(ImportUndo))


async def available(session: AsyncSession) -> tuple[int, dict[str, int]] | None:
    """``(job id, counts)`` of the import that can be undone now."""
    row = (
        await session.execute(
            sa.select(ImportUndo.job_id, ImportUndo.created, ImportUndo.updated, ImportUndo.deleted)
            .order_by(ImportUndo.job_id.desc())
            .limit(1)
        )
    ).first()
    return None if row is None else (row[0], {"created": row[1], "updated": row[2], "deleted": row[3]})


# --------------------------------------------------------------------------------------------------
# undoing
# --------------------------------------------------------------------------------------------------


def _blocked(entry: dict[str, Any], reason: str, **more: Any) -> dict[str, Any]:
    key = entry["k"]
    return {
        "entity": entry["t"],
        "id": key[0] if len(key) == 1 else ":".join(map(str, key)),
        "label": entry.get("label"),
        "reason": reason,
        **more,
    }


def _later_edits(conn: sa.Connection, by_table: dict[str, list[dict[str, Any]]]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for name, entries in by_table.items():
        now = _read(conn, name, [tuple(e["k"]) for e in entries])
        for e in entries:
            row = now.get(tuple(e["k"]))
            if e["op"] == "create":
                if row is not None and _digest(row) != e["digest"]:
                    out.append(_blocked(e, "changed"))
            elif e["op"] == "update":
                if row is None:
                    out.append(_blocked(e, "removed"))
                else:
                    fields = [c for c, v in e["after"].items() if row.get(c) != v]
                    if fields:
                        out.append(_blocked(e, "changed", fields=fields))
            elif row is not None:
                out.append(_blocked(e, "changed"))
    return out


def _later_uses(conn: sa.Connection, by_table: dict[str, list[dict[str, Any]]]) -> list[dict[str, Any]]:
    """Rows from after the import that point at a row it created (they would be deleted or emptied with it)."""
    created = {t: {tuple(e["k"]): e for e in es if e["op"] == "create"} for t, es in by_table.items()}
    restored = {t: {tuple(e["k"]): e["before"] for e in es if e["op"] == "update"} for t, es in by_table.items()}
    out: list[dict[str, Any]] = []

    def check(table: sa.Table, column: sa.Column[Any], target: str, ids: set[Any]) -> None:
        pk = _pk(table)
        many = isinstance(column.type, sa.JSON)
        parts = [None] if many else list(_chunks(ids))
        for part in parts:
            q = sa.select(*pk, column.label("_ref"))
            if part is not None:
                q = q.where(column.in_(part))
            for r in conn.execute(q):
                key = tuple(_encode(v) for v in r[:-1])
                if key in created.get(table.name, {}) or column.name in restored.get(table.name, {}).get(key, {}):
                    continue  # goes away, or gets its old value back
                refs = r[-1] if many and isinstance(r[-1], list) else [r[-1]]
                for ref in refs:
                    hit = created[target].get((ref,)) if ref in ids else None
                    if hit is not None:
                        out.append(_blocked(hit, "in_use", used_by=table.name))

    for target, rows in created.items():
        ids = {k[0] for k in rows if len(k) == 1}
        if not ids:
            continue
        pk_name = _pk(_table(target))[0].name
        for table in Base.metadata.sorted_tables:
            if table.name in IGNORED:
                continue
            for column in table.columns:
                if any(f.column.table.name == target and f.column.name == pk_name for f in column.foreign_keys):
                    check(table, column, target, ids)
        if target == "rooms":
            for name, col in ROOM_LISTS:
                check(_table(name), _table(name).c[col], target, ids)
    return out


def _apply(conn: sa.Connection, by_table: dict[str, list[dict[str, Any]]]) -> None:
    order = [t.name for t in Base.metadata.sorted_tables if t.name in by_table]
    for name in order:
        table = _table(name)
        for e in by_table[name]:
            if e["op"] == "update":
                values = {c: _decode(table.c[c], v) for c, v in e["before"].items()}
                conn.execute(sa.update(table).where(_where(table, [tuple(e["k"])])).values(values))
    for name in reversed(order):
        table = _table(name)
        for part in _chunks(tuple(e["k"]) for e in by_table[name] if e["op"] == "create"):
            conn.execute(sa.delete(table).where(_where(table, part)))
    for name in order:
        table = _table(name)
        for e in by_table[name]:
            if e["op"] == "delete":
                values = {c: _decode(table.c[c], v) for c, v in e["before"].items()}
                conn.execute(sa.insert(table).values(values))


async def undo(session: AsyncSession, job: ImportJob, actor: User | None) -> dict[str, int]:
    """Take ``job`` back and commit; the counts of removed / restored rows. :class:`UndoBlocked` changes nothing."""
    row = await session.get(ImportUndo, job.id)
    if row is None:
        raise UndoBlocked("not_last_import")
    if (await session.execute(sa.select(ImportJob.id).where(ImportJob.status.in_(("QUEUED", "RUNNING"))))).first():
        raise UndoBlocked("import_running")
    by_table: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for entry in row.changes:
        by_table[entry["t"]].append(entry)
    if BOOKING_TABLES & by_table.keys():
        raise UndoBlocked("bookings_moved")
    counts = {"removed": row.created, "restored": row.updated + row.deleted}
    # As system: row security hides other people's rows from the check (a room selection, a wish), but not from the
    # foreign keys, so the delete would take them along unseen. The caller checked the permission; the refusal names
    # the imported row and the kind of thing that uses it, never the person.
    async with rls.system_scope(session):
        conn = await session.connection()
        in_the_way = await conn.run_sync(lambda c: _later_edits(c, by_table) + _later_uses(c, by_table))
        if in_the_way:
            unique = {(b["entity"], b["id"], b["reason"], b.get("used_by")): b for b in in_the_way}
            raise UndoBlocked("later_edits", list(unique.values()))
        try:
            await conn.run_sync(lambda c: _apply(c, by_table))
        except IntegrityError as exc:
            await session.rollback()
            raise UndoBlocked("later_edits") from exc
    await session.delete(row)
    job.summary = {**(job.summary or {}), "undone_at": utcnow().isoformat(timespec="seconds"), "undone": counts}
    await audit.record(
        session,
        "import.undo",
        "import_job",
        job.id,
        after={"kind": job.kind, "filename": job.filename, "term_code": job.term_code, **counts},
        actor=actor,
    )
    await session.commit()
    session.expire_all()
    return counts


__all__ = ["WORKBOOK_KINDS", "Journal", "UndoBlocked", "available", "forget", "store", "undo"]
