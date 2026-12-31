"use client"
/**
 * Round 16 (FL-R16-ACA-003): a refused save says why somewhere in the sheet, often under its sticky footer or above the
 * fold (at 200 % zoom the footer is a third of the sheet), so the press looked dead. After a press in the footer or a
 * submit, the first error of the sheet (a field marked invalid, else an error alert) takes the focus and is scrolled
 * clear of the sticky bars. Every sheet gets this through ui/sheet.
 * A press is watched until the sheet closes, the reader goes on typing or pressing, or WATCH_MS is over: a refusal of
 * the server comes later than the press. A form that moves the focus to its own error keeps it there.
 */
import * as React from "react"
import { clearStickyBars } from "@/components/ui/keyboard-clearance"

const ERROR = '[aria-invalid="true"], [data-slot=alert][data-tone=error]'
const FOCUSABLE = "input, select, textarea, button, a[href], [tabindex]"
const WATCH_MS = 15_000
/** after the press: the form has rendered its own answer, or it is busy asking the server */
const SETTLE_MS = 60

const shown = (el: HTMLElement) => !el.closest("[hidden], [aria-hidden=true]") && !el.matches('input[type="hidden"]')

/** The sheet's errors in reading order, invalid fields before the alerts that sum them up. */
export function sheetErrors(root: ParentNode): HTMLElement[] {
  const all = [...root.querySelectorAll<HTMLElement>(ERROR)].filter(shown)
  return [...all.filter((el) => el.matches('[aria-invalid="true"]')), ...all.filter((el) => !el.matches('[aria-invalid="true"]'))]
}

function show(el: HTMLElement, root: HTMLElement) {
  const active = document.activeElement
  // the form's own focus, on the error or on the box around it, stays
  const own = !!active && active !== root && active !== document.body && (el.contains(active) || (active.contains(el) && active.matches("[tabindex]")))
  if (!own) {
    if (!el.matches(FOCUSABLE)) el.tabIndex = -1
    el.focus({ preventScroll: true })
  }
  el.scrollIntoView?.({ block: "center", inline: "nearest" })
  clearStickyBars(el, root)
}

export function useSheetErrors(popupRef: React.RefObject<HTMLElement | null>) {
  const stop = React.useRef<(() => void) | null>(null)
  React.useEffect(() => () => stop.current?.(), [])
  return React.useCallback(
    (e: React.SyntheticEvent) => {
      const root = popupRef.current
      const from = e.target instanceof Element ? e.target.closest<HTMLElement>("button, form") : null
      stop.current?.()
      if (!root || !from || !root.contains(from)) return
      if (e.type === "click" && !from.closest("[data-slot=sheet-footer]") && !from.matches("[type=submit]")) return
      const before = new Set(sheetErrors(root))
      const timers: number[] = []
      const end = () => {
        timers.forEach((id) => window.clearTimeout(id))
        seen.disconnect()
        root.removeEventListener("input", end, true)
        stop.current = null
      }
      const reveal = (el: HTMLElement | undefined) => {
        if (!el || root.hasAttribute("data-closed")) return false
        end()
        show(el, root)
        return true
      }
      const seen = new MutationObserver(() => void reveal(sheetErrors(root).find((el) => !before.has(el))))
      seen.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-invalid"] })
      root.addEventListener("input", end, true)
      timers.push(
        window.setTimeout(() => {
          // the same error as before the press: said again, unless the form is still asking
          if (!root.querySelector("button[aria-busy=true]")) reveal(sheetErrors(root)[0])
        }, SETTLE_MS),
        window.setTimeout(end, WATCH_MS)
      )
      stop.current = end
    },
    [popupRef]
  )
}
