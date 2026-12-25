"use client"
// Dragging a bottom sheet. Adapted from 0kzh/glisse src/sheet.tsx (https://github.com/0kzh/glisse, commit 91ea5e9),
// MIT © 2026 Kelvin Zhang (./LICENSE).
// Modified: yes — Base UI keeps the dialog, focus, Escape and scroll lock; only the gesture is taken: the band past the
// end, the 100 ms speed window, "a finger on something that scrolls drags the sheet only down from its very top", and
// going home when the owner refuses to close. Glisse runs its spring in script on every frame; here the release is one
// CSS transition whose linear() easing is sampled from the same spring *with the speed of the finger*, so it runs off the
// main thread and a new press takes over from wherever it is.
import * as React from "react"

/** A press becomes a drag once it has moved this far, in px. */
const SLOP = 4
/** The speed of a release is read over its last this many ms: a finger that stopped first is not a flick. */
const SPEED_WINDOW = 100
/** For this long after a scroll inside it, a pull on the content does not take the sheet along. */
const SCROLL_REST = 100
/** The furthest a sheet stretches past its top, in px. */
const STRETCH = 24

/** `--spring-sheet` going home; a stiffer one out of the page, so leaving is faster than arriving. */
const HOME = { k: 300, c: 30, ms: 270 }
const OUT = { k: 900, c: 54, ms: 180 }

/** Closes past 30 % of the height or on a flick down (> 0.5 px/ms). A flick back up keeps it, however far down it is. */
export function shouldDismissSheet(dy: number, height: number, velocity: number): boolean {
  if (velocity < -0.5) return false
  return dy > height * 0.3 || (dy > 24 && velocity > 0.5)
}

/** Past the end it follows at a falling share of the drag, and never further than `room`. */
export function rubberBand(past: number, room: number): number {
  return (1 - 1 / ((past * 0.55) / room + 1)) * room
}

/**
 * The easing of a move of `distance` px that starts at `velocity` px/ms (both signed the same way): a spring sampled
 * into linear(). It never passes the end: a sheet that overshoots its rest would show the page under its bottom edge.
 */
export function releaseEasing(distance: number, velocity: number, { k, c, ms } = HOME): string {
  const w = Math.sqrt(k)
  const decay = c / 2
  const wd = Math.sqrt(w * w - decay * decay)
  const v0 = distance === 0 ? 0 : Math.max(-w, Math.min(2 * w, (velocity * 1000) / distance))
  const stops = Array.from({ length: 15 }, (_, i) => {
    if (i === 14) return 1
    const t = ((i / 14) * ms) / 1000
    const x = 1 - Math.exp(-decay * t) * (Math.cos(wd * t) + ((decay - v0) / wd) * Math.sin(wd * t))
    return Number(Math.min(1, x).toFixed(3))
  })
  return `linear(${stops.join(", ")})`
}

/** px/ms over the last moves of `trail`; at least two of them, however far apart a busy phone delivered them. */
export function speedOf(trail: readonly (readonly [t: number, y: number])[], now: number): number {
  const last = trail.at(-1)
  if (!last || now - last[0] > SPEED_WINDOW) return 0
  const first = trail.slice(0, -1).find(([t]) => last[0] - t <= SPEED_WINDOW) ?? trail.at(-2)
  return first && last[0] > first[0] ? (last[1] - first[1]) / (last[0] - first[0]) : 0
}

const FIELD = "input, textarea, select, [contenteditable]:not([contenteditable=false]), [role=slider], [data-sheet-no-drag]"

const reduced = () => document.documentElement.dataset.motion === "reduced" || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches

/** How far down the sheet is drawn right now, also half way through a transition. */
const offsetOf = (el: HTMLElement) => parseFloat(getComputedStyle(el).translate?.split(" ")[1] ?? "") || 0

type Drag = { id: number; x: number; y: number; grabber: boolean; under: Element[]; held: boolean; from: number; h: number; travel: number; at: number; trail: [t: number, y: number][] }

/** Lets the popup in `popupRef` be dragged by its grabber, or by a finger anywhere on it; `closeRef` is pressed to close it. */
export function useSheetGesture(popupRef: React.RefObject<HTMLElement | null>, closeRef: React.RefObject<HTMLElement | null>) {
  React.useEffect(() => {
    const el = popupRef.current
    if (!el) return
    // its own backdrop; a sheet over another dialog has none, and must not touch the other's
    const backdrop = el.parentElement?.querySelector<HTMLElement>(":scope > [data-slot=sheet-overlay]") ?? null
    let drag: Drag | null = null
    let scrolledAt = -Infinity
    let settled = 0
    let out = false

    const move = (to: number, from: number, velocity: number, spring: typeof HOME) => {
      el.style.transition = ""
      el.style.transitionDuration = `${spring.ms}ms`
      el.style.transitionTimingFunction = releaseEasing(to - from, velocity, spring)
      el.style.translate = to ? `0 ${to}px` : ""
      el.style.scale = ""
      window.clearTimeout(settled)
    }
    const home = (from: number, velocity: number) => {
      out = false
      move(0, from, velocity, HOME)
      if (backdrop) backdrop.style.opacity = backdrop.style.transition = ""
      // then its own timing again, for the next ordinary close
      settled = window.setTimeout(() => {
        el.style.transitionDuration = el.style.transitionTimingFunction = ""
      }, HOME.ms)
    }

    const down = (e: PointerEvent) => {
      if (drag || out || e.button !== 0) return
      const target = e.target as Element
      const grabber = !!target.closest("[data-slot=sheet-grabber]")
      const under: Element[] = []
      if (!grabber) {
        // a mouse selects text and turns the wheel; only a finger pulls the sheet by its content
        if (e.pointerType !== "touch" || target.closest(FIELD)) return
        for (let box: Element | null = target; box && el.contains(box); box = box.parentElement) {
          const cs = getComputedStyle(box)
          // something with a gesture of its own (a drag handle, a sideways strip)
          if (cs.touchAction && !/auto|manipulation|pan-y/.test(cs.touchAction)) return
          if (box.scrollHeight > box.clientHeight && /auto|scroll/.test(cs.overflowY)) under.push(box)
        }
      }
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, grabber, under, held: false, from: 0, h: 1, travel: 1, at: 0, trail: [] }
    }

    /** Whether the press under way drags the sheet; it is let go of once it turns out to be a scroll. */
    const claim = (x: number, y: number): boolean => {
      if (!drag) return false
      if (drag.held) return true
      const dy = y - drag.y
      const dx = Math.abs(x - drag.x)
      if (Math.abs(dy) < SLOP && dx < SLOP) return false
      if (!drag.grabber && (dy <= dx || drag.under.some((box) => box.scrollTop > 0) || performance.now() - scrolledAt < SCROLL_REST)) {
        drag = null
        return false
      }
      const box = el.getBoundingClientRect()
      window.clearTimeout(settled)
      drag.held = true
      drag.from = offsetOf(el)
      drag.h = Math.max(1, box.height)
      drag.travel = Math.max(drag.h, window.innerHeight - (box.top - drag.from))
      el.setPointerCapture?.(drag.id)
      el.style.transition = "none"
      if (backdrop) backdrop.style.transition = "none"
      return true
    }

    const moved = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id || !claim(e.clientX, e.clientY)) return
      const y = drag.from + e.clientY - drag.y
      drag.at = y
      drag.trail.push([performance.now(), e.clientY])
      if (drag.trail.length > 8) drag.trail.shift()
      el.style.translate = `0 ${Math.max(0, y)}px`
      // past its top it stretches from its bottom edge, which stays on the edge of the screen
      el.style.scale = y < 0 && !reduced() ? `1 ${(1 + rubberBand(-y, STRETCH) / drag.h).toFixed(4)}` : ""
      if (backdrop) backdrop.style.opacity = Math.min(1, Math.max(0, 1 - y / drag.h)).toFixed(3)
    }

    const end = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return
      const { held, h, travel, trail, from, y: start } = drag
      drag = null
      if (!held) return
      const cancelled = e.type === "pointercancel"
      const speed = cancelled ? 0 : speedOf(trail, performance.now())
      const at = Math.max(0, cancelled ? offsetOf(el) : from + e.clientY - start)
      if (cancelled || !shouldDismissSheet(at, h, speed)) home(at, speed)
      else {
        out = true
        move(travel, at, speed, OUT)
        if (backdrop) {
          backdrop.style.transition = ""
          backdrop.style.opacity = "0"
        }
        closeRef.current?.click()
        // an owner may keep it open (unsaved changes): then it comes back
        requestAnimationFrame(() => requestAnimationFrame(() => out && !el.hasAttribute("data-closed") && home(offsetOf(el), 0)))
      }
      // the press that dragged it is not also a click on what it started on
      const swallow = (click: Event) => click.stopPropagation()
      el.addEventListener("click", swallow, { capture: true, once: true })
      window.setTimeout(() => el.removeEventListener("click", swallow, { capture: true }))
    }

    // only this keeps a claimed finger from also scrolling: touch-action cannot say "not down from the top"
    const touch = (e: TouchEvent) => {
      const finger = e.changedTouches[0]
      if (finger && claim(finger.clientX, finger.clientY) && e.cancelable) e.preventDefault()
    }
    const scrolled = () => {
      scrolledAt = performance.now()
    }
    // opened again while it was on its way out
    const reopened = new MutationObserver(() => out && !el.hasAttribute("data-closed") && home(offsetOf(el), 0))
    reopened.observe(el, { attributes: true, attributeFilter: ["data-closed"] })

    el.addEventListener("pointerdown", down)
    window.addEventListener("pointermove", moved)
    window.addEventListener("pointerup", end)
    window.addEventListener("pointercancel", end)
    el.addEventListener("touchmove", touch, { passive: false })
    el.addEventListener("scroll", scrolled, { capture: true, passive: true })
    return () => {
      window.clearTimeout(settled)
      reopened.disconnect()
      el.removeEventListener("pointerdown", down)
      window.removeEventListener("pointermove", moved)
      window.removeEventListener("pointerup", end)
      window.removeEventListener("pointercancel", end)
      el.removeEventListener("touchmove", touch)
      el.removeEventListener("scroll", scrolled, { capture: true })
    }
  }, [popupRef, closeRef])
}
