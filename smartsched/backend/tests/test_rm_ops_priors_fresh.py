"""The learned priors' evidence fingerprint is shared by every worker (ROADMAP "Persist the priors fingerprint"), on
the real planning lists."""

from __future__ import annotations

import pytest
from app.models import AuditEvent, MeetingRequest, Section, SectionInstructor, Setting
from app.services import learning
from sqlalchemy import func, select

from tests.test_p19_learning import _session, _suggestions, env  # noqa: F401


@pytest.fixture
def computed(monkeypatch) -> list[int]:
    terms: list[int] = []
    real = learning.recompute_priors

    async def counted(session, term_id, **kw):  # type: ignore[no-untyped-def]
        if not kw:
            terms.append(term_id)
        return await real(session, term_id, **kw)

    monkeypatch.setattr(learning, "recompute_priors", counted)
    return terms


async def test_priors_are_computed_once_for_all_workers(env, computed, monkeypatch):  # noqa: F811
    await _suggestions(env, env.guz)
    assert computed == [env.guz]
    async with _session() as s:  # nothing is kept in the process: a second worker finds the same row
        kept = await s.scalar(select(Setting.value).where(Setting.key == f"{learning.FRESH_PREFIX}{env.guz}"))
        assert kept == await learning._fingerprint(s)
        assert await learning.ensure_priors(s, env.guz) is False
        n = select(func.count()).where(AuditEvent.entity_type == "settings")
        assert await s.scalar(n) == 0  # bookkeeping, not a changed setting
        await learning._mark_fresh(s, env.guz, kept)  # two workers finishing together do not collide
        await s.commit()
    await _suggestions(env, env.guz)
    await _suggestions(env, env.bahar)
    assert computed == [env.guz, env.bahar]

    # the person's history computes them too, and keeps what it computed
    async with _session() as s:
        await learning.forget_fresh(s, env.guz)
        await s.commit()
    async with _session() as s:
        q = (
            select(SectionInstructor.instructor_id)
            .join(MeetingRequest, MeetingRequest.section_id == SectionInstructor.section_id)
            .join(Section, Section.id == SectionInstructor.section_id)
            .where(Section.term_id == env.guz, MeetingRequest.archived.is_(False))
        )
        person = (await s.scalars(q.limit(1))).one()
    for _ in range(2):
        r = await env.client.get(f"/api/v1/moderation/people/{person}/history", headers=env.planner)
        assert r.status_code == 200, r.text
    assert computed.count(env.guz) == 2

    # a reset on one worker is seen by all; so is a release that computes them differently
    r = await env.client.post(
        "/api/v1/learning/reset",
        json={"scope": "term", "value": str(env.bahar), "reason": "Yanlış dönem"},
        headers=env.admin,
    )
    assert r.status_code == 201, r.text
    await _suggestions(env, env.guz)
    assert computed.count(env.guz) == 3
    monkeypatch.setattr(learning, "_CODE", "baska")
    await _suggestions(env, env.guz)
    assert computed.count(env.guz) == 4
