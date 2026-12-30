"use client";

/**
 * One Zustand store per studio instance: the local draft (reducer in ./studio-reducer.ts), the
 * studio-wide undo/redo stack (`studio.history`, generator-studio.md §3.2) and the pre-check result.
 * A store (instead of useReducer) lets the autosaver and `flush()` read the latest state synchronously.
 */
import { createStore } from "zustand/vanilla";
import type { RowsAround } from "./source-rows";
import type { ProposedConstraint } from "@/lib/api/schemas";
import type { ClassRow, MeetingPatch, Precheck, ProposedSectionEdit, Unparsed } from "@/lib/api/studio-schemas";
import type { ExamPatch, Op } from "./studio-history";
import { initialStudioState, studioReducer, type StudioAction, type StudioState } from "./studio-reducer";

export interface HistoryEntry {
  label: string;
  undo: () => Promise<unknown> | unknown;
  /** absent for a step read back after a reload whose redo needs the page it was done on */
  redo?: () => Promise<unknown> | unknown;
  /** the same as data, kept over a reload (./studio-history.ts) */
  ops?: { undo: Op[]; redo?: Op[] };
}

/** One suggestion waiting in the review tray (NL text, an uploaded file row, a pasted e-mail). */
export type TrayItem = {
  key: string;
  origin: "nl" | "upload";
  /** file name for uploads ("Pasted text" for the paste tab) */
  file?: string;
  state: "pending" | "accepted" | "rejected";
  createdIds?: number[];
  /** uploaded tables: the header and the rows around the one it was read from */
  around?: RowsAround;
} & ({ type: "rule"; proposal: ProposedConstraint } | { type: "edit"; edit: ProposedSectionEdit } | { type: "unparsed"; unparsed: Unparsed });

/** A rule whose POST is in flight or whose refetch has not landed yet: the Kurallar counter counts it at once
 *  (round-3 #73 "0 kesin" right after "Kural eklendi") and drops it once the fetched list carries its id. */
export interface PendingRule {
  key: string;
  hardness: "hard" | "soft";
  /** set when the server answered; the entry is spent once a fetched rule has this id */
  id?: number;
}

/** Kesin / mümkünse counts of the rules in play plus the pending adds the fetched list does not carry yet. */
export function countHardness(rules: readonly { rule: { id: number }; hardness: "hard" | "soft"; inPlay: boolean }[], pending: readonly PendingRule[]): { must: number; tryTo: number } {
  const ids = new Set(rules.map((r) => r.rule.id));
  const live = pending.filter((p) => p.id === undefined || !ids.has(p.id));
  const must = rules.filter((r) => r.inPlay && r.hardness === "hard").length + live.filter((p) => p.hardness === "hard").length;
  const tryTo = rules.filter((r) => r.inPlay && r.hardness === "soft").length + live.filter((p) => p.hardness === "soft").length;
  return { must, tryTo };
}

export interface ActiveRun {
  runId: number;
  previousRunId: number | null;
  startedAt: number;
}

/** what a pre-check fix changed on classes, or on exams */
export type FixChange = { rows: ClassRow[]; patch: MeetingPatch; exam?: undefined } | { rows: ClassRow[]; exam: ExamPatch };

export interface StudioStoreState {
  studio: StudioState;
  dispatch: (a: StudioAction) => void;
  past: HistoryEntry[];
  future: HistoryEntry[];
  /** record an action that already happened; it can be undone with its inverse */
  record: (e: HistoryEntry) => void;
  undo: () => Promise<string | null>;
  redo: () => Promise<string | null>;
  /** rule id → the id it got when an undo or redo made it again */
  ruleIds: Record<number, number>;
  /** a class change a fix made in this draft, offered for the term's data (./fix-for-everyone.tsx) */
  fixOffer: (FixChange & { label: string }) | null;
  precheck: Precheck | null;
  /** when `precheck` arrived (ms); a summary fetched later may say that its data is out of date */
  precheckAt: number;
  checking: boolean;
  precheckError: string | null;
  setPrecheck: (p: Precheck | null) => void;
  setChecking: (v: boolean, error?: string | null) => void;
  /** bumped on every change anywhere in the studio (the pre-check re-runs 1.5 s later) */
  changeTick: number;
  touch: () => void;
  tray: TrayItem[];
  addTray: (items: TrayItem[]) => void;
  updateTray: (key: string, patch: Partial<TrayItem>) => void;
  setTrayState: (keys: string[], state: TrayItem["state"], createdIds?: number[]) => void;
  clearTray: (origin?: TrayItem["origin"]) => void;
  /** created rule id → layoutId of the tray card it came from, for one travel (cleared after it) */
  travel: Record<number, string>;
  setTravel: (t: Record<number, string>) => void;
  activeRun: ActiveRun | null;
  setActiveRun: (r: ActiveRun | null) => void;
  pendingRules: PendingRule[];
  addPending: (p: PendingRule) => void;
  setPendingId: (key: string, id: number) => void;
  removePending: (key: string) => void;
  /** the Write-it box text (kept across steps; "Rephrase as text…" moves an unreadable row here) */
  nlText: string;
  /** the words behind the suggestion under the pointer or focus: marked in the text box they were typed into */
  sourceQuote: string | null;
  setNlText: (v: string) => void;
}

const HISTORY_LIMIT = 50;

export function createStudioStore() {
  return createStore<StudioStoreState>()((set, get) => ({
    studio: initialStudioState,
    dispatch: (a) => set((s) => ({ studio: studioReducer(s.studio, a), changeTick: isEdit(a) ? s.changeTick + 1 : s.changeTick })),
    past: [],
    future: [],
    ruleIds: {},
    fixOffer: null,
    record: (e) => set((s) => ({ past: [...s.past.slice(-HISTORY_LIMIT + 1), e], future: [], changeTick: s.changeTick + 1 })),
    undo: async () => {
      const e = get().past.at(-1);
      if (!e) return null;
      set((s) => ({ past: s.past.slice(0, -1), future: e.redo ? [...s.future, e] : [] }));
      await e.undo();
      set((s) => ({ changeTick: s.changeTick + 1 }));
      return e.label;
    },
    redo: async () => {
      const e = get().future.at(-1);
      if (!e?.redo) return null;
      set((s) => ({ future: s.future.slice(0, -1), past: [...s.past, e] }));
      await e.redo();
      set((s) => ({ changeTick: s.changeTick + 1 }));
      return e.label;
    },
    precheck: null,
    precheckAt: 0,
    checking: false,
    precheckError: null,
    // a result for an older version of the same draft (a fix answered first) never replaces a newer one
    setPrecheck: (p) => set((s) => (p && s.precheck && p.draft_id === s.precheck.draft_id && p.version < s.precheck.version ? { checking: false } : { precheck: p, precheckAt: Date.now(), checking: false, precheckError: null })),
    setChecking: (v, error = null) => set({ checking: v, precheckError: error }),
    changeTick: 0,
    touch: () => set((s) => ({ changeTick: s.changeTick + 1 })),
    tray: [],
    addTray: (items) => set((s) => ({ tray: [...s.tray.filter((x) => !items.some((i) => i.key === x.key)), ...items] })),
    updateTray: (key, patch) => set((s) => ({ tray: s.tray.map((x) => (x.key === key ? ({ ...x, ...patch } as TrayItem) : x)) })),
    setTrayState: (keys, state, createdIds) => set((s) => ({ tray: s.tray.map((x) => (keys.includes(x.key) ? { ...x, state, createdIds: createdIds ?? x.createdIds } : x)) })),
    clearTray: (origin) => set((s) => ({ tray: origin ? s.tray.filter((x) => x.origin !== origin) : [] })),
    travel: {},
    setTravel: (travel) => set({ travel }),
    activeRun: null,
    setActiveRun: (r) => set({ activeRun: r }),
    pendingRules: [],
    addPending: (p) => set((s) => ({ pendingRules: [...s.pendingRules.filter((x) => x.key !== p.key), p] })),
    setPendingId: (key, id) => set((s) => ({ pendingRules: s.pendingRules.map((x) => (x.key === key ? { ...x, id } : x)) })),
    removePending: (key) => set((s) => ({ pendingRules: s.pendingRules.filter((x) => x.key !== key) })),
    nlText: "",
    sourceQuote: null,
    setNlText: (v) => set({ nlText: v }),
  }));
}

function isEdit(a: StudioAction): boolean {
  return !["hydrate", "saving", "saved", "saveFailed", "conflict", "keepMine", "setStep"].includes(a.type);
}

export type StudioStore = ReturnType<typeof createStudioStore>;
