/**
 * Back to a long list: the row that was opened comes back to the same place on the screen (R20 FL-R20-RTA-001, #413).
 *
 * The browser restores the page's scroll offset, but rows off the screen are not laid out (`content-visibility: auto`)
 * and count with an estimated height, so after Back the same offset shows other rows. So the opened row and its distance
 * from the top of the screen are kept for this tab, and the page is moved until the row stands there again.
 */
const KEY = "smartsched.row-place";
/** about half a second: each move lays out the rows around the target, which can move it once more */
const FRAMES = 30;

const address = () => window.location.pathname + window.location.search;

export function rememberRow(id: string, el: Element): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ at: address(), id, top: Math.round(el.getBoundingClientRect().top) }));
  } catch {
    // private mode or a full store: the browser's own offset is what is left
  }
}

/** Where row `id` stood when it was opened from this very address; answers once. */
function takePlace(id: string): number | null {
  try {
    const kept = JSON.parse(window.sessionStorage.getItem(KEY) ?? "null") as { at?: string; id?: string; top?: number } | null;
    if (!kept || kept.id !== id || kept.at !== address() || typeof kept.top !== "number") return null;
    window.sessionStorage.removeItem(KEY);
    return kept.top;
  } catch {
    return null;
  }
}

/** Call when the row is on the page again. Ends when the person scrolls or presses a key; returns a function that stops it. */
export function restoreRow(id: string, el: Element): () => void {
  const top = takePlace(id);
  if (top === null) return () => {};
  const acts = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
  let left = FRAMES;
  let frame = 0;
  const stop = () => {
    window.cancelAnimationFrame(frame);
    for (const a of acts) window.removeEventListener(a, stop, true);
  };
  const settle = () => {
    if (typeof window === "undefined" || !el.isConnected || left-- <= 0) return stop();
    const off = el.getBoundingClientRect().top - top;
    if (Math.abs(off) >= 1) window.scrollBy({ top: off, behavior: "instant" });
    frame = window.requestAnimationFrame(settle);
  };
  for (const a of acts) window.addEventListener(a, stop, { capture: true, passive: true });
  frame = window.requestAnimationFrame(settle);
  return stop;
}
