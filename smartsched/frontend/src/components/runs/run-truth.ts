/**
 * Run counts from one definition each, shared by the Studio run card, the run report and the grid (admin persona
 * M-06/M-07/M-08: the report said "no rule broken" while 123 classes sat over capacity under a waiver, the grid
 * header said "308 conflicts" and an imported board said "Problems 0"; the Studio card said "716 placed" for 687).
 */
import { isConflictReason } from "@/components/timetable/model/index-model";

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

/** `stats.placed` is what got a room; `stats.events` / `events_total` is how many were asked for. */
export function placedOf(stats: Record<string, unknown>): { placed: number | null; total: number | null } {
  const total = num(stats.events_total) ?? num(stats.events);
  return { placed: num(stats.placed) ?? total, total };
}

export interface Waiver {
  rules: string[];
  /** placed classes that break a waived rule */
  events: number;
  byKind: Record<string, number>;
}

/** Built-in hard rules run as soft in this run (solver `report_waived`: capacity, tags, trusted locks ...). */
export function waiverOf(stats: Record<string, unknown>, diagnosis: readonly { code?: string; params?: Record<string, unknown> }[]): Waiver {
  const rules = Array.isArray(stats.waived_rules) ? stats.waived_rules.map(String) : [];
  const raw = stats.waived_violations && typeof stats.waived_violations === "object" ? (stats.waived_violations as Record<string, unknown>) : {};
  const byKind = Object.fromEntries(Object.entries(raw).flatMap(([k, v]) => (num(v) ? [[k, num(v) as number]] : [])));
  const d = diagnosis.find((x) => x.code === "waived_rules");
  const events = num(d?.params?.events) ?? Object.values(byKind).reduce((a, b) => a + b, 0);
  return { rules, events, byKind };
}

/** The grid's definitions (`buildModel`): a conflict is a room overlap / block / seats reason; over capacity is a
 * capacity reason on a class without a conflict. Counted once per class over the whole run. */
export function runIssueCounts(assignments: readonly { id: number; reasons: readonly string[] }[]): { conflicts: number; overCapacity: number } {
  const conflict = new Set<number>();
  const capacity = new Set<number>();
  for (const a of assignments) {
    if (a.reasons.some(isConflictReason)) conflict.add(a.id);
    else if (a.reasons.some((r) => r.startsWith("capacity"))) capacity.add(a.id);
  }
  for (const id of conflict) capacity.delete(id);
  return { conflicts: conflict.size, overCapacity: capacity.size };
}

export type VerdictException = { key: "waived" | "conflicts" | "overCapacity" | "lockedTooSmall"; n: number; rules?: string[] };

/** What keeps a finished run from "no rule broken", in report order; empty = the green verdict is true. */
export function verdictExceptions(p: { waiver: Waiver; counts: { conflicts: number; overCapacity: number }; lockedTooSmall: number }): VerdictException[] {
  const out: VerdictException[] = [];
  if (p.waiver.rules.length && p.waiver.events > 0) out.push({ key: "waived", n: p.waiver.events, rules: p.waiver.rules });
  if (p.counts.conflicts > 0) out.push({ key: "conflicts", n: p.counts.conflicts });
  if (p.counts.overCapacity > 0) out.push({ key: "overCapacity", n: p.counts.overCapacity });
  if (p.lockedTooSmall > 0) out.push({ key: "lockedTooSmall", n: p.lockedTooSmall });
  return out;
}

export interface ForcedOverride {
  assignment_ids: number[];
  rules: string[];
  conflicts: string[];
  reason: string;
  by_name: string | null;
  at: string | null;
}

/**
 * Fields the run summary (`GET /runs/{id}/summary`) added on 2026-10-15: `data_issues.issues` (the planner's data
 * issues, already folded into the headline) and `stats.forced_overrides` (admin moves that broke a hard rule,
 * each with its reason). Parsed defensively: the summary schema passes unknown keys through.
 */
export function summaryExtras(summary: Record<string, unknown> | null | undefined): { dataIssues: number | null; forcedOverrides: ForcedOverride[] } {
  const di = summary?.data_issues;
  const dataIssues = di && typeof di === "object" ? num((di as Record<string, unknown>).issues) : null;
  const raw = Array.isArray(summary?.forced_overrides) ? (summary.forced_overrides as unknown[]) : [];
  const forcedOverrides = raw.flatMap((x): ForcedOverride[] => {
    if (!x || typeof x !== "object") return [];
    const o = x as Record<string, unknown>;
    const arr = (v: unknown) => (Array.isArray(v) ? v : []);
    return [
      {
        assignment_ids: arr(o.assignment_ids).map(Number).filter(Number.isFinite),
        rules: arr(o.rules).map(String),
        conflicts: arr(o.conflicts).map(String),
        reason: typeof o.reason === "string" ? o.reason : "",
        by_name: typeof o.by_name === "string" ? o.by_name : null,
        at: typeof o.at === "string" ? o.at : null,
      },
    ];
  });
  return { dataIssues, forcedOverrides };
}

/* ------------------------------------------------------------------ the backend's one truth (round-1 R1-M-04) */

export interface TruthBroken {
  rule: string;
  message: string;
  /** the same sentence in Turkish (round-2 T-R2-30, R2-M-18: 'A102 · 3. hafta Pzt P1: …'); older stored truths: null */
  message_tr: string | null;
  message_en?: string | null;
  request_ids: number[];
  explained: boolean;
  reason: string | null;
  by_name: string | null;
  at: string | null;
}

export interface TruthException {
  cause: string;
  classes: number;
  findings: number;
  rule: boolean;
  label: { tr: string; en: string };
}

/** One unplaced class of the truth (round-2 T-R2-26): a joint lecture's members are one entry, like `unplaced`. */
export interface TruthUnplaced {
  /** the class's solver event id */
  id: number;
  label: string;
  request_ids: number[];
  /** the weeks it misses; null = never placed */
  weeks: number[] | null;
}

/**
 * `stats.truth` (worker / re-score) or `summary.truth`: the planner-level verdict every surface shows (the Studio
 * card, the run report, the publish confirm, the timetable banner). `broken` = hard rules broken right now (a
 * forced move with its reason included), `exceptions` = the accepted exceptions the run reports, `unplaced_list` =
 * every unplaced class by name (`unplaced_count` = its length; null on a truth stored before round 2).
 */
export interface RunTruth {
  verdict: "broken" | "exceptions" | "clean" | "none";
  placed: number | null;
  total: number | null;
  unplaced: number | null;
  hard_score: number | null;
  broken: TruthBroken[];
  broken_count: number;
  exceptions: TruthException[];
  exceptions_total: number;
  unplaced_list: TruthUnplaced[];
  unplaced_count: number | null;
  headline: { tr: string; en: string };
}

const VERDICTS = new Set(["broken", "exceptions", "clean", "none"]);
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const text2 = (v: unknown): { tr: string; en: string } => {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return { tr: str(o.tr) ?? "", en: str(o.en) ?? str(o.tr) ?? "" };
};

/** Parse a truth object defensively (unknown keys pass through the API schemas); null when absent. */
export function truthOf(raw: unknown): RunTruth | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.verdict !== "string" || !VERDICTS.has(o.verdict)) return null;
  const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : []);
  return {
    verdict: o.verdict as RunTruth["verdict"],
    placed: num(o.placed),
    total: num(o.total),
    unplaced: num(o.unplaced),
    hard_score: num(o.hard_score),
    broken: arr(o.broken).map((b) => ({
      rule: str(b.rule) ?? "",
      message: str(b.message) ?? "",
      message_tr: str(b.message_tr),
      message_en: str(b.message_en),
      request_ids: Array.isArray(b.request_ids) ? b.request_ids.map(Number).filter(Number.isFinite) : [],
      explained: b.explained === true,
      reason: str(b.reason),
      by_name: str(b.by_name),
      at: str(b.at),
    })),
    broken_count: num(o.broken_count) ?? arr(o.broken).length,
    exceptions: arr(o.exceptions).map((x) => ({ cause: str(x.cause) ?? "", classes: num(x.classes) ?? 0, findings: num(x.findings) ?? 0, rule: x.rule === true, label: text2(x.label) })),
    exceptions_total: num(o.exceptions_total) ?? 0,
    unplaced_list: arr(o.unplaced_list).map((u) => ({
      id: num(u.id) ?? 0,
      label: str(u.label) ?? `#${num(u.id) ?? ""}`,
      request_ids: Array.isArray(u.request_ids) ? u.request_ids.map(Number).filter(Number.isFinite) : [],
      weeks: Array.isArray(u.weeks) ? u.weeks.map(Number).filter(Number.isFinite) : null,
    })),
    unplaced_count: num(o.unplaced_count) ?? (Array.isArray(o.unplaced_list) ? arr(o.unplaced_list).length : null),
    headline: text2(o.headline),
  };
}

/** The accepted exceptions as the report lists them, and their one count (round-3 #70: the headline said 403 while
 * the four lines under it added up to 479 - the backend's `exceptions_total` sums the rule groups only; the count
 * shown is always the sum of the groups shown). Round-5 re-test: a stored truth without groups (before round 2)
 * keeps the backend's count instead of "0 accepted exceptions" over an empty list. */
export function exceptionsShown(truth: RunTruth): { groups: TruthException[]; total: number } {
  const groups = truth.exceptions;
  return { groups, total: groups.length ? groups.reduce((a, g) => a + g.classes, 0) : truth.exceptions_total };
}

/** The headline with the exception count of the listed groups (one number, #70). */
export function headlineOf(truth: RunTruth, lang: "tr" | "en"): string {
  const head = lang === "tr" ? truth.headline.tr : truth.headline.en || truth.headline.tr;
  if (truth.verdict !== "exceptions") return head;
  const { total } = exceptionsShown(truth);
  const num = lang === "tr" ? total.toLocaleString("tr-TR") : total.toLocaleString("en-US");
  return head.replace(/\d[\d.,]*(?=\s+(?:kabul edilmiş istisna|accepted exception))/, num);
}

/** The report's one problem count (round-2 T-R2-26, R2-M-04): the hard rules broken plus the accepted exceptions
 * the headline names - never the data-issues route's count next to the headline's. */
export function problemCount(truth: RunTruth): number {
  return truth.broken_count + exceptionsShown(truth).total;
}

/** FL-R18-ADM-006: the "Sorunlar" tab lists what was not placed first, so its count has it too (it said 0 over 94 exams
 * without a room). Without a truth the data notes may name the same classes, so the larger number counts. */
export function tabProblemCount(truth: RunTruth | null, problems: number, unplaced: number): number {
  return truth ? problems + unplaced : Math.max(problems, unplaced);
}

/** A broken rule's sentence in the UI language (round-2 T-R2-30, R2-M-18): the Turkish one when the backend sent it.
 * Round-3 #69: the planner check's "… placed in B203 in week(s) [1]" kept an English " in " before the Turkish week. */
export function brokenText(b: { message: string; message_tr?: string | null; message_en?: string | null }, tr: boolean): string {
  if (!tr) return b.message_en ?? b.message;
  return (b.message_tr ?? b.message).replace(/ in (?=\d+\. hafta|\d+\.,? )/g, ", ").replace(/ in (?=[^ ]+ · \d+\. hafta)/g, ", ");
}

export interface BrokenGroup {
  rule: string;
  /** classes (distinct requests when the entries carry them, else entries) */
  classes: number;
  /** the first class named, e.g. "ING 202 §10" */
  example: string;
}

/** Broken rules grouped by rule (round-3 #69: the solver reports one entry per room × week, 200 bullets for one
 * rule): count and the first class, most frequent first. */
export function brokenGroups(broken: readonly TruthBroken[], tr: boolean): BrokenGroup[] {
  const groups = new Map<string, { ids: Set<number>; entries: number; example: string }>();
  for (const b of broken) {
    const g = groups.get(b.rule) ?? { ids: new Set<number>(), entries: 0, example: exampleOf(brokenText(b, tr)) };
    for (const id of b.request_ids) g.ids.add(id);
    g.entries += 1;
    groups.set(b.rule, g);
  }
  return [...groups.entries()].map(([rule, g]) => ({ rule, classes: g.ids.size || g.entries, example: g.example })).sort((a, b) => b.classes - a.classes);
}

const LABEL = /(?:§|\b[A-ZÇĞİÖŞÜ]{2,5} ?\d{3}\b)/;

/** The class a finding names: "ING 202 §10: locked to …" → the head; "A102 · 3. hafta Pzt P1: PHAR 240 §1, …" → the
 * first class after the cell. */
function exampleOf(message: string): string {
  const i = message.indexOf(": ");
  const head = i >= 0 ? message.slice(0, i) : message;
  if (LABEL.test(head) && !/\bP\d|hafta|week/.test(head)) return head.trim();
  const tail = i >= 0 ? message.slice(i + 2) : message;
  const first = tail.split(/,|;| ↔ | vs /)[0]?.trim() ?? "";
  return (LABEL.test(first) ? first : head.trim()).slice(0, 60);
}

/** The run's truth: the summary's (fresh) wins over the stored one. */
export function runTruth(stats: Record<string, unknown> | null | undefined, summary?: Record<string, unknown> | null): RunTruth | null {
  return truthOf(summary?.truth) ?? truthOf(stats?.truth);
}

/** Planner names of the planner-level rules (`planner_check`). */
export const BROKEN_RULE_TR: Record<string, string> = {
  room_double_booking: "derslik çakışması",
  capacity: "kapasite",
  tags: "derslik özelliği (PC / TIP)",
  blocked: "dolu derslik",
  cohort: "sınıf çakışması",
  instructor: "öğretim elemanı çakışması",
  weeks: "dersin haftaları",
  time: "istenen gün / saat",
  exam_time: "üniversitenin belirlediği sınav saati",
  locked_room: "planlayıcının kilitli dersliği",
  policy_lock_dropped: "kilitli dersin yerleşmesi",
};

/* ------------------------------------------------------------------ how a run ended (round-1 R1-M-15, T-R1-48) */

export type RunOutcome =
  | { kind: "active" }
  /** stopped by a planner before it finished: no timetable, no scores, no problem list, nothing to publish */
  | { kind: "cancelled"; by: string | null; at: string | null }
  /** ERROR / FAILED / INFEASIBLE: no timetable, the diagnosis explains why */
  | { kind: "failed" }
  | { kind: "finished" };

/** The backend writes `error = "cancelled by <email>"` and `finished_at` when a run is cancelled (api/v1/runs `_cancel`). */
export function runOutcome(r: { status: string; error?: string | null; finished_at?: string | null }): RunOutcome {
  if (r.status === "QUEUED" || r.status === "RUNNING") return { kind: "active" };
  if (r.status === "CANCELLED") {
    const m = /^cancelled by (.+)$/i.exec((r.error ?? "").trim());
    const by = m?.[1]?.trim() ?? null;
    return { kind: "cancelled", by: by && by !== "a planner" ? by : null, at: r.finished_at ?? null };
  }
  if (r.status === "ERROR" || r.status === "FAILED" || r.status === "INFEASIBLE") return { kind: "failed" };
  return { kind: "finished" };
}
