"use client";
/**
 * #237: a link to one settings card (⌘K "herkese açık", the redirects of the old tabs, a link in a checklist) ends AT
 * that card: scrolled into view, focused, and marked for a moment. The browser's own #anchor jump ran before the cards
 * were there (they wait for their settings, a sheet opens first), so it stopped at the top of the page or the sheet.
 *
 * Mounted once in the app shell. It follows the card until the page around it has settled, and lets go at the person's
 * first scroll, tap or key.
 */
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { SETTINGS_INDEX, landingIdOf } from "./settings-index";

const EVENT = "smartsched:settings-landing";
const POLL_MS = 100;
/** how long a card may take to appear (a sheet, its settings, SettleGate) */
const APPEAR_MS = 8000;
/** the card stays the target this long after it last moved */
const SETTLED_MS = 1500;
export const MARK_MS = 2000;

/** The card's element id when the address names a settings card, else null (`#general` of another page is not ours). */
export function landingFor(loc: { pathname: string; search: string; hash: string }): string | null {
  const id = decodeURIComponent(loc.hash.replace(/^#/, ""));
  if (!id) return null;
  const at = new URLSearchParams(loc.search);
  const hit = SETTINGS_INDEX.some((c) => c.route === loc.pathname && landingIdOf(c) === id && [...new URLSearchParams(c.query ?? "")].every(([k, v]) => at.get(k) === v || !at.has(k)));
  return hit ? id : null;
}

/** ⌘K calls this after it navigates: the address may be the same as before, and a hash-only change fires no event. */
export function requestLanding() {
  window.dispatchEvent(new Event(EVENT));
}

/** A ring around the card for MARK_MS (`[data-landed]` in globals.css); colour only fades, nothing moves. */
export function markLanded(el: HTMLElement) {
  el.setAttribute("data-landed", "");
  window.setTimeout(() => el.removeAttribute("data-landed"), MARK_MS);
}

/** On the page with a size: a card whose section is still empty (or behind SettleGate) cannot be scrolled to. */
function shown(el: HTMLElement): boolean {
  return !el.closest("[hidden]") && getComputedStyle(el).display !== "none" && el.getBoundingClientRect().height > 0;
}

/** Scrolls to, focuses and marks `#id` as soon as it is shown. Returns the function that stops it. */
export function landOn(id: string): () => void {
  const began = Date.now();
  let el: HTMLElement | null = null;
  let top = 0;
  let still = 0;
  const show = (first: boolean) => {
    if (!el) return;
    el.scrollIntoView?.({ block: "start" });
    top = el.getBoundingClientRect().top;
    still = Date.now();
    if (first) markLanded(el);
  };
  const tick = () => {
    const now = Date.now();
    const found = document.getElementById(id);
    if (!found || !shown(found)) {
      if (now - began > APPEAR_MS) stop();
      return;
    }
    if (found instanceof HTMLDetailsElement && !found.open) found.open = true;
    if (found !== el) {
      el = found;
      if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
      el.classList.add("outline-hidden");
      show(true);
    } else if (Math.abs(el.getBoundingClientRect().top - top) > 4) show(false); // something above it grew
    // the sheet's own opening focus and the palette's closing one come after us
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
    if (now - still > SETTLED_MS || now - began > APPEAR_MS) stop();
  };
  const timer = window.setInterval(tick, POLL_MS);
  const theirs = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
  const stop = () => {
    window.clearInterval(timer);
    for (const e of theirs) window.removeEventListener(e, stop, true);
  };
  for (const e of theirs) window.addEventListener(e, stop, { capture: true, passive: true });
  tick();
  return stop;
}

export function SettingsLanding() {
  const pathname = usePathname();
  const search = useSearchParams()?.toString() ?? "";
  useEffect(() => {
    let stop: (() => void) | null = null;
    const land = () => {
      stop?.();
      const id = landingFor(window.location);
      stop = id ? landOn(id) : null;
    };
    land();
    // the router writes the new address after the click handler: read it a moment later
    let later = 0;
    const asked = () => {
      window.clearTimeout(later);
      later = window.setTimeout(land, POLL_MS);
    };
    window.addEventListener(EVENT, asked);
    window.addEventListener("hashchange", land);
    return () => {
      window.clearTimeout(later);
      stop?.();
      window.removeEventListener(EVENT, asked);
      window.removeEventListener("hashchange", land);
    };
  }, [pathname, search]);
  return null;
}
