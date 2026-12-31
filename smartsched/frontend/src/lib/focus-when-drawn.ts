import { behindModal } from "./behind-modal";

/** how long a target may take to appear before the focus stays where it is */
const WAIT_MS = 2000;

/**
 * Move the focus to something the last state change draws: an error list, a result, a step heading.
 *
 * One `requestAnimationFrame` is enough right inside a click. After an `await` it is not: React then draws in a task of
 * its own, and on a busy computer the frame comes first, finds nothing, and the focus stays on the pressed button
 * (the program wizard's error list in the browser tests). So this looks again on every frame until the target is there.
 *
 * It gives up when the person acts meanwhile (a key, a press, the focus moved to another control) or after two seconds.
 * Returns a function that stops it.
 */
export function focusWhenDrawn(get: () => HTMLElement | null | undefined, options?: FocusOptions): () => void {
  if (typeof window === "undefined") return () => {};
  const from = document.activeElement;
  const until = Date.now() + WAIT_MS;
  let frame = 0;
  const stop = () => {
    window.cancelAnimationFrame(frame);
    window.removeEventListener("pointerdown", stop, true);
    window.removeEventListener("keydown", stop, true);
  };
  const look = () => {
    if (typeof document === "undefined") return; // the page (or a test's page) is gone
    const now = document.activeElement;
    const movedOn = now !== null && now !== document.body && now !== from && document.contains(now);
    const el = get();
    if (el && document.contains(el) && !behindModal(el)) {
      stop();
      el.focus(options);
    } else if (movedOn || Date.now() > until) stop();
    else frame = window.requestAnimationFrame(look);
  };
  window.addEventListener("pointerdown", stop, true);
  window.addEventListener("keydown", stop, true);
  frame = window.requestAnimationFrame(look);
  return stop;
}
