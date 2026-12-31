"""Infeasibility explanation.

Three rungs, cheapest first (see README "Diagnosis"):

1. **Static checker** (:func:`static_check`) — pure Python over the pruned domains: events with
   no eligible room (size > every room, tags nobody has, pins to unknown rooms), fixed times
   outside the grid, overlapping locked assignments, fixed-vs-fixed cohort/instructor clashes and
   pigeonhole overloads (more fixed-time events in a slot than rooms).  Reported *before* the big
   model is built.
2. **Assumption core** (:func:`core_diagnosis`) — a satisfaction-only copy of the model with one
   assumption literal per event ("placed") and per actionable constraint group (room, cohort,
   instructor, locked event, explicit constraint).  ``SufficientAssumptionsForInfeasibility`` gives
   a (non-minimal) core which is shrunk by deletion-based probing under a per-probe time limit.
3. **Slack relaxation** (:func:`relaxation_diagnosis`) — the same model with ``placed[e]`` free,
   minimising the number of unplaced events.  Every unplaced event is then explained by probing
   its options against the placed ones (:func:`explain_event`): rooms that fit but are busy (and by
   whom), rooms excluded by capacity/tags/pins, cohort/instructor clashes, alternative periods.
"""

from __future__ import annotations

import re
import time
from collections import Counter, defaultdict
from collections.abc import Iterable
from dataclasses import replace
from typing import Any

from ortools.sat.python import cp_model  # type: ignore[import-untyped]

from app.solver.build import (
    CANONICAL_DETERMINISTIC_S,
    Clock,
    Prepared,
    build_model,
    hint_assignments,
    make_solver,
    stable_rank,
    status_name,
)
from app.solver.constraints import HANDLERS
from app.solver.context import ModelContext
from app.solver.domains import (
    NEVER_WAIVED_TAGS,
    EventDomain,
    TimeOption,
    effective_capacity,
    near_domains,
    room_fits_alone,
    shares_room,
    sharing_capacity,
    trusted_lock,
    weeks_intersect,
)
from app.solver.model import Assignment, Diagnosis, Event, Room
from app.solver.policy import better, clamp_priority, loss_reason, policy_name
from app.solver.seats import seat_conflicts

# --------------------------------------------------------------------------- helpers


def _label(e: Event) -> str:
    return f"{e.label} (#{e.id})"


def _time_str(t: TimeOption | Assignment) -> str:
    return f"day {t.day} P{t.start}-P{t.end}"


def _top(counter: Counter[str], n: int = 3) -> str:
    return "; ".join(f"{k} ×{v}" if v > 1 else k for k, v in counter.most_common(n))


def reason_category(reason: str) -> str:
    """Planner-level category of a pruning reason string (so "not in the pinned room set (room_pin #6)"
    ×9 collapses into one ``pin`` line): ``locked``, ``pin``, ``forbid``, ``reserved``, ``tags``, ``capacity``,
    ``blocked``, ``cohort``, ``instructor`` or the constraint kind named in the reason."""
    r = reason.casefold()
    if r.startswith("locked to another room"):
        return "locked"
    if "room_pin" in r or "pinned room" in r:
        return "pin"
    if "room_forbid" in r:
        return "forbid"
    if "room_reserved_for" in r:
        return "reserved"
    if "tag" in r:
        return "tags"
    if "capacity" in r:
        return "capacity"
    if "blocked" in r or "room_closed" in r:
        return "blocked"
    if r.startswith("cohort "):
        return "cohort"
    if r.startswith("instructor "):
        return "instructor"
    m = _KIND_RE.search(reason)
    return m.group(1) if m else "other"


def reason_categories(reasons: Iterable[str]) -> dict[str, int]:
    out: Counter[str] = Counter(reason_category(r) for r in reasons)
    return dict(out.most_common())


_KIND_RE = re.compile(r"\(([a-z_]+)(?: #[^)]*)?\)")
_REASON_KINDS = {"block": "no_room_overlap", "cohort": "no_cohort_overlap", "instructor": "no_instructor_overlap"}


def kinds_in_reasons(reasons: Iterable[str]) -> list[str]:
    """Constraint kinds named in domain-pruning reason strings (``"... (capacity)"``)."""
    found: Counter[str] = Counter()
    for r in reasons:
        for m in _KIND_RE.findall(r):
            kind = _REASON_KINDS.get(m, m)
            if kind in HANDLERS:
                found[kind] += 1
        if r.startswith("cohort "):
            found["no_cohort_overlap"] += 1
        elif r.startswith("instructor "):
            found["no_instructor_overlap"] += 1
    return [k for k, _ in found.most_common()]


# --------------------------------------------------------------------------- static checker


def static_check(prep: Prepared) -> list[Diagnosis]:
    inp = prep.inp
    doms = prep.doms
    out: list[Diagnosis] = []
    all_tags: set[str] = set()
    for r in inp.rooms:
        all_tags |= set(r.tags)
    room_ids = {r.id for r in inp.rooms}
    for e in inp.events:
        dom = doms.domain(e.id)
        if e.fixed_day is not None and e.fixed_day not in inp.days:
            out.append(
                Diagnosis(
                    [e.id],
                    ["fixed_time"],
                    f"{_label(e)} is fixed on day {e.fixed_day}, which is not in the grid {list(inp.days)}",
                    ["correct the day of the request", "add the day to the term grid"],
                    "error",
                    "bad_time",
                    {"day": e.fixed_day},
                )
            )
            continue
        if e.fixed_start is not None and (
            e.fixed_start < 1 or e.fixed_start + max(1, e.duration) - 1 > inp.periods_per_day
        ):
            out.append(
                Diagnosis(
                    [e.id],
                    ["fixed_time"],
                    f"{_label(e)} is fixed at P{e.fixed_start} for {e.duration} "
                    f"periods, outside the {inp.periods_per_day}-period grid",
                    ["shorten the request", "move it earlier"],
                    "error",
                    "bad_time",
                    {"start": e.fixed_start, "duration": e.duration},
                )
            )
            continue
        if e.weeks and not weeks_intersect(e.weeks, frozenset(inp.weeks)):
            out.append(
                Diagnosis(
                    [e.id],
                    [],
                    f"{_label(e)} has no week inside the horizon "
                    f"{min(inp.weeks)}..{max(inp.weeks)}; it is scheduled but never occupies a room",
                    [],
                    "info",
                    "out_of_horizon",
                    {"weeks": sorted(e.weeks)},
                )
            )
        if not dom.times:
            reasons = Counter(dom.time_reasons.values())
            out.append(
                Diagnosis(
                    [e.id],
                    kinds_in_reasons(reasons) or ["fixed_time"],
                    f"{_label(e)} has no feasible time: {_top(reasons) or 'empty window'}",
                    ["widen the day/period window", "move the conflicting fixed-time event"],
                    "error",
                    "no_time",
                    {
                        "reasons": dict(reasons.most_common(5)),
                        "categories": reason_categories(dom.time_reasons.values()),
                    },
                )
            )
            continue
        if e.needs_room and not dom.rooms:
            out.append(_no_room_diagnosis(e, dom, inp.rooms, all_tags, room_ids, _rule_pins(prep, e)))
            continue
        if e.needs_room and e.max_rooms > 1 and not trusted_lock(inp, e) and e.size > 0:
            # a split class keeps a room domain, but its rooms (after a hard pin) may never add up to its size:
            # the split capacity link (``ModelContext._link_split``) can then never hold (round-1 R1-M-03)
            caps = sorted((effective_capacity(doms.rooms_by_id[r], e) for r in dom.rooms), reverse=True)
            if sum(caps[: e.max_rooms]) < e.size:
                out.append(_no_room_diagnosis(e, dom, inp.rooms, all_tags, room_ids, _rule_pins(prep, e)))
                continue
        if e.needs_room and dom.option_count() == 0:
            reasons = Counter(dom.pair_reasons.values())
            out.append(
                Diagnosis(
                    [e.id],
                    kinds_in_reasons(reasons) or ["no_room_overlap"],
                    f"{_label(e)} — every eligible room is blocked at its time(s): {_top(reasons)}",
                    ["release one of the blocks", "move the event to another time"],
                    "error",
                    "all_blocked",
                    {"reasons": dict(reasons.most_common(5))},
                )
            )
    for kind, key, a, b in doms.static_conflicts:
        ea, eb = doms.events_by_id[a], doms.events_by_id[b]
        noun = "cohort" if kind == "no_cohort_overlap" else "instructor"
        out.append(
            Diagnosis(
                [a, b],
                [kind],
                f"{noun} '{key}': {_label(ea)} ({_time_str(doms.domain(a).times[0])}) and {_label(eb)} "
                f"({_time_str(doms.domain(b).times[0])}) are both fixed at overlapping times in shared weeks",
                [
                    f"move {ea.label} or {eb.label} to another period",
                    f"split the {noun} key if the two groups are really different",
                ],
                "error",
                "fixed_conflict",
                {
                    "noun": noun,
                    "key": key,
                    "kind": kind,
                    "keys": [[kind, key]],
                    "day": doms.domain(a).times[0].day,
                    "start": doms.domain(a).times[0].start,
                },
            )
        )
    out.extend(_input_conflicts(prep))
    out.extend(_trusted_lock_warnings(prep))
    out.extend(_locked_conflicts(prep))
    out.extend(_locked_seat_budget(prep))
    out.extend(_pigeonhole(prep))
    return out


def _input_conflicts(prep: Prepared) -> list[Diagnosis]:
    """``fixed_conflicts_as_warnings``: one warning per clashing pair of fixed requests (both named,
    with the shared key and a concrete fix); the pair keeps its times, everything else stays hard."""
    doms = prep.doms
    by_pair: dict[tuple[int, int], list[tuple[str, str]]] = defaultdict(list)
    for kind, key, a, b in doms.waived_conflicts:
        by_pair[(min(a, b), max(a, b))].append((kind, key))
    out: list[Diagnosis] = []
    for (a, b), keys in sorted(by_pair.items()):
        ea, eb = doms.events_by_id[a], doms.events_by_id[b]
        ta, tb = doms.domain(a).times[0], doms.domain(b).times[0]
        kinds = sorted({k for k, _ in keys})
        what = "; ".join(
            f"{'same instructor' if k == 'no_instructor_overlap' else 'same cohort'} '{key}'" for k, key in keys[:3]
        )
        sugg = [f"move {ea.label} or {eb.label} to another period"]
        if "no_instructor_overlap" in kinds:
            sugg.append("check the instructor name of both requests (a typo or a shared placeholder merges two people)")
        if "no_cohort_overlap" in kinds:
            sugg.append("check the programme / class year of both requests (electives of one cohort may overlap)")
        out.append(
            Diagnosis(
                [a, b],
                kinds,
                f"input conflict: {_label(ea)} ({_time_str(ta)}) and {_label(eb)} ({_time_str(tb)}) are both "
                f"fixed at overlapping times ({what}); no room choice can resolve this — both keep their times",
                sugg,
                "warning",
                "input_conflict",
                {
                    "keys": [[k, key] for k, key in keys],
                    "noun": "instructor" if "no_instructor_overlap" in kinds else "cohort",
                    "key": keys[0][1],
                    "day": ta.day,
                    "start": ta.start,
                },
            )
        )
    return out


def _trusted_lock_warnings(prep: Prepared) -> list[Diagnosis]:
    """``trust_locked_rooms``: a locked room set smaller than the expected size (or lacking a required
    tag) is kept and reported, e.g. "ACU 132 expects 122 students but is locked to A 207 (55 exam /
    120 lecture seats)"."""
    inp = prep.inp
    out: list[Diagnosis] = []
    for e in inp.events:
        if not trusted_lock(inp, e) or e.locked is None or not e.needs_room:
            continue
        rooms = [prep.doms.rooms_by_id[r] for r in e.locked.room_ids if r in prep.doms.rooms_by_id]
        if not rooms:
            continue
        codes = " + ".join(r.code for r in rooms)
        seats = sum(effective_capacity(r, e) for r in rooms)
        if seats < e.size:
            lecture = sum(r.capacity for r in rooms)
            exam = sum(r.exam_capacity for r in rooms)
            bigger = sorted(
                (r for r in inp.rooms if effective_capacity(r, e) >= e.size and not (e.required_tags - r.tags)),
                key=lambda r: (effective_capacity(r, e), r.code),
            )[:2]
            sugg = ["check the enrolment estimate (planning-list sizes are expected numbers)"]
            if bigger:
                sugg.append("or move it to " + " / ".join(f"{r.code} ({effective_capacity(r, e)})" for r in bigger))
            out.append(
                Diagnosis(
                    [e.id],
                    ["capacity"],
                    f"{e.label} expects {e.size} students but is locked to {codes} ({exam} exam / {lecture} lecture "
                    f"seats); the planner's room is kept",
                    sugg,
                    "warning",
                    "trusted_lock_capacity",
                    {
                        "rooms": [r.id for r in rooms],
                        "room_codes": [r.code for r in rooms],
                        "seats": seats,
                        "size": e.size,
                        "fitting_rooms": [r.code for r in bigger],
                    },
                )
            )
        missing = sorted({t for r in rooms for t in e.required_tags - r.tags - NEVER_WAIVED_TAGS})
        clash = sorted({t for r in rooms for t in e.forbidden_tags & r.tags})
        if missing or clash:
            parts = ([f"lacks {missing}"] if missing else []) + ([f"carries {clash}"] if clash else [])
            out.append(
                Diagnosis(
                    [e.id],
                    ["room_tags"],
                    f"{e.label} is locked to {codes}, which {' and '.join(parts)}; the planner's room is kept",
                    ["check the room requirement of the request or the room's tags (room master)"],
                    "warning",
                    "trusted_lock_tags",
                    {
                        "rooms": [r.id for r in rooms],
                        "room_codes": [r.code for r in rooms],
                        "missing_tags": missing,
                        "forbidden_tags": clash,
                    },
                )
            )
    return out


def _locked_seat_budget(prep: Prepared) -> list[Diagnosis]:
    """Locked room-sharing events (single- or multi-room exams) whose seats cannot be allotted."""
    inp = prep.inp
    locked = {e.id: e.locked for e in inp.events if e.locked is not None and shares_room(e)}
    if len(locked) < 2:
        return []
    out: list[Diagnosis] = []
    for ids, room_ids, day, period, week in seat_conflicts(inp, prep.doms.events_by_id, prep.doms.rooms_by_id, locked):
        events = [prep.doms.events_by_id[i] for i in ids]
        codes = " + ".join(prep.doms.rooms_by_id[r].code for r in room_ids)
        cap = sum(sharing_capacity(prep.doms.rooms_by_id[r], events) for r in room_ids)
        need = sum(e.size for e in events)
        if all(trusted_lock(inp, e) for e in events):
            out.append(
                Diagnosis(
                    list(ids),
                    ["capacity"],
                    f"locked exams share {codes} on day {day} P{period} (week {week}): {need} students for {cap} "
                    "seats (" + ", ".join(f"{e.label} ({e.size})" for e in events[:6]) + "); the planner's rooms "
                    "are kept and nobody else is seated there",
                    ["check the enrolment estimates or the rooms' exam capacity (room master)", "add a room"],
                    "warning",
                    "trusted_lock_capacity",
                    {
                        "rooms": list(room_ids),
                        "room_codes": [prep.doms.rooms_by_id[r].code for r in room_ids],
                        "seats": cap,
                        "size": need,
                        "shared": True,
                        "day": day,
                        "period": period,
                        "week": week,
                    },
                )
            )
            continue
        out.append(
            Diagnosis(
                list(ids),
                ["no_room_overlap", "fixed_time"],
                f"locked exams share {codes} on day {day} P{period} (week {week}) but need {need} seats and the "
                f"rooms seat {cap}: " + ", ".join(f"{e.label} ({e.size})" for e in events[:6]),
                [f"unlock one of {', '.join(e.label for e in events[:3])}", "add a room to one of the exams"],
                "error",
                "locked_overlap",
                {
                    "rooms": list(room_ids),
                    "room_codes": [prep.doms.rooms_by_id[r].code for r in room_ids],
                    "day": day,
                    "period": period,
                    "week": week,
                    "need": need,
                    "seats": cap,
                    "shared": True,
                },
            )
        )
    return out


def _rule_pins(prep: Prepared, e: Event) -> tuple[frozenset[int] | None, list[int]]:
    """The rooms the event's hard targeted ``room_pin`` rules leave it (intersection; ``None`` = no rule pins it)
    and those rules' ids."""
    from app.solver.constraints._common import int_list, is_targeted, select_events

    allowed: frozenset[int] | None = None
    ids: list[int] = []
    for c in prep.constraints:
        if c.kind != "room_pin" or not c.hard or not is_targeted(c):
            continue
        rooms = frozenset(int_list(c.params, "room_ids"))
        if not rooms or e.id not in {x.id for x in select_events(prep.inp, c.params)}:
            continue
        allowed = rooms if allowed is None else allowed & rooms
        if c.id is not None:
            ids.append(int(c.id))
    return allowed, sorted(set(ids))


def _no_room_diagnosis(
    e: Event,
    dom: EventDomain,
    rooms: tuple[Room, ...],
    all_tags: set[str],
    room_ids: set[int],
    rule_pins: tuple[frozenset[int] | None, list[int]] = (None, []),
) -> Diagnosis:
    kinds: list[str] = []
    sugg: list[str] = []
    rule_rooms, pin_rules = rule_pins
    pin_set: frozenset[int] = e.required_room_ids
    if rule_rooms is not None:
        pin_set = (pin_set & rule_rooms) if pin_set else rule_rooms
    missing_pins = sorted(e.required_room_ids - room_ids)
    if missing_pins:
        kinds.append("room_pin")
        sugg.append(f"pinned room id(s) {missing_pins} do not exist; fix the pin")
    missing_tags = sorted(e.required_tags - all_tags)
    if missing_tags:
        kinds.append("room_tags")
        sugg.append(f"no room carries tag(s) {missing_tags}; tag a room or drop the requirement")
    eligible = [
        r
        for r in rooms
        if (not pin_set or r.id in pin_set)
        and r.id not in e.forbidden_room_ids
        and e.required_tags <= r.tags
        and not (e.forbidden_tags & r.tags)
    ]
    if eligible and not any(room_fits_alone(r, e) for r in eligible) and e.max_rooms <= 1:
        kinds.append("capacity")
        best = max(eligible, key=lambda r: effective_capacity(r, e))
        sugg.append(
            f"largest eligible room is {best.code} ({effective_capacity(best, e)} seats) < "
            f"{e.size}; allow splitting (max_rooms>1), reduce the group or raise the room capacity"
        )
        combos = sorted(eligible, key=lambda r: -effective_capacity(r, e))[:3]
        if sum(effective_capacity(r, e) for r in combos) >= e.size:
            sugg.append("split across " + " + ".join(f"{r.code}({effective_capacity(r, e)})" for r in combos))
    # a split class: the most seats ``max_rooms`` of its rooms give together, and how many rooms would do
    together = sorted((r for r in rooms if r.id in set(dom.rooms)), key=lambda r: -effective_capacity(r, e))
    split_seats = sum(effective_capacity(r, e) for r in together[: e.max_rooms])
    too_large = not kinds and e.max_rooms > 1 and bool(together) and not pin_set and split_seats < e.size
    needed = next(
        (n for n in range(1, len(together) + 1) if sum(effective_capacity(r, e) for r in together[:n]) >= e.size), None
    )
    if too_large:
        kinds.append("capacity")
        names = " + ".join(f"{r.code} ({effective_capacity(r, e)})" for r in together[: e.max_rooms])
        sugg.append(
            f"it may use {e.max_rooms} rooms, and the largest it may use seat {split_seats} together ({names}) < "
            f"{e.size}; " + (f"allow {needed} rooms or split the group" if needed else "split the group")
        )
    params: dict[str, Any] = {"size": e.size, "missing_pins": missing_pins, "missing_tags": missing_tags}
    if too_large:
        params.update(
            split_seats=split_seats,
            max_rooms=e.max_rooms,
            rooms_needed=needed,
            split_rooms=[{"room": r.code, "capacity": effective_capacity(r, e)} for r in together[: e.max_rooms]],
        )
    if "capacity" in kinds and not too_large:
        params.update(largest_room=best.code, largest_capacity=effective_capacity(best, e))
    by_id = {r.id: r for r in rooms}
    pinned = [by_id[r] for r in sorted(pin_set) if r in by_id]
    locked_rooms = [by_id[r] for r in (e.locked.room_ids if e.locked is not None else ()) if r in by_id]
    params["pin_constraint_ids"] = list(pin_rules)
    if pinned:
        params["pinned_rooms"] = [{"id": r.id, "room": r.code, "capacity": effective_capacity(r, e)} for r in pinned]
        # the most seats the pinned rooms can give: the largest ``max_rooms`` of them together
        top = sorted((effective_capacity(r, e) for r in pinned), reverse=True)
        seats = sum(top[: max(1, e.max_rooms)])
        if seats < e.size:
            if "capacity" not in kinds:
                kinds.insert(0, "capacity")
            if "room_pin" not in kinds:
                kinds.append("room_pin")
            names = " + ".join(r.code for r in pinned)
            rules = f" by rule(s) {', '.join(f'#{i}' for i in pin_rules)}" if pin_rules else ""
            sugg.insert(
                0,
                f"pinned{rules} to {names}, which seat {seats} < {e.size}; pin a bigger room, drop the pin or split "
                "the group",
            )
            big = max(pinned, key=lambda r: effective_capacity(r, e))
            params.update(largest_room=big.code, largest_capacity=effective_capacity(big, e), pinned_seats=seats)
    if locked_rooms:
        params["locked_rooms"] = [{"room": r.code, "capacity": effective_capacity(r, e)} for r in locked_rooms]
        if pinned and not {r.id for r in pinned} & {r.id for r in locked_rooms}:
            params["pin_vs_lock"] = True
            if "room_pin" not in kinds:
                kinds.append("room_pin")
            sugg.append(
                "the request is locked to "
                + ", ".join(r.code for r in locked_rooms)
                + " but pinned to "
                + ", ".join(r.code for r in pinned)
                + "; keep one of them"
            )
    fitting = sorted(
        (
            r
            for r in rooms
            if e.required_tags <= r.tags
            and not (e.forbidden_tags & r.tags)
            and r.id not in e.forbidden_room_ids
            and effective_capacity(r, e) >= e.size
        ),
        key=lambda r: effective_capacity(r, e),
    )
    params["fitting_rooms"] = [{"room": r.code, "capacity": effective_capacity(r, e)} for r in fitting[:6]]
    params["excluded"] = reason_categories(dom.room_reasons.values())
    shut = sorted(r for r in (e.locked.room_ids if e.locked is not None else ()) if r in by_id and r not in dom.rooms)
    if not kinds and shut and all("block" in dom.room_reasons.get(r, "") for r in shut):
        kinds.append("no_room_overlap")
        names = ", ".join(by_id[r].code for r in shut)
        params["locked_blocked"] = [by_id[r].code for r in shut]
        sugg.append(f"its locked room {names} is blocked at its time; release the block or unlock the event")
    if not kinds:
        reasons = Counter(dom.room_reasons.values())
        kinds.extend(kinds_in_reasons(reasons))
        sugg.append("reasons: " + _top(reasons))
        params["reasons"] = dict(reasons.most_common(5))
    params["reason"] = (
        "pin"
        if missing_pins
        else "tags"
        if missing_tags
        else "capacity"
        if "capacity" in kinds
        else "pin_vs_lock"
        if params.get("pin_vs_lock")
        else "locked_blocked"
        if params.get("locked_blocked")
        else "rules"
    )
    return Diagnosis(
        [e.id],
        kinds or ["capacity"],
        f"{_label(e)} (size {e.size}) has no eligible room"
        + (f": {sugg[0]}" if params["reason"] in ("capacity", "pin_vs_lock", "locked_blocked") and sugg else ""),
        sugg,
        "error",
        "no_room",
        params,
    )


def _locked_conflicts(prep: Prepared) -> list[Diagnosis]:
    inp = prep.inp
    out: list[Diagnosis] = []
    locked = [(e, e.locked) for e in inp.events if e.locked is not None]
    occ: dict[tuple[int, int, int], list[tuple[Event, Assignment]]] = defaultdict(list)
    for e, a in locked:
        for r in a.room_ids:
            for p in range(a.start, a.end + 1):
                occ[(r, a.day, p)].append((e, a))
    seen: set[tuple[int, int]] = set()
    for (r, day, p), items in sorted(occ.items()):
        for i in range(len(items)):
            for j in range(i + 1, len(items)):
                ea, eb = items[i][0], items[j][0]
                key = (min(ea.id, eb.id), max(ea.id, eb.id))
                if key in seen or not weeks_intersect(ea.weeks, eb.weeks):
                    continue
                if shares_room(ea) and shares_room(eb):
                    continue  # seat budget of shared rooms is checked by the model / evaluation
                seen.add(key)
                code = prep.doms.rooms_by_id[r].code if r in prep.doms.rooms_by_id else str(r)
                # policy Q5: never chosen silently — the pre-check names the pair and who a run would keep
                pa, pb = clamp_priority(ea.priority), clamp_priority(eb.priority)
                keeps = ea.id if pa > pb else eb.id if pb > pa else None
                if keeps is not None:
                    winner = ea if keeps == ea.id else eb
                    then = f"; a run keeps {_label(winner)} (higher priority) and reports the other"
                else:
                    then = (
                        "; equal priority: a run keeps the one that lets more classes and weeks be placed (then the "
                        "larger class) and reports the other"
                    )
                out.append(
                    Diagnosis(
                        [ea.id, eb.id],
                        ["no_room_overlap", "fixed_time"],
                        f"locked assignments overlap: {_label(ea)} and {_label(eb)} both hold {code} on day {day} P{p}"
                        + then,
                        [f"unlock {ea.label} or {eb.label}"],
                        "error",
                        "locked_overlap",
                        {
                            "rooms": [r],
                            "room_codes": [code],
                            "day": day,
                            "period": p,
                            "shared": False,
                            "priorities": {str(ea.id): pa, str(eb.id): pb},
                            "keeps": keeps,
                            "relaxation_policy": policy_name(inp.relaxation_policy),
                        },
                    )
                )
    for e, a in locked:
        dom = prep.doms.domain(e.id)
        if not e.needs_room or not dom.times:
            # a hard rule removed the locked time itself (round-1 R1-S-02: "no classes after 17:30" on a class the
            # planning list locks at 18:00): ``no_time`` above names it; there is no slot to check rooms at
            continue
        bad_rooms = [r for r in a.room_ids if r not in dom.rooms]
        if bad_rooms:
            reasons = [dom.room_reasons.get(r, "unknown room") for r in bad_rooms]
            codes = [prep.doms.rooms_by_id[r].code if r in prep.doms.rooms_by_id else str(r) for r in bad_rooms]
            out.append(
                Diagnosis(
                    [e.id],
                    ["fixed_time", "capacity"],
                    f"locked assignment of {_label(e)} uses room(s) {', '.join(codes)} which are not eligible: "
                    + _top(Counter(reasons), 4),  # duplicate reasons collapsed ("... ×3")
                    ["unlock the event", "fix the room (capacity/tags) or the pin"],
                    "error",
                    "lock_accessibility" if any("accessibility" in x for x in reasons) else "locked_ineligible",
                    {
                        "rooms": bad_rooms,
                        "room_codes": codes,
                        "reasons": reasons,
                        "categories": reason_categories(reasons),
                        "day": a.day,
                        "start": a.start,
                        "end": a.end,
                    },
                )
            )
        elif any(not dom.is_pair_allowed(dom.times[0], r) for r in a.room_ids):
            out.append(
                Diagnosis(
                    [e.id],
                    ["room_closed", "no_room_overlap"],
                    f"locked assignment of {_label(e)} sits on a blocked slot ({_time_str(a)})",
                    ["release the block", "unlock the event"],
                    "error",
                    "locked_blocked",
                    {"day": a.day, "start": a.start, "end": a.end, "rooms": list(a.room_ids)},
                )
            )
    return out


def _pigeonhole(prep: Prepared) -> list[Diagnosis]:
    """More fixed-time room-needing events in a (day, period, week) than rooms they could use."""
    inp = prep.inp
    doms = prep.doms
    cells: dict[tuple[int, int], list[EventDomain]] = defaultdict(list)
    for e in inp.events:
        dom = doms.domain(e.id)
        if not e.needs_room or not dom.fixed_time or e.max_rooms > 1 or shares_room(e):
            continue
        t = dom.times[0]
        for p in t.periods:
            cells[(t.day, p)].append(dom)
    out: list[Diagnosis] = []
    reported: set[tuple[int, ...]] = set()
    for (day, p), ds in sorted(cells.items()):
        for w in inp.weeks:
            group = [d for d in ds if w in d.event.weeks]
            if len(group) < 2:
                continue
            rooms: set[int] = set()
            for d in group:
                rooms.update(r for r in d.rooms if d.is_pair_allowed(d.times[0], r))
            if len(group) > len(rooms):
                ids = tuple(sorted(d.event.id for d in group))
                if ids in reported:
                    continue
                reported.add(ids)
                labels = ", ".join(d.event.label for d in group[:6])
                out.append(
                    Diagnosis(
                        list(ids),
                        ["no_room_overlap", "capacity"],
                        f"{len(group)} fixed-time events need a room on day {day} P{p} in "
                        f"week {w} but only {len(rooms)} eligible room(s) exist: {labels}",
                        [
                            "move one of them to another period",
                            "allow a larger set of rooms (capacity/tags)",
                            "make one of them flexible in time",
                        ],
                        "error",
                        "pigeonhole",
                        {"n": len(group), "day": day, "period": p, "week": w, "rooms": len(rooms)},
                    )
                )
    return out


# --------------------------------------------------------------------------- explanation of one event


class _PlacedIndex:
    def __init__(self, prep: Prepared, placed: dict[int, Assignment]) -> None:
        self.prep = prep
        self.placed = placed
        self.room_occ: dict[tuple[int, int, int], list[int]] = defaultdict(list)
        self.key_occ: dict[tuple[str, int, int], list[int]] = defaultdict(list)
        self.waived = {(key, min(a, b), max(a, b)) for _k, key, a, b in prep.doms.waived_conflicts}
        for eid, a in placed.items():
            e = prep.doms.events_by_id[eid]
            for p in range(a.start, a.end + 1):
                for r in a.room_ids:
                    self.room_occ[(r, a.day, p)].append(eid)
                for k in e.cohort_keys | e.instructor_keys:
                    self.key_occ[(k, a.day, p)].append(eid)

    def room_busy(self, room_id: int, t: TimeOption, weeks: frozenset[int], event: Event | None = None) -> list[int]:
        """Events blocking ``room_id`` at ``t``; a sharing event is only blocked by exclusive
        occupants or when the shared seat budget would overflow."""
        ids: list[int] = []
        for p in t.periods:
            for eid in self.room_occ.get((room_id, t.day, p), []):
                if eid not in ids and weeks_intersect(self.prep.doms.events_by_id[eid].weeks, weeks):
                    ids.append(eid)
        if event is None or not shares_room(event) or not ids:
            return ids
        others = [self.prep.doms.events_by_id[i] for i in ids]
        if any(not shares_room(o) for o in others):
            return ids
        room = self.prep.doms.rooms_by_id[room_id]
        cap = sharing_capacity(room, [*others, event])
        return ids if sum(o.size for o in others) + event.size > cap else []

    def key_busy(self, key: str, t: TimeOption, weeks: frozenset[int], event_id: int | None = None) -> list[int]:
        """Placed events holding ``key`` at ``t``; pairs waived as input conflicts do not count."""
        ids: list[int] = []
        for p in t.periods:
            for eid in self.key_occ.get((key, t.day, p), []):
                if eid in ids or not weeks_intersect(self.prep.doms.events_by_id[eid].weeks, weeks):
                    continue
                if event_id is not None and (key, min(eid, event_id), max(eid, event_id)) in self.waived:
                    continue
                ids.append(eid)
        return ids


def _room_free(prep: Prepared, dom: EventDomain, e: Event, t: TimeOption, rid: int, idx: _PlacedIndex) -> bool:
    """``rid`` is free for ``e`` at ``t``: no block / closed slot and nobody holding it (shared seats fit)."""
    if t in dom.times:
        if not dom.is_pair_allowed(t, rid):
            return False
    elif any(
        b.day == t.day and b.start <= t.end and t.start <= b.end and (b.week is None or b.week in e.weeks)
        for b in prep.doms.blocks_by_room.get(rid, [])
    ):
        return False
    return not idx.room_busy(rid, t, e.weeks, e)


def room_set_for(prep: Prepared, e: Event, rooms: Iterable[int]) -> list[int] | None:
    """A room set ``e`` may use among ``rooms`` (its eligible free rooms at one time): the locked set when
    the event is locked, else the planner's / preferred set when it is free and seats the event, else the
    fewest largest rooms (at most ``max_rooms``) whose seats add up to the size.  ``None`` if none fits."""
    free = [r for r in dict.fromkeys(rooms) if r in prep.doms.rooms_by_id]
    if not free:
        return None
    by_id = prep.doms.rooms_by_id
    seats_needed = 0 if "capacity" in prep.doms.soft or trusted_lock(prep.inp, e) else e.size
    if e.locked is not None and e.locked.room_ids:
        locked = [r for r in e.locked.room_ids if r in by_id]
        return locked if locked and all(r in free for r in locked) else None
    k = max(1, e.max_rooms)
    if k == 1:
        fits = [r for r in free if effective_capacity(by_id[r], e) >= seats_needed]
        pref = [r for r in e.preferred_room_ids if r in fits]
        return [(pref or fits)[0]] if fits else None
    pref = [r for r in e.preferred_room_ids[:k] if r in by_id]
    if pref and all(r in free for r in pref) and sum(effective_capacity(by_id[r], e) for r in pref) >= seats_needed:
        return pref
    ordered = sorted(free, key=lambda r: (-effective_capacity(by_id[r], e), by_id[r].code))
    chosen: list[int] = []
    total = 0
    for r in ordered[:k]:
        chosen.append(r)
        total += effective_capacity(by_id[r], e)
        if total >= seats_needed and len(chosen) >= max(1, e.min_rooms):
            return sorted(chosen, key=lambda x: by_id[x].code)
    return None


def _codes(prep: Prepared, rooms: Iterable[int]) -> str:
    """``A101+A106``: one token (no blanks), so the structured options keep the whole set."""
    return "+".join(prep.doms.rooms_by_id[r].code for r in rooms)


def explain_event(
    prep: Prepared, event_id: int, placed: dict[int, Assignment], index: _PlacedIndex | None = None
) -> Diagnosis:
    """Why can't ``event_id`` be placed next to the ``placed`` assignments?  Concrete suggestions."""
    doms = prep.doms
    e = doms.events_by_id[event_id]
    dom = doms.domain(event_id)
    idx = index or _PlacedIndex(prep, placed)
    kinds: Counter[str] = Counter()
    busy_rooms: list[tuple[str, int]] = []  # (text, count)
    busy_params: dict[int, dict[str, Any]] = {}  # room id -> {room, capacity, day, start, end, holders}
    clash_params: list[dict[str, Any]] = []
    free_params: list[dict[str, Any]] = []
    key_clashes: list[str] = []
    suggestions: list[str] = []
    free_options: list[str] = []
    busy_keys: list[tuple[TimeOption, int]] = []  # (time, room) of each busy_rooms entry
    free_by_time: dict[TimeOption, list[int]] = {}
    competitors: set[int] = set()  # placed events holding a room or key of one of its options (policy reason)
    for t in dom.times:
        clashes = [(k, idx.key_busy(k, t, e.weeks, e.id)) for k in sorted(e.cohort_keys | e.instructor_keys)]
        clashes = [(k, ids) for k, ids in clashes if ids]
        for _k, ids in clashes:
            competitors.update(ids)
        if clashes:
            for k, ids in clashes[:2]:
                kinds["no_cohort_overlap" if k in e.cohort_keys else "no_instructor_overlap"] += 1
                names = ", ".join(_label(doms.events_by_id[i]) for i in ids[:3])
                key_clashes.append(
                    f"{_time_str(t)}: {'cohort' if k in e.cohort_keys else 'instructor'} '{k}' busy with {names}"
                )
                if len(clash_params) < 6:
                    clash_params.append(
                        {
                            "kind": "cohort" if k in e.cohort_keys else "instructor",
                            "key": k,
                            "day": t.day,
                            "start": t.start,
                            "end": t.end,
                            "holders": list(ids[:3]),
                        }
                    )
            continue
        if not e.needs_room:
            free_options.append(_time_str(t))
            continue
        free_here: list[int] = []
        for rid in dom.rooms:
            if not dom.is_pair_allowed(t, rid):
                kinds["room_closed"] += 1
                continue
            holders = idx.room_busy(rid, t, e.weeks, e)
            room = doms.rooms_by_id[rid]
            competitors.update(holders)
            if holders:
                kinds["no_room_overlap"] += 1
                names = ", ".join(_label(doms.events_by_id[i]) for i in holders[:2])
                if shares_room(e) and all(shares_room(doms.events_by_id[i]) for i in holders):
                    names += f" (shared seats exceed {sharing_capacity(room, [e])})"
                busy_rooms.append(
                    (f"{room.code} ({effective_capacity(room, e)}) at {_time_str(t)} held by {names}", len(holders))
                )
                busy_keys.append((t, rid))
                if rid not in busy_params and len(busy_params) < 8:
                    busy_params[rid] = {
                        "room": room.code,
                        "capacity": effective_capacity(room, e),
                        "day": t.day,
                        "start": t.start,
                        "end": t.end,
                        "holders": list(holders[:3]),
                    }
            else:
                free_here.append(rid)
        free_by_time[t] = free_here
        chosen = room_set_for(prep, e, free_here)
        if chosen is not None:
            free_options.append(f"{_codes(prep, chosen)} at {_time_str(t)}")
            if len(free_params) < 3:
                free_params.append(
                    {
                        "room": _codes(prep, chosen),
                        "rooms": [doms.rooms_by_id[r].code for r in chosen],
                        "seats": sum(effective_capacity(doms.rooms_by_id[r], e) for r in chosen),
                        "day": t.day,
                        "start": t.start,
                        "end": t.end,
                    }
                )
    for k in kinds_in_reasons(dom.room_reasons.values()):
        kinds[k] += 1
    pruned = Counter(dom.room_reasons.values())
    parts: list[str] = []
    if busy_rooms:
        parts.append("rooms that fit are busy: " + "; ".join(b for b, _ in busy_rooms[:4]))
        released = 0
        for (b, _n), (t, rid) in zip(busy_rooms, busy_keys, strict=True):
            if released >= 3:
                break
            # releasing one room helps only if it completes a room set that seats the event
            if room_set_for(prep, e, [*free_by_time.get(t, []), rid]) is None:
                continue
            suggestions.append(f"release {b}")
            released += 1
    if key_clashes:
        parts.append("; ".join(key_clashes[:3]))
        suggestions.append("move the clashing event or correct the cohort/instructor keys")
    if pruned:
        parts.append(f"{len(dom.room_reasons)} room(s) excluded: " + _top(pruned))
    if free_options:
        parts.append("free options exist: " + ", ".join(free_options[:3]) + (" ..." if len(free_options) > 3 else ""))
        suggestions.append("use " + free_options[0])
    if e.needs_room and e.max_rooms <= 1 and e.size > 0:
        fitting = [r for r in prep.inp.rooms if room_fits_alone(r, e)]
        if not fitting:
            suggestions.append("allow splitting across rooms (max_rooms > 1) or raise a room's capacity")
    if dom.fixed_time and e.needs_room:
        alt = _alternative_periods(prep, e, idx)
        if alt:
            suggestions.append("alternative periods on the same day: " + ", ".join(alt[:4]))
    suggestions.extend(_suggest_from_reasons(prep, e, dom))
    if not parts:
        parts.append("no option survives the hard rules")
    if not suggestions:
        suggestions.append("widen the event's day/period window or its room requirements")
    msg = (
        f"{_label(e)} (size {e.size}, {e.duration} period(s), "
        f"{_time_str(dom.times[0]) if dom.fixed_time else f'{len(dom.times)} time options'}) cannot be placed: "
        + " | ".join(parts)
    )
    caps = [effective_capacity(r, e) for r in prep.inp.rooms]
    fits = sum(1 for c in caps if c >= e.size)
    params: dict[str, Any] = {
        "size": e.size,
        "duration": e.duration,
        "time_options": len(dom.times),
        "busy": list(busy_params.values()),
        "clashes": clash_params,
        "free": free_params,
        "excluded": reason_categories(dom.room_reasons.values()),
        "fitting_rooms": fits,
        "largest_capacity": max(caps, default=0),
        "problem": (
            "capacity"
            if e.needs_room and e.max_rooms <= 1 and e.size > 0 and fits == 0
            else "rooms_busy"
            if busy_params
            else "clash"
            if clash_params
            else "excluded"
        ),
    }
    if dom.fixed_time:
        params.update(day=dom.times[0].day, start=dom.times[0].start, end=dom.times[0].end)
    # who won under the relaxation policy and why (run report: "locked row kept", "lower priority than X")
    policy = loss_reason(prep.inp, e, competitors, doms.events_by_id)
    params["policy"] = policy
    if policy["winners"]:
        msg += " | " + policy_text(policy, [_label(doms.events_by_id[i]) for i in policy["winners"]])
    return Diagnosis(
        [event_id], [k for k, _ in kinds.most_common()] or ["capacity"], msg, suggestions, "error", "unplaced", params
    )


def policy_text(policy: dict[str, Any], winners: list[str]) -> str:
    """English one-liner of a policy loss (the bridge renders the planner's TR / EN texts)."""
    names = ", ".join(winners[:3]) + (" ..." if len(winners) > 3 else "")
    reason = policy.get("reason")
    head = f"policy {policy_name(policy.get('policy'))}: "
    if reason == "lock_clash_priority":
        return head + f"lock clash, {names} (higher priority) keeps the room"
    if reason == "lock_clash_tie":
        return head + f"lock clash with {names} at equal priority: more classes / weeks, then the larger class"
    if reason == "lock_clash_more_locks":
        return head + f"lock clash: keeping it would drop more locked rows ({names})"
    if reason == "locked_row_kept":
        return head + f"locked row kept: {names}"
    if reason == "lower_priority":
        return head + f"lower priority than {names}"
    if reason == "published_kept":
        return head + f"{names} of the previous timetable keeps the cell (equal priority)"
    if reason == "most_classes":
        return head + f"placing it would leave at least as many classes out ({names} kept)"
    return head + "no option survives the hard rules"


def _suggest_from_reasons(prep: Prepared, e: Event, dom: EventDomain) -> list[str]:
    """One concrete suggestion per kind that excluded rooms for this event."""
    out: list[str] = []
    kinds = kinds_in_reasons(dom.room_reasons.values())
    rooms = prep.inp.rooms
    if "capacity" in kinds and e.needs_room:
        biggest = max(rooms, key=lambda r: effective_capacity(r, e), default=None)
        if biggest is not None and effective_capacity(biggest, e) < e.size:
            out.append(
                f"no room seats {e.size}: allow splitting (max_rooms > 1) or reduce the "
                f"group (largest is {biggest.code}, {effective_capacity(biggest, e)})"
            )
        else:
            out.append(f"rooms large enough for {e.size} are excluded by other rules; relax them or reduce the group")
    if "room_tags" in kinds:
        out.append(
            f"relax the tag rules (needs {sorted(e.required_tags)}, "
            f"avoids {sorted(e.forbidden_tags)}) or tag another room"
        )
    if "room_pin" in kinds:
        out.append("widen or remove the room pin")
    if "room_forbid" in kinds:
        out.append("remove the room ban for this event")
    if "room_reserved_for" in kinds:
        out.append("add this class to the reserved rooms' rule or make the rule soft")
    for k in ("building_preference", "evening_programs_in_buildings", "room_preference", "day_window", "room_closed"):
        if k in kinds:
            out.append(f"make the {k} rule soft or exempt this event")
    return out


def _alternative_periods(prep: Prepared, e: Event, idx: _PlacedIndex) -> list[str]:
    inp = prep.inp
    dom = prep.doms.domain(e.id)
    fixed = dom.times[0]
    out: list[str] = []
    for start in range(1, inp.periods_per_day - max(1, e.duration) + 2):
        if start == fixed.start:
            continue
        t = TimeOption(fixed.day, start, max(1, e.duration))
        if any(idx.key_busy(k, t, e.weeks, e.id) for k in e.cohort_keys | e.instructor_keys):
            continue
        chosen = room_set_for(prep, e, [rid for rid in dom.rooms if _room_free(prep, dom, e, t, rid, idx)])
        if chosen is not None:
            out.append(f"P{t.start}-P{t.end} in {_codes(prep, chosen)}")
        if len(out) >= 4:
            break
    return out


# --------------------------------------------------------------------------- assumption cores


def _assumption_names(ctx: Any) -> dict[int, str]:
    names: dict[int, str] = {}
    for eid, lit in ctx.placed.items():
        names[lit.Index()] = f"event:{eid}"
    for name, lit in ctx.guards.items():
        names[lit.Index()] = name
    return names


#: conflict sets shown to the planner at most: the first one and up to two different ones
MAX_CONFLICT_SETS = 3


class _Cores:
    """Infeasible subsets of the assumption literals of one "assume" model (events placed + constraint groups)."""

    def __init__(self, prep: Prepared, budget_s: float, clock: Clock) -> None:
        self.prep, self.budget_s, self.clock = prep, budget_s, clock
        self.c0 = clock.elapsed()
        self.probes = 0
        ctx = build_model(prep, "assume")
        self.model = ctx.model
        self.names = _assumption_names(ctx)
        self.lits: dict[str, Any] = {f"event:{eid}": lit for eid, lit in ctx.placed.items()}
        self.lits.update(ctx.guards)
        self.every = [f"event:{e.id}" for e in prep.inp.events] + list(ctx.guard_order)

    def left(self) -> float:
        return self.budget_s - (self.clock.elapsed() - self.c0)

    def solve(self, assume: Iterable[str], limit_s: float) -> tuple[int, list[str]]:
        """(status, core): the core names a subset of ``assume`` that is infeasible on its own."""
        self.model.ClearAssumptions()
        self.model.AddAssumptions([self.lits[n] for n in assume])
        solver = make_solver(self.prep.inp, limit_s, workers=1)
        status = solver.Solve(self.model)
        self.clock.charge(solver)
        self.probes += 1
        if status != cp_model.INFEASIBLE:
            return status, []
        return status, [self.names[i] for i in solver.SufficientAssumptionsForInfeasibility() if i in self.names]

    def shrink(self, core: list[str]) -> tuple[list[str], bool]:
        """Deletion-based: drop an element; still infeasible -> it was not needed.  Minimal only if every element
        was probed and every probe was decided; a probe stopped by its time limit or the budget leaves the set
        unproven."""
        per_probe = max(0.3, min(3.0, self.left() / max(1, len(core))))
        minimal = True
        for name in sorted(core, key=lambda n: (0 if n.startswith("event:") else 1, n)):
            if len(core) <= 1:
                break
            if per_probe > self.left():
                return core, False
            trial = [n for n in core if n != name]
            st, _sub = self.solve(trial, per_probe)
            if st == cp_model.INFEASIBLE:
                core = trial
            elif st not in (cp_model.FEASIBLE, cp_model.OPTIMAL):
                minimal = False
        return core, minimal


def _core_order(name: str) -> tuple[int, str]:
    """Rules before events: leaving a rule out shows a conflict that rests on other rules."""
    return (1 if name.startswith("event:") else 0, name)


def _other_cores(cores: _Cores, first: list[str], limit_s: float) -> tuple[list[list[str]], list[str]]:
    """Up to ``MAX_CONFLICT_SETS - 1`` further minimal conflict sets, and the elements that alone resolve everything.

    Without one element of every set found so far the rest is solved again: still infeasible -> its core cannot
    contain those elements, so it is a new conflict set; feasible and a single element was left out -> changing that
    element is enough.  Breadth first over the elements to leave out (Reiter's hitting-set tree), in a fixed order."""
    stop = max(0.0, cores.left() - limit_s)
    found: list[list[str]] = [first]
    alone: list[str] = []
    seen: set[frozenset[str]] = set()
    queue: list[frozenset[str]] = [frozenset([n]) for n in sorted(first, key=_core_order)]
    while queue and len(found) < MAX_CONFLICT_SETS:
        out = queue.pop(0)
        if out in seen:
            continue
        seen.add(out)
        known = next((c for c in found if not out & set(c)), None)
        if known is None:
            room = cores.left() - stop
            if room < 0.3:
                break
            status, core = cores.solve([n for n in cores.every if n not in out], min(3.0, room))
            if status in (cp_model.FEASIBLE, cp_model.OPTIMAL):
                if len(out) == 1:
                    alone.extend(out)
                continue
            if status != cp_model.INFEASIBLE or not core or cores.left() - stop < 0.3:
                continue
            known, minimal = cores.shrink(core)
            if not minimal:
                break
            found.append(known)
        queue.extend(out | {n} for n in sorted(known, key=_core_order))
    return found[1:], alone


def core_diagnosis(
    prep: Prepared, budget_s: float, clock: Clock | None = None
) -> tuple[list[Diagnosis], dict[str, Any]]:
    """Assumption core + deletion-based shrinking (single worker, satisfaction only), then up to two different
    minimal conflict sets in at most half of the budget: one diagnosis per set, the smallest first."""
    t0 = time.perf_counter()
    clock = clock or Clock(prep.inp)
    cores = _Cores(prep, budget_s, clock)
    status, core = cores.solve(cores.every, max(0.5, budget_s * 0.4))
    stats: dict[str, Any] = {"core_probes": 1, "core_first_status": status_name(cp_model.CpSolver(), status)}
    if status != cp_model.INFEASIBLE:
        stats["core_s"] = round(time.perf_counter() - t0, 3)
        return [], stats
    stats["core_initial"] = len(core)
    core, minimal = cores.shrink(core)
    others: list[list[str]] = []
    alone: list[str] = []
    if minimal and core:
        others, alone = _other_cores(cores, core, budget_s * 0.5)
    sets = sorted([core, *others], key=len)  # stable: the first one found wins a tie
    stats["core_probes"] = cores.probes
    stats["core_final"] = len(sets[0])
    stats["core_minimal"] = minimal
    stats["core_sets"] = len(sets)
    stats["core_s"] = round(time.perf_counter() - t0, 3)
    if not core:
        return [], stats
    return [_core_diag(prep, c, minimal, k, len(sets), alone) for k, c in enumerate(sets, start=1)], stats


def _core_diag(prep: Prepared, core: list[str], minimal: bool, k: int, sets: int, alone: list[str]) -> Diagnosis:
    event_ids = sorted(int(n.split(":", 1)[1]) for n in core if n.startswith("event:"))
    groups = [n for n in core if not n.startswith("event:")]
    kinds = sorted({_kind_of(n) for n in groups} | {"fixed_time" for n in groups if n.startswith("locked:")})
    labels = ", ".join(_label(prep.doms.events_by_id[i]) for i in event_ids[:8])
    group_txt = ", ".join(groups[:8])
    enough = sorted(int(n.split(":", 1)[1]) for n in alone if n in core and n.startswith("event:"))
    msg = (
        ("minimal conflict set" if minimal else "conflict set (not proven minimal: shrinking stopped on its budget)")
        + f": events [{labels}]"
        + (f" with constraint groups [{group_txt}]" if groups else "")
        + " cannot all be satisfied together"
    )
    sugg = ["relax or remove one element of the conflict set", *[_core_group_suggestion(g) for g in groups[:3]]]
    if enough:
        names = ", ".join(_label(prep.doms.events_by_id[i]) for i in enough[:5])
        sugg.insert(0, f"changing one of these alone is enough: {names}")
    params = {"minimal": minimal, "set": k, "sets": sets, "groups": groups[:20], "enough_event_ids": enough}
    return Diagnosis(event_ids, kinds, msg, sugg, "error", "core", params)


def _core_group_suggestion(guard_name: str) -> str:
    """What the planner can do about one constraint group of a core.  Room, cohort and instructor
    overlaps are always hard (they cannot be made soft): move an event or correct the data instead."""
    prefix, _sep, name = guard_name.partition(":")
    if prefix == "room":
        return f"move one of the events out of room {name} or free the room"
    if prefix == "cohort":
        return f"move one of the events of cohort '{name}' or correct its programme / class year"
    if prefix == "instructor":
        return f"move one of the events of instructor '{name}' or correct the instructor name"
    if prefix == "locked":
        return f"unlock the locked event #{name}"
    return f"make {name} ({_kind_of(guard_name)}) soft or release it"


def _kind_of(guard_name: str) -> str:
    prefix = guard_name.split(":", 1)[0]
    return {
        "room": "no_room_overlap",
        "cohort": "no_cohort_overlap",
        "instructor": "no_instructor_overlap",
        "locked": "fixed_time",
    }.get(prefix, prefix)


# --------------------------------------------------------------------------- slack relaxation


def _place_most(
    prep: Prepared,
    ctx: ModelContext,
    wanted: dict[int, Assignment],
    start: list[Assignment],
    budget_s: float,
    clock: Clock,
    stats: dict[str, Any],
) -> tuple[list[Assignment], list[tuple[Any, int]], Any, bool]:
    """Solve the placement tiers of a relaxation model one after the other from the warm start ``start``.  Lowest tier:
    stay in the rooms of ``wanted`` (the greedy hint follows the soft preferences, the relaxation itself has none), so
    maximising the placement does not scatter the planner's rooms.  Returns the assignments, ``(expression, value)`` of
    every finished stage (the bounds the canonical stage keeps), the last status and whether every stage is proven."""
    c0 = clock.elapsed()
    stages = list(ctx.relax_stages) or [ctx.relax_objective]  # the policy's placement tiers (app/solver/policy.py)
    devs = []
    for e in prep.inp.events:
        h = wanted.get(e.id)
        if h is None or e.locked is not None or not e.needs_room:
            continue
        for r in h.room_ids:
            lit = ctx.room_use(e.id, r)
            if lit is not None and lit is not True:
                devs.append(1 - lit)
    if devs:
        stats["relax_hint_terms"] = len(devs)
    if len(stages) > 1:
        stats["relax_stages"] = len(stages)
    ctx.add_hints(start, unplaced_rest=True)
    if ctx.seats:  # split shared exams: a proportional seat hint may be inconsistent (roadmap Phase 9, L160)
        stats["relax_hint_repaired"] = ctx.repair_derived_hints(min(10.0, max(1.0, budget_s * 0.05)), clock)
    tiers: list[tuple[Any, int]] = []
    assignments: list[Assignment] = []
    all_optimal = True
    status = cp_model.UNKNOWN
    for k, stage in enumerate(stages):
        last = k == len(stages) - 1
        objective = (len(devs) + 1) * stage + sum(devs) if last and devs else stage
        ctx.model.Minimize(objective)
        remaining = budget_s - (clock.elapsed() - c0)
        # earlier stages are usually proven fast (few locks / priority levels); each gets an equal share of what
        # is left, the last stage everything that remains
        share = remaining if last else remaining / (len(stages) - k)
        solver = make_solver(prep.inp, max(0.5, share))
        status = solver.Solve(ctx.model)
        clock.charge(solver)
        if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            all_optimal = False
            break
        assignments = ctx.extract(solver)
        all_optimal = all_optimal and status == cp_model.OPTIMAL
        value = int(round(solver.ObjectiveValue()))
        if last:
            # the optimum of the placement tiers (the room-deviation tier is the remainder of the scaled sum)
            base_value = value // (len(devs) + 1) if devs else value
            tiers.append((stage, base_value))
            if devs:  # the warm start's rooms: as close as the optimum (two inequalities, no weighted equality)
                tiers.append((sum(devs), value - base_value * (len(devs) + 1)))
        else:
            # lexicographic stage: keep this tier group at its value (proven or found), then the next one
            ctx.model.Add(stage <= value)
            tiers.append((stage, value))
            ctx.model.ClearHints()
            ctx.add_hints(assignments, unplaced_rest=True)
    return assignments, tiers, status, all_optimal


#: share of the relaxation's budget for its first stage, which offers every class only the rooms near its size
NEAR_SHARE = 0.4


def relaxation_diagnosis(
    prep: Prepared,
    budget_s: float,
    *,
    hints: list[Assignment] | None = None,
    explained: set[int] | frozenset[int] = frozenset(),
    clock: Clock | None = None,
) -> tuple[list[Diagnosis], dict[str, Any], dict[int, Assignment]]:
    """Slack relaxation: maximise the number of placed events (hard rules intact).  ``hints`` (e.g.
    the greedy placement) warm-start the model; unplaced events whose id is in ``explained`` (already
    named by a static single-event error) are not explained twice."""
    t0 = time.perf_counter()
    clock = clock or Clock(prep.inp)
    c0 = clock.elapsed()
    stats: dict[str, Any] = {}
    by_id = {a.event_id: a for a in (hints or [])}
    by_id.update({a.event_id: a for a in hint_assignments(prep.inp)})
    start = [by_id[e.id] for e in prep.inp.events if e.id in by_id]
    near = near_domains(prep.doms, {i: a.room_ids for i, a in by_id.items()})
    if near is not None:
        # first stage (roadmap Phase 1): a model with a fraction of the room options finds a fuller timetable sooner;
        # it proves nothing, the full model below starts from it
        small = replace(prep, doms=near)
        found, *_ = _place_most(small, build_model(small, "relax"), by_id, start, budget_s * NEAR_SHARE, clock, {})
        stats["relax_near_placed"] = len(found)
        if better(prep.inp, (a.event_id for a in found), (a.event_id for a in start)):
            start = found
    ctx = build_model(prep, "relax")
    assignments, tiers, status, all_optimal = _place_most(
        prep, ctx, by_id, start, budget_s - (clock.elapsed() - c0), clock, stats
    )
    if not assignments and near is not None:
        assignments = found  # keeps every hard rule too: only the choice of rooms was smaller
    stats["relax_status"] = status_name(cp_model.CpSolver(), status)
    stats["relax_s"] = round(time.perf_counter() - t0, 3)
    if not assignments and status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return (
            [
                Diagnosis(
                    [],
                    [],
                    "the relaxation model found no partial schedule within the time budget",
                    ["raise the time limit"],
                    "warning",
                    "relax_timeout",
                )
            ],
            stats,
            {},
        )
    if not all_optimal and status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        stats["relax_status"] = "FEASIBLE"  # an earlier stage's placement is kept (a later one found nothing)
    stats["relax_optimal"] = all_optimal
    if all_optimal and tiers:
        remaining = budget_s - (clock.elapsed() - c0)
        canon = _canonical_placement(prep, ctx, tiers, assignments, remaining, clock)
        if canon is not None:
            assignments = canon
            stats["relax_canonical"] = True
    placed = {a.event_id: a for a in assignments}
    if not stats.get("relax_canonical"):
        swaps = canonical_exchange(prep, placed)
        if swaps:
            stats["relax_exchanges"] = swaps
    stats["unplaced"] = len(prep.inp.events) - len(placed)
    return explain_unplaced(prep, placed, explained, proven=all_optimal), stats, placed


def _interchangeable(u: Event, p: Event, prep: Prepared, a: Assignment) -> bool:
    """``u`` can take ``p``'s exact place without any new conflict: same duration, weeks and time options, the
    room set allowed for ``u`` at that time, no cohort / instructor key ``p`` does not have, no lock."""
    if u.locked is not None or p.locked is not None or not u.needs_room or not p.needs_room:
        return False
    if u.duration != p.duration or u.weeks != p.weeks or u.max_rooms < len(a.room_ids):
        return False
    if not (u.cohort_keys | u.instructor_keys) <= (p.cohort_keys | p.instructor_keys):
        return False
    if shares_room(u) or shares_room(p):
        return False
    du, dp = prep.doms.domain(u.id), prep.doms.domain(p.id)
    if set(du.times) != set(dp.times):
        return False
    t = next((x for x in du.times if x.day == a.day and x.start == a.start), None)
    if t is None or not all(r in du.rooms and du.is_pair_allowed(t, r) for r in a.room_ids):
        return False
    seats = sum(effective_capacity(prep.doms.rooms_by_id[r], u) for r in a.room_ids)
    return trusted_lock(prep.inp, u) or "capacity" in prep.doms.soft or seats >= u.size


def canonical_exchange(prep: Prepared, placed: dict[int, Assignment]) -> int:
    """A cheap, always-sound canonicalisation when the proof-based stage could not finish: an unplaced
    event takes the exact place of a placed event it is interchangeable with (``_interchangeable``) whenever
    it ranks higher (higher coordinator priority, then more students, then a fixed id rank).  Rows listed
    twice (``ING 302`` 100 vs 90 students at one slot) then no longer depend on thread timing.  The
    placement count, the event-weeks and every hard rule are unchanged.  Returns the number of exchanges
    (``placed`` is updated in place)."""
    events = prep.doms.events_by_id
    by_slot: dict[tuple[int, int, int], list[int]] = defaultdict(list)
    for eid, a in placed.items():
        by_slot[(a.day, a.start, a.end)].append(eid)
    unplaced = sorted((e for e in prep.inp.events if e.id not in placed), key=lambda e: _neg(_tie_key(e)))
    swaps = 0
    for u in unplaced:
        best: int | None = None
        for t in prep.doms.domain(u.id).times:
            for pid in by_slot.get((t.day, t.start, t.end), []):
                p = events[pid]
                if pid not in placed or _tie_key(p) >= _tie_key(u):
                    continue
                if not _interchangeable(u, p, prep, placed[pid]):
                    continue
                if best is None or _tie_key(p) < _tie_key(events[best]):
                    best = pid
        if best is None:
            continue
        a = placed.pop(best)
        placed[u.id] = Assignment(u.id, a.day, a.start, a.end, a.room_ids, a.weeks, a.date)
        key = (a.day, a.start, a.end)
        by_slot[key] = [u.id if x == best else x for x in by_slot[key]]
        swaps += 1
    return swaps


def _tie_weight(e: Event) -> int:
    """Tie-break among maximum placements: keep the event with more students; a fixed pseudo-random
    rank of the id separates equal sizes (never the input order: no first-come tie-break, policy Q3)."""
    return min(e.size, 2000) * 1000 + stable_rank(e.id)


def _tie_key(e: Event) -> tuple[int, int]:
    """Exchange order: the coordinator priority first (an exchange never trades a higher-priority request for a
    lower one), then :func:`_tie_weight`."""
    return (clamp_priority(e.priority), _tie_weight(e))


def _neg(key: tuple[int, int]) -> tuple[int, int]:
    return (-key[0], -key[1])


def _canonical_placement(
    prep: Prepared,
    ctx: ModelContext,
    tiers: list[tuple[Any, int]],
    assignments: list[Assignment],
    budget_s: float,
    clock: Clock | None = None,
) -> list[Assignment] | None:
    """CP-SAT's parallel search returns *some* optimal relaxation; when several placements are optimal,
    which events stay unplaced would depend on thread timing.  Keep the optimum of each tier (``expr <=
    value``: the placement tiers, then the closeness to the warm start's rooms — inequalities are far easier
    to prove than one equality on the scaled sum) and pick the placement that keeps the most students (then
    a fixed id rank), so the same input gives the same partial timetable (determinism with ``workers > 1``).
    ``None`` if the stage does not prove optimality."""
    if budget_s < 0.5 or len(assignments) == len(prep.inp.events):
        return None
    for expr, value in tiers:
        ctx.model.Add(expr <= value)
    # only the unplaced events and the placed ones that could give way to them (radius 1: a shared room
    # option or cohort / instructor key at an overlapping time) may change; everything else keeps the
    # relaxation's placement — small enough for one worker to prove on the real Bahar week (719 events)
    by_id = {a.event_id: a for a in assignments}
    free = _contested(prep, by_id)
    for eid, a in by_id.items():
        if eid not in free and eid in ctx.placed:
            ctx.model.Add(ctx.placed[eid] == 1)
            ctx.fix_assignment(a, None)
    ctx.model.Minimize(sum(_tie_weight(e) * (1 - ctx.placed[e.id]) for e in prep.inp.events if e.id in ctx.placed))
    ctx.model.ClearHints()
    ctx.add_hints(assignments, unplaced_rest=True)
    # one worker and a deterministic time budget: whether the stage proves its optimum (and which placement
    # it returns) no longer depends on thread timing or machine load (review M2)
    stage = make_solver(prep.inp, max(1.0, budget_s), workers=1, deterministic_s=CANONICAL_DETERMINISTIC_S)
    status = stage.Solve(ctx.model)
    if clock is not None:
        clock.charge(stage)
    if status != cp_model.OPTIMAL:
        return None
    return ctx.extract(stage)  # type: ignore[no-any-return]


def _contested(prep: Prepared, placed: dict[int, Assignment]) -> set[int]:
    """Unplaced events plus the placed events that hold a room option or a cohort / instructor key of one of
    them at an overlapping time in shared weeks."""
    doms = prep.doms
    unplaced = [e for e in prep.inp.events if e.id not in placed]
    out = {e.id for e in unplaced}
    for e in unplaced:
        dom = doms.domain(e.id)
        rooms = set(dom.rooms)
        keys = e.cohort_keys | e.instructor_keys
        for pid, a in placed.items():
            p = doms.events_by_id[pid]
            if not weeks_intersect(p.weeks, e.weeks):
                continue
            ta = TimeOption(a.day, a.start, a.end - a.start + 1)
            if not any(t.overlaps(ta) for t in dom.times):
                continue
            if rooms & set(a.room_ids) or keys & (p.cohort_keys | p.instructor_keys):
                out.add(pid)
    return out


def explain_unplaced(
    prep: Prepared,
    placed: dict[int, Assignment],
    explained: set[int] | frozenset[int] = frozenset(),
    *,
    proven: bool = True,
) -> list[Diagnosis]:
    """Summary + one explanation per unplaced event next to the ``placed`` ones (every one: a partial run
    must give a reason for each class it leaves out, review M3).  ``proven=False``: the search ended before it
    was shown that no other plan places more; the texts say so instead of "cannot be placed"."""
    unplaced = [e for e in prep.inp.events if e.id not in placed]
    out: list[Diagnosis] = []
    if unplaced:
        out.append(
            Diagnosis(
                [e.id for e in unplaced],
                [],
                (
                    f"{len(unplaced)} event(s) cannot be placed even when everything else is scheduled: "
                    if proven
                    else f"{len(unplaced)} event(s) found no place in the time given: "
                )
                + ", ".join(_label(e) for e in unplaced[:10])
                + (" ..." if len(unplaced) > 10 else ""),
                ["see the per-event explanations below"],
                "error",
                "unplaced_summary",
                {} if proven else {"proven": False},
            )
        )
        idx = _PlacedIndex(prep, placed)
        for e in [e for e in unplaced if e.id not in explained]:
            d = explain_event(prep, e.id, placed, idx)
            if not proven:
                d.message = d.message.replace(" cannot be placed: ", " found no place next to the others: ", 1)
                d.message += " | not proven impossible: another plan or a longer time limit may place it"
                d.params["proven"] = False
                d.suggestions.append("raise the time limit")
            out.append(d)
    return out


def diagnose_with_placement(
    prep: Prepared,
    budget_s: float,
    *,
    core: bool = True,
    hints: list[Assignment] | None = None,
    explained: set[int] | frozenset[int] = frozenset(),
    clock: Clock | None = None,
) -> tuple[list[Diagnosis], dict[int, Assignment]]:
    """Assumption core (optional) + slack relaxation; returns the diagnoses and the maximum
    placement found by the relaxation (empty when it timed out).  Never raises."""
    out: list[Diagnosis] = []
    placed: dict[int, Assignment] = {}
    clock = clock or Clock(prep.inp)
    c0 = clock.elapsed()
    if core:
        try:
            core_diags, cstats = core_diagnosis(prep, budget_s * 0.5, clock)
            prep.stats.update(cstats)
            out.extend(core_diags)
        except Exception as exc:  # noqa: BLE001
            prep.stats["core_error"] = f"{type(exc).__name__}: {exc}"
    remaining = max(1.0, budget_s - (clock.elapsed() - c0))
    try:
        relax, rstats, placed = relaxation_diagnosis(prep, remaining, hints=hints, explained=explained, clock=clock)
        prep.stats.update(rstats)
        out.extend(relax)
    except Exception as exc:  # noqa: BLE001
        prep.stats["relax_error"] = f"{type(exc).__name__}: {exc}"
    if not out:
        out.append(
            Diagnosis(
                [],
                [],
                "CP-SAT proved the instance infeasible but no conflict set could be isolated within the budget",
                ["raise the time limit", "solve a smaller horizon"],
                "error",
                "no_core",
            )
        )
    return out, placed


#: accepted exceptions of a run by cause (README "Real-data modes"): diagnosis code -> cause
EXCEPTION_CAUSES: dict[str, str] = {
    "trusted_lock_capacity": "D1",
    "trusted_lock_tags": "D1",
    "trusted_hint_capacity": "D1",
    "joint_lecture_clipped": "D1",
    "input_conflict": "D2",
    "week_split": "week_split",
    "outside_pool_overlap": "outside_pool",
    "missing_enrolment": "missing_enrolment",
    "manual_lock": "manual",
    "waived_rules": "waived",
}
CAUSE_ORDER: tuple[str, ...] = (
    "D1",
    "D2",
    "D3",
    "week_split",
    "outside_pool",
    "missing_enrolment",
    "manual",
    "waived",
)
CAUSE_TEXT: dict[str, str] = {
    "D1": "planner's room kept although too small / missing a tag",
    "D2": "clashes of two classes fixed at the same time",
    "D3": "classes not placed",
    "week_split": "room changes in blocked weeks",
    "outside_pool": "overlaps in rooms outside the pool",
    "missing_enrolment": "fallback sizes for missing enrolments",
    "manual": "planner's manual placements",
    "waived": "built-in hard rules run as soft",
}


def accepted_exceptions(diagnoses: Iterable[Any], unplaced: int = 0) -> dict[str, int]:
    """Count the accepted exceptions of a result by cause (``D3`` = ``unplaced``).  ``diagnoses`` are
    :class:`Diagnosis` objects or their stored dicts."""
    out: dict[str, int] = {}
    for d in diagnoses:
        code = d.get("code") if isinstance(d, dict) else getattr(d, "code", "")
        cause = EXCEPTION_CAUSES.get(str(code or ""))
        if cause is not None:
            out[cause] = out.get(cause, 0) + 1
    if unplaced:
        out["D3"] = unplaced
    return {c: out[c] for c in CAUSE_ORDER if out.get(c)}


def partial_message(placed: int, total: int, exceptions: dict[str, int], *, proven: bool = True) -> str:
    """The best-effort summary: placement, and the rule exceptions of the placed events by cause."""
    unplaced = total - placed
    kept = {c: n for c, n in exceptions.items() if c != "D3"}
    n = sum(kept.values())
    rest = "cannot be placed" if proven else "found no place in the time given"
    text = f"best effort: {placed} of {total} events placed, {unplaced} {rest} (reasons below); "
    if not n:
        return text + "every placed event keeps every hard rule"
    return (
        text
        + f"every placed event keeps every hard rule except {n} accepted exception(s) (listed): "
        + "; ".join(f"{c} {CAUSE_TEXT[c]} {k}" for c, k in kept.items())
    )


def diagnose(prep: Prepared, budget_s: float, clock: Clock | None = None) -> list[Diagnosis]:
    """Full diagnosis after CP-SAT proved INFEASIBLE.  Never raises."""
    return diagnose_with_placement(prep, budget_s, clock=clock)[0]


__all__ = [
    "accepted_exceptions",
    "partial_message",
    "core_diagnosis",
    "diagnose",
    "diagnose_with_placement",
    "explain_event",
    "explain_unplaced",
    "relaxation_diagnosis",
    "static_check",
]
