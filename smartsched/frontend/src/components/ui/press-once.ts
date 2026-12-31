"use client"
/**
 * Round 17 (FL-R17-ADM-002, FL-R17-ACA-002): a double press on a confirm button sent its request twice. A mutation's
 * `isPending` reaches the button one task after the press, and the second click of a double click comes in before that
 * task: `busy` cannot stop it. The lock here closes inside the click itself: a second press on the same button within
 * PRESS_ONCE.ms is dropped, also when the first one has already closed the dialog (it is still on screen while it
 * leaves), ended its work or given the button another meaning ("Oluştur" that became "Bloku da ekle").
 *
 * `Button` uses it whenever it is given a `busy` prop (a button that starts work) or submits a form; the footers of Dialog and Sheet use it
 * for everything in them. It listens in the capture phase, so `onClick`, a submit button and an Enter press in a field
 * are covered alike. Buttons that are pressed in a row (next week, + 1) have no `busy` prop and stay as fast as before.
 */
import * as React from "react"

/** The double-click interval of the systems we meet is 500 ms at most by default. An object, so that the unit tests can
 *  press a button twice at machine speed (src/test/setup.ts sets 0; the double-press tests set it back). */
export const PRESS_ONCE = { ms: 500 }

export function usePressOnce(): React.MouseEventHandler {
  /** the button that was pressed last; `free` ends its lock */
  const last = React.useRef<{ el: Element; free: () => void } | null>(null)
  React.useEffect(() => () => last.current?.free(), [])
  return React.useCallback((e) => {
    const el = e.target instanceof Element ? e.target.closest("button, a[href]") : null
    if (!el || el.matches("[aria-haspopup]")) return // a menu that was just opened may be closed at once
    if (last.current?.el === el) {
      e.preventDefault() // a submit button does not submit
      e.stopPropagation()
      return
    }
    last.current?.free()
    // a tick or a typed reason in between: the next press is a new one, however quick. Enter in a field is a press itself
    const elsewhere = (ev: Event) => {
      if (ev instanceof KeyboardEvent && (ev.key === "Enter" || ev.key === " ")) return
      if (!(ev.target instanceof Node && el.contains(ev.target))) free()
    }
    const free = () => {
      window.clearTimeout(timer)
      document.removeEventListener("pointerdown", elsewhere, true)
      document.removeEventListener("keydown", elsewhere, true)
      document.removeEventListener("input", elsewhere, true)
      last.current = null
    }
    const timer = window.setTimeout(free, PRESS_ONCE.ms)
    document.addEventListener("pointerdown", elsewhere, true)
    document.addEventListener("keydown", elsewhere, true)
    document.addEventListener("input", elsewhere, true) // text pasted with the mouse, dictated or filled in: no key press
    last.current = { el, free }
  }, [])
}
