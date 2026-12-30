"""Two departments that are one department written twice become one (#359, ``app/services/department_merge.py``)."""

from __future__ import annotations

import json
from types import SimpleNamespace

import pytest
from app.core import db as dbmod
from app.importers.catalog import Catalog
from app.importers.report import ImportReport
from app.models import (
    AuditEvent,
    ConstraintRow,
    ImportedSnapshot,
    ImportJob,
    Program,
    RoomAcl,
    Section,
    Setting,
    User,
    UserDepartment,
)
from app.models.base import Base
from app.models.channels import ChannelDelivery
from app.models.integrations import CalendarClassRevision, CalendarConnection, CalendarFeedToken
from app.models.learning import (
    LearnedObservation,
    LearnedPrior,
    LearnedPriorSnapshot,
    LearningVersion,
    SuggestionFeedback,
)
from app.models.planning_drafts import PriorityOverride, ProgramDraft
from app.models.system import ImportUndo
from app.services import department_merge as dm
from sqlalchemy import func, select

from tests.api_fixtures import client, login  # noqa: F401
from tests.department_merge_support import COUNTS, DAY, GONE, KEPT, program, seed

API = "/api/v1/departments"


@pytest.fixture
async def two(client) -> SimpleNamespace:  # type: ignore[no-untyped-def]  # noqa: F811
    async with dbmod.get_session_factory()() as s:
        ids = await seed(s)
    ids.client, ids.admin = client, await login(client)
    return ids


async def _preview(two: SimpleNamespace) -> dict:
    r = await two.client.get(f"{API}/{two.keep}/merge-preview", params={"other_id": two.gone}, headers=two.admin)
    assert r.status_code == 200, r.text
    return r.json()


async def _merge(two: SimpleNamespace, expected: dict[str, int] | None = None, **body: object):  # type: ignore[no-untyped-def]
    payload = {"other_id": two.gone, "expected": COUNTS if expected is None else expected, **body}
    return await two.client.post(f"{API}/{two.keep}/merge", json=payload, headers=two.admin)


# ------------------------------------------------------------------------------------------------ the guard


def test_every_reference_to_a_department_is_known_to_the_merge() -> None:
    """A new table that points at a department must be moved by the merge, or its rows vanish with the merged one
    (``ON DELETE CASCADE``) or keep an id that names nothing. Add it to ``department_merge.COLUMNS`` (or, for JSON, to
    ``DOCUMENTS``) and to ``tests/department_merge_support.seed``."""
    known = {(c.table, c.column) for c in dm.COLUMNS} | {(d.table, d.column) for d in dm.DOCUMENTS}
    found = set()
    for t in Base.metadata.tables.values():
        for c in t.columns:
            to_program = any(f.target_fullname == "programs.id" for f in c.foreign_keys)
            if to_program or c.name in ("program_id", "program_ids", "department_id", "department_ids"):
                found.add((t.name, c.name))
    assert found - known == set()
    assert ("room_acl", "context_id") == (dm.ROOM_ACL.table, dm.ROOM_ACL.column)
    for table, column in known:  # and nothing in the lists that is no longer there
        assert column in Base.metadata.tables[table].c, (table, column)


# ------------------------------------------------------------------------------------------------ finding pairs


async def test_pairs_are_spellings_of_one_name_and_never_daytime_with_evening(two) -> None:  # type: ignore[no-untyped-def]
    async with dbmod.get_session_factory()() as s:
        s.add_all([program("Deneme Hemşireliği"), program("Deneme Hemşireliği Programı"), program("Deneme Bakımı")])
        # one name, but somebody said that this one is evening teaching
        s.add_all([program("Deneme Ebeliği"), program("Deneme Ebeliği Programı", is_evening=True)])
        await s.commit()
    r = await two.client.get(f"{API}/doubles", headers=two.admin)
    assert r.status_code == 200, r.text
    mine = [(x["keep"]["name"], x["other"]["name"]) for x in r.json() if x["keep"]["name"].startswith("Deneme")]
    # the one with more classes stays; without classes the older one
    assert mine == [("Deneme Hemşireliği", "Deneme Hemşireliği Programı"), (KEPT, GONE)]
    pair = next(x for x in r.json() if x["keep"]["id"] == two.keep)
    assert pair["keep"]["classes"] == 3 and pair["other"]["classes"] == 2
    assert pair["other"]["faculty"] == "Deneme Fakültesi"
    # evening teaching may be merged with evening teaching only; the other spelling comes first
    answer = (await two.client.get(f"{API}/{two.keep}/merge-options", headers=two.admin)).json()
    assert answer["department"] == pair["keep"]
    options = answer["options"]
    assert (options[0]["id"], options[0]["same_name"]) == (two.gone, True)
    names = {o["name"] for o in options}
    assert "Deneme Ebeliği Programı" in names and not names & {DAY, "Deneme Bakımı", KEPT}


async def test_daytime_and_evening_are_refused_when_chosen_by_hand(two) -> None:  # type: ignore[no-untyped-def]
    for other, status, code in (
        (two.day, 422, "evening_and_daytime"),
        (two.keep, 422, "same_department"),
        (999999, 404, "department_not_found"),
    ):
        r = await two.client.get(f"{API}/{two.keep}/merge-preview", params={"other_id": other}, headers=two.admin)
        assert (r.status_code, r.json()["detail"]["code"]) == (status, code)
        assert (await _merge(two, other_id=other)).status_code == status


# ------------------------------------------------------------------------------------------------ preview and merge


async def test_the_preview_counts_every_kind_and_writes_nothing(two) -> None:  # type: ignore[no-untyped-def]
    p = await _preview(two)
    assert p["counts"] == COUNTS
    assert p["both"] == {"channels": 1, "priorities": 1, "ai_limits": 1}
    assert (p["keep"]["name"], p["other"]["name"]) == (KEPT, GONE)
    assert (await _preview(two))["counts"] == COUNTS
    async with dbmod.get_session_factory()() as s:
        assert await s.get(Program, two.gone) is not None
        # the seed names it in every place the merge knows, so the test below looks at every one
        gone, keep = await s.get(Program, two.gone), await s.get(Program, two.keep)
        assert gone is not None and keep is not None
        for c in (*dm.COLUMNS, dm.ROOM_ACL):
            assert await dm._count(s, c, two.gone), c
        for d in dm.DOCUMENTS:
            assert await dm._changed(s, d, dm._Rewriter(gone, keep)), d
        assert set(await dm._settings(s, dm._Rewriter(gone, keep))) == set(dm.SETTINGS)


async def check_merged(two: SimpleNamespace) -> None:
    """Nothing names the merged department any more, and what both had is there once."""
    async with dbmod.get_session_factory()() as s:
        keep = await s.get(Program, two.keep)
        assert keep is not None and await s.get(Program, two.gone) is None
        # it takes what it lacked; its own name and mark stay
        assert (keep.name, keep.is_evening, keep.faculty_id) == (KEPT, True, two.faculty)
        assert (keep.description, keep.legacy_crbs_department_id) == ("Eski ad", 77)
        ghost = program(GONE)
        ghost.id = two.gone
        for c in (*dm.COLUMNS, dm.ROOM_ACL):
            assert await dm._count(s, c, two.gone) == 0, c
        for d in dm.DOCUMENTS:
            assert await dm._changed(s, d, dm._Rewriter(ghost, keep)) == [], d
        assert await dm._settings(s, dm._Rewriter(ghost, keep)) == {}

        # classes keep the key of their import; daytime teaching is untouched
        rows = (await s.execute(select(Section.program_id, func.count()).group_by(Section.program_id))).all()
        assert {pid: count for pid, count in rows} == {two.keep: 5, two.day: 1}
        assert (await s.execute(select(func.count()).where(Section.source_key.like("%teknikleri i.ö%")))).scalar() == 2

        # people: a member is not also a secretary of the same department
        a, b, c_ = two.users
        assert {u.id for u in (await s.execute(select(User).where(User.department_id == two.keep))).scalars()} == {
            a,
            c_,
        }
        extra = (await s.execute(select(UserDepartment.user_id, UserDepartment.program_id))).all()
        assert [tuple(x) for x in extra] == [(b, two.keep)]

        # one row per room with the permissions of both; a person with the same number is not touched
        acl = (await s.execute(select(RoomAcl).order_by(RoomAcl.id))).scalars().all()
        assert [(x.context_type, x.context_id, sorted(p.name for p in x.permissions)) for x in acl] == [
            ("department", two.keep, ["dm.book", "dm.view"]),
            ("department", two.keep, []),
            ("user", two.gone, []),
        ]

        # the kept department's priority and channel stay; what waits for the other channel goes to the kept one
        prio = await s.execute(select(PriorityOverride).order_by(PriorityOverride.id))
        assert [(p.subject_type, p.subject_id, p.priority) for p in prio.scalars()] == [
            ("program", two.keep, 3),
            ("program", two.keep, 5),
            ("person", two.gone, 1),
        ]
        assert (await s.execute(select(ChannelDelivery.target_id))).scalar_one() == two.targets[0]

        # calendars
        tokens = (await s.execute(select(CalendarFeedToken).order_by(CalendarFeedToken.id))).scalars()
        assert [(t.scope_kind, t.scope_id) for t in tokens] == [("department_classes", two.keep), ("room", two.gone)]
        scopes = (await s.execute(select(CalendarConnection.export_scopes))).scalar_one()
        assert scopes == ["my_classes", f"department_classes:{two.keep}"]
        rev = (await s.execute(select(CalendarClassRevision))).scalar_one()
        assert (rev.program_ids, rev.room_ids) == ([two.keep], [two.gone])
        assert rev.seen == {"rooms": [two.gone], "programs": [two.keep]}

        # learned habits: one per value, the decision about the doubled one points at the kept row
        priors = (await s.execute(select(LearnedPrior.id, LearnedPrior.subject_key).order_by(LearnedPrior.id))).all()
        assert [tuple(p) for p in priors] == [(two.priors[0], str(two.keep)), (two.priors[2], str(two.keep))]
        assert (await s.execute(select(SuggestionFeedback.prior_id))).scalar_one() == two.priors[0]
        assert (await s.execute(select(func.count(LearnedObservation.id)))).scalar_one() == 2
        snap = (await s.execute(select(LearnedPriorSnapshot))).scalar_one()
        assert [(r["id"], r["subject_key"]) for r in snap.rows] == [(p[0], str(two.keep)) for p in priors]
        version = await s.get(LearningVersion, two.version)
        assert version is not None and version.diff["new"][0]["scope"] == f"program|{two.keep}|building|A"

        # rules name it once
        rules = (await s.execute(select(ConstraintRow.params).order_by(ConstraintRow.id))).scalars().all()
        day = program(DAY).canonical_name
        assert rules[-3:] == [
            {"cohorts": [f"PROG:{keep.canonical_name}:Y1", f"PROG:{day}:Y1"]},
            {"program": keep.canonical_name},
            {"program": day},
        ]
        limits = json.loads((await s.get(Setting, "ai.limits")).value)  # type: ignore[union-attr,arg-type]
        assert limits["departments"] == {str(two.keep): {"monthly_usd": 1}}
        assert (await s.get(Setting, "ldap.default_department_id")).value == str(two.keep)  # type: ignore[union-attr]
        # only the department's id is replaced, not a number that happens to be the same
        exam = await s.execute(select(ImportedSnapshot.values).where(ImportedSnapshot.entity == "exam"))
        assert exam.scalar_one() == {"program_id": two.keep, "enrolment": two.gone}
        # the undo of the wizard still knows what it created: it must not archive the kept department
        draft = (await s.execute(select(ProgramDraft))).scalar_one()
        assert (draft.program_id, draft.meta["created"]["program_id"]) == (two.keep, two.gone)
        assert (await s.execute(select(func.count()).select_from(ImportUndo))).scalar_one() == 0


async def test_the_merge_moves_everything_once_and_writes_one_event(two) -> None:  # type: ignore[no-untyped-def]
    async with dbmod.get_session_factory()() as s:
        job = ImportJob(kind="planning-list", status="DONE")
        s.add(job)
        await s.flush()
        s.add(ImportUndo(job_id=job.id, created=1, updated=0, deleted=0, changes=[]))
        await s.commit()
        last = (await s.execute(select(func.max(AuditEvent.id)))).scalar_one() or 0
    r = await _merge(two)
    assert r.status_code == 200, r.text
    assert r.json()["counts"] == COUNTS and r.json()["name"] == KEPT
    await check_merged(two)
    async with dbmod.get_session_factory()() as s:
        ev = (await s.execute(select(AuditEvent).where(AuditEvent.id > last))).scalars().all()
        assert [(e.action, e.entity_type, e.entity_id, e.reversible) for e in ev] == [
            ("department.merge", "department", str(two.keep), False)
        ]
        assert ev[0].actor_id is not None and ev[0].before == {"merged_name": GONE, "merged_id": two.gone}
        assert ev[0].after["moved_classes"] == 2 and ev[0].after["name"] == KEPT


async def test_the_next_import_finds_the_kept_department(two) -> None:  # type: ignore[no-untyped-def]
    assert (await _merge(two)).status_code == 200
    async with dbmod.get_session_factory()() as s:
        before = (await s.execute(select(func.count(Program.id)))).scalar_one()
        cat = Catalog(s, ImportReport("test"))
        for name in (GONE, KEPT, "Deneme Lab. (İÖ)"):  # the last is an older name of the merged one
            found = await cat.program(name)
            assert found is not None and found.id == two.keep, name
        assert (await s.execute(select(func.count(Program.id)))).scalar_one() == before


async def test_the_old_id_leads_to_the_kept_department_also_after_a_second_merge(two) -> None:  # type: ignore[no-untyped-def]
    assert (await _merge(two)).status_code == 200
    async with dbmod.get_session_factory()() as s:
        third = program("Deneme Teknikerliği (İ.Ö.)")
        s.add(third)
        await s.commit()
        assert await dm.current_id(s, two.gone) == two.keep and await dm.current_id(s, 987654) == two.keep
        assert await dm.current_id(s, two.day) == two.day and await dm.current_id(s, 424242) == 424242
        now = await dm.preview(s, third.id, two.keep)
        tid = third.id
        await dm.merge(s, None, tid, two.keep, now["counts"])
        assert await dm.current_id(s, two.gone) == tid


async def test_other_numbers_than_the_confirmed_ones_change_nothing(two) -> None:  # type: ignore[no-untyped-def]
    async with dbmod.get_session_factory()() as s:
        s.add(User(email="dm9@uni.edu.tr", username="dm9", role="TEACHER", department_id=two.gone))
        await s.commit()
    r = await _merge(two)
    assert r.status_code == 409
    detail = r.json()["detail"]
    assert detail["code"] == "counts_changed" and detail["message_tr"]
    assert detail["preview"]["counts"] == {**COUNTS, "people": 2}
    async with dbmod.get_session_factory()() as s:
        assert await s.get(Program, two.gone) is not None
        assert (await s.execute(select(func.count()).where(Section.program_id == two.gone))).scalar_one() == 2
    assert (await _merge(two, detail["preview"]["counts"])).status_code == 200


async def test_a_running_import_is_waited_for(two) -> None:  # type: ignore[no-untyped-def]
    async with dbmod.get_session_factory()() as s:
        s.add(ImportJob(kind="planning-list", status="RUNNING"))
        await s.commit()
    r = await _merge(two)
    assert (r.status_code, r.json()["detail"]["code"]) == (409, "import_running")


async def test_only_who_may_edit_departments(two) -> None:  # type: ignore[no-untyped-def]
    r = await two.client.post(
        "/api/v1/users",
        json={"email": "dm.teacher@uni.edu.tr", "role": "TEACHER", "password": "parola-1234"},
        headers=two.admin,
    )
    assert r.status_code == 201, r.text
    h = await login(two.client, "dm.teacher@uni.edu.tr", "parola-1234")
    for path in ("doubles", f"{two.keep}/merge-options", f"{two.keep}/merge-preview?other_id={two.gone}"):
        assert (await two.client.get(f"{API}/{path}", headers=h)).status_code == 403, path
    r = await two.client.post(f"{API}/{two.keep}/merge", json={"other_id": two.gone, "expected": COUNTS}, headers=h)
    assert r.status_code == 403


async def test_a_live_department_does_not_disappear_into_an_archived_one(two) -> None:  # type: ignore[no-untyped-def]
    async with dbmod.get_session_factory()() as s:
        (await s.get(Program, two.keep)).archived = True  # type: ignore[union-attr]
        await s.commit()
    assert (await _merge(two)).status_code == 200
    async with dbmod.get_session_factory()() as s:
        assert (await s.get(Program, two.keep)).archived is False  # type: ignore[union-attr]
