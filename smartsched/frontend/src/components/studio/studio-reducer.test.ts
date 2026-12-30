import { describe, expect, it } from "vitest";
import type { Draft, Precheck, StudioRule, StudioSummary } from "@/lib/api/studio-schemas";
import type { Week } from "@/lib/api/schemas";
import { deriveSummary, estimateWords, initialStudioState, isPlacementPin, patchFor, precheckOutdated, pinOverrides, resolveWeeks, studioReducer, type StudioState } from "./studio-reducer";

const draft = (over: Partial<Draft> = {}): Draft => ({
  draft_id: 9,
  term_id: 1,
  kind: "COURSE",
  version: 3,
  scope: { horizon: "TERM", horizon_params: {}, weeks: [1, 2, 3], holiday_weeks: [] },
  excluded_event_ids: [],
  pins: [],
  disabled_builtin_kinds: [],
  disabled_rule_ids: [],
  rule_overrides: {},
  rule_ids: [],
  params: {},
  ...over,
});

const weeks: Week[] = Array.from({ length: 16 }, (_, i) => ({ id: i + 1, term_id: 1, index: i + 1, start_date: "2026-02-02", kind: i + 1 === 9 ? "HOLIDAY" : i + 1 >= 15 ? "EXAM" : "LECTURE", label: "" }));

const rule = (id: number, hardness: "hard" | "soft", over: Partial<StudioRule> = {}): StudioRule => ({ id, kind: "room_pin", params: {}, hardness, weight: 5, source: "ADMIN", nl_text: null, enabled: true, in_play: true, title: { tr: "", en: "" }, affected_count: 3, ...over });

const hydrated = (d = draft()): StudioState => studioReducer(initialStudioState, { type: "hydrate", draft: d });

describe("studioReducer", () => {
  it("hydrates from the server draft with nothing dirty", () => {
    const s = hydrated(draft({ excluded_event_ids: [4], scope: { horizon: "WEEK", horizon_params: { weeks: [7] }, weeks: [7], holiday_weeks: [] } }));
    expect(s.local.excluded).toEqual([4]);
    expect(s.local.horizon).toBe("WEEK");
    expect(s.dirty).toEqual([]);
  });

  it("marks exclusions dirty, de-duplicates and puts classes back", () => {
    let s = hydrated();
    s = studioReducer(s, { type: "exclude", ids: [1, 2, 2] });
    expect(s.local.excluded).toEqual([1, 2]);
    expect(s.dirty).toEqual(["excluded_event_ids"]);
    s = studioReducer(s, { type: "include", ids: [1] });
    expect(s.local.excluded).toEqual([2]);
    expect(patchFor(s.local, s.dirty)).toEqual({ excluded_event_ids: [2] });
  });

  it("keeps edits made while a save was in flight", () => {
    let s = hydrated();
    s = studioReducer(s, { type: "exclude", ids: [1] });
    s = studioReducer(s, { type: "saving" });
    // user changes the scope while PUT {excluded_event_ids} is in flight
    s = studioReducer(s, { type: "setScope", horizon: "WEEK", horizon_params: { weeks: [3] } });
    s = studioReducer(s, { type: "saved", draft: draft({ version: 4, excluded_event_ids: [1] }), sent: ["excluded_event_ids"] });
    expect(s.server?.version).toBe(4);
    expect(s.local.excluded).toEqual([1]);
    expect(s.local.horizon).toBe("WEEK");
    expect(s.dirty).toEqual(["horizon", "horizon_params"]);
    expect(s.status).toBe("idle");
  });

  it("drops an empty override and toggles rules / built-ins per draft", () => {
    let s = hydrated();
    s = studioReducer(s, { type: "setOverride", ruleId: 5, override: { hardness: "soft" } });
    expect(s.local.rule_overrides).toEqual({ "5": { hardness: "soft" } });
    s = studioReducer(s, { type: "setOverride", ruleId: 5, override: { hardness: null, weight: null } });
    expect(s.local.rule_overrides).toEqual({});
    s = studioReducer(s, { type: "setRuleInPlay", ruleId: 7, inPlay: false });
    s = studioReducer(s, { type: "setBuiltin", kind: "capacity", enabled: false });
    expect(s.local.disabled_rule_ids).toEqual([7]);
    expect(s.local.disabled_builtin_kinds).toEqual(["capacity"]);
  });

  it("conflict → keep mine resends every field on top of the server version", () => {
    let s = hydrated();
    s = studioReducer(s, { type: "exclude", ids: [1] });
    s = studioReducer(s, { type: "conflict", current: draft({ version: 8 }) });
    expect(s.status).toBe("conflict");
    s = studioReducer(s, { type: "keepMine", current: draft({ version: 8 }) });
    expect(s.server?.version).toBe(8);
    expect(s.local.excluded).toEqual([1]);
    expect(s.dirty).toContain("excluded_event_ids");
    expect(s.dirty).toContain("pins");
  });

  it("setStep does not create a change when the step is unchanged", () => {
    const s = studioReducer(hydrated(draft({ last_step: "rules" })), { type: "setStep", step: "rules" });
    expect(s.dirty).toEqual([]);
  });
});

describe("draft pins with pre-check overrides (unlock, tags, seats)", () => {
  it("keeps the fix's overrides when the class is pinned from the class list, and only removes the placement on unpin", () => {
    let s = hydrated(draft({ pins: [{ event_id: 5, room_ids: [], unlock: true }] }));
    expect(s.local.pins).toEqual([{ event_id: 5, room_ids: [], unlock: true }]);
    s = studioReducer(s, { type: "setPin", pin: { event_id: 5, room_ids: [7], day: null, start_period: null } });
    expect(s.local.pins).toEqual([{ event_id: 5, room_ids: [7], day: null, start_period: null, unlock: true }]);
    s = studioReducer(s, { type: "unpin", eventId: 5 });
    expect(s.local.pins).toEqual([{ event_id: 5, room_ids: [], day: null, start_period: null, unlock: true }]);
    // the PUT carries the override, so the unlock survives the next save
    expect(patchFor(s.local, ["pins"]).pins?.[0]).toMatchObject({ event_id: 5, unlock: true });
  });

  it("drops a plain pin entirely and clears an override with dropOverrides", () => {
    let s = hydrated(draft({ pins: [{ event_id: 1, room_ids: [3] }, { event_id: 5, room_ids: [], unlock: true, size: 40 }] }));
    s = studioReducer(s, { type: "unpin", eventId: 1 });
    expect(s.local.pins.map((p) => p.event_id)).toEqual([5]);
    s = studioReducer(s, { type: "dropOverrides", eventId: 5 });
    expect(s.local.pins).toEqual([]);
    expect(s.dirty).toEqual(["pins"]);
  });

  it("tells a placement pin from an override-only entry", () => {
    expect(isPlacementPin({ event_id: 1, room_ids: [3] })).toBe(true);
    expect(isPlacementPin({ event_id: 1, room_ids: [], day: 2, start_period: 3 })).toBe(true);
    expect(isPlacementPin({ event_id: 1, room_ids: [], unlock: true })).toBe(false);
    expect(pinOverrides({ event_id: 1, room_ids: [], unlock: true, required_tags: ["PC"], size: 40, max_rooms: 2 })).toEqual({ unlock: true, required_tags: ["PC"], size: 40, max_rooms: 2 });
    expect(pinOverrides({ event_id: 1, room_ids: [3] })).toEqual({});
  });
});

describe("resolveWeeks", () => {
  it("mirrors the backend horizons", () => {
    expect(resolveWeeks("TERM", {}, weeks)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14]);
    expect(resolveWeeks("WEEK", { weeks: [7, 3] }, weeks)).toEqual([3, 7]);
    expect(resolveWeeks("MONTH", { start_week: 7 }, weeks)).toEqual([7, 8, 9, 10]);
  });
});

describe("deriveSummary: a half-loaded term (round-1 R1-S-21 / R1-S-22, T-R1-47)", () => {
  const s = hydrated();
  const base = { local: s.local, dirty: false, server: s.server, classes: null, rules: null, precheck: null, checking: false };
  const summary = (counts: Partial<StudioSummary["counts"]>): StudioSummary => ({
    draft_id: 9,
    version: 3,
    counts: { classes_total: 0, classes_need_room: 0, classes_in: 0, classes_out: 0, classes_without_time: 0, events: 0, rooms: 0, weeks: 0, pinned: 0, rules_must: 0, rules_try: 0, builtins_off: 0, ...counts },
    weeks: [],
    holiday_weeks: [],
    readiness: "unknown",
    data_version: "",
    estimate_s: { low: 20, high: 70 },
    sentence: { tr: "", en: "" },
    human_summary: { tr: "", en: "" },
    warnings: [],
    last_good_run: null,
    disabled_builtin_kinds: [],
  });

  it("has no room count until the selected term's summary is in (never '0 derslikte')", () => {
    expect(deriveSummary({ ...base, summary: null, termWeeks: weeks }).rooms).toBeNull();
    expect(deriveSummary({ ...base, summary: summary({ rooms: 58 }), termWeeks: weeks }).rooms).toBe(58);
  });

  it("a whole-term plan counts the term's weeks and says how many the board has a sheet for (Güz: 2 of 14, #191)", () => {
    const guz = Array.from({ length: 14 }, (_, k) => ({ ...weeks[0]!, id: k + 1, index: k + 1, kind: "LECTURE" as const, no_sheet: k > 1 }));
    const v = deriveSummary({ ...base, summary: summary({ weeks: 14 }), termWeeks: guz });
    expect(v.weeks).toHaveLength(14);
    expect(v.weekCount).toBe(14);
    expect(v.sheetWeeks).toBe(2);
    // every week has a sheet (or the term was made by hand): nothing to say
    expect(deriveSummary({ ...base, summary: summary({ weeks: 14 }), termWeeks: guz.map((w) => ({ ...w, no_sheet: false })) }).sheetWeeks).toBe(14);
    // a one-week plan counts its own week, whatever the term has
    const one = studioReducer(s, { type: "setScope", horizon: "WEEK", horizon_params: { weeks: [3] } });
    expect(deriveSummary({ ...base, local: one.local, summary: summary({ weeks: 1 }), termWeeks: weeks }).weekCount).toBe(1);
    // fewer rows than weeks (no summary yet): the rows are all we know
    expect(deriveSummary({ ...base, summary: null, termWeeks: weeks.slice(0, 2) }).weekCount).toBe(2);
  });
});

describe("deriveSummary (the 'What will happen' reducer)", () => {
  const summary: StudioSummary = {
    draft_id: 9,
    version: 3,
    counts: { classes_total: 5, classes_need_room: 4, classes_in: 4, classes_out: 0, classes_without_time: 1, events: 4, rooms: 61, weeks: 13, pinned: 0, rules_must: 9, rules_try: 9, builtins_off: 0 },
    weeks: [],
    holiday_weeks: [],
    readiness: "unknown",
    data_version: "",
    estimate_s: { low: 20, high: 70 },
    sentence: { tr: "", en: "" },
    human_summary: { tr: "", en: "" },
    warnings: [],
    last_good_run: { id: 41, status: "FEASIBLE" },
    disabled_builtin_kinds: [],
  };
  const classes = [
    { id: 1, schedulable: true },
    { id: 2, schedulable: true },
    { id: 3, schedulable: true },
    { id: 4, schedulable: false },
  ];
  const precheck = (version: number, readiness: Precheck["readiness"]): Precheck => ({
    draft_id: 9,
    version,
    readiness,
    counts: {},
    groups: [],
    items: [
      { id: "a", category: "info", severity: "info", group: "x", title: { tr: "", en: "info" }, message: { tr: "", en: "" }, detail: "", event_ids: [], classes: [], constraint_kinds: [], constraint_ids: [], fixes: [] },
      { id: "b", category: "impossible", severity: "error", group: "capacity", title: { tr: "", en: "BME" }, message: { tr: "", en: "" }, detail: "", event_ids: [1], classes: [], constraint_kinds: [], constraint_ids: [], fixes: [] },
    ],
    estimate_s: { low: 90, high: 300 },
    summary: { tr: "", en: "" },
    duration_s: 0,
    data_version: "",
  });

  it("a pre-check is outdated only when a later summary shows other data", () => {
    const pc = { ...precheck(3, "ready"), data_version: "aaa" };
    expect(precheckOutdated(pc, 1000, { ...summary, data_version: "bbb" }, 2000)).toBe(true);
    expect(precheckOutdated(pc, 1000, { ...summary, data_version: "aaa" }, 2000)).toBe(false);
    // the summary is the older of the two: the check already ran on the new data
    expect(precheckOutdated(pc, 1000, { ...summary, data_version: "bbb" }, 900)).toBe(false);
    // unknown on either side, or another draft: nothing to compare
    expect(precheckOutdated(pc, 1000, summary, 2000)).toBe(false);
    expect(precheckOutdated(precheck(3, "ready"), 1000, { ...summary, data_version: "bbb" }, 2000)).toBe(false);
    expect(precheckOutdated(pc, 1000, { ...summary, draft_id: 10, data_version: "bbb" }, 2000)).toBe(false);
    expect(precheckOutdated(null, 0, { ...summary, data_version: "bbb" }, 2000)).toBe(false);
  });

  it("counts live from the local draft: left-out, pins, overrides and per-draft offs", () => {
    let s = hydrated();
    s = studioReducer(s, { type: "exclude", ids: [2] });
    s = studioReducer(s, { type: "setPin", pin: { event_id: 1, room_ids: [3] } });
    s = studioReducer(s, { type: "setOverride", ruleId: 11, override: { hardness: "soft" } });
    s = studioReducer(s, { type: "setRuleInPlay", ruleId: 12, inPlay: false });
    const v = deriveSummary({ local: s.local, dirty: true, server: s.server, summary, classes, rules: [rule(10, "hard"), rule(11, "hard"), rule(12, "soft"), rule(13, "soft", { enabled: false })], termWeeks: weeks, precheck: null, checking: false });
    expect(v.classesIn).toBe(2);
    expect(v.classesOut).toBe(1);
    expect(v.pinned).toBe(1);
    expect(v.must).toBe(1);
    expect(v.tryTo).toBe(1);
    expect(v.rooms).toBe(61);
    expect(v.weeks).toHaveLength(13);
    expect(v.lastGoodRunId).toBe(41);
    expect(v.stability).toBe(true);
  });

  it("only trusts a pre-check for the saved draft version; shows the worst issues first", () => {
    const s = hydrated();
    const fresh = deriveSummary({ local: s.local, dirty: false, server: s.server, summary, classes, rules: [], termWeeks: weeks, precheck: precheck(3, "blocked"), checking: false });
    expect(fresh.readiness).toBe("blocked");
    expect(fresh.topIssues[0].id).toBe("b");
    expect(fresh.problems).toBe(1);
    expect(fresh.estimate).toEqual({ low: 90, high: 300 });
    const stale = deriveSummary({ local: s.local, dirty: false, server: s.server, summary, classes, rules: [], termWeeks: weeks, precheck: precheck(2, "ready"), checking: false });
    expect(stale.readiness).toBe("unknown");
    const checking = deriveSummary({ local: s.local, dirty: false, server: s.server, summary, classes, rules: [], termWeeks: weeks, precheck: precheck(3, "ready"), checking: true });
    expect(checking.readiness).toBe("checking");
  });

  it("a step change saved after the pre-check keeps its readiness (recording bug: 'Not checked yet')", () => {
    let s = hydrated();
    // the automatic pre-check ran on version 3 ...
    const pc = precheck(3, "blocked");
    // ... then the planner opened the Check step: only last_step is saved, the server answers version 4
    s = studioReducer(s, { type: "setStep", step: "check" });
    s = studioReducer(s, { type: "saving" });
    s = studioReducer(s, { type: "saved", draft: draft({ version: 4, last_step: "check" }), sent: ["last_step"] });
    s = studioReducer(s, { type: "setStep", step: "rules" });
    s = studioReducer(s, { type: "saved", draft: draft({ version: 5, last_step: "rules" }), sent: ["last_step"] });
    const v = deriveSummary({ local: s.local, dirty: false, server: s.server, sameContent: s.sameContent, summary, classes, rules: [], termWeeks: weeks, precheck: pc, checking: false });
    expect(v.readiness).toBe("blocked");
  });

  it("a content save or a server-side fix after the pre-check still makes it stale", () => {
    const pc = precheck(3, "blocked");
    let s = studioReducer(hydrated(), { type: "exclude", ids: [2] });
    s = studioReducer(s, { type: "setStep", step: "check" });
    s = studioReducer(s, { type: "saved", draft: draft({ version: 4, excluded_event_ids: [2] }), sent: ["excluded_event_ids", "last_step"] });
    expect(deriveSummary({ local: s.local, dirty: false, server: s.server, sameContent: s.sameContent, summary, classes, rules: [], termWeeks: weeks, precheck: pc, checking: false }).readiness).toBe("unknown");
    // a pre-check fix comes back as "saved" with nothing sent: the draft content changed on the server
    let f = hydrated();
    f = studioReducer(f, { type: "saved", draft: draft({ version: 4, excluded_event_ids: [3] }), sent: [] });
    expect(deriveSummary({ local: f.local, dirty: false, server: f.server, sameContent: f.sameContent, summary, classes, rules: [], termWeeks: weeks, precheck: pc, checking: false }).readiness).toBe("unknown");
  });

  it("counts only real pins as pinned; unlock-only fixes are counted as unlocked", () => {
    const s = hydrated(draft({ pins: [{ event_id: 1, room_ids: [3] }, { event_id: 2, room_ids: [], unlock: true }] }));
    const v = deriveSummary({ local: s.local, dirty: false, server: s.server, summary, classes, rules: [], termWeeks: weeks, precheck: null, checking: false });
    expect(v.pinned).toBe(1);
    expect(v.unlocked).toBe(1);
  });

  it("falls back to the server summary before the class list and rules load", () => {
    const s = hydrated();
    const v = deriveSummary({ local: s.local, dirty: false, server: s.server, summary, classes: null, rules: null, termWeeks: [], precheck: null, checking: false });
    expect(v.classesIn).toBe(4);
    expect(v.must).toBe(9);
    expect(v.estimate).toEqual({ low: 20, high: 70 });
  });

  it("stability is off without a good previous run or when switched off", () => {
    const s = studioReducer(hydrated(), { type: "setParams", params: { stability: false } });
    expect(deriveSummary({ local: s.local, dirty: true, server: s.server, summary, classes, rules: [], termWeeks: weeks, precheck: null, checking: false }).stability).toBe(false);
  });
});

describe("estimateWords", () => {
  const t = (k: string, v?: Record<string, number>) => (k === "none" ? "no history" : k === "under" ? "under a minute" : k === "aboutOne" ? "about a minute" : k === "about" ? `about ${v?.n} minutes` : `(at most ${v?.n})`);
  it("rounds to plain words", () => {
    expect(estimateWords({ low: 10, high: 40 }, t)).toBe("under a minute");
    expect(estimateWords({ low: 60, high: 200 }, t)).toBe("about 2 minutes (at most 3)");
    expect(estimateWords({ low: 50, high: 70 }, t)).toBe("about a minute");
  });
  it("says when there is no history to take a time from", () => {
    expect(estimateWords({ low: null, high: null }, t)).toBe("no history");
  });
});
