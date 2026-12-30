/**
 * Browser / phone Back closes the topmost open dialog or sheet and the page stays (R18 ACA-001).
 *
 * How: while `n` layers are open, the current history entry has `n` copies of the page under it. Back then lands on
 * such a copy, which this module sees before the app router does, and the topmost layer is asked to close.
 *
 * - An entry of ours is the page's own entry again: same address, same router state (Next.js keeps its keys in
 *   `history.state`), plus {@link KEY} `{ g: group, d: depth }`. Depth 0 is the entry the page had.
 * - Closing with a button, Esc or a save never travels through the history: a `history.back()` there would race with a
 *   link or `router.push` pressed in the dialog. The copy stays, is used again by the next dialog, and a Back that
 *   finds nothing to close goes on past the copies by itself, so there is no dead step.
 * - The address may change on top of the copies (`?publish=1`, filters, a week): the entry Back lands on takes over the
 *   address and state of the one it left, so the page and the router do not move.
 * - A layer that refuses to close (it asks about unsaved text first) gets its entry back.
 *
 * Limits: a browser may skip entries that were added without a press or key on the page. Two Backs in a row, with the
 * unsaved question still untouched, can therefore leave the page in Chrome. A dialog that opened by itself at page
 * load behaves the same way until the first press.
 */
const KEY = "__layer";

interface Mark {
  g: string;
  d: number;
}
export interface Layer {
  /** Asks the layer to close, as Esc does. `"leave"`: the person confirmed leaving the page. */
  close: () => void | "leave";
}
type State = Record<string, unknown> | null;

const layers: Layer[] = [];
let installed = false;
/** the entry that is current now, as last seen: at `popstate` the browser has already left it */
let here: { mark: Mark | null; state: State; url: string } = { mark: null, state: null, url: "" };
let timer: ReturnType<typeof setTimeout> | undefined;
let push: History["pushState"];
let replace: History["replaceState"];

function markOf(state: unknown): Mark | null {
  const m = (state as State)?.[KEY] as Mark | undefined;
  return m && typeof m.g === "string" && typeof m.d === "number" ? m : null;
}

function look(): void {
  const state = window.history.state as State;
  here = { mark: markOf(state), state, url: window.location.href };
}

/** One entry per open layer. Later than the commit that opened it, so a dialog replaced by another costs nothing. */
function arm(): void {
  clearTimeout(timer);
  timer = setTimeout(() => {
    timer = undefined;
    if (typeof window === "undefined") return;
    const h = window.history;
    try {
      while ((here.mark?.d ?? 0) < layers.length) {
        const base = here.mark ?? { g: Math.random().toString(36).slice(2, 10), d: 0 };
        if (!here.mark) replace({ ...here.state, [KEY]: base }, "");
        // the copy under the layer must not scroll the page back to where it was when the layer opened
        const scroll = h.scrollRestoration;
        h.scrollRestoration = "manual";
        push({ ...here.state, [KEY]: { g: base.g, d: base.d + 1 } }, "");
        h.scrollRestoration = scroll;
        look();
      }
    } catch {
      /* Safari allows 100 history changes in 30 s: Back then leaves the page, as it did before */
    }
  }, 0);
}

function onPopState(e: PopStateEvent): void {
  const from = here;
  look();
  const to = here.mark;
  // another page, a page opened from the dialog, or Forward: the router's business
  if (!to || !from.mark || to.g !== from.mark.g || to.d >= from.mark.d) return;
  e.stopImmediatePropagation();
  replace({ ...from.state, [KEY]: to }, "", from.url);
  look();
  if (layers.length <= to.d) {
    // the layer of this entry was closed long ago: go on to where Back meant to go
    window.history.go(layers.length - to.d - 1);
    return;
  }
  window.history.scrollRestoration = "auto";
  const leave = layers
    .slice(to.d)
    .reverse()
    .map((l) => l.close())
    .includes("leave");
  if (leave) window.history.go(-to.d - 1);
  else arm(); // still open (it asked first): it gets its entry back
}

/**
 * Listens to Back and to every history change. Called before hydration (`instrumentation-client`), so the app router
 * wraps these functions and its `popstate` listener comes after this one.
 */
export function installBackClose(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const h = window.history;
  push = h.pushState.bind(h);
  replace = h.replaceState.bind(h);
  h.pushState = (data: State, unused: string, url?: string | URL | null) => {
    // state copied from the entry below is a new page's now
    if (markOf(data)) {
      data = { ...data };
      delete data[KEY];
    }
    push(data, unused, url);
    look();
    if (layers.length) arm();
  };
  h.replaceState = (data: State, unused: string, url?: string | URL | null) => {
    const mark = markOf(h.state);
    replace(mark ? { ...data, [KEY]: mark } : data, unused, url);
    look();
  };
  window.addEventListener("popstate", onPopState, true);
  // back from the browser's page cache: the entry is the one that was left
  window.addEventListener("pageshow", look);
  look();
}

/** Adds an open layer on top. Returns the way to take it off again. */
export function addLayer(layer: Layer): () => void {
  installBackClose();
  layers.push(layer);
  arm();
  return () => {
    const i = layers.indexOf(layer);
    if (i >= 0) layers.splice(i, 1);
  };
}
