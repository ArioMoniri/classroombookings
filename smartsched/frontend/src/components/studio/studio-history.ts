/**
 * What an undo step does, as data. A step that is only functions dies with the page; these survive a reload in this
 * tab (sessionStorage, per person, term and kind), so ⌘Z still works after F5. A step without an undo as data
 * (none today) ends the kept stack: nothing older than it could be undone in order.
 */
import { api } from "@/lib/api/endpoints";
import type { Constraint, ExamRequestUpdate } from "@/lib/api/schemas";
import type { MeetingPatch, Pin, RuleOverride } from "@/lib/api/studio-schemas";
import type { StudioAction } from "./studio-reducer";
import type { HistoryEntry, StudioStore } from "./studio-store";

export type RuleBody = Omit<Constraint, "id"> & { reason?: string };
/** What the Studio changes on an exam itself: how many salons it may be split across. */
export type ExamPatch = Pick<ExamRequestUpdate, "requested_room_count">;
export type Op =
  | StudioAction
  | { type: "classes"; items: { id: number; patch: MeetingPatch }[] }
  | { type: "exams"; items: { id: number; patch: ExamPatch }[] }
  /** put a rule (back); `id` is the one it had, so later steps that name it still find it */
  | { type: "addRule"; id: number; body: RuleBody }
  | { type: "dropRules"; ids: number[] }
  | { type: "updateRule"; id: number; body: Partial<Pick<Constraint, "params" | "nl_text">> };

type What = "rules" | "classes" | "summary";
const SERVER = new Set<Op["type"]>(["classes", "exams", "addRule", "dropRules", "updateRule"]);

/** The id a rule has now, after the undos and redos that made it again. */
function currentId(store: StudioStore, id: number): number {
  const { ruleIds } = store.getState();
  let x = id;
  while (ruleIds[x] !== undefined) x = ruleIds[x];
  return x;
}

/** A redo made these rules again, in this order: the steps that name the old ones now mean the new ones. */
export function renumber(store: StudioStore, old: readonly number[], made: readonly number[]): void {
  const next: Record<number, number> = {};
  old.forEach((id, i) => {
    const was = currentId(store, id);
    const now = made[i];
    if (now !== undefined && now !== was) next[was] = now;
  });
  if (Object.keys(next).length) store.setState((s) => ({ ruleIds: { ...s.ruleIds, ...next } }));
}

/** Runs a step; answers what has to be fetched again. Throws with the reasons when a class could not be changed. */
export async function runOps(store: StudioStore, ops: readonly Op[]): Promise<What[]> {
  const now = (id: number) => currentId(store, id);
  const what = new Set<What>();
  for (const op of ops) {
    if (op.type === "classes") {
      const res = await api.studio.bulkEdit({ items: op.items });
      const failed = res.results.filter((r) => !r.ok);
      if (failed.length) throw new Error(failed.flatMap((f) => f.errors).join("; "));
    } else if (op.type === "exams") {
      // one request each; a step that stopped half way can simply be run again
      for (const it of op.items) await api.requests.updateExam(it.id, it.patch);
    } else if (op.type === "addRule") {
      renumber(store, [op.id], [(await api.constraints.create(op.body)).id]);
    } else if (op.type === "dropRules") await Promise.all(op.ids.map((id) => api.constraints.remove(now(id))));
    else if (op.type === "updateRule") await api.constraints.update(now(op.id), op.body);
    else store.getState().dispatch(op.type === "setOverride" || op.type === "setRuleInPlay" ? { ...op, ruleId: now(op.ruleId) } : op);
    if (SERVER.has(op.type)) for (const w of op.type === "classes" || op.type === "exams" ? (["classes", "summary"] as const) : (["rules", "classes", "summary"] as const)) what.add(w);
  }
  return [...what];
}

/** The draft fields a fix or a preset overwrites, put back as they were. */
export function restoreDraft(before: { excluded: number[]; pins: Pin[]; rule_overrides: Record<string, RuleOverride>; disabled_rule_ids: number[] }, after: { rule_overrides: Record<string, unknown>; disabled_rule_ids: number[] }): StudioAction[] {
  const off = new Set(before.disabled_rule_ids);
  return [
    { type: "setExcluded", ids: before.excluded },
    { type: "setPins", pins: before.pins },
    ...[...new Set([...Object.keys(before.rule_overrides), ...Object.keys(after.rule_overrides)])].map((id): StudioAction => ({ type: "setOverride", ruleId: Number(id), override: before.rule_overrides[id] ?? null })),
    ...after.disabled_rule_ids.filter((id) => !off.has(id)).map((ruleId): StudioAction => ({ type: "setRuleInPlay", ruleId, inPlay: true })),
  ];
}

/* -------------------------------------------------------------------------------------------- the reload */

interface Kept {
  past: { label: string; undo: Op[]; redo?: Op[] }[];
  future: { label: string; undo: Op[]; redo?: Op[] }[];
  ruleIds: Record<number, number>;
  /** the draft version the steps belong to; null while a change was still on its way to the server */
  version: number | null;
}
const KEY = (who: string) => `smartsched.studio.undo:${who}`;

/** The newest steps that can be told as data, in order; an older one behind a gap could not be undone in turn. */
function tail(list: readonly HistoryEntry[], need: "undo" | "redo"): Kept["past"] {
  const from = list.findLastIndex((e) => !e.ops || (need === "redo" && !e.ops.redo)) + 1;
  return list.slice(from).map((e) => ({ label: e.label, undo: e.ops!.undo, redo: e.ops!.redo }));
}

export function keepHistory(who: string, store: StudioStore): void {
  const s = store.getState();
  const kept: Kept = { past: tail(s.past, "undo"), future: tail(s.future, "redo"), ruleIds: s.ruleIds, version: s.studio.dirty.length ? null : (s.studio.server?.version ?? null) };
  try {
    if (kept.past.length || kept.future.length) window.sessionStorage.setItem(KEY(who), JSON.stringify(kept));
    else window.sessionStorage.removeItem(KEY(who));
  } catch {
    /* private mode or a full store: undo then lives until the reload, as before */
  }
}

/** The kept steps; null when the draft was changed elsewhere since (another tab or computer). */
export function readHistory(who: string, version?: number): Kept | null {
  try {
    const raw = window.sessionStorage.getItem(KEY(who));
    const k = raw ? (JSON.parse(raw) as Partial<Kept>) : null;
    if (!k || !Array.isArray(k.past) || !Array.isArray(k.future)) return null;
    if (k.version != null && version !== undefined && k.version !== version) return null;
    return { past: k.past, future: k.future, ruleIds: k.ruleIds ?? {}, version: k.version ?? null };
  } catch {
    return null;
  }
}
