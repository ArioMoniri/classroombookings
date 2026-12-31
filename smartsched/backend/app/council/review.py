"""Human review: low-confidence items from the blackboard, decisions, and deterministic re-runs.

Item kinds (``blocking`` items must be decided before commit):

| kind | from | blocking | decisions |
|---|---|---|---|
| ``classification`` | structure: sheet kind below the threshold | yes | accept, edit {kind} |
| ``mapping`` | structure: a column below the threshold / unmapped candidate | yes | accept, reject, edit {field} |
| ``merge`` | reconciler: near-duplicate rooms or instructors | yes | accept (same entity), reject (different) |
| ``issue`` | critic: errors and warnings | no | accept (acknowledged) |
| ``rule`` | rule miner: a constraint proposal | no | accept (commit it), reject, edit {hardness, weight} |
| ``rule_text`` | rule-like text with no model available | no | accept (acknowledged) |
| ``plan`` | planner: one term group | no | accept, edit {code, name, kind, week_count, start_date, year} |
| ``file`` | a file that could not be read | no | accept (acknowledged) |
| ``ai_rows`` | rows read by the AI model (:mod:`app.council.airows`) | yes | per row via ``/rows/decisions`` |
| ``person_merge`` | person matcher: a renamed known instructor | yes | accept (merge, default), reject (new) |
| ``class_match`` | a class typed by hand that may be one of the file's | no | accept (the same), reject (another) |
| ``holiday`` | a holiday row of a calendar (:mod:`app.council.holidays`) | no | accept (add it), reject, edit {term} |

Decisions are stored as ``review`` artifacts (append-only; the latest decision per item wins) and each post is
one ``council.review`` audit event. A mapping or classification edit re-runs extract -> reconcile -> planner ->
critic for the job deterministically (no model calls) on the job queue (the job is ``RUNNING`` meanwhile).
Decisions are also remembered for the next upload with the same file signature (:mod:`app.council.memory`).
"""

from __future__ import annotations

import asyncio
from collections import Counter
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core import safe_files
from app.council import critic, holidays, planner, reconcile, storage
from app.council.i18n import (
    FIELD_NAMES,
    SHEET_KINDS,
    SHEET_QUESTIONS,
    TERM_KIND_EN,
    column_titles,
    option_labels,
)
from app.council.lexicon import FIELDS
from app.council.read_note import READ_NOTES, read_note
from app.council.structure import KINDS, SheetAnalysis
from app.models import CouncilJob, User
from app.models.base import utcnow
from app.services.events import publish_event

BLOCKING = {"classification", "mapping", "merge", "person_merge"}
#: every item kind :func:`build_items` emits (the frontend's REVIEW_KINDS must list each: a contract test)
ITEM_KINDS = (
    "classification",
    "mapping",
    "merge",
    "issue",
    "rule",
    "rule_text",
    "plan",
    "file",
    "ai_rows",
    "person_merge",
    "class_match",
    "holiday",
)
ACTIONS = {"accept", "reject", "edit"}


async def decisions(session: AsyncSession, job_id: int) -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    for art in await storage.all_of(session, job_id, "review"):
        out.update(art.payload.get("decisions", {}))
    return out


def _threshold(job: CouncilJob) -> float:
    from app.core.config import get_settings

    return float((job.settings or {}).get("review_threshold") or get_settings().council_review_threshold)


async def build_items(session: AsyncSession, job: CouncilJob) -> list[dict[str, Any]]:
    thr = _threshold(job)
    decided = await decisions(session, job.id)
    items: list[dict[str, Any]] = []

    def add(item_id: str, kind: str, title: str, *, legacy_id: str | None = None, **extra: Any) -> None:
        items.append(
            {
                "id": item_id,
                "kind": kind,
                "title": title,
                "blocking": kind in BLOCKING,
                "decision": decided.get(item_id) or (decided.get(legacy_id) if legacy_id else None),
                **extra,
            }
        )

    names = {f["index"]: f["filename"] for f in job.files}
    for f in job.files:
        # FL-R19-ADM-004: the row of a scan or a broken file already says that it was not read, and there is nothing to
        # decide about it; free text that only the AI model can turn into rows stays a note for the reviewer
        if f.get("route") == "ai-off":
            add(
                f"file:{f['index']}",
                "file",
                f"{f['filename']}: {f.get('message') or 'could not be read'}",
                file_index=f["index"],
                confidence=0.0,
            )
    for fi, art in (await storage.latest_by_file(session, job.id, "structure")).items():
        for a_dict in art.payload.get("analyses", []):
            a = SheetAnalysis.from_dict(a_dict)
            if a.grid < 0:
                continue
            where = f"{names.get(fi, fi)} / {a.name}"
            if a.confidence < thr:
                add(
                    f"cls:{fi}:{a.grid}",
                    "classification",
                    f"{where}: {SHEET_QUESTIONS[a.kind][1]}",
                    title_tr=f"{where}: {SHEET_QUESTIONS[a.kind][0]}",
                    file_index=fi,
                    grid=a.grid,
                    confidence=a.confidence,
                    current={"kind": a.kind},
                    options=list(KINDS),
                    option_labels=option_labels(SHEET_KINDS),
                    notes=a.notes,
                )
            if a.kind == "timetable_grid":
                continue
            for c in a.columns:
                low = c.field is not None and c.confidence < thr
                missed = c.field is None and any(float(s) >= 0.5 for _, s in c.alternatives)
                if low or missed:
                    titles = column_titles(f"{where}: '{c.header or c.index}'", c.field)
                    add(
                        f"map:{fi}:{a.grid}:{c.index}",
                        "mapping",
                        titles["title"],
                        title_tr=titles["title_tr"],
                        file_index=fi,
                        grid=a.grid,
                        column=c.index,
                        confidence=c.confidence,
                        current={"field": c.field},
                        alternatives=c.alternatives,
                        samples=c.samples,
                        options=["", *FIELDS],
                        option_labels=option_labels(FIELD_NAMES),
                        source=c.source,
                    )
    dataset = await storage.latest(session, job.id, "dataset")
    if dataset is not None:
        from app.council.memory import legacy_merge_item_id, merge_item_id

        for m in dataset.payload.get("merges", []):
            add(
                merge_item_id(m),  # opaque: the names stay inside `current` (planners only, T-R1-22)
                "merge",
                f"Same {m['kind']}? '{m['a']}' and '{m['b']}'",
                confidence=m["score"],
                current=m,
                legacy_id=legacy_merge_item_id(m),
            )
    issues = await storage.latest(session, job.id, "issues")
    if issues is not None:
        for n, iss in enumerate(issues.payload.get("issues", [])):
            if iss["severity"] in ("error", "warning"):
                add(
                    f"issue:{n}:{iss['code']}",
                    "issue",
                    iss["message"],
                    severity=iss["severity"],
                    code=iss["code"],
                    sources=iss.get("sources", [])[:5],
                    count=len(iss.get("records", [])),
                )
    for fi, art in (await storage.latest_by_file(session, job.id, "rules")).items():
        for n, p in enumerate(art.payload.get("proposals", [])):
            add(
                f"rule:{fi}:{n}",
                "rule",
                p.get("title") or p.get("nl_text") or p.get("kind", "rule"),
                file_index=fi,
                current={
                    "kind": p.get("kind"),
                    "hardness": p.get("hardness"),
                    "weight": p.get("weight"),
                    "nl_text": p.get("nl_text"),
                },
                source=p.get("_source"),
                text=p.get("_text"),
                confidence=p.get("confidence"),
            )
        pending = art.payload.get("pending", [])
        if pending:
            add(
                f"rule_text:{fi}",
                "rule_text",
                f"{names.get(fi, fi)}: {len(pending)} rule-like text(s) need the AI model to become constraints",
                file_index=fi,
                texts=pending[:30],
            )
    plan = await storage.latest(session, job.id, "plan")
    if plan is not None:
        for g_i, g in enumerate(plan.payload.get("groups", [])):
            files = ", ".join(str(names.get(i, i)) for i in g["files"])
            add(
                f"plan:{g_i}",
                "plan",
                f"Term {g['code']} ({TERM_KIND_EN.get(g['kind'], g['kind'])}, {g['week_count']} weeks) from {files}",
                current={k: g[k] for k in ("code", "name", "kind", "week_count", "start_date", "year")},
                confidence=g["confidence"],
                files=g["files"],
                evidence=g.get("evidence", []),
                # FIX-A: two existing terms fit the group: the reviewer picks one (edit {code}) or accepts a new one
                **(
                    {"blocking": True, "term_candidates": g["term_candidates"], "file_indexes": list(g["files"])}
                    if g.get("term_candidates")
                    else {"term_id": g["term_id"]}
                    if g.get("term_id")
                    else {}
                ),
            )
    # renamed instructors (owner decision 2026-10-17): "Aynı kişi mi?" before a second person is created
    for item_id, title, extra in await person_merge_items(session, job):
        add(item_id, "person_merge", title, legacy_id=extra.pop("legacy_id", None), **extra)
    for item_id, title, extra in await class_match_items(session, job):
        add(item_id, "class_match", title, **extra)
    for p in await holidays.proposals(session, job, decided, effective_plan(job.plan or {}, decided)):
        item_id, title, extra = holidays.review_item(p)
        add(item_id, "holiday", title, **extra)
    # rows read by the AI model: one blocking item per file until a person decided each row (P19-A2)
    from app.council import airows

    items.extend(await airows.review_items(session, job, decided))
    # intake memory: remembered decisions of earlier jobs as visible suggestions (never applied by themselves)
    from app.council import memory

    for extra in await memory.recall(session, job, items):
        extra["decision"] = decided.get(extra["id"])
        extra["options"] = ["", *FIELDS]
        extra["option_labels"] = option_labels(FIELD_NAMES)
        items.append(extra)
    return items


async def _term_ids(session: AsyncSession, job: CouncilJob) -> list[int] | None:
    """The existing terms the job's planner groups name: the same code, else the one term the group matches
    (:mod:`app.council.term_match`: the season in any spelling and the year or dates; "2026-2027-GUZ" ->
    "2026-GUZ"). ``None``: no group names an existing term (the people of every term are then the known ones)."""
    from app.council import term_match

    out: list[int] = []
    for g in (job.plan or {}).get("groups", []):
        if not str(g.get("code") or "").strip():
            continue
        found = await term_match.candidates(session, {**g, "year": g.get("year") or job.year_hint})
        out += [found[0].id] if len(found) == 1 else []
    return sorted(set(out)) or None


async def class_match_items(session: AsyncSession, job: CouncilJob) -> list[tuple[str, str, dict[str, Any]]]:
    """``(item id, title, fields)`` of the "Aynı ders mi?" questions: a class typed by hand (``MAN:``) that may be a
    class of the file, where the commit does not join them by itself (:mod:`app.importers.adopt`: exactly one with the
    same course, programme and section). Not answered = two classes, as without the question."""
    import hashlib

    from sqlalchemy import select

    from app.council.commit import _section
    from app.council.term_match import candidates
    from app.importers import normalize as n
    from app.importers.adopt import HandMadeSections, class_key, is_hand_made
    from app.importers.catalog import Catalog
    from app.importers.report import ImportReport
    from app.models import Course, Program, Section

    out: list[tuple[str, str, dict[str, Any]]] = []
    records: dict[int, list[dict[str, Any]]] | None = None
    for g in (job.plan or {}).get("groups", []):
        if not str(g.get("code") or "").strip():
            continue
        terms = await candidates(session, {**g, "year": g.get("year") or job.year_hint})
        if len(terms) != 1:
            continue
        rows = select(Section, Course.code).join(Course, Course.id == Section.course_id)
        found = (await session.execute(rows.where(Section.term_id == terms[0].id, Section.archived.is_(False)))).all()
        typed = [(s, str(code)) for s, code in found if is_hand_made(s.source_key)]
        if not typed:
            continue
        courses = {n.course_key(code) for _, code in typed}
        there = {
            (n.course_key(code), s.program_id, n.tr_casefold(s.label or ""))
            for s, code in found
            if not is_hand_made(s.source_key)
        }
        hand_made = HandMadeSections(typed)
        catalog = Catalog(session, ImportReport(kind="council", filename=None, term_code=None))
        records = records if records is not None else await storage.records_by_file(session, job)
        left: dict[str, tuple[int, dict[str, Any], str | None]] = {}
        for fi in g.get("files", []):
            for r in records.get(int(fi), []):
                if r.get("type") != "meeting" or n.course_key(r.get("course_code") or "") not in courses:
                    continue
                label = _section(r.get("section")) or None
                key = class_key(r["course_code"], r.get("program"), label)
                if key in left:
                    continue
                program = await catalog.known_program(r.get("program"))
                pid = program.id if program else None
                if (n.course_key(r["course_code"]), pid, n.tr_casefold(label or "")) in there:
                    continue  # the file's class is in the term already
                if hand_made.take(r["course_code"], pid, label) is None:
                    left[key] = (int(fi), r, label)
        names = dict((await session.execute(select(Program.id, Program.name))).all()) if left else {}
        code_of = {s.id: n.display_course_code(code) for s, code in typed}

        def shown(code: str, label: str | None, program: str | None, sect: str) -> str:
            return ", ".join(x for x in (code, f"{sect} {label}" if label else "", program or "") if x)

        for key, (fi, r, label) in left.items():
            for sec in hand_made.near(r["course_code"], label):
                mine = (code_of[sec.id], sec.label, names.get(sec.program_id or 0))
                file = (n.display_course_code(r["course_code"]), label, r.get("program"))
                en, tr = ((shown(*mine, word), shown(*file, word)) for word in ("section", "şube"))
                digest = hashlib.sha256(f"{key}|{sec.id}".encode()).hexdigest()[:16]
                out.append(
                    (
                        f"class:{fi}:{digest}",
                        f"Same class? Typed by hand: {en[0]}. In the file: {en[1]}.",
                        {
                            "title_tr": f"Aynı ders mi? Elle girilen: {tr[0]}. Dosyadaki: {tr[1]}.",
                            "file_index": fi,
                            "section_id": sec.id,
                            "class_key": key,
                            "choices": [
                                {"code": "merge", "label_tr": "Evet, aynı ders", "label_en": "Yes, the same class"},
                                {"code": "keep_new", "label_tr": "Hayır, ayrı ders", "label_en": "No, another class"},
                            ],
                        },
                    )
                )
    return out


async def person_merge_items(session: AsyncSession, job: CouncilJob) -> list[tuple[str, str, dict[str, Any]]]:
    """``(item id, title, fields)`` of the "Aynı kişi mi?" questions (:mod:`app.services.person_match`): for each
    instructor a file names who is not a known person yet (the commit would create them), the matcher against the
    known people of the job's term (their courses from the term's sections, their e-mail); a ``near`` match of exactly
    one person who teaches a course in common becomes a blocking item, merge by default. ``key`` / ``exact`` reuse the
    person (as the commit already does), ``ambiguous`` / ``new`` stay as they are. The id is opaque (no name in it,
    T-R1-22); the names travel in the item's fields, for planners only (``api/v1/council._redact``)."""
    import hashlib

    from sqlalchemy import select

    from app.council import text as tx
    from app.importers import normalize as n
    from app.models import Course, Instructor, Section, SectionInstructor
    from app.services.person_match import IncomingPerson, KnownPerson, match_person, review_item

    records = await storage.records_by_file(session, job)
    # a spelling the reviewer already merged into another of the files (the reconciler's "merge" item, accepted) is
    # written as that one: it is asked about as that one, never on its own (it would ask again after the commit)
    from app.council.memory import legacy_merge_item_id, merge_item_id

    decided = await decisions(session, job.id)
    dataset = await storage.latest(session, job.id, "dataset")
    alias: dict[str, str] = {}
    for m in dataset.payload.get("merges", []) if dataset is not None else []:
        md = decided.get(merge_item_id(m)) or decided.get(legacy_merge_item_id(m))
        if m.get("kind") == "instructor" and md and md.get("action") == "accept":
            alias[tx.person_key(m["b"])] = m["a"]
    emails: dict[str, str] = {}
    staff_nos: dict[str, Any] = {}
    incoming: dict[tuple[int, str], dict[str, Any]] = {}
    for fi, recs in sorted(records.items()):
        for r in recs:
            if r.get("type") == "staff" and r.get("name"):
                k = tx.person_key(r["name"])
                if r.get("email"):
                    emails.setdefault(k, str(r["email"]))
                if r.get("staff_no") not in (None, ""):
                    staff_nos.setdefault(k, r["staff_no"])
            if r.get("type") != "meeting":
                continue
            for cell in r.get("instructors") or []:
                raw = alias.get(tx.person_key(cell), cell)
                if n.non_person_reason(raw) is not None or n.canon_person_name(raw) is None:
                    continue
                k = tx.person_key(raw)
                if not k:
                    continue
                entry = incoming.setdefault((fi, k), {"raw": raw, "courses": set()})
                if r.get("course_code"):
                    entry["courses"].add(str(r["course_code"]))
    if not incoming:
        return []
    canon = {key: n.canon_person_name(e["raw"]).canonical for key, e in incoming.items()}  # type: ignore[union-attr]
    found = select(Instructor.canonical_name).where(Instructor.canonical_name.in_(set(canon.values())))
    existing = set((await session.execute(found)).scalars().all())
    todo = {key: e for key, e in incoming.items() if canon[key] not in existing}
    if not todo:
        return []
    q = (
        select(Instructor.id, Instructor.full_name, Instructor.email, Course.code, Instructor.canonical_name)
        .join(SectionInstructor, SectionInstructor.instructor_id == Instructor.id)
        .join(Section, Section.id == SectionInstructor.section_id)
        .join(Course, Course.id == Section.course_id)
        .where(Instructor.archived.is_(False))
    )
    term_ids = await _term_ids(session, job)
    if term_ids:
        q = q.where(Section.term_id.in_(term_ids))
    people: dict[int, dict[str, Any]] = {}
    by_course: dict[str, set[int]] = {}
    for iid, name, email, code, canonical in (await session.execute(q)).all():
        p = people.setdefault(iid, {"name": name, "email": email, "courses": set(), "canonical": canonical})
        p["courses"].add(code)
        by_course.setdefault(n.course_key(code), set()).add(iid)
    # FIX-A (e2e 2026-10-18): the people of the job's other planner groups. A person two groups name in two
    # spellings is asked about once, before either commit (``person:pair:``); after the first commit created one
    # spelling, the question against that person carries the same answer (its ``legacy_id``)
    group_of = {int(fi): gi for gi, g in enumerate((job.plan or {}).get("groups", [])) for fi in g.get("files", [])}
    by_canon: dict[str, list[tuple[int, str]]] = {}
    for (fi2, key2), c2 in canon.items():
        by_canon.setdefault(c2, []).append((fi2, key2))

    def pair_id(a: str, b: str) -> str:
        return "person:pair:" + hashlib.sha256("|".join(sorted((a, b))).encode()).hexdigest()[:16]

    def other_group(fi_a: int, fi_b: int) -> bool:
        return group_of.get(fi_a) is not None and group_of.get(fi_b) is not None and group_of[fi_a] != group_of[fi_b]

    asked: set[tuple[int, str]] = set()
    out: list[tuple[str, str, dict[str, Any]]] = []
    for (fi, key), e in sorted(todo.items(), key=lambda kv: kv[0]):
        person = IncomingPerson(
            name=e["raw"], courses=frozenset(e["courses"]), email=emails.get(key), staff_no=staff_nos.get(key)
        )
        # the matcher needs a course in common for a near match: only those people (and a key match) can qualify
        ids = set().union(*(by_course.get(n.course_key(c), set()) for c in e["courses"])) if e["courses"] else set()
        if person.email:
            ids |= {i for i, p in people.items() if (p["email"] or "").strip().lower() == person.email.strip().lower()}
        known = [
            KnownPerson(id=i, name=people[i]["name"], courses=frozenset(people[i]["courses"]), email=people[i]["email"])
            for i in sorted(ids)
        ]
        match = match_person(person, known)
        item = review_item(person, match, known) if match.kind == "near" else None
        if item is None:
            continue
        digest = hashlib.sha256(f"{key}|{item['existing_id']}".encode()).hexdigest()[:16]
        fields = {k: v for k, v in item.items() if k not in ("kind", "options")}
        fields.update(choices=item["options"], file_index=fi, raw=e["raw"], title_tr=item["message_tr"])
        target = people[int(item["existing_id"])].get("canonical")
        peer = next(((f2, k2) for f2, k2 in by_canon.get(target or "", []) if other_group(fi, f2)), None)
        if peer is not None:
            fields["legacy_id"] = pair_id(key, peer[1])
        asked.add((fi, key))
        out.append((f"person:{fi}:{digest}", item["message_en"], fields))
    out += _pair_items(todo, asked, emails, staff_nos, other_group, pair_id)
    return out


def _pair_items(
    todo: dict[tuple[int, str], dict[str, Any]],
    asked: set[tuple[int, str]],
    emails: dict[str, str],
    staff_nos: dict[str, Any],
    other_group: Any,
    pair_id: Any,
) -> list[tuple[str, str, dict[str, Any]]]:
    """FIX-A: "Aynı kişi mi?" between two people nobody knows yet, named by files of two planner groups (one
    question per pair; it holds both groups' commits, ``file_indexes``). No person exists yet, so there is no
    ``existing_id``: an accepted pair writes nothing at the first commit, and the second commit's question
    against the person the first one created takes the same answer."""
    from app.importers import normalize as n
    from app.services.person_match import IncomingPerson, KnownPerson, match_person, review_item

    entries = sorted(todo.items(), key=lambda kv: kv[0])
    peers = {-(i + 1): (fi, key, e) for i, ((fi, key), e) in enumerate(entries)}  # synthetic ids: never an instructor's
    by_course: dict[str, set[int]] = {}
    for pid, (_fi, _key, e) in peers.items():
        for c in e["courses"]:
            by_course.setdefault(n.course_key(c), set()).add(pid)
    out: list[tuple[str, str, dict[str, Any]]] = []
    seen: set[str] = set()
    for (fi, key), e in entries:
        if (fi, key) in asked or not e["courses"]:
            continue
        ids = set().union(*(by_course.get(n.course_key(c), set()) for c in e["courses"]))
        known = [
            KnownPerson(
                id=pid,
                name=peers[pid][2]["raw"],
                courses=frozenset(peers[pid][2]["courses"]),
                email=emails.get(peers[pid][1]),
            )
            for pid in sorted(ids)
            if other_group(fi, peers[pid][0]) and peers[pid][1] != key and (peers[pid][0], peers[pid][1]) not in asked
        ]
        if not known:
            continue
        person = IncomingPerson(
            name=e["raw"], courses=frozenset(e["courses"]), email=emails.get(key), staff_no=staff_nos.get(key)
        )
        match = match_person(person, known)
        item = review_item(person, match, known) if match.kind == "near" else None
        if item is None:
            continue
        p_fi, p_key, _p = peers[int(item["existing_id"])]
        item_id = pair_id(key, p_key)
        if item_id in seen:
            continue
        seen.add(item_id)
        fields = {k: v for k, v in item.items() if k not in ("kind", "options")}
        fields.update(
            choices=item["options"],
            existing_id=None,
            file_index=fi,
            file_indexes=sorted({fi, p_fi}),
            raw=e["raw"],
            title_tr=item["message_tr"],
        )
        out.append((item_id, item["message_en"], fields))
    return out


def effective_plan(plan: dict[str, Any], decided: dict[str, dict[str, Any]]) -> dict[str, Any]:
    out = {**plan, "groups": [dict(g) for g in plan.get("groups", [])]}
    for g_i, g in enumerate(out["groups"]):
        d = decided.get(f"plan:{g_i}")
        if d and d.get("action") == "edit" and isinstance(d.get("value"), dict):
            for k in ("code", "name", "kind", "week_count", "start_date", "year"):
                if k in d["value"] and d["value"][k] not in (None, ""):
                    g[k] = d["value"][k]
    return out


async def rerun_deterministic(session: AsyncSession, job: CouncilJob, file_indexes: set[int]) -> None:
    """Re-extract ``file_indexes`` with the reviewed structure, then reconcile, plan and critic again."""
    from app.council.extract import extract, rule_texts
    from app.council.render import render_file

    decided = await decisions(session, job.id)
    structures = await storage.latest_by_file(session, job.id, "structure")
    for fi in sorted(file_indexes):
        art = structures.get(fi)
        entry = next((f for f in job.files if f["index"] == fi), None)
        if art is None or entry is None or not art.payload.get("analyses"):
            continue
        analyses = [SheetAnalysis.from_dict(a) for a in art.payload["analyses"]]
        for a in analyses:
            d = decided.get(f"cls:{fi}:{a.grid}")
            if d and d.get("action") == "edit" and (d.get("value") or {}).get("kind") in KINDS:
                a.kind, a.confidence, a.source = d["value"]["kind"], 1.0, "review"
            elif d and d.get("action") == "accept":
                a.confidence = max(a.confidence, 1.0)
            for c in a.columns:
                cd = decided.get(f"map:{fi}:{a.grid}:{c.index}")
                if not cd:
                    continue
                if cd.get("action") == "reject":
                    c.field, c.source = None, "review"
                elif cd.get("action") == "edit":
                    field = (cd.get("value") or {}).get("field") or None
                    c.field, c.source = (field if field in FIELDS else None), "review"
                c.confidence = 1.0
        await storage.add_artifact(
            session,
            job.id,
            "structure",
            {**art.payload, "analyses": [a.to_dict() for a in analyses]},
            file_index=fi,
            confidence=min((a.confidence for a in analyses if a.grid >= 0), default=None),
        )
        path = storage.file_path(job.id, entry)
        rendered = await safe_files.run_isolated(render_file, path.read_bytes(), entry["filename"])
        records = await asyncio.to_thread(extract, rendered, analyses, year_hint=job.year_hint)
        texts = rule_texts(rendered, analyses, records)
        counts = dict(Counter(r["type"] for r in records))
        await storage.add_artifact(
            session,
            job.id,
            "records",
            {"records": records, "counts": counts, "warnings": [], "route": "general (reviewed)"},
            file_index=fi,
        )
        await storage.add_artifact(session, job.id, "rule_texts", {"texts": texts}, file_index=fi)
        files = [dict(f) for f in job.files]
        for f in files:
            if f["index"] == fi:
                f["counts"] = counts
                f["kinds"], f["rule_texts"] = sorted({a.kind for a in analyses}), len(texts)
                if f.get("message") in (None, *READ_NOTES):  # said again for the sheet as it is read now
                    f["message"] = read_note(records, f["kinds"], rendered.format, len(texts))
        job.files = files
    records_all = await storage.records_by_file(session, job)
    dataset = reconcile.reconcile([(f["index"], f["filename"], records_all.get(f["index"], [])) for f in job.files])
    await storage.add_artifact(session, job.id, "dataset", dataset)
    old_plan = await storage.latest(session, job.id, "plan")
    meta = [
        {
            "index": f["index"],
            "filename": f["filename"],
            "sheets": [],
            "unread": planner.unread(f, records_all.get(f["index"], [])),
        }
        for f in job.files
    ]
    axes: list[list[list[str]]] = []
    for art in structures.values():
        for a in art.payload.get("analyses", []):
            axes.extend(ax.get("slots", []) for ax in a.get("axes", []))
        if art.payload.get("shape") == "weekly-grid":
            axes.append([[p["start"], p["end"]] for p in planner.DEFAULT_GRID])
    new_plan = planner.plan(meta, records_all, axes, lang=job.lang)
    from app.council import term_match

    await term_match.resolve_groups(session, new_plan)  # FIX-A: the existing term of each group
    if old_plan is not None:  # sheet names are not re-read here; keep the earlier week lists per group code
        old = {g["code"]: g for g in old_plan.payload.get("groups", [])}
        for g in new_plan["groups"]:
            if g["code"] in old and not g["weeks"]:
                g["weeks"] = old[g["code"]]["weeks"]
    await storage.add_artifact(session, job.id, "plan", new_plan)
    job.plan = new_plan
    prev = await storage.latest(session, job.id, "issues")
    keep = [i for i in (prev.payload.get("issues", []) if prev else []) if i["code"] == "judge_mismatch"]
    issues = critic.check(dataset, records_all, new_plan) + keep
    await storage.add_artifact(session, job.id, "issues", {"issues": issues})


async def _status_after_review(session: AsyncSession, job: CouncilJob, before: str) -> list[dict[str, Any]]:
    items = await build_items(session, job)
    blocking = [it for it in items if it["blocking"] and it["decision"] is None]
    if before in ("REVIEW", "READY"):
        job.status = "REVIEW" if blocking else "READY"
    else:
        job.status = before
    job.summary = {**(job.summary or {}), "review_items": len(items), "blocking_items": len(blocking)}
    return blocking


async def apply_decisions(
    session: AsyncSession, job: CouncilJob, items_in: list[dict[str, Any]], actor: User | None
) -> dict[str, Any]:
    """Store the decisions (one ``council.review`` audit event) and, when a mapping or classification changed,
    queue the deterministic re-run of the affected files (:func:`enqueue_rerun`): the job is ``RUNNING`` until
    it has finished (commit is refused meanwhile), then ``REVIEW`` / ``READY`` again."""
    user_id = actor.id if actor is not None else None
    known = {it["id"]: it for it in await build_items(session, job)}
    stored: dict[str, dict[str, Any]] = {}
    errors: list[str] = []
    for d in items_in:
        item = known.get(d["id"])
        if item is None:
            errors.append(f"unknown review item {d['id']}")
            continue
        if d["action"] not in ACTIONS:
            errors.append(f"{d['id']}: unknown action {d['action']}")
            continue
        value = d.get("value") if isinstance(d.get("value"), dict) else None
        if item["kind"] == "ai_rows":
            errors.append(f"{d['id']}: decide the rows themselves (POST /council/jobs/{{id}}/rows/decisions)")
            continue
        if d["action"] == "edit":
            if item["kind"] == "mapping" and (value is None or (value.get("field") or "") not in ("", *FIELDS)):
                errors.append(f"{d['id']}: edit needs value.field from the field list")
                continue
            if item["kind"] == "classification" and (value is None or value.get("kind") not in KINDS):
                errors.append(f"{d['id']}: edit needs value.kind from the kind list")
                continue
            if item["kind"] == "rule" and value is not None:
                if value.get("hardness") not in (None, "hard", "soft"):
                    errors.append(f"{d['id']}: hardness must be hard or soft")
                    continue
                if value.get("weight") is not None and not 1 <= int(value["weight"]) <= 10:
                    errors.append(f"{d['id']}: weight must be 1..10")
                    continue
            if item["kind"] == "holiday" and value is None:
                errors.append(f"{d['id']}: edit needs value.term")
                continue
            if item["kind"] in ("merge", "person_merge", "class_match", "issue", "rule_text", "file", "ai_rows"):
                errors.append(f"{d['id']}: {item['kind']} items can only be accepted or rejected")
                continue
        if item["kind"] == "holiday" and (why := holidays.refuse(item, d["action"], value)):
            errors.append(f"{d['id']}: {why}")
            continue
        stored[d["id"]] = {"action": d["action"], "value": value, "by": user_id, "at": utcnow().isoformat()}
    if stored:
        await storage.add_artifact(session, job.id, "review", {"decisions": stored})
        await session.flush()
        # one audit event per review post: which items, which action (values are field / kind names, no content)
        await publish_event(
            session,
            "council.review",
            "council_job",
            job.id,
            after={
                "decisions": {
                    i: {
                        "kind": known[i]["kind"],
                        "action": d["action"],
                        **(
                            {"value": d["value"]}
                            if d["value"]
                            and known[i]["kind"] in ("mapping", "classification", "rule", "plan", "holiday")
                            else {}
                        ),
                    }
                    for i, d in stored.items()
                },
                "count": len(stored),
            },
            actor=actor,
        )
        from app.council import memory

        await memory.remember(session, job, {i: (known[i], d) for i, d in stored.items()}, actor)
    rerun = {
        known[i]["file_index"]
        for i, d in stored.items()
        if known[i]["kind"] in ("mapping", "classification") and d["action"] in ("edit", "reject")
    }
    before = job.status
    if rerun:
        job.settings = {**(job.settings or {}), "status_before_rerun": before}
        job.status = "RUNNING"
        items = await build_items(session, job)
        blocking = [it for it in items if it["blocking"] and it["decision"] is None]
    else:
        blocking = await _status_after_review(session, job, before)
    await session.commit()
    if rerun:
        enqueue_rerun(job.id, sorted(rerun))
    return {
        "saved": len(stored),
        "errors": errors,
        "rerun_files": sorted(rerun),
        "rerun_queued": bool(rerun),
        "blocking": len(blocking),
    }


async def run_rerun(job_id: int, files: list[int]) -> dict[str, Any]:
    """Queue body of a review re-run (deterministic, no model calls)."""
    from app.core.db import get_session_factory

    async with get_session_factory()() as s:
        job = await s.get(CouncilJob, job_id)
        if job is None:
            raise ValueError(f"council job {job_id} not found")
        await rerun_deterministic(s, job, set(files))
        before = str((job.settings or {}).get("status_before_rerun") or "REVIEW")
        blocking = await _status_after_review(s, job, before)
        await s.commit()
        return {"status": job.status, "blocking": len(blocking), "files": files}


def enqueue_rerun(job_id: int, files: list[int]) -> None:
    from app.core.db import get_session_factory
    from app.workers.queue import JobState, get_queue

    async def body(progress: Any) -> dict[str, Any]:
        if progress:
            progress(f"re-reading {len(files)} file(s) with the reviewed mapping", 10)
        return await run_rerun(job_id, files)

    async def on_status(st: JobState) -> None:
        if st.status != "FAILED":
            return
        async with get_session_factory()() as s:
            job = await s.get(CouncilJob, job_id)
            if job is not None and job.status == "RUNNING":
                job.status = str((job.settings or {}).get("status_before_rerun") or "REVIEW")
                job.error = f"review re-run failed: {(st.error or 'failed')[:1900]}"
                await s.commit()

    get_queue().enqueue(f"council-review:{job_id}:{utcnow().timestamp():.0f}", body, on_status=on_status)


__all__ = [
    "BLOCKING",
    "ITEM_KINDS",
    "apply_decisions",
    "build_items",
    "decisions",
    "effective_plan",
    "enqueue_rerun",
    "rerun_deterministic",
    "run_rerun",
]
