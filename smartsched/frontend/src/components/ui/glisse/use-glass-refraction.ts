"use client"
// Source: glisse (https://github.com/0kzh/glisse, commit 91ea5e9) — the idea of src/internal/refraction.ts `useRefraction`
// (fit when idle, fit again when the size changes). Licence: MIT © 2026 Kelvin Zhang (./LICENSE). Modified: yes — rewritten
// for one chrome capsule; the map builder (refraction.ts) is a separate chunk that Safari, Firefox and touch never load.
import { useEffect, type RefObject } from "react"

import { useRefractionAllowed } from "@/components/ui/glisse/refraction-switch"

/** Softens the page before the rim bends it; the chrome frost (20 px) would leave nothing to bend. */
const FROST = "blur(4px) saturate(130%)"

/** Bends the page behind a `.glass-refract` element at its rim, where refraction is allowed; otherwise does nothing. */
export function useGlassRefraction(ref: RefObject<HTMLElement | null>, enabled = true): void {
  const on = useRefractionAllowed() && enabled
  useEffect(() => {
    const element = ref.current
    if (!on || !element || typeof ResizeObserver === "undefined") return
    let stopped = false
    let timer = 0
    let drawn = ""
    let bend: { filter: string; remove(): void } | null = null
    const plain = () => {
      element.style.removeProperty("--glass-bend")
      delete element.dataset.bent
    }
    const fit = async () => {
      const { createBend } = await import("@/components/ui/glisse/refraction")
      if (stopped) return
      const [width, height] = [element.offsetWidth, element.offsetHeight]
      const size = `${width}x${height}`
      if (size === drawn) return
      const next = createBend({ width, height, radius: Math.min(width, height) / 2 })
      if (!next) return
      element.style.setProperty("--glass-bend", `${FROST} ${next.filter}`)
      element.dataset.bent = ""
      bend?.remove()
      bend = next
      drawn = size
    }
    // a bend reaches only as far as it was drawn, so a new size falls back to the plain frost until it is fitted again
    const observer = new ResizeObserver(() => {
      if (drawn && drawn !== `${element.offsetWidth}x${element.offsetHeight}`) {
        plain()
        drawn = ""
      }
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void fit().catch(() => undefined), 200)
    })
    observer.observe(element)
    return () => {
      stopped = true
      window.clearTimeout(timer)
      observer.disconnect()
      plain()
      bend?.remove()
    }
  }, [ref, on])
}
