"use client"
/**
 * R15 NAI-005: a toast (the session warning stays until it is closed) lay over the buttons of an open sheet. The footer
 * of a sheet or dialog that ends at the bottom of the screen says how much room it takes (--modal-footer-h on <html>),
 * and the toast stack starts above it (ui/sonner). A dialog in the middle of the screen leaves the stack where it is.
 */
import { useEffect, type RefObject } from "react"

/** a footer that ends higher than this above the bottom edge is not where toasts are */
export const NEAR_EDGE = 120
/** the popup's entry is over after this */
const SETTLED_MS = 400

const heights = new Map<Element, number>()

/** The room between the bottom edge and the top of a footer, or 0 when the footer is not at the bottom edge. */
export function footerLift(rect: Pick<DOMRect, "top" | "bottom">, viewport: number): number {
  return rect.bottom > rect.top && viewport - rect.bottom < NEAR_EDGE ? Math.max(0, Math.round(viewport - rect.top)) : 0
}

function publish() {
  const h = Math.max(0, ...heights.values())
  if (h) document.documentElement.style.setProperty("--modal-footer-h", `${h}px`)
  else document.documentElement.style.removeProperty("--modal-footer-h")
}

export function useFooterLift(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current
    if (!el?.closest('[aria-modal="true"]')) return
    const measure = () => {
      heights.set(el, footerLift(el.getBoundingClientRect(), window.innerHeight))
      publish()
    }
    measure()
    const timer = window.setTimeout(measure, SETTLED_MS)
    const seen = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure)
    seen?.observe(el)
    window.addEventListener("resize", measure)
    window.visualViewport?.addEventListener("resize", measure)
    return () => {
      window.clearTimeout(timer)
      seen?.disconnect()
      window.removeEventListener("resize", measure)
      window.visualViewport?.removeEventListener("resize", measure)
      heights.delete(el)
      publish()
    }
  }, [ref])
}
