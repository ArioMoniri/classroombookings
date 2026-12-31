"""Manual moves are checked with the same hard-rule evaluation that scores the run (round-1 R1-M-05).

The move dialog's server check (``calendar_views.check_candidate``) looks at the target cell: room clashes, blocks,
bookings, capacity, PC / TIP rooms, cohort and instructor clashes. The run's hard score after an edit comes from the
planner-level check (``planner_check`` + ``publish_guard.integrity``), which also knows the planner's own decisions:
a LOCKED request keeps its definitive room and its fixed time, joint lectures sit together, accepted exceptions are
reported. A move the dialog called "uygun" could therefore drop a published run from hard 100 to 99 with nothing
named (PHAR 240 §1 moved out of its locked A 206).

:func:`planner_issues` runs the planner-level check on the run *as it would be after the moves* and returns, per
moved assignment, every hard finding the moves add (blocking under ``publish_guard.integrity``: a violation or a
manual break no recorded override explains). The callers add them to the move's hard issues, so such a move is
never "uygun": a planner gets the reason, an administrator may force it with a written reason (recorded override,
counted against the hard score and listed on the run).
"""

from __future__ import annotations

from collections.abc import Callable, Iterable
from dataclasses import dataclass, replace
from datetime import date
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Assignment, ScheduleRun
from app.schemas.calendar import Issue, Text2

#: planner-level rules -> the move-check codes that already name the same break (no duplicate line)
COVERED: dict[str, frozenset[str]] = {
    "room_double_booking": frozenset({"room_overlap", "batch_overlap", "booking", "seats"}),
    "capacity": frozenset({"capacity", "seats"}),
    "blocked": frozenset({"block", "booking"}),
    "tags": frozenset({"pc", "tip"}),
    "cohort": frozenset({"cohort"}),
    "instructor": frozenset({"instructor"}),
    "time": frozenset({"out_of_range"}),
}
RULE_TR: dict[str, str] = {
    "locked_room": "planlayıcının kilitli dersliği",
    "time": "istenen gün / saat",
    "weeks": "dersin haftaları",
    "room_double_booking": "derslik çakışması",
    "blocked": "dolu derslik",
    "capacity": "kapasite",
    "tags": "derslik özelliği",
    "cohort": "sınıf çakışması",
    "instructor": "öğretim elemanı çakışması",
    "policy_lock_dropped": "kilitli dersin yerleşmesi",
}


@dataclass(frozen=True)
class TrialMove:
    """One moved assignment: its rows and the weeks of each that move, and the target cell."""

    base_id: int
    parts: tuple[tuple[int, tuple[int, ...]], ...]  # (assignment id, weeks moved)
    day: int
    start: int
    end: int
    rooms: tuple[int, ...]
    #: week -> the date the row gets on its new day (``None``: the row keeps its date)
    date_of: Callable[[int], date | None] | None = None


#: the columns of a row the planner-level check reads
_READ = ("run_id", "meeting_request_id", "exam_request_id", "week", "weeks", "day", "date", "start_period",
         "end_period", "room_ids", "label", "course_codes", "tags", "is_locked", "origin", "source_key")  # fmt: skip


def _copy(a: Assignment, aid: int, **change: Any) -> Assignment:
    """A transient row (never added to a session) like ``a`` with ``change``."""
    return Assignment(**{**{c: getattr(a, c) for c in _READ}, "archived": False, **change, "id": aid})


def _key(f: Any) -> tuple[str, tuple[int, ...], str]:
    return (str(f["rule"]), tuple(sorted(int(r) for r in f["request_ids"])), str(f["message"]))


def _text(f: dict[str, Any], labels: dict[int, str]) -> Text2:
    rule = str(f["rule"])
    who = ", ".join(labels.get(int(r), f"#{r}") for r in f["request_ids"][:3])
    msg = str(f["message"])
    if rule == "locked_room":
        tr = (
            f"{who} planlama listesinde kendi dersliğine kilitli; başka dersliğe taşımak planlayıcının kilidini "
            f"bozar (kesin kural)"
        )
        en = f"{who} is locked to its own room in the planning list; moving it breaks the planner's lock (hard rule)"
    elif rule == "time":
        tr = f"{who} planlama listesinde bu gün ve saate sabit; başka saate taşımak kesin kuralı bozar"
        en = f"{who} is fixed at this day and time in the planning list; another time breaks a hard rule"
    else:
        # R2-M-18: the planner-level sentence in Turkish ('A 102 · 3. hafta Pzt P1: ...'), never 'week 3 day 1'
        from app.services.run_truth import message_en, message_tr

        tr = f"Kesin kural bozulur ({RULE_TR.get(rule, rule)}): {message_tr(msg)}"
        en = f"Breaks a hard rule ({rule.replace('_', ' ')}): {message_en(msg)}"
    return Text2(tr=tr, en=en)


@dataclass
class PlannerVerdict:
    """What the moves add at planner level. ``issues``: per moved assignment id, the hard issues to show (findings
    the move check already names are left out); ``findings``: per moved assignment id, every added finding as
    ``{"rule", "request_ids", "message"}`` (recorded on a forced override, so the publish guard knows it is
    explained)."""

    issues: dict[int, list[Issue]]
    findings: dict[int, list[dict[str, Any]]]

    def for_base(self, base_id: int) -> list[Issue]:
        return self.issues.get(base_id, [])


async def planner_issues(
    session: AsyncSession,
    run: ScheduleRun,
    moves: Iterable[TrialMove],
    *,
    covered: dict[int, set[str]] | None = None,
) -> PlannerVerdict:
    """The planner-level hard findings the ``moves`` add to ``run`` (see :class:`PlannerVerdict`).

    ``covered``: per base assignment id, the codes of the hard issues the move check already reported (a planner
    finding of the same break is not repeated as an issue, but is still listed in ``findings``)."""
    from app.services import planner_check, publish_guard

    moves = list(moves)
    verdict = PlannerVerdict({}, {})
    if not moves:
        return verdict
    q = select(Assignment).where(Assignment.run_id == run.id, Assignment.archived.is_(False))
    stored = list((await session.execute(q)).scalars())
    data = await planner_check.load(session, run, stored)
    before = {_key(f) for f in publish_guard.integrity(planner_check.check(data), run)["blocking"]}
    # the stored rows with the moves written into them, then read like any run: an imported board has a row per room and
    # period, and the cells that stay seat the students together with the moved one (FL-R18-ADM-001)
    rows = {a.id: a for a in stored}
    req_of_base: dict[int, int] = {}
    trial: dict[int, Assignment] = dict(rows)
    fresh = -1
    for m in moves:
        for aid, weeks in m.parts:
            row = rows.get(aid)
            req = None if row is None else row.exam_request_id if data.exam else row.meeting_request_id
            if row is None or req is None:
                continue  # an imported board row (no request): the cell checks cover it
            req_of_base[m.base_id] = int(req)
            own = frozenset(int(w) for w in row.weeks or ([row.week] if row.week else []))
            moved = frozenset(int(w) for w in weeks) & own if weeks else own
            if not moved:
                continue
            at = {"day": m.day, "start_period": m.start, "end_period": m.end, "room_ids": list(m.rooms)}
            at |= {"origin": "MANUAL", "is_locked": True}
            if m.date_of is not None and row.date is not None and len(moved) == 1:
                at["date"] = m.date_of(next(iter(moved)))
            if moved == own:
                trial[aid] = _copy(row, aid, **at)
            else:
                trial[aid] = _copy(row, aid, weeks=sorted(own - moved), week=None)
                trial[fresh] = _copy(row, fresh, **{"date": None, **at, "weeks": sorted(moved), "week": None})
                fresh -= 1
    changed = planner_check.rows_of(trial.values(), exam=data.exam)
    after = publish_guard.integrity(planner_check.check(replace(data, rows=changed)), run)["blocking"]
    added = [f for f in after if _key(f) not in before]
    if not added:
        return verdict
    labels = {rid: r.label for rid, r in data.reqs.items()}
    base_of_req = {req: base for base, req in req_of_base.items()}
    first = moves[0].base_id
    for f in added:
        reqs = [int(r) for r in f["request_ids"]]
        base = next((base_of_req[r] for r in reqs if r in base_of_req), first)
        rule = str(f["rule"])
        verdict.findings.setdefault(base, []).append(
            {"rule": rule, "request_ids": sorted(reqs), "message": str(f["message"])}
        )
        if covered and COVERED.get(rule, frozenset()) & covered.get(base, set()):
            continue
        verdict.issues.setdefault(base, []).append(
            Issue(code=f"planner:{rule}", severity="hard", text=_text(f, labels))
        )
    return verdict


def without_repeats(soft: Iterable[Issue], hard: Iterable[Issue]) -> list[Issue]:
    """The warnings that say something the refusal does not: an exam that keeps its too small room on another day got
    the room's seats twice, once as the planner's hard rule and once as the cell check's warning (#398)."""
    if not any(i.code == "planner:capacity" for i in hard):
        return list(soft)
    return [i for i in soft if i.code != "capacity"]


__all__ = ["COVERED", "PlannerVerdict", "TrialMove", "planner_issues", "without_repeats"]
