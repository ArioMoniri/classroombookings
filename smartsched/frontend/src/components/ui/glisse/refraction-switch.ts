"use client"
// Source: glisse (https://github.com/0kzh/glisse, commit 91ea5e9) — src/internal/refraction.ts `refractsBackdrop`,
// src/internal/lens.ts `flat` / `REFRACTION`. Licence: MIT © 2026 Kelvin Zhang (./LICENSE).
// Modified: yes — one page-wide switch instead of one per ancestor, plus our gates: a fine pointer, no reduced
// transparency (OS or in-app), no increased contrast, no forced colours (docs/design/v3/glisse-sprint-2026-12.md §4).
import { useSyncExternalStore } from "react"

const FINE = "(hover: hover) and (pointer: fine)"
const PLAIN = "(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)"

/** Whether glass may bend the live page behind it: only Chromium runs an SVG filter in `backdrop-filter`. */
export function refractionAllowed(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false
  const { glisseRefraction, transparency } = document.documentElement.dataset
  if (glisseRefraction === "off" || transparency === "reduced") return false
  if (!/Chrom(?:e|ium)\//.test(navigator.userAgent)) return false
  return window.matchMedia(FINE).matches && !window.matchMedia(PLAIN).matches
}

function subscribe(onChange: () => void) {
  const root = new MutationObserver(onChange)
  root.observe(document.documentElement, { attributes: true, attributeFilter: ["data-glisse-refraction", "data-transparency"] })
  const queries = window.matchMedia ? [window.matchMedia(FINE), window.matchMedia(PLAIN)] : []
  queries.forEach((q) => q.addEventListener("change", onChange))
  return () => {
    root.disconnect()
    queries.forEach((q) => q.removeEventListener("change", onChange))
  }
}

/** `refractionAllowed()` as state: follows `<html data-glisse-refraction="off">` and the system settings live. */
export function useRefractionAllowed(): boolean {
  return useSyncExternalStore(subscribe, refractionAllowed, () => false)
}
