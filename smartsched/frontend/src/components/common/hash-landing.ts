/**
 * #265 (round 10, ACA-001): a link to a section of a page ("/profile#calendar"). The browser and the router scroll to
 * the id once, when the page is still a set of skeletons; its sections then load and push the target far down, and
 * nothing takes the focus. This lands on the section: it waits for it, focuses its heading, and keeps it at the top
 * while the page still grows. The person's first scroll, touch, click or key ends it, so it never fights them.
 */
const FOLLOW_MS = 6000;
const MISSING_MS = 3000;
const TICK_MS = 100;
/** a dialog that closes after our focus gives the focus back to its opener: take it again for this long */
const HOLD_MS = 1500;

let stopCurrent: (() => void) | null = null;

/** Stop following (tests, and a newer landing). */
export function stopLanding(): void {
  stopCurrent?.();
}

export function headingOf(section: HTMLElement): HTMLElement {
  const labelled = section.getAttribute("aria-labelledby")?.split(/\s+/)[0];
  const named = labelled ? document.getElementById(labelled) : null;
  return named ?? (section.matches("h1,h2,h3") ? section : section.querySelector<HTMLElement>("h1,h2,h3")) ?? section;
}

/** Focus the section with this id (its heading) and hold it in view. `onMissing`: the page has no such section. */
export function landOnSection(id: string, opts: { onMissing?: () => void } = {}): void {
  if (typeof window === "undefined" || !id) return;
  stopLanding();
  const started = performance.now();
  let focusedAt: number | null = null;
  let lastTop: number | null = null;
  let timer = 0;
  const events = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
  const stop = () => {
    window.clearTimeout(timer);
    window.clearTimeout(listen);
    for (const e of events) window.removeEventListener(e, stop, true);
    if (stopCurrent === stop) stopCurrent = null;
  };
  // from the next task on: the press that opened the link is not the person moving on
  const listen = window.setTimeout(() => {
    for (const e of events) window.addEventListener(e, stop, { capture: true, passive: true });
  }, 0);
  stopCurrent = stop;
  const tick = () => {
    if (typeof document === "undefined") return; // a test's jsdom is gone
    const now = performance.now();
    const section = document.getElementById(id);
    // a SettleStack keeps it back (display: none) until the cards above have their height: it cannot take the focus yet
    const held = section?.checkVisibility?.() === false;
    // an open modal owns the focus and the page behind it is locked: wait until it has left
    const covered = !!document.querySelector('[aria-modal="true"]');
    if (section && !covered && !held) {
      const heading = headingOf(section);
      const active = document.activeElement;
      const lost = !active || active === document.body;
      if (active !== heading && (focusedAt === null || lost || now - focusedAt < HOLD_MS)) {
        if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
        heading.classList.add("outline-hidden");
        heading.focus({ preventScroll: true });
        focusedAt ??= now;
      }
      const top = section.getBoundingClientRect().top;
      if (lastTop === null || Math.abs(top - lastTop) > 1) {
        section.scrollIntoView({ block: "start", behavior: "instant" });
        lastTop = section.getBoundingClientRect().top;
      }
    } else if (!section && !covered && now - started > MISSING_MS) {
      stop();
      opts.onMissing?.();
      return;
    }
    if (now - started > FOLLOW_MS) return stop();
    timer = window.setTimeout(tick, TICK_MS);
  };
  timer = window.setTimeout(tick, 0);
}

/** The section an address points at ("/profile#calendar" → "calendar"), or null. */
export function sectionOf(href: string): string | null {
  const id = href.split("#")[1];
  return id ? decodeURIComponent(id) : null;
}

/** After `router.push(href)`: land on its section, when it names one. Returns whether it does. */
export function landOnHref(href: string, opts?: { onMissing?: () => void }): boolean {
  const id = sectionOf(href);
  if (!id) return false;
  landOnSection(id, opts);
  return true;
}
