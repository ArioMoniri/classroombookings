"""The department secretary's scope (academician needs Q11: "the department secretary sees the department").

``planning.department`` is a permission of its own, not a weaker ``planning.view``: no planning route accepts it unless
it asks this module, so a route written tomorrow refuses a secretary by default. The routes that do ask show and take
only classes whose programme is one of :func:`department_ids`: ``users.department_id`` plus the account's
``user_departments`` rows, both set by an administrator (never by the person).
"""

from __future__ import annotations

from collections.abc import Iterable

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Program, User, UserDepartment
from app.services.bookings_perms import DEPARTMENT_PLANNING, Access


async def extra_department_ids(session: AsyncSession, user_id: int) -> list[int]:
    q = select(UserDepartment.program_id).where(UserDepartment.user_id == user_id).order_by(UserDepartment.program_id)
    return [int(i) for i in (await session.execute(q)).scalars()]


async def department_ids(session: AsyncSession, access: Access) -> frozenset[int]:
    """The departments ``access`` works for; empty without the permission (role permission only, no room ACL).
    Empty for ``planning.view`` too: an administrator holds every permission, so this one says nothing about them.
    They see everything through their own right, and "my classes" and "my wish" stay about the person."""
    if DEPARTMENT_PLANNING not in access.perms or "planning.view" in access.perms:
        return frozenset()
    own = {int(access.user.department_id)} if access.user.department_id is not None else set()
    return frozenset(own | set(await extra_department_ids(session, access.user.id)))


async def set_extra_departments(session: AsyncSession, user: User, program_ids: Iterable[int]) -> None:
    """Replace the account's further departments. ``ValueError`` names an unknown one."""
    wanted = {int(i) for i in program_ids} - {user.department_id}
    known = set((await session.execute(select(Program.id).where(Program.id.in_(wanted)))).scalars())
    if wanted - known:
        raise ValueError(f"unknown department {min(wanted - known)}")
    await session.execute(delete(UserDepartment).where(UserDepartment.user_id == user.id))
    session.add_all(UserDepartment(user_id=user.id, program_id=i) for i in sorted(wanted))
    await session.flush()


__all__ = ["department_ids", "extra_department_ids", "set_extra_departments"]
