"""User management (``setup.users``). Hashes never leave the server; passwords are write-only.

CRBS parity extras (username, role_id, department, constraints, CSV import, reset tokens) are documented
in docs/CRBS_PARITY.md §2.2; import / constraints / reset tokens live in ``app/api/v1/roles.py``."""

from __future__ import annotations

import datetime as dt
from collections.abc import Callable
from typing import Any

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import delete, func, select, update
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.deps import DB, UsersAdmin
from app.core.error_texts import refusal
from app.core.security import hash_password, revoke_tokens
from app.importers import normalize as n
from app.models import ConstraintRow, Program, Role, RoomAcl, ScheduleRun, User, UserConstraint
from app.models.catalog import Room
from app.schemas.messages import problem
from app.schemas.users import PasswordIn, UserAdminOut, UserCreate, UserUpdate
from app.services import approvals, department_scope, mfa
from app.services.bookings import BookingError
from app.services.bookings_collation import tr_sort_key  # Turkish alphabetical order (CRBS sort_map names)
from app.services.bookings_perms import (
    GRANT_GUARD,
    is_privileged_role,
    may_grant_role,
    may_manage_user,
    missing_permissions,
    permission_list,
    role_label,
    role_permission_names,
    set_user_role,
)

router = APIRouter(prefix="/users", tags=["users"])


async def user_out(db: DB, u: User) -> UserAdminOut:
    d = UserAdminOut.model_validate(u)
    d.has_password = bool(u.password_hash)
    d.displayname = u.full_name
    if u.role_id is not None:
        role = await db.get(Role, u.role_id)
        d.role_name = role.name if role else None
    if u.department_id is not None:
        dep = await db.get(Program, u.department_id)
        d.department_name = dep.name if dep else None
    d.extra_department_ids = await department_scope.extra_department_ids(db, u.id)
    d.approves_for = [approvals.scope_out(s) for s in await approvals.scopes_of(db, u.id)]
    return d


async def _approves_for(db: DB, me: User, u: User, scopes: list[Any] | None) -> None:
    """P1: designate the account as approver when it is created or edited (``approves_for``)."""
    if scopes is None:
        return
    try:
        await approvals.set_scopes(db, me, u, [approvals.ScopeIn(s.type, s.id, s.tag) for s in scopes])
    except BookingError as exc:
        await db.rollback()
        raise HTTPException(exc.status, exc.as_detail()) from exc


async def _departments(db: DB, u: User, program_ids: list[int] | None) -> None:
    if program_ids is None:
        return
    try:
        await department_scope.set_extra_departments(db, u, program_ids)
    except ValueError as exc:
        await db.rollback()
        raise HTTPException(422, str(exc)) from exc


def _check_password(password: str, *about: str | None) -> None:
    """The rule for every password (#293). An administrator's one may be shorter than a person's own (8, the schema):
    it is meant to be changed at the first sign-in."""
    try:
        mfa.check_password_quality(password, *about)
    except mfa.MfaError as exc:
        raise exc.http() from exc


async def _user(db: DB, user_id: int) -> User:
    u = await db.get(User, user_id)
    if u is None:
        raise HTTPException(404, "user not found")
    return u


def role_refusal(role: Role, missing: list[str]) -> StarletteHTTPException:
    """The refusal in words (#285): the role and the rights by their names, never by their codes."""
    name = role_label(role) or {"tr": role.name, "en": role.name}
    rights = permission_list(missing, 3)
    return refusal(
        403,
        f"You cannot give the role {name['en']}: it holds permissions you do not have ({rights['en']}).",
        f"{name['tr']} rolünü veremezsiniz: sizde olmayan izinler içeriyor ({rights['tr']}).",
    )


async def guard_privileged(db: DB, me: User, role: Role | None = None, target: User | None = None) -> None:
    """403 when ``me`` lacks setup.roles and grants a privileged role or manages a privileged account
    (deliberate security difference from CRBS, ``app.services.bookings_perms.GRANT_GUARD``)."""
    if role is not None and not await may_grant_role(db, me, role):
        missing = await missing_permissions(
            db,
            me,
            role_permission_names(role) | {GRANT_GUARD} if is_privileged_role(role) else role_permission_names(role),
        )
        raise role_refusal(role, missing)
    if target is not None and not await may_manage_user(db, me, target):
        raise HTTPException(403, "managing this account requires every permission its role holds")


async def _other_active_admins(db: DB, user_id: int) -> int:
    q = select(func.count(User.id)).where(User.role == "ADMIN", User.is_active.is_(True), User.id != user_id)
    return int((await db.execute(q)).scalar_one())


async def resolve_role(db: DB, role_id: int | None, code: str | None) -> Role:
    if role_id is not None:
        role = await db.get(Role, role_id)
    else:
        role = (await db.execute(select(Role).where(Role.code == code))).scalar_one_or_none()
    if role is None:
        raise HTTPException(422, f"unknown role {role_id or code}")
    return role


async def check_department(db: DB, department_id: int | None) -> None:
    if department_id is not None and await db.get(Program, department_id) is None:
        raise HTTPException(422, f"unknown department {department_id}")


async def _check_unique(db: DB, user_id: int | None, email: str | None, username: str | None) -> None:
    if email:
        q = select(User.id).where(User.email == email)
        if user_id is not None:
            q = q.where(User.id != user_id)
        if (await db.execute(q)).scalar_one_or_none() is not None:
            raise HTTPException(409, f"a user with e-mail {email} already exists")
    if username:
        q = select(User.id).where(User.username == username)
        if user_id is not None:
            q = q.where(User.id != user_id)
        if (await db.execute(q)).scalar_one_or_none() is not None:
            raise HTTPException(409, f"a user with username {username} already exists")


#: ``identity`` filter values of the user lists (backend follow-ups 2026-10-16 item 5; sign-in.md §13 chips)
IDENTITY_FILTERS = ("invited", "self_signup", "sso", "binding", "local", "ldap")


def identity_method(st: dict[str, Any] | None, auth_source: str | None) -> str:
    """The sign-in method the Users screen shows (``methodView`` in users-admin-identity-model.ts):
    ``microsoft`` | ``microsoft_invite`` | ``local_invite`` | ``sso_invite`` | ``binding`` | ``ldap`` | ``local`` |
    ``none``."""
    if st is None:
        return "ldap" if auth_source == "ldap" else "local"
    status = st.get("status")
    if status in ("invited", "invite_expired"):
        invite = st.get("invite") or {}
        if invite.get("kind") == "bind":
            return "binding"
        provider = invite.get("provider") or "entra"  # #287: a password invite is a local account
        return {"local": "local_invite", "entra": "microsoft_invite"}.get(provider, "sso_invite")
    if status == "binding" or st.get("binding_pending"):
        return "binding"
    methods = st.get("auth_methods") or []
    if "microsoft" in methods:
        return "microsoft"
    if "ldap" in methods or auth_source == "ldap":
        return "ldap"
    return "local" if "local" in methods else "none"


def _identity_values(identity: str | None) -> set[str]:
    wanted = {v.strip().lower() for v in (identity or "").split(",") if v.strip()}
    bad = sorted(wanted - set(IDENTITY_FILTERS))
    if bad:
        raise HTTPException(
            422,
            {
                "code": "unknown_identity",
                "message": f"unknown identity filter {', '.join(bad)}; use {', '.join(IDENTITY_FILTERS)}",
                "message_tr": f"Bilinmeyen kimlik süzgeci: {', '.join(bad)}; geçerli değerler: "
                + ", ".join(IDENTITY_FILTERS),
            },
        )
    return wanted


async def identity_ids(db: DB, identity: str | None, self_signup_days: int | None = None) -> set[int] | None:
    """The user ids matching ``identity`` (OR of the values), or ``None`` for no filter. ``invited``: an open or
    expired invite ("Davet bekliyor"); ``self_signup``: created by a first Microsoft sign-in, within
    ``self_signup_days`` when given ("Kendi kaydı"); the method values follow :func:`identity_method`
    (``sso`` = Microsoft or an invite of a provider; ``local`` = a password or an invite to set one)."""
    wanted = _identity_values(identity)
    if not wanted:
        return None
    from app.services import sso as sso_svc

    status = await sso_svc.user_status(db)
    since = (
        dt.datetime.now(dt.UTC).replace(tzinfo=None) - dt.timedelta(days=self_signup_days) if self_signup_days else None
    )
    out: set[int] = set()
    for uid, src in (await db.execute(select(User.id, User.auth_source))).all():
        st = status.get(str(uid))
        method = identity_method(st, src)
        at = (st or {}).get("self_signup_at")
        checks = {
            "invited": (st or {}).get("status") in ("invited", "invite_expired")
            and ((st or {}).get("invite") or {}).get("kind") != "bind",
            "self_signup": at is not None and (since is None or at.replace(tzinfo=None) >= since),
            "sso": method in ("microsoft", "microsoft_invite", "sso_invite"),
            "binding": method == "binding",
            "local": method in ("local", "local_invite"),
            "ldap": method == "ldap",
        }
        if any(checks[w] for w in wanted):
            out.add(int(uid))
    return out


@router.get("", response_model=list[UserAdminOut])
async def list_users(
    db: DB,
    _: UsersAdmin,
    identity: str | None = Query(default=None, description="comma separated: " + ", ".join(IDENTITY_FILTERS)),
    self_signup_days: int | None = Query(default=None, ge=1, le=3650),
) -> list[UserAdminOut]:
    q = select(User).order_by(User.id)
    ids = await identity_ids(db, identity, self_signup_days)
    if ids is not None:
        q = q.where(User.id.in_(sorted(ids) or [-1]))
    return [await user_out(db, u) for u in (await db.execute(q)).scalars()]


#: the 2FA states ``GET /users/search?mfa_state=`` accepts (``app.services.mfa.list_states``)
MFA_STATES = ("on", "off", "pending")


def _mfa_states(text: str | None) -> set[str] | None:
    """``"ON,\u00a0Pending"`` -> ``{"on", "pending"}`` (NBSP / spaces / case folded); ``None`` = no filter; 422 for an
    unknown value."""
    if text is None or not (n.clean_text(text) or "").strip():
        return None
    parts = {n.tr_casefold(p.strip()) for p in (n.clean_text(text) or "").split(",") if p.strip()}
    bad = sorted(parts - set(MFA_STATES))
    if bad:
        raise problem(
            422,
            "mfa_state_invalid",
            "İki aşamalı doğrulama süzgeci şunlardan biri olmalı: açık (on), kapalı (off), bekliyor (pending).",
            f"mfa_state must be one or more of {', '.join(MFA_STATES)}; got {', '.join(bad)}",
        )
    return parts


@router.get("/search")
async def search_users(
    db: DB,
    _: UsersAdmin,
    q: str | None = None,
    role_id: int | None = None,
    department_id: int | None = None,
    enabled: bool | None = None,
    sort: str = "username",
    limit: int = 25,
    offset: int = 0,
    identity: str | None = Query(default=None, description="comma separated: " + ", ".join(IDENTITY_FILTERS)),
    self_signup_days: int | None = Query(default=None, ge=1, le=3650),
    mfa_state: str | None = Query(default=None, description="comma separated: " + ", ".join(MFA_STATES)),
) -> dict[str, Any]:
    """CRBS ``Users::index`` filters: search over username/names/e-mail (Turkish-insensitive), role,
    department; sort by username, displayname, lastlogin, enabled, role or department. ``identity`` (and
    ``self_signup_days``) filters by invite / sign-in method on the server (:func:`identity_ids`); ``mfa_state``
    (``on`` / ``off`` / ``pending``, comma separated) by the 2FA state of ``mfa.list_states`` - accounts that sign in
    only through an identity provider have none and match no value (RF-B, AUX-F ask); ``total`` counts the filtered
    set and ``limit`` / ``offset`` page it."""
    query = select(User)
    ids = await identity_ids(db, identity, self_signup_days)
    wanted = _mfa_states(mfa_state)
    if wanted is not None:
        from app.services import mfa as mfa_svc

        states = await mfa_svc.list_states(db)
        by_mfa = {uid for uid, st in states.items() if st.get("mfa_state") in wanted}
        ids = by_mfa if ids is None else set(ids) & by_mfa
    if ids is not None:
        query = query.where(User.id.in_(sorted(ids) or [-1]))
    if role_id is not None:
        query = query.where(User.role_id == role_id)
    if department_id is not None:
        query = query.where(User.department_id == department_id)
    if enabled is not None:
        query = query.where(User.is_active.is_(enabled))
    users = list((await db.execute(query)).scalars())
    if q and q.strip():
        needle = n.tr_casefold(q)
        users = [
            u
            for u in users
            if any(needle in n.tr_casefold(x) for x in (u.username, u.email, u.firstname, u.lastname, u.full_name) if x)
        ]
    # CRBS ``Users_model`` sort_map: role and department sort by their names, several comma-separated keys
    # combine (``role,-username``), unknown keys are ignored; NULLs first ascending / last descending (MySQL)
    role_names = {r.id: r.name for r in (await db.execute(select(Role))).scalars()}
    dep_ids = {u.department_id for u in users if u.department_id is not None}
    dep_names = (
        {pid: name for pid, name in (await db.execute(select(Program.id, Program.name).where(Program.id.in_(dep_ids))))}
        if dep_ids
        else {}
    )
    keys: dict[str, Callable[[User], Any]] = {
        "username": lambda u: tr_sort_key(u.username or u.email),
        "displayname": lambda u: tr_sort_key(u.full_name),
        "lastlogin": lambda u: (u.last_login_at is not None, u.last_login_at or dt.datetime.min),
        "enabled": lambda u: (bool(u.is_active),),
        "role": lambda u: (u.role_id is not None, tr_sort_key(role_names.get(u.role_id or 0) or u.role)),
        "department": lambda u: (u.department_id is not None, tr_sort_key(dep_names.get(u.department_id or 0))),
    }
    order = [(k.strip().lstrip("-"), k.strip().startswith("-")) for k in sort.split(",")]
    order = [(k, desc) for k, desc in order if k in keys] or [("username", False)]
    for k, desc in reversed(order):  # stable sorts, last key first
        users.sort(key=keys[k], reverse=desc)
    page = users[offset : offset + max(1, min(limit, 500))]
    return {"total": len(users), "limit": limit, "offset": offset, "items": [await user_out(db, u) for u in page]}


@router.post("", response_model=UserAdminOut, status_code=201)
async def create_user(body: UserCreate, db: DB, me: UsersAdmin) -> UserAdminOut:
    await _check_unique(db, None, body.email, body.username)
    await check_department(db, body.department_id)
    role = await resolve_role(db, body.role_id, body.role)
    await guard_privileged(db, me, role)
    if body.password:
        _check_password(body.password, body.email, body.username, body.displayname or body.full_name, body.lastname)
    u = User(
        email=body.email,
        username=body.username,
        full_name=body.displayname or body.full_name,
        firstname=body.firstname,
        lastname=body.lastname,
        ext=body.ext,
        department_id=body.department_id,
        is_active=body.is_active,
        force_password_reset=bool(body.force_password_reset),
        password_hash=hash_password(body.password) if body.password else None,
    )
    set_user_role(u, role)
    db.add(u)
    await db.flush()
    await _departments(db, u, body.extra_department_ids)
    await _approves_for(db, me, u, body.approves_for)
    await db.commit()
    await db.refresh(u)
    return await user_out(db, u)


@router.get("/{user_id}", response_model=UserAdminOut)
async def get_user(user_id: int, db: DB, _: UsersAdmin) -> UserAdminOut:
    return await user_out(db, await _user(db, user_id))


@router.put("/{user_id}", response_model=UserAdminOut)
async def update_user(user_id: int, body: UserUpdate, db: DB, me: UsersAdmin) -> UserAdminOut:
    u = await _user(db, user_id)
    data = body.model_dump(exclude_unset=True)
    new_role: Role | None = None
    if data.get("role_id") is not None or data.get("role") is not None:
        new_role = await resolve_role(db, data.get("role_id"), data.get("role"))
    await guard_privileged(db, me, new_role, target=u)
    demote = (new_role is not None and new_role.code != "ADMIN") or data.get("is_active") is False
    if u.role == "ADMIN" and demote and not await _other_active_admins(db, u.id):
        raise HTTPException(409, "cannot demote or deactivate the last active admin")
    await _check_unique(db, u.id, data.get("email"), data.get("username"))
    if "department_id" in data:
        await check_department(db, data["department_id"])
    password = data.pop("password", None)
    data.pop("approves_for", None)
    data.pop("extra_department_ids", None)
    data.pop("role", None)
    data.pop("role_id", None)
    if "displayname" in data:
        data["full_name"] = data.pop("displayname")
    was_active, old_role = u.is_active, (u.role_id, u.role)
    for k, v in data.items():
        if v is not None or k in {"full_name", "firstname", "lastname", "ext", "department_id", "username"}:
            setattr(u, k, v)
    if new_role is not None:
        set_user_role(u, new_role)
    if password:
        _check_password(password, *mfa.about_person(u))
        u.password_hash = hash_password(password)
    # B-AUTH-11: a new password, disabling the account or another role ends the user's sessions (re-enabling the
    # account does not revive tokens issued before it was disabled)
    if password or (was_active and not u.is_active) or (u.role_id, u.role) != old_role:
        revoke_tokens(u)
    await db.flush()
    await _departments(db, u, body.extra_department_ids)
    await _approves_for(db, me, u, body.approves_for)
    await db.commit()
    await db.refresh(u)
    return await user_out(db, u)


@router.post("/{user_id}/password", response_model=UserAdminOut)
async def set_password(user_id: int, body: PasswordIn, db: DB, me: UsersAdmin) -> UserAdminOut:
    """Set / reset a user's password (admin action; the old password is not needed)."""
    u = await _user(db, user_id)
    await guard_privileged(db, me, target=u)
    _check_password(body.password, *mfa.about_person(u))
    u.password_hash = hash_password(body.password)
    revoke_tokens(u)  # B-AUTH-11
    await db.commit()
    await db.refresh(u)
    return await user_out(db, u)


@router.delete("/{user_id}", status_code=204)
async def delete_user(user_id: int, db: DB, me: UsersAdmin) -> None:
    u = await _user(db, user_id)
    if u.id == me.id:
        raise HTTPException(409, "you cannot delete your own account")
    await guard_privileged(db, me, target=u)
    if u.role == "ADMIN" and u.is_active and not await _other_active_admins(db, u.id):
        raise HTTPException(409, "cannot delete the last active admin")
    # keep the user's runs and rules; only drop the authorship link (FKs have no ON DELETE)
    await db.execute(update(ScheduleRun).where(ScheduleRun.created_by == u.id).values(created_by=None))
    await db.execute(update(ConstraintRow).where(ConstraintRow.created_by == u.id).values(created_by=None))
    # CRBS Users_model::Delete: ACL entries, constraints and room ownership go; bookings keep their history
    await db.execute(delete(RoomAcl).where(RoomAcl.context_type == "user", RoomAcl.context_id == u.id))
    await db.execute(delete(UserConstraint).where(UserConstraint.user_id == u.id))
    await db.execute(update(Room).where(Room.owner_user_id == u.id).values(owner_user_id=None))
    await db.delete(u)
    await db.commit()
