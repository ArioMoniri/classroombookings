"""Settings, users, import jobs."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, utcnow


class Setting(Base):
    __tablename__ = "settings"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[str | None] = mapped_column(Text, nullable=True)  # encrypted when is_secret
    is_secret: Mapped[bool] = mapped_column(Boolean, default=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    #: optional since CRBS parity (CRBS users may have only a username); unique when present
    email: Mapped[str | None] = mapped_column(String(255), unique=True, index=True, nullable=True)
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    full_name: Mapped[str | None] = mapped_column(String(255), nullable=True)  # = CRBS displayname
    #: code of the user's role (ADMIN, PLANNER, VIEWER, TEACHER) or CUSTOM; kept in sync with role_id
    role: Mapped[str] = mapped_column(String(8), default="VIEWER")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    legacy_crbs_user_id: Mapped[int | None] = mapped_column(nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    # CRBS parity (docs/CRBS_PARITY.md)
    username: Mapped[str | None] = mapped_column(String(255), unique=True, index=True, nullable=True)
    firstname: Mapped[str | None] = mapped_column(String(255), nullable=True)
    lastname: Mapped[str | None] = mapped_column(String(255), nullable=True)
    ext: Mapped[str | None] = mapped_column(String(32), nullable=True)
    role_id: Mapped[int | None] = mapped_column(ForeignKey("roles.id", ondelete="SET NULL"), nullable=True, index=True)
    department_id: Mapped[int | None] = mapped_column(
        ForeignKey("programs.id", ondelete="SET NULL"), nullable=True, index=True
    )
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    force_password_reset: Mapped[bool] = mapped_column(Boolean, default=False)
    auth_source: Mapped[str] = mapped_column(String(8), default="local")  # local | ldap
    # calendar_token (plaintext) moved to calendar_feed_tokens.token_hash in alembic 0011_integrations
    language: Mapped[str | None] = mapped_column(String(32), nullable=True)
    #: appearance that follows the account (flow-loop #54, alembic 0050_user_theme): ``system`` / ``light`` /
    #: ``dark``; null = not chosen (the apps treat it as ``system``)
    theme: Mapped[str | None] = mapped_column(String(16), nullable=True)
    #: bumped to sign the user out everywhere (sign-out, password change/reset, disabling, role change); access
    #: tokens carry it as the ``tv`` claim and a token with an older value answers 401 (parity B-AUTH-11)
    token_version: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    #: AU-15: bumped whenever one of the user's sessions is revoked (alembic 0045_user_sessions). Every worker reads it
    #: with the user row anyway, so a cached "session open" answer older than the bump is re-checked at once
    sessions_epoch: Mapped[int] = mapped_column(Integer, default=0, server_default="0")


class LoginFailure(Base):
    """One failed login for one key (alembic 0055_login_failures; app/core/ratelimit.py). ``key`` is a keyed hash of
    the client address, or of address and name; rows live for the limiter's window."""

    __tablename__ = "login_failures"
    __table_args__ = (Index("ix_login_failures_key_at", "key", "at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(64))
    at: Mapped[datetime] = mapped_column(DateTime, index=True)


class UserDepartment(Base):
    """A further department of an account besides ``users.department_id`` (alembic 0053_user_departments); read by the
    department secretary's scope only (``app/services/department_scope.py``)."""

    __tablename__ = "user_departments"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    program_id: Mapped[int] = mapped_column(ForeignKey("programs.id", ondelete="CASCADE"), primary_key=True, index=True)


class ImportJob(Base):
    __tablename__ = "import_jobs"

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(32))
    filename: Mapped[str | None] = mapped_column(String(512), nullable=True)
    term_code: Mapped[str | None] = mapped_column(String(32), nullable=True)
    status: Mapped[str] = mapped_column(String(16), default="QUEUED")  # QUEUED, RUNNING, DONE, FAILED
    summary: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    heartbeat_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)  # review M6
    #: RF-08 (alembic 0047_rf_import_safety): who imported - the uploading person (``actor = user``) or
    #: ``actor = system`` for CLI imports, the deploy seed among them (``summary.source`` says which)
    created_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    actor: Mapped[str | None] = mapped_column(String(16), nullable=True)


class ImportUndo(Base):
    """The journal of the last workbook import (alembic 0052_import_undo; ``app/services/import_undo.py``): one row at
    most, replaced by the next import and removed by an undo. ``changes`` carries names from the workbook (KVKK)."""

    __tablename__ = "import_undo"

    job_id: Mapped[int] = mapped_column(ForeignKey("import_jobs.id", ondelete="CASCADE"), primary_key=True)
    created: Mapped[int] = mapped_column(Integer)
    updated: Mapped[int] = mapped_column(Integer)
    deleted: Mapped[int] = mapped_column(Integer)
    changes: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class CatalogAlias(Base):
    """RF-06: the old canonical name of a renamed programme / faculty / instructor (alembic 0047_rf_import_safety);
    the importers' catalogue maps the file's old spelling to the renamed row (``app.importers.catalog``)."""

    __tablename__ = "catalog_aliases"
    __table_args__ = (
        UniqueConstraint("entity", "alias", name="uq_catalog_aliases_entity_alias"),
        Index("ix_catalog_aliases_target", "entity", "target_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    entity: Mapped[str] = mapped_column(String(16))  # program | faculty | instructor
    alias: Mapped[str] = mapped_column(String(255))
    target_id: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
