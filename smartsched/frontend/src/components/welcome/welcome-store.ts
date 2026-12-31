"use client";
/**
 * The welcome guide's UI state, shared by the shell mounts (user menu › Yardım, ⌘K, the sidebar pill, the phone
 * "Daha" rows) and the provider that renders the surfaces. Nothing here is persisted: progress lives on the server
 * (`welcome_progress`), and the one-auto-surface-per-session flag lives in sessionStorage (`ss.welcome.auto`).
 */
import { create } from "zustand";
import type { Audience } from "@/lib/api/welcome";
import type { ResolvedStep } from "./model";

export type SheetRequest =
  | {
      mode: "auto" | "restart";
      kind: "sheet" | "delta";
      deltaAudiences?: string[];
      /** T4 "show again" (F-WG-1): the "Güncellendi" badge, kept for the whole showing (the server forgets it once
       *  the sheet's own "shown" event lands and the state is fetched again) */
      updated?: boolean;
    }
  | { mode: "preview"; kind: "sheet"; audience: Audience; overrides?: Record<string, string> };

export interface TourRequest {
  steps: ResolvedStep[];
  /** admin preview: no events are written */
  preview?: boolean;
}

interface WelcomeUi {
  sheet: SheetRequest | null;
  tour: TourRequest | null;
  /** the checklist panel (desktop popover) or full-screen list (phones) */
  checklistOpen: boolean;
  /** hints closed in this tab before the server's `seen` comes back */
  dismissedHints: string[];
  /** items marked done in this tab before the refetch lands */
  localDone: string[];
  /** the one hint auto-shown as a popover this session (the server's `show.kind === "hint"`) */
  autoHint: string | null;
  setAutoHint: (key: string | null) => void;
  openSheet: (req: SheetRequest) => void;
  closeSheet: () => void;
  startTour: (req: TourRequest) => void;
  endTour: () => void;
  setChecklistOpen: (open: boolean) => void;
  dismissHint: (key: string) => void;
  markLocalDone: (key: string) => void;
}

export const useWelcomeStore = create<WelcomeUi>()((set) => ({
  sheet: null,
  tour: null,
  checklistOpen: false,
  dismissedHints: [],
  localDone: [],
  autoHint: null,
  setAutoHint: (key) => set({ autoHint: key }),
  openSheet: (req) => set({ sheet: req, checklistOpen: false }),
  closeSheet: () => set({ sheet: null }),
  startTour: (req) => set({ tour: req, sheet: null, checklistOpen: false }),
  endTour: () => set({ tour: null }),
  setChecklistOpen: (open) => set({ checklistOpen: open }),
  dismissHint: (key) => set((s) => ({ dismissedHints: s.dismissedHints.includes(key) ? s.dismissedHints : [...s.dismissedHints, key] })),
  markLocalDone: (key) => set((s) => ({ localDone: s.localDone.includes(key) ? s.localDone : [...s.localDone, key] })),
}));

/** sessionStorage key of the "one automatic interruption per session" budget (spec §6.1). */
export const AUTO_KEY = "ss.welcome.auto";
export function autoBudgetFree(): boolean {
  try {
    return window.sessionStorage.getItem(AUTO_KEY) === null;
  } catch {
    return true;
  }
}
export function spendAutoBudget(what: string): void {
  try {
    window.sessionStorage.setItem(AUTO_KEY, what);
  } catch {
    /* private mode: the server's single `show` still limits it */
  }
}

/** Another modal dialog, sheet or alert is open, or the helper beside the page (the guide never auto-shows over one, spec §6.2). */
export function otherDialogOpen(): boolean {
  if (typeof document === "undefined") return false;
  return !!document.querySelector('[role="dialog"][aria-modal="true"]:not([data-welcome]), [role="alertdialog"]:not([data-welcome]), [data-helper-sheet]');
}

/**
 * Focus the page's heading (focus never falls to <body> after an action). Retries while a route renders.
 * `afterNavigation`: the heading of the page that comes, once no modal is in the way, held for a moment (the closing
 * palette gives the focus back to what opened it); the person's first key, press or scroll ends it.
 */
export function focusPageHeading(timeoutMs = 2000, opts: { afterNavigation?: boolean } = {}): void {
  if (typeof window === "undefined") return;
  const started = performance.now();
  // WG10-F02: after router.push the old page's h1 is still there for a moment; focusing it (then it unmounts) left
  // focus on <body>. Wait for a different heading, and take the old one only when the time is up (same page).
  const before = opts.afterNavigation ? document.querySelector<HTMLElement>("main h1") : null;
  let moved = false;
  let focusedAt: number | null = null;
  const events = ["pointerdown", "keydown", "wheel"] as const;
  const onMove = () => {
    moved = true;
    for (const e of events) window.removeEventListener(e, onMove, true);
  };
  // from the next task on: the press that opened the page is not the person moving on
  if (opts.afterNavigation) window.setTimeout(() => events.forEach((e) => window.addEventListener(e, onMove, { capture: true, passive: true })), 0);
  const tick = () => {
    if (typeof document === "undefined" || moved) return; // the page (or a test's jsdom) is gone, or the person went on
    const found = document.querySelector<HTMLElement>("main h1") ?? document.querySelector<HTMLElement>("#main");
    const waiting = !!before && (found === before || !found?.matches("h1")) && performance.now() - started < timeoutMs;
    const h = waiting || (opts.afterNavigation && document.querySelector('[aria-modal="true"]')) ? null : found;
    if (h) {
      if (!h.hasAttribute("tabindex")) h.setAttribute("tabindex", "-1");
      h.focus({ preventScroll: false });
      if (document.activeElement === h && !opts.afterNavigation) return;
      focusedAt ??= performance.now();
      if (opts.afterNavigation && performance.now() - focusedAt > 600) return onMove();
    }
    if (performance.now() - started < timeoutMs) window.setTimeout(tick, 80);
    else onMove();
  };
  window.setTimeout(tick, 0);
}

/** FL-R20-ACA-004, for a link that leaves with its page (`onClick`): the next page's heading takes the focus, not <body>.
 *  A press that opens a new tab or window stays here and moves nothing. */
export function focusNextPageHeading(e: Pick<MouseEvent, "metaKey" | "ctrlKey" | "shiftKey" | "altKey">): void {
  if (!(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) focusPageHeading(8000, { afterNavigation: true });
}

/** Open the existing "Yenilikler" sheet (its header button owns the sheet; we press the visible one). */
export function openWhatsNew(): void {
  const buttons = [...document.querySelectorAll<HTMLElement>('[data-testid="whats-new"]')];
  const visible = buttons.find((b) => b.offsetParent !== null) ?? buttons[0];
  visible?.click();
}
