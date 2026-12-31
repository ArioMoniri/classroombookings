"use client";
/**
 * HX-07 (helper.md §3.3, §11 D): "Göster" — a 1-step tour on the welcome guide's spotlight ring. Navigate to the
 * feature's page, wait ≤ 3 s for its `[data-tour]` anchor, scroll it to the centre, ring it and show one step card
 * ("Anladım" / "Yardımcıya dön"). The target stays interactive (the ring and the card never cover it). On phones
 * the sheet closed first and the card is docked at the bottom, the target scrolled to the upper half (HX-18 m12). On
 * desktop a target under the open sheet moves the sheet aside first (HX-18 M1); "Yardımcıya dön" brings it back. A missing anchor shows the path and "Bu düğme şu an
 * bu sayfada görünmüyor." Esc or "Anladım" ends it with the focus on the target; reduced motion: the ring jumps.
 * Yayınla and Dışa aktar live on a run's page only: "Göster" goes to the run first (the address's, else the published
 * one, else the newest finished one; handover-links.ts).
 * #265: an address that names a section ("/profile#calendar") lands like every other link to it (common/hash-landing.ts):
 * the section under the top bar at once, held there while the page grows, the focus on its heading. The ring and the card
 * then only point at the control; the card does not take the focus.
 * HB18-F04: the scroll waits until the page stops growing (sections that load in parts), and a re-mounted anchor is
 * followed and ringed again.
 */
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { headingOf, landOnSection, sectionOf, stopLanding } from "@/components/common/hash-landing";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/components/ui/use-media-query";
import { SpotlightRing } from "@/components/welcome/tour/spotlight-ring";
import { findAnchor, isFocusable, waitForAnchor } from "@/components/welcome/tour/anchors";
import { useI18n } from "@/lib/i18n/provider";
import { useReduce } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { featureById, pathLine } from "./feature-links";
import { isRunScoped, resolveRunId, runFeatureHref } from "./handover-links";
import { useHelperStore } from "./helper-store";
import { DESKTOP_SHEET } from "./helper-sheet";

/** The control lies (partly) under the open desktop sheet: the sheet spans the viewport's height, so the columns decide. */
export function underSheet(el: HTMLElement): boolean {
  const sheet = document.querySelector<HTMLElement>("[data-helper-sheet]");
  if (!sheet || !useHelperStore.getState().open) return false;
  const a = el.getBoundingClientRect();
  const b = sheet.getBoundingClientRect();
  return b.width > 0 && a.right > b.left && a.left < b.right;
}

/**
 * HB18-F04: resolves once the page stops growing (the document's height unchanged for 3 frames in a row, ≥ 120 ms),
 * at most `maxMs`. Profil's sections load in parts: a scroll made while they arrive lands the target under the docked
 * step card.
 */
export function waitForStableLayout(maxMs = 1500, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const start = performance.now();
    let last = -1;
    let same = 0;
    let since = start;
    const raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (cb: FrameRequestCallback) => window.setTimeout(() => cb(performance.now()), 16);
    const tick = () => {
      if (signal?.aborted) return resolve();
      const now = performance.now();
      const h = document.documentElement.scrollHeight;
      if (h === last) same += 1;
      else {
        same = 0;
        since = now;
        last = h;
      }
      if ((same >= 3 && now - since >= 120) || now - start >= maxMs) return resolve();
      raf(tick);
    };
    raf(tick);
  });
}

type Found = { state: "waiting" } | { state: "found"; el: HTMLElement; /** the section the address names, when it holds the control */ section?: HTMLElement } | { state: "missing" };

const FOCUSABLE = "summary, a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

/** Make `el` take the focus even when it is not a control (tabindex -1, no outline ring of its own). */
function focusHere(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  if (!el.hasAttribute("tabindex") && !el.matches(FOCUSABLE)) el.setAttribute("tabindex", "-1");
  el.focus({ preventScroll: true });
  return document.activeElement === el;
}

/**
 * E2EB-F06: Esc / "Anladım" end with the focus on the target when it is a control; on an anchor that is a container
 * (a settings card, a section) on its first control, else on the container itself; with no target on the page's
 * heading, else #main. Never on <body>.
 */
export function focusAfterShowMe(target: HTMLElement | null): void {
  if (target?.isConnected) {
    if (isFocusable(target)) {
      target.focus();
      if (document.activeElement === target) return;
    }
    const all = [...target.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const inner = all.find((el) => el.getClientRects().length > 0) ?? all[0];
    if (inner) {
      inner.focus();
      if (document.activeElement === inner) return;
    }
    if (focusHere(target)) return;
  }
  const heading = document.querySelector<HTMLElement>("main h1") ?? document.querySelector<HTMLElement>("h1");
  if (heading && focusHere(heading)) return;
  const main = document.getElementById("main");
  if (main) focusHere(main);
}

export function ShowMeHost() {
  const req = useHelperStore((s) => s.showMe);
  // a new request remounts the step (fresh wait, fresh state)
  return req ? <ShowMe key={req.n} featureId={req.featureId} /> : null;
}

function ShowMe({ featureId }: { featureId: string }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const reduce = useReduce();
  const desktop = useMediaQuery(DESKTOP_SHEET);
  const entry = featureById(featureId);
  const [found, setFound] = useState<Found>(() => (entry && !entry.anchor ? { state: "missing" } : { state: "waiting" }));
  const textId = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  const margin = useRef<{ el: HTMLElement; before: string } | null>(null);
  const target = found.state === "found" ? found.el : null;
  const heading = found.state === "found" && found.section ? headingOf(found.section) : null;
  const sectionId = entry?.anchor ? sectionOf(entry.route) : null;
  /** the section of the address, if the control is in it (or is the section itself) */
  const sectionWith = (el: HTMLElement) => {
    const section = sectionId ? document.getElementById(sectionId) : null;
    return section?.contains(el) ? section : undefined;
  };

  /** Scroll the target into view: centred on desktop; on a phone the docked step card takes the bottom, so the
   *  upper half (HX-18 m12). */
  const reveal = (el: HTMLElement) => {
    const wide = window.matchMedia(DESKTOP_SHEET).matches;
    if (!wide) {
      if (margin.current && margin.current.el !== el) margin.current.el.style.scrollMarginTop = margin.current.before;
      if (!margin.current || margin.current.el !== el) margin.current = { el, before: el.style.scrollMarginTop };
      el.style.scrollMarginTop = "4.5rem"; // the 56 px top bar + 16 px
    }
    el.scrollIntoView({ block: wide ? "center" : "start", behavior: reduce ? "auto" : "smooth" });
  };

  // HB18-F04: the page re-mounted the anchor (a section that loaded later): follow it and ring the new element
  useEffect(() => {
    const anchor = entry?.anchor;
    if (!target || !anchor) return;
    const check = () => {
      if (target.isConnected) return;
      const next = findAnchor(anchor);
      if (next && next !== target) {
        const section = sectionWith(next);
        if (!section) reveal(next); // a section is followed by its landing
        setFound({ state: "found", el: next, section });
      }
    };
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
    // reveal reads refs only, sectionWith the document
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, entry?.anchor]);

  // navigate, then wait for the anchor
  useEffect(() => {
    if (!entry) return;
    const ctrl = new AbortController();
    const anchor = entry.anchor;
    void (async () => {
      const route = isRunScoped(entry) ? runFeatureHref(entry.id, await resolveRunId(pathname, entry.id)) : entry.route;
      if (ctrl.signal.aborted) return;
      const [path] = route.split("#");
      if (path && path !== pathname) router.push(route);
      if (sectionId) landOnSection(sectionId);
      return anchor ? waitForAnchor(anchor, 3000, ctrl.signal) : undefined;
    })().then((found): Promise<HTMLElement | null | undefined> | undefined => {
      if (ctrl.signal.aborted || found === undefined) return undefined;
      // E2EB-F06: a page entry is answered by the page itself: when its anchor (e.g. the /admin overview group of
      // admin.users) is not on the page, the page heading is rung instead of "Bu düğme şu an bu sayfada görünmüyor."
      const el = found ?? (entry.kind === "page" ? document.querySelector<HTMLElement>("main h1") : null);
      if (!el) {
        setFound({ state: "missing" });
        return undefined;
      }
      if (sectionWith(el)) return Promise.resolve(el);
      // HB18-F04: scroll once the page stops growing, to the anchor as it is then (it may have been re-mounted)
      return waitForStableLayout(1500, ctrl.signal).then(() => (anchor ? findAnchor(anchor) : null) ?? (el.isConnected ? el : found ? null : document.querySelector<HTMLElement>("main h1")));
    }).then((el) => {
      if (ctrl.signal.aborted || el === undefined) return;
      if (!el) return setFound({ state: "missing" });
      // HX-18 M1: the desktop sheet is fixed over the right column and the ring draws above it, so a control under
      // it would be ringed but not clickable: move the sheet aside (the thread stays; "Yardımcıya dön" reopens it)
      if (underSheet(el)) {
        useHelperStore.getState().closeSheet();
        useHelperStore.setState((s) => (s.showMe ? { showMe: { ...s.showMe, reopen: true } } : {}));
      }
      // the address may name a section ("/profile#calendar"): the ring's scroll wins only when the
      // control is not in that section
      const section = sectionWith(el);
      if (!section) {
        stopLanding();
        reveal(el);
      }
      setFound({ state: "found", el, section });
    });
    return () => {
      ctrl.abort();
      if (margin.current) margin.current.el.style.scrollMarginTop = margin.current.before;
    };
    // the request is fixed for this mount (keyed by the host)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the target names its step; the global shortcuts pause like during a tour
  useEffect(() => {
    if (!target) return;
    const before = target.getAttribute("aria-describedby");
    target.setAttribute("aria-describedby", [before, textId].filter(Boolean).join(" "));
    heading?.setAttribute("aria-describedby", textId);
    return () => {
      heading?.removeAttribute("aria-describedby");
      if (before) target.setAttribute("aria-describedby", before);
      else target.removeAttribute("aria-describedby");
    };
  }, [target, heading, textId]);

  // at commit, not in a passive effect: a deferred focus could land after an early Esc and leave <body> focused
  useLayoutEffect(() => {
    if (found.state === "waiting" || (found.state === "found" && found.section)) return;
    cardRef.current?.querySelector<HTMLElement>("[data-step-primary]")?.focus();
  }, [found]);

  const end = (back: boolean) => {
    useHelperStore.getState().endShowMe();
    if (back) {
      useHelperStore.getState().openSheet({ opener: target && isFocusable(target) ? target : null });
      return;
    }
    if (!heading || !focusHere(heading)) focusAfterShowMe(target);
  };

  // the Esc listener always calls this render's `end` (with this render's target): it is swapped at commit, so an Esc
  // pressed right after the card appears never runs the previous render's listener, whose target was still null
  // (pod run #144: the focus stayed on <body> when passive effects were late)
  const endRef = useRef(end);
  useLayoutEffect(() => {
    endRef.current = end;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      endRef.current(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!entry) return null;
  const title = entry.title[locale] ?? entry.title.tr;
  const path = pathLine(entry.path, locale);
  const steps = entry.path?.[locale] ?? entry.path?.tr ?? [];
  return (
    <>
      {target ? <SpotlightRing target={target} reduceMotion={reduce} /> : null}
      {found.state !== "waiting" ? (
        <div
          ref={cardRef}
          role="dialog"
          aria-modal={false}
          aria-labelledby={`${textId}-t`}
          aria-describedby={textId}
          data-testid="helper-step"
          className={cn(
            "helper-step fixed z-[10003] flex flex-col gap-3 rounded-(--radius-lg) bg-(--mat-thick-solid) p-4 text-label-1 shadow-elev-2 edge-hairline",
            desktop ? "bottom-6 left-1/2 w-[min(22rem,calc(100vw-2rem))] -translate-x-1/2" : "inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] min-h-[200px]",
          )}
        >
          <p id={`${textId}-t`} className="type-headline">
            {title}
          </p>
          <div id={textId} className="flex flex-col gap-1 type-callout text-label-2">
            {path ? <p>{path}</p> : null}
            {found.state === "missing" ? <p data-testid="helper-step-missing">{t("helper.where.missing")}</p> : null}
            {found.state === "missing" && steps.length ? (
              // HB18-F05: the steps the sentence promises ("Adımlar aşağıda."), one menu level per line
              <ol className="list-decimal ps-5" data-testid="helper-step-steps">
                {steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
            ) : null}
          </div>
          <div className="mt-auto flex flex-wrap gap-2 max-sm:flex-col max-sm:items-stretch">
            <Button size="md" className="max-sm:h-12" data-step-primary="" onClick={() => end(false)} data-testid="helper-step-done">
              {t("helper.where.gotIt")}
            </Button>
            <Button size="md" variant="secondary" className="max-sm:h-12" onClick={() => end(true)} data-testid="helper-step-back">
              {t("helper.where.back")}
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}
