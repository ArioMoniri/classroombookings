"use client";
/**
 * Glass budget for the shell chrome (calendar.md §13 rule 8: at most 5 `backdrop-filter` surfaces on screen;
 * liquid-glass.md G7; motion_designer §4). The calendar and the all-classes page spend that budget on their
 * own floating chrome (capsules, scrubber, calendar sidebar, inspector). While they are mounted the shell's
 * top-bar capsules and phone bars are **tint-only**: same edge and ambient, `--mat-chrome-filter: none`. They float
 * over scrolling content, so without blur the tint is the chrome solid (`--mat-chrome-solid`, the token the no-backdrop
 * fallback already uses, liquid-glass.md §8). The thickening on scroll (motion pattern §15) is unchanged: it fades that
 * tint layer, never a filter. Tint-only chrome does not refract either (ui/glisse/refraction.ts).
 *
 * glisse sprint 2026-12 (docs/design/v3/glisse-sprint-2026-12.md §5): the sidebar is a tint on the scene on every
 * route (`glass-sidebar`), and the phone's search capsule beside the tab bar is tint-only, so the shell itself spends at
 * most two blur passes and one is left for a sheet or a menu.
 */
import { usePathname } from "next/navigation";
import { useHelperStore } from "@/components/helper/helper-store";

/** Routes whose own chrome uses the glass budget (prefix match: `/timetable?run=…`, `/classes/…`). */
export const TINT_ONLY_ROUTES = ["/timetable", "/classes"] as const;

export function isTintOnlyRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return TINT_ONLY_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

/** FIX-K: the helper sheet open spends the budget too (motion.md: shell bar + sheet ≤ 3 surfaces; helper.md). */
export function useTintOnlyChrome(): boolean {
  const pathname = usePathname();
  const helperOpen = useHelperStore((s) => s.open);
  return helperOpen || isTintOnlyRoute(pathname);
}

/** Chrome over content without its blur pass: the chrome solid as the tint (tab bar, search orb). */
export const TINT_ONLY_OVER_CONTENT = "[--mat-chrome-filter:none] [--mat-chrome:var(--mat-chrome-solid)]";

/**
 * The same, only below `lg`: the action bars above the tab bar (`pageActionsCapsule`, find-room's "Ara", unsaved changes,
 * selections). A phone screen then blurs its top bar and its tab bar and has one pass left for a popover or a toast
 * (GLISSE-6: 4 to 6 blurred surfaces before).
 */
export const TINT_ONLY_BELOW_LG = "max-lg:[--mat-chrome-filter:none] max-lg:[--mat-chrome:var(--mat-chrome-solid)]";
