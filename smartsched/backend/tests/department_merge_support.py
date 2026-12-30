"""One department in two spellings with everything that can hang on it (tests/test_department_merge*.py)."""

from __future__ import annotations

import json
from datetime import date, datetime, time
from types import SimpleNamespace

from app.importers import normalize as n
from app.models import (
    AIProposalDecision,
    Booking,
    BookingPeriod,
    BookingSchedule,
    BookingSeries,
    CatalogAlias,
    ConstraintRow,
    Course,
    ExamRequest,
    Faculty,
    ImportedSnapshot,
    MeetingRequest,
    Permission,
    Program,
    Room,
    RoomAcl,
    ScheduleRun,
    Section,
    Setting,
    Term,
    User,
    UserDepartment,
)
from app.models.ai_usage import AIReservation, AIUsage
from app.models.channels import ChannelDelivery, ChannelDepartmentTarget
from app.models.integrations import CalendarClassRevision, CalendarConnection, CalendarFeedToken, OAuthState
from app.models.learning import (
    LearnedObservation,
    LearnedPrior,
    LearnedPriorSnapshot,
    LearningVersion,
    SuggestionFeedback,
)
from app.models.planning_drafts import PriorityOverride, ProgramDraft
from app.models.studio import StudioPreset
from sqlalchemy.ext.asyncio import AsyncSession

KEPT = "Deneme Laboratuvar Teknikleri (İ.Ö.)"
GONE = "Deneme Laboratuvar Teknikleri İ.Ö."
DAY = "Deneme Laboratuvar Teknikleri"
#: the preview of ``seed``
COUNTS = {
    "classes": 2,
    "requests": 3,
    "exams": 1,
    "people": 1,
    "memberships": 2,
    "bookings": 1,
    "series": 1,
    "room_permissions": 2,
    "calendar_links": 2,
    "channels": 1,
    "priorities": 2,
    "habits": 2,
    "rules": 3,
    "wishes": 1,
    "settings": 3,
}


def program(name: str, **kw: object) -> Program:
    return Program(name=name, canonical_name=n.program_key(name), **kw)


async def seed(s: AsyncSession) -> SimpleNamespace:
    now, today = datetime(2026, 12, 1, 9), date(2026, 12, 1)
    term = Term(code="2026-DENEME", name="Deneme", kind="REGULAR", week_count=14)
    other_term = Term(code="2027-DENEME", name="Deneme 2", kind="REGULAR", week_count=14)
    fac = Faculty(name="Deneme Fakültesi", canonical_name="deneme fakültesi")
    room = Room(code="ZZ901", display_name="ZZ 901", capacity=40)
    course = Course(code="DNM101", display_code="DNM 101")
    users = [User(email=f"dm{i}@uni.edu.tr", username=f"dm{i}", role="TEACHER") for i in range(3)]
    schedule = BookingSchedule(name="Deneme düzeni")
    s.add_all([term, other_term, fac, room, course, *users, schedule])
    await s.flush()
    period = BookingPeriod(
        schedule_id=schedule.id, name="D1", time_start=time(9), time_end=time(9, 40), start_period=1, end_period=1
    )
    keep = program(KEPT, is_evening=True)
    gone = program(
        GONE, faculty_id=fac.id, description="Eski ad", legacy_crbs_department_id=77
    )  # flag missing: old import
    day = program(DAY)
    s.add_all([period, keep, gone, day])
    await s.flush()
    a, b, c = users
    ko, go = str(keep.id), str(gone.id)

    def section(p: Program, label: str) -> Section:
        key = f"DNM101|{p.canonical_name}|{label}"
        return Section(term_id=term.id, course_id=course.id, program_id=p.id, label=label, class_year=1, source_key=key)

    sections = [section(keep, "A"), section(keep, "B"), section(keep, "C"), section(gone, "A"), section(gone, "D")]
    s.add_all([*sections, section(day, "A")])
    await s.flush()
    s.add_all([MeetingRequest(section_id=x.id, day=1) for x in (sections[3], sections[3], sections[4], sections[0])])
    exam = ExamRequest(term_id=term.id, course_code="DNM101", program_id=gone.id)
    s.add(exam)
    await s.flush()
    s.add(ImportedSnapshot(entity="exam", entity_id=exam.id, values={"program_id": gone.id, "enrolment": gone.id}))
    # a: belongs to it, and is a secretary of the kept one; b: a secretary of both; c: a member of the kept one
    a.department_id, c.department_id = gone.id, keep.id
    s.add_all(
        [
            UserDepartment(user_id=a.id, program_id=keep.id),
            UserDepartment(user_id=b.id, program_id=keep.id),
            UserDepartment(user_id=b.id, program_id=gone.id),
            UserDepartment(user_id=c.id, program_id=gone.id),
        ]
    )
    slot = {"term_id": term.id, "period_id": period.id, "room_id": room.id, "user_id": a.id, "department_id": gone.id}
    s.add_all(
        [
            Booking(**slot, date=today, start_period=1, end_period=1),
            BookingSeries(**slot, weekday=1),
        ]
    )
    first, last = Permission(name="dm.view", group="dm"), Permission(name="dm.book", group="dm")
    s.add_all([first, last])
    await s.flush()
    dep = {"entity_type": "room", "context_type": "department"}
    s.add_all(
        [
            RoomAcl(**dep, entity_id=room.id, context_id=keep.id, permissions=[first]),
            RoomAcl(**dep, entity_id=room.id, context_id=gone.id, permissions=[first, last]),
            RoomAcl(entity_type="room_group", entity_id=5, context_type="department", context_id=gone.id),
            RoomAcl(entity_type="room", entity_id=room.id, context_type="user", context_id=gone.id),  # a person's id
        ]
    )
    targets = [
        ChannelDepartmentTarget(kind="teams", department_id=p.id, url_enc="x", host=h)
        for p, h in ((keep, "kept.example"), (gone, "gone.example"))
    ]
    s.add_all(targets)
    await s.flush()
    s.add(ChannelDelivery(kind="teams", event="channel.test", dedupe_key="dm", target_id=targets[1].id))
    prio = {"subject_type": "program", "priority": 3}
    s.add_all(
        [
            PriorityOverride(**prio, term_id=term.id, subject_id=keep.id),
            PriorityOverride(**{**prio, "priority": 9}, term_id=term.id, subject_id=gone.id),
            PriorityOverride(**{**prio, "priority": 5}, term_id=other_term.id, subject_id=gone.id),
            PriorityOverride(term_id=term.id, subject_type="person", subject_id=gone.id, priority=1),
        ]
    )
    s.add_all(
        [
            CalendarFeedToken(
                user_id=a.id, token_hash="t" * 64, scope_kind="department_classes", scope_id=gone.id, label="dep"
            ),
            CalendarFeedToken(user_id=a.id, token_hash="u" * 64, scope_kind="room", scope_id=gone.id, label="room"),
            CalendarConnection(
                user_id=a.id,
                provider="google",
                export_scopes=["my_classes", f"department_classes:{go}", f"department_classes:{ko}"],
            ),
            OAuthState(
                state_hash="s" * 64,
                user_id=a.id,
                provider="google",
                code_verifier_enc="x",
                expires_at=now,
                export_scopes=[f"department_classes:{go}"],
            ),
            CalendarClassRevision(
                uid="class-dm-1",
                term_id=term.id,
                fingerprint="x",
                program_id=gone.id,
                program_ids=[gone.id, keep.id],
                room_ids=[gone.id],
                seen={"rooms": [gone.id], "programs": [gone.id]},
                starts_at=now,
                ends_at=now,
            ),
        ]
    )

    def prior(p: Program, value: str) -> LearnedPrior:
        return LearnedPrior(
            term_id=term.id, subject_type="program", subject_key=str(p.id), attribute="building", value=value
        )

    priors = [prior(keep, "A"), prior(gone, "A"), prior(gone, "B")]
    s.add_all(priors)
    await s.flush()
    same = {"ts": now, "kind": "import", "subject_type": "program", "attribute": "building", "value": "A"}
    s.add_all(
        [
            LearnedObservation(**same, subject_key=ko, source_table="exam_requests", source_id=1),
            LearnedObservation(**same, subject_key=go, source_table="exam_requests", source_id=1),
            LearnedObservation(**same, subject_key=go, source_table="exam_requests", source_id=2),
            SuggestionFeedback(
                prior_id=priors[1].id,
                term_id=term.id,
                subject_type="program",
                subject_key=go,
                attribute="building",
                value="A",
                action="REJECT",
            ),
        ]
    )
    version = LearningVersion(
        term_id=term.id, number=1, checksum="old", diff={"new": [{"scope": f"program|{go}|building|A"}]}
    )
    s.add(version)
    await s.flush()

    def snap(x: LearnedPrior) -> dict[str, object]:
        return {
            "id": x.id,
            "subject_type": "program",
            "subject_key": x.subject_key,
            "attribute": "building",
            "value": x.value,
        }

    # the kept one's habit was not active then: its row is not in the snapshot
    s.add(LearnedPriorSnapshot(version_id=version.id, term_id=term.id, rows=[snap(priors[1]), snap(priors[2])]))
    cohort = f"PROG:{gone.canonical_name}:Y1"
    s.add_all(
        [
            ConstraintRow(
                term_id=term.id,
                kind="no_late_classes",
                params={"cohorts": [cohort, f"PROG:{keep.canonical_name}:Y1", f"PROG:{day.canonical_name}:Y1"]},
            ),
            ConstraintRow(
                term_id=term.id,
                kind="prefer_rooms",
                params={"program": "DENEME LABORATUVAR TEKNİKLERİ İ.Ö."},
                source="TEACHER",
            ),
            ConstraintRow(term_id=term.id, kind="prefer_rooms", params={"program": DAY}),
            StudioPreset(
                name="Hazır",
                rules=[{"kind": "x", "params": {"courses": [{"code": "DNM101", "program": gone.canonical_name}]}}],
                filters={"exclude": {"program": gone.canonical_name}},
            ),
            AIProposalDecision(
                decision="rejected", kind="x", hardness="soft", source="AI", params={"programs": [gone.canonical_name]}
            ),
            ScheduleRun(term_id=term.id, params={"scenario": {"scope": "program", "scope_value": GONE}}),
            ProgramDraft(
                term_id=term.id,
                program_id=gone.id,
                payload={"copied_from": {"program_id": gone.id}, "program": {"name": GONE}},
                meta={"created": {"program_id": gone.id}},
            ),
            AIUsage(feature="chat", provider="x", model="x", outcome="ok", department_id=gone.id),
            AIReservation(department_id=gone.id, expires_at=now),
            CatalogAlias(entity="program", alias="deneme lab. (iö)", target_id=gone.id),
            CatalogAlias(entity="program_id", alias="987654", target_id=gone.id),
            CatalogAlias(entity="faculty", alias="deneme fakülte", target_id=gone.id),
            Setting(
                key="ai.limits",
                value=json.dumps({"departments": {ko: {"monthly_usd": 1}, go: {"monthly_usd": 2}}, "user": {}}),
            ),
            Setting(
                key="learning.habit_overrides", value=json.dumps({f"program|{go}|building|B": {"state": "disabled"}})
            ),
            Setting(key="ldap.default_department_id", value=go),
        ]
    )
    await s.commit()
    return SimpleNamespace(
        keep=keep.id,
        gone=gone.id,
        day=day.id,
        term=term.id,
        room=room.id,
        faculty=fac.id,
        users=[u.id for u in users],
        priors=[p.id for p in priors],
        targets=[t.id for t in targets],
        version=version.id,
        exam=exam.id,
    )
