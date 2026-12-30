"""Two departments that are one department written twice become one (#359).

#296 stopped the imports from making new doubles; this joins the ones an install already holds. :func:`pairs` finds
them by spelling (:func:`app.importers.normalize.program_spelling`), :func:`preview` counts what hangs on the one that
goes, :func:`merge` moves it to the one that stays, in one transaction.

A department (a ``programs`` row) is referred to in three ways, and each has its list here:

* :data:`COLUMNS`: a column with its id, with or without a foreign key;
* :data:`DOCUMENTS`: a JSON column with its id, or with its canonical name inside a rule (``PROG:<name>:Y1``);
* :data:`SETTINGS`: a setting with its id.

``tests/test_department_merge.py`` reads the metadata and fails when a foreign key to ``programs``, or a plain column
that is named like one, is missing here.

Where both departments have the one thing a department can have once (its priority in a term, its Teams channel, its AI
limit), the kept department's stays. Daytime and evening teaching ("İ.Ö.") are two departments: never proposed, and
refused when chosen by hand. A merge is not undone: afterwards nothing says which class came from which spelling. The
undo of the last import goes with it, because it would bring back rows of a department that is gone.
"""

from __future__ import annotations

import json
from collections import defaultdict
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from typing import Any

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import rls
from app.importers import normalize as n
from app.importers.catalog import remember_alias
from app.models import CatalogAlias, Faculty, ImportJob, Program, Section, User
from app.models.base import Base
from app.services import import_undo
from app.services.events import publish_event

#: ``catalog_aliases.entity`` of a merged department's id: a calendar subscribed under it is served by the kept one
ID_ALIAS = "program_id"


@dataclass(frozen=True)
class Column:
    """A column with a department's id. ``kind``: what the preview counts it as (None: a background record).
    ``only``: the row holds a department's id when this column has this value (else a person's, a room's, ...)."""

    table: str
    column: str
    kind: str | None = None
    only: tuple[str, str] | None = None


PRIORS = Column("learned_priors", "subject_key", "habits", ("subject_type", "program"))
COLUMNS: tuple[Column, ...] = (
    Column("sections", "program_id", "classes"),
    Column("exam_requests", "program_id", "exams"),
    Column("users", "department_id", "people"),
    Column("user_departments", "program_id", "memberships"),
    Column("bookings", "department_id", "bookings"),
    Column("booking_series", "department_id", "series"),
    Column("channel_department_targets", "department_id", "channels"),
    Column("priority_overrides", "subject_id", "priorities", ("subject_type", "program")),
    Column("calendar_feed_tokens", "scope_id", "calendar_links", ("scope_kind", "department_classes")),
    PRIORS,
    Column("learned_observations", "subject_key", None, ("subject_type", "program")),
    Column("suggestion_feedback", "subject_key", None, ("subject_type", "program")),
    Column("calendar_class_revisions", "program_id"),
    Column("program_drafts", "program_id"),
    Column("ai_usage", "department_id"),
    Column("ai_reservations", "department_id"),
    Column("catalog_aliases", "target_id", None, ("entity", "program")),
    Column("catalog_aliases", "target_id", None, ("entity", ID_ALIAS)),
)
#: moved by its own step: two rows for one room become one row with the permissions of both
ROOM_ACL = Column("room_acl", "context_id", "room_permissions", ("context_type", "department"))


@dataclass(frozen=True)
class Document:
    """A JSON column with a department's id or canonical name (:class:`_Rewriter`). ``holds``: read only the rows
    whose text has this (``{id}``: the id), for the big tables."""

    table: str
    column: str
    kind: str | None = None
    holds: str | None = None


DOCUMENTS: tuple[Document, ...] = (
    Document("constraints", "params", "rules"),
    Document("studio_presets", "rules", "rules"),
    Document("studio_presets", "filters", "rules"),
    Document("calendar_connections", "export_scopes", "calendar_links", "department_classes:{id}"),
    Document("oauth_states", "export_scopes", None, "department_classes:{id}"),
    Document("ai_proposal_decisions", "params"),
    Document("schedule_runs", "params", None, "scope_value"),
    Document("imported_snapshots", "values", None, "program_id"),
    Document("calendar_class_revisions", "program_ids", None, "{id}"),
    Document("calendar_class_revisions", "seen", None, "{id}"),
    Document("learned_prior_snapshots", "rows", None, "{id}"),
    Document("learning_versions", "diff", None, "{id}"),
    Document("program_drafts", "payload", None, "program_id"),
)
#: settings with a department's id: JSON documents, except the last (a plain number)
SETTINGS = ("ai.limits", "learning.habit_overrides", "ldap.default_department_id")


class MergeError(Exception):
    def __init__(self, status: int, code: str, message: str, message_tr: str, **extra: Any) -> None:
        super().__init__(message)
        self.status = status
        self.detail = {"code": code, "message": message, "message_en": message, "message_tr": message_tr, **extra}


# --------------------------------------------------------------------------------------------------
# which departments
# --------------------------------------------------------------------------------------------------


def is_evening(p: Program) -> bool:
    """By the mark in the name too: imports before October 2026 did not see "İ.Ö." at the end of a name."""
    return p.is_evening or n.program_spelling(p.name).split()[-1:] == ["io"]


async def _classes(session: AsyncSession, ids: Iterable[int] | None = None) -> dict[int, int]:
    q = sa.select(Section.program_id, sa.func.count(Section.id)).where(Section.program_id.is_not(None))
    if ids is not None:
        q = q.where(Section.program_id.in_(list(ids)))
    return {int(pid): int(c) for pid, c in (await session.execute(q.group_by(Section.program_id))).all() if pid}


async def _briefs(session: AsyncSession, programs: list[Program]) -> dict[int, dict[str, Any]]:
    classes = await _classes(session, [p.id for p in programs])
    faculties = {i: name for i, name in (await session.execute(sa.select(Faculty.id, Faculty.name))).all()}
    return {
        p.id: {
            "id": p.id,
            "name": p.name,
            "classes": classes.get(p.id, 0),
            "faculty": faculties.get(p.faculty_id or 0),
        }
        for p in programs
    }


async def pairs(session: AsyncSession) -> list[dict[str, Any]]:
    """``[{keep, other}]``: departments with one name in two spellings. ``keep`` is the one with more classes (then
    the older one); a third spelling is a second pair with the same ``keep``."""
    groups: dict[tuple[str, bool], list[Program]] = defaultdict(list)
    for p in (await session.execute(sa.select(Program).order_by(Program.id))).scalars():
        key = n.program_spelling(p.name)
        if key:
            groups[(key, is_evening(p))].append(p)
    doubles = [g for g in groups.values() if len(g) > 1]
    briefs = await _briefs(session, [p for g in doubles for p in g])
    out = []
    for g in doubles:
        first, *rest = sorted((briefs[p.id] for p in g), key=lambda b: (-b["classes"], b["id"]))
        out += [{"keep": first, "other": b} for b in rest]
    return sorted(out, key=lambda x: n.tr_casefold(x["keep"]["name"]))


async def options(session: AsyncSession, dep_id: int) -> dict[str, Any]:
    """The department and the ones it may be merged with (daytime with daytime, evening with evening); its other
    spellings come first (``same_name``)."""
    me = await _program(session, dep_id)
    key = n.program_spelling(me.name)
    found = [
        p
        for p in (await session.execute(sa.select(Program).where(Program.id != dep_id))).scalars()
        if is_evening(p) == is_evening(me)
    ]
    briefs = await _briefs(session, [me, *found])
    rows = [{**briefs[p.id], "same_name": n.program_spelling(p.name) == key} for p in found]
    rows.sort(key=lambda b: (not b["same_name"], n.tr_casefold(b["name"])))
    return {"department": briefs[me.id], "options": rows}


async def current_id(session: AsyncSession, dep_id: int) -> int:
    """``dep_id``, or the department it was merged into (the address of a subscribed calendar keeps the old id)."""
    if await session.get(Program, dep_id) is not None:
        return dep_id
    q = sa.select(CatalogAlias.target_id).where(CatalogAlias.entity == ID_ALIAS, CatalogAlias.alias == str(dep_id))
    return (await session.execute(q)).scalar_one_or_none() or dep_id


async def _program(session: AsyncSession, dep_id: int) -> Program:
    p = await session.get(Program, dep_id)
    if p is None:
        raise MergeError(404, "department_not_found", "department not found", "Bölüm bulunamadı.")
    return p


async def _two(session: AsyncSession, keep_id: int, other_id: int) -> tuple[Program, Program]:
    if keep_id == other_id:
        raise MergeError(422, "same_department", "choose another department", "Başka bir bölüm seçin.")
    keep, other = await _program(session, keep_id), await _program(session, other_id)
    if is_evening(keep) != is_evening(other):
        raise MergeError(
            422,
            "evening_and_daytime",
            "daytime and evening teaching are two departments and cannot be merged",
            "Örgün ve ikinci öğretim iki ayrı bölümdür, birleştirilemez.",
        )
    return keep, other


# --------------------------------------------------------------------------------------------------
# the department inside JSON
# --------------------------------------------------------------------------------------------------


class _Rewriter:
    """Rewrites every mention of ``old`` in a JSON value to ``keep``. Mentions are recognised by where they stand
    (a ``program_id``, a rule's ``program`` or ``cohorts``, a learned habit's scope), never by a number alone."""

    def __init__(self, old: Program, keep: Program) -> None:
        self.old_id, self.keep_id = old.id, keep.id
        self.old_key, self.keep_key = old.canonical_name, keep.canonical_name
        self.old_name, self.keep_name = old.name, keep.name

    def _name(self, v: Any) -> Any:
        if isinstance(v, str):
            return self.keep_key if n.program_key(v) == self.old_key else v
        return self._id(v)

    def _id(self, v: Any) -> Any:
        return self.keep_id if isinstance(v, int) and not isinstance(v, bool) and v == self.old_id else v

    def _cohort(self, v: Any) -> Any:
        head, _, year = v.rpartition(":Y") if isinstance(v, str) else ("", "", "")
        return f"PROG:{self.keep_key}:Y{year}" if head.startswith("PROG:") and self._is_old(head[5:]) else v

    def _is_old(self, name: str) -> bool:
        return n.program_key(name) == self.old_key

    def _text(self, v: str) -> str:
        if v == f"department_classes:{self.old_id}":
            return f"department_classes:{self.keep_id}"
        head = f"program|{self.old_id}|"
        return f"program|{self.keep_id}|{v[len(head) :]}" if v.startswith(head) else v

    #: key -> how its value (or each item of its list) is read
    def _reader(self, key: str) -> Callable[[Any], Any] | None:
        if key in ("program", "programs", "match"):
            return self._name
        if key in ("cohort", "cohorts"):
            return self._cohort
        if key in ("program_id", "program_ids", "department_id"):
            return self._id
        return None

    def __call__(self, value: Any, column: str = "") -> Any:
        if isinstance(value, dict):
            return self._dict(value)
        if isinstance(value, list):
            read = self._reader(column)
            out = [read(x) if read and not isinstance(x, dict | list) else self(x) for x in value]
            return out if out == value else _once(out)
        return self._text(value) if isinstance(value, str) else value

    def _dict(self, value: dict[str, Any]) -> dict[str, Any]:
        out: dict[str, Any] = {}
        for k, v in value.items():
            read = self._reader(k)
            new = read(v) if read and not isinstance(v, dict | list) else self(v, k)
            key = self._text(k)
            if key != k and key in value:
                continue  # both have it: the kept department's stays
            out[key] = new
        if out.get("subject_type") == "program" and str(out.get("subject_key")) == str(self.old_id):
            out["subject_key"] = str(self.keep_id)
        if out.get("scope") == "program" and n.tr_casefold(str(out.get("scope_value") or "")) == n.tr_casefold(
            self.old_name
        ):
            out["scope_value"] = self.keep_name  # a what-if run over one department
        return out


def _once(items: list[Any]) -> list[Any]:
    seen: list[Any] = []
    for x in items:
        if x not in seen:
            seen.append(x)
    return seen


# --------------------------------------------------------------------------------------------------
# reading and writing the references
# --------------------------------------------------------------------------------------------------


def _table(name: str) -> sa.Table:
    return Base.metadata.tables[name]


def _holds(c: Column, dep_id: int, table: Any = None) -> sa.ColumnElement[bool]:
    t = _table(c.table) if table is None else table
    col = t.c[c.column]
    cond: sa.ColumnElement[bool] = col == (str(dep_id) if isinstance(col.type, sa.String) else dep_id)
    return sa.and_(cond, t.c[c.only[0]] == c.only[1]) if c.only else cond


async def _count(session: AsyncSession, c: Column, dep_id: int) -> int:
    q = sa.select(sa.func.count()).select_from(_table(c.table)).where(_holds(c, dep_id))
    return int((await session.execute(q)).scalar_one())


async def _changed(
    session: AsyncSession, d: Document, rewrite: _Rewriter
) -> list[tuple[sa.ColumnElement[bool], Any, Any]]:
    """``(row, new value, source)`` of every row of ``d`` that names the department that goes."""
    t = _table(d.table)
    col = t.c[d.column]
    pk = list(t.primary_key.columns)
    source = t.c.source if d.table == "constraints" else sa.null()
    q = sa.select(*pk, col, source.label("_source"))
    if d.holds:
        q = q.where(sa.cast(col, sa.Text).contains(d.holds.format(id=rewrite.old_id), autoescape=True))
    out = []
    for r in (await session.execute(q)).all():
        value = r[len(pk)]
        new = rewrite(value, d.column)
        if new != value:
            out.append((sa.and_(*(c == v for c, v in zip(pk, r, strict=False))), new, r[-1]))
    return out


async def _settings(session: AsyncSession, rewrite: _Rewriter) -> dict[str, str]:
    """key -> new value of the settings that name the department that goes."""
    t = _table("settings")
    rows = (await session.execute(sa.select(t.c.key, t.c.value).where(t.c.key.in_(SETTINGS)))).all()
    out: dict[str, str] = {}
    old, keep = str(rewrite.old_id), str(rewrite.keep_id)
    for key, raw in rows:
        if not raw:
            continue
        if key == "ldap.default_department_id":
            if raw.strip() == old:
                out[key] = keep
            continue
        try:
            value = json.loads(raw)
        except ValueError:
            continue
        new = rewrite(value)
        units = new.get("departments") if key == "ai.limits" and isinstance(new, dict) else None
        if isinstance(units, dict) and old in units:
            moved = {k: v for k, v in units.items() if k != old}
            new = {**new, "departments": {**moved, keep: units.get(keep, units[old])}}
        if new != value:
            out[key] = json.dumps(new, ensure_ascii=False, sort_keys=True)
    return out


async def _what_moves(session: AsyncSession, keep: Program, old: Program) -> dict[str, int]:
    """Per kind, how many rows would move (kinds without a row are left out). Background records are not counted."""
    out: dict[str, int] = defaultdict(int)
    for c in (*COLUMNS, ROOM_ACL):
        if c.kind:
            out[c.kind] += await _count(session, c, old.id)
    s, m = _table("sections"), _table("meeting_requests")
    q = sa.select(sa.func.count(m.c.id)).join(s, s.c.id == m.c.section_id).where(s.c.program_id == old.id)
    out["requests"] = int((await session.execute(q)).scalar_one())
    rewrite = _Rewriter(old, keep)
    for d in DOCUMENTS:
        if d.kind:
            for _, _, source in await _changed(session, d, rewrite):
                out["wishes" if source == "TEACHER" else d.kind] += 1
    out["settings"] = len(await _settings(session, rewrite))
    return {k: v for k, v in out.items() if v}


def _unique_sets(c: Column) -> list[list[str]]:
    """The other columns of each unique key ``c`` is part of."""
    t = _table(c.table)
    keys: list[Any] = [t.primary_key, *(x for x in t.constraints if isinstance(x, sa.UniqueConstraint))]
    keys += [i for i in t.indexes if i.unique]
    return [[x.name for x in k.columns if x.name != c.column] for k in keys if c.column in {x.name for x in k.columns}]


async def _twins(session: AsyncSession, c: Column, old: Program, keep: Program) -> list[tuple[Any, ...]]:
    """``(key of the row that goes, key of the kept department's row)`` where a move would break a unique key."""
    t = _table(c.table)
    a, b = t.alias("gone"), t.alias("kept")
    pk = [x.name for x in t.primary_key.columns]
    out: list[tuple[Any, ...]] = []
    for others in _unique_sets(c):
        q = (
            sa.select(*(a.c[x] for x in pk), *(b.c[x] for x in pk))
            .select_from(a.join(b, sa.and_(*(a.c[x] == b.c[x] for x in others))))
            .where(_holds(c, old.id, a), _holds(c, keep.id, b))
        )
        out += [tuple(r) for r in (await session.execute(q)).all()]
    return [(tuple(r[: len(pk)]), tuple(r[len(pk) :])) for r in out]


async def both(session: AsyncSession, keep: Program, old: Program) -> dict[str, int]:
    """Kinds both departments have where only one can be: the kept department's stays."""
    out: dict[str, int] = {}
    for c in COLUMNS:
        if c.kind in ("channels", "priorities") and (found := await _twins(session, c, old, keep)):
            out[c.kind] = len(found)
    s = _table("settings")
    raw = (await session.execute(sa.select(s.c.value).where(s.c.key == "ai.limits"))).scalar_one_or_none()
    try:
        units = (json.loads(raw) or {}).get("departments") or {} if raw else {}
    except ValueError:
        units = {}
    if str(old.id) in units and str(keep.id) in units:
        out["ai_limits"] = 1
    return out


# --------------------------------------------------------------------------------------------------
# preview and merge
# --------------------------------------------------------------------------------------------------


async def preview(session: AsyncSession, keep_id: int, other_id: int) -> dict[str, Any]:
    """What a merge would do; writes nothing. ``counts`` is sent back as ``expected``."""
    keep, old = await _two(session, keep_id, other_id)
    async with rls.system_scope(session):  # other people's calendar links and bookings move too
        briefs = await _briefs(session, [keep, old])
        return {
            "keep": briefs[keep.id],
            "other": briefs[old.id],
            "counts": await _what_moves(session, keep, old),
            "both": await both(session, keep, old),
        }


async def merge(
    session: AsyncSession, actor: User | None, keep_id: int, other_id: int, expected: dict[str, int]
) -> dict[str, Any]:
    """Move everything of ``other_id`` to ``keep_id``, remove ``other_id``, commit. :class:`MergeError` 409
    ``counts_changed`` (with the new preview) when the counts are not the ``expected`` ones."""
    async with rls.system_scope(session):
        out = await _merge(session, actor, keep_id, other_id, expected)
    await session.commit()
    session.expire_all()
    return out


async def _merge(
    session: AsyncSession, actor: User | None, keep_id: int, other_id: int, expected: dict[str, int]
) -> dict[str, Any]:
    # the lock holds back whoever is about to write a reference to one of the two (PostgreSQL checks the foreign key
    # with a lock on the same row); in one order, so two merges cannot wait for each other
    q = sa.select(Program.id).where(Program.id.in_((keep_id, other_id))).order_by(Program.id).with_for_update()
    await session.execute(q)
    keep, old = await _two(session, keep_id, other_id)
    busy = sa.select(ImportJob.id).where(ImportJob.status.in_(("QUEUED", "RUNNING"))).limit(1)
    if (await session.execute(busy)).first():
        raise MergeError(
            409,
            "import_running",
            "an import is running; merge the departments when it is done",
            "Bir içe aktarma sürüyor. Bittikten sonra birleştirin.",
        )
    now = await preview(session, keep.id, old.id)
    if now["counts"] != {k: v for k, v in expected.items() if v}:
        raise MergeError(
            409,
            "counts_changed",
            "the numbers changed since they were counted; check the new numbers",
            "Sayılar bu arada değişti. Yeni sayılara bakıp yeniden onaylayın.",
            preview=now,
        )
    rewrite = _Rewriter(old, keep)
    records = await _move_documents(session, rewrite)
    await _join_room_permissions(session, old, keep)
    for c in COLUMNS:
        records += await _move_column(session, c, old, keep)
    ud, u = _table("user_departments"), _table("users")
    own = sa.select(u.c.id).where(u.c.department_id == keep.id)
    await session.execute(sa.delete(ud).where(ud.c.program_id == keep.id, ud.c.user_id.in_(own)))
    await _finish(session, old, keep)
    await publish_event(
        session,
        "department.merge",
        "department",
        keep.id,
        before={"merged_name": now["other"]["name"], "merged_id": other_id},
        after={"name": keep.name, **{f"moved_{k}": v for k, v in now["counts"].items()}, "moved_records": records},
        actor=actor,
    )
    return {"id": keep_id, "name": now["keep"]["name"], "merged": now["other"], "counts": now["counts"]}


async def _move_column(session: AsyncSession, c: Column, old: Program, keep: Program) -> int:
    """Point the column at ``keep``; the background rows moved. A row the kept department already has is removed, and
    what refers to it follows (a decision about a learned habit, a notice in a channel's queue)."""
    t = _table(c.table)
    pk = list(t.primary_key.columns)
    for gone, kept in await _twins(session, c, old, keep):
        if len(pk) == 1:
            for other in Base.metadata.tables.values():
                for col in other.columns:
                    if any(f.column is pk[0] for f in col.foreign_keys):
                        await session.execute(sa.update(other).where(col == gone[0]).values({col.name: kept[0]}))
        await session.execute(sa.delete(t).where(*(x == v for x, v in zip(pk, gone, strict=True))))
    value = str(keep.id) if isinstance(t.c[c.column].type, sa.String) else keep.id
    res = await session.execute(sa.update(t).where(_holds(c, old.id)).values({c.column: value}))
    return 0 if c.kind else int(getattr(res, "rowcount", 0) or 0)


async def _move_documents(session: AsyncSession, rewrite: _Rewriter) -> int:
    background = 0
    for d in DOCUMENTS:
        t = _table(d.table)
        if d.table == "learned_prior_snapshots":
            background += await _move_snapshots(session, d, rewrite)
            continue
        for row, new, _ in await _changed(session, d, rewrite):
            await session.execute(sa.update(t).where(row).values({d.column: new}))
            background += 0 if d.kind else 1
    s = _table("settings")
    for key, text in (await _settings(session, rewrite)).items():
        await session.execute(sa.update(s).where(s.c.key == key).values(value=text))
    return background


async def _move_snapshots(session: AsyncSession, d: Document, rewrite: _Rewriter) -> int:
    """The learned habits a version keeps ("Bu sürüme dön"): one row per habit, under the id its row has after the
    merge, so that going back to the version writes no second one."""
    from app.services.learning_versions import checksum

    old, keep = await session.get(Program, rewrite.old_id), await session.get(Program, rewrite.keep_id)
    assert old is not None and keep is not None
    new_id = {gone[0]: kept[0] for gone, kept in await _twins(session, PRIORS, old, keep)}
    t, v = _table(d.table), _table("learning_versions")
    changed = 0
    q = sa.select(t.c.version_id, t.c.rows).where(sa.cast(t.c.rows, sa.Text).contains(str(old.id)))
    for vid, rows in (await session.execute(q)).all():
        out: dict[tuple[Any, ...], Any] = {}
        for r in sorted(rows or [], key=lambda r: r.get("subject_key") == str(old.id)):  # the kept one's first
            r = rewrite(r)
            r = {**r, "id": new_id.get(r.get("id"), r.get("id"))}
            out.setdefault(tuple(r.get(k) for k in ("subject_type", "subject_key", "attribute", "value")), r)
        kept_rows = sorted(out.values(), key=lambda r: r.get("id") or 0)
        if kept_rows != rows:
            await session.execute(sa.update(t).where(t.c.version_id == vid).values(rows=kept_rows))
            await session.execute(sa.update(v).where(v.c.id == vid).values(checksum=checksum(kept_rows)))
            changed += 1
    return changed


async def _join_room_permissions(session: AsyncSession, old: Program, keep: Program) -> None:
    acl, perm = _table("room_acl"), _table("room_acl_permissions")
    a, b = acl.alias("gone"), acl.alias("kept")
    same = sa.and_(a.c.entity_type == b.c.entity_type, a.c.entity_id == b.c.entity_id)
    q = sa.select(a.c.id, sa.func.min(b.c.id)).select_from(a.join(b, same))
    q = q.where(_holds(ROOM_ACL, old.id, a), _holds(ROOM_ACL, keep.id, b)).group_by(a.c.id)
    for gone, kept in (await session.execute(q)).all():
        has = sa.select(perm.c.permission_id).where(perm.c.acl_id == kept).scalar_subquery()
        more = sa.select(sa.literal(kept), perm.c.permission_id).where(
            perm.c.acl_id == gone, perm.c.permission_id.not_in(has)
        )
        await session.execute(sa.insert(perm).from_select(["acl_id", "permission_id"], more))
        await session.execute(sa.delete(perm).where(perm.c.acl_id == gone))
        await session.execute(sa.delete(acl).where(acl.c.id == gone))
    await session.execute(sa.update(acl).where(_holds(ROOM_ACL, old.id)).values(context_id=keep.id))


async def _finish(session: AsyncSession, old: Program, keep: Program) -> None:
    """The kept row takes what it lacks from the other, the other goes, its name and its id lead to the kept one."""
    from app.services import learning

    p = _table("programs")
    fills = {
        k: getattr(old, k)
        for k in ("faculty_id", "description", "icon", "legacy_crbs_department_id")
        if getattr(keep, k) is None and getattr(old, k) is not None
    }
    values = {
        **fills,
        "is_evening": is_evening(keep),
        "archived": keep.archived and old.archived,  # live classes do not hang on an archived department
    }
    spelling, gone = old.canonical_name, old.id
    await session.execute(sa.update(p).where(p.c.id == keep.id).values(**values))
    await session.execute(sa.delete(p).where(p.c.id == gone))
    session.expunge(old)
    await session.refresh(keep)
    await remember_alias(session, "program", spelling, keep.id)  # RF-06: the next import maps the old spelling here
    alias = _table("catalog_aliases")
    mine = (alias.c.entity == ID_ALIAS, alias.c.alias == str(gone))
    await session.execute(sa.delete(alias).where(*mine))  # SQLite may give the id of a removed row again
    session.add(CatalogAlias(entity=ID_ALIAS, alias=str(gone), target_id=keep.id))
    await import_undo.forget(session)
    learned = sa.select(_table(PRIORS.table).c.term_id).where(_holds(PRIORS, keep.id)).distinct()
    for term_id in (await session.execute(learned)).scalars().all():
        await learning.forget_fresh(session, term_id)  # the next look counts the evidence of both together
    await session.flush()


__all__ = [
    "COLUMNS",
    "DOCUMENTS",
    "ROOM_ACL",
    "SETTINGS",
    "MergeError",
    "current_id",
    "merge",
    "options",
    "pairs",
    "preview",
]
