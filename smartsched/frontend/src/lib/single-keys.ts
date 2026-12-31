/**
 * Single-character shortcuts ("g" then a page, "?", the letters of the calendar, the inbox and the studio) and when they
 * must stay quiet (round 19, FL-R19-NAI-001; WCAG 2.1.4): when the person switched them off in the shortcuts window, and
 * while a dialog, a sheet, a menu or an open list has the screen. Keys that act only on a focused row are not concerned.
 */
import { useUiStore } from "@/stores/ui";

const LAYER = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"][data-open]';
const LEAVING = "[data-closed], [data-ending-style], [hidden]";

/** A non-modal card (`aria-modal="false"`: a hint, the helper's step) counts only when the key was pressed inside it. */
export function layerOpen(target: EventTarget | null): boolean {
  const from = target instanceof Element ? target : null;
  if (from?.closest("[data-helper-sheet]")) return true; // on desktop the docked helper is no dialog
  return [...document.querySelectorAll(LAYER)].some((el) => !el.matches(LEAVING) && (el.getAttribute("aria-modal") !== "false" || (!!from && el.contains(from))));
}

/** Whether a single-character shortcut must not act on this key press. */
export function singleKeysBlocked(e: Pick<KeyboardEvent, "target">): boolean {
  return !useUiStore.getState().singleKeys || layerOpen(e.target);
}
