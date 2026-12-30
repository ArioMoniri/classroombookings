"use client"
// Adapted from glisse src/internal/press.ts, src/internal/segments.tsx and src/switch.tsx
// (https://github.com/0kzh/glisse, commit 91ea5e9) — MIT © 2026 Kelvin Zhang, see ./LICENSE.
// Modified: yes, re-implemented for our primitives. Differences, on purpose:
//  - No spring engine. This module only sets targets (`scale`, `translate`, `transform`, two custom properties) while a
//    pointer or key is down; the CSS mirrors of `@/lib/motion` springs carry them (controls.css, ≤ 300 ms, a new
//    target starts from where the control is). At rest there is no listener, no observer and no extra layer.
//  - glisse's release springs settle in 340 ms (mouse) and about 600 ms with a wobble (touch); both map to `glassMorph`.
//  - The lens is CSS only: no SVG displacement, no copies of the labels, no rehearsal while the page is idle.
// Purpose: "When you press, light under the pointer says the press landed; when you hold a thumb, it lifts so you see
// what you are carrying and where it will land."
import type * as React from "react"

/** `full`: light, grow and stretch. `light`: light only (rows, icon buttons, destructive). `none`: no press feedback. */
export type PressFeel = "full" | "light" | "none"

/** Px the longer side grows by, for a mouse and for a finger (glisse: 6 and 15). */
const GROW = { mouse: 4, touch: 8 }
/** Px a drag adds along its way, takes off across it, and pulls the control after the pointer. */
const STRETCH = 4
const SQUASH = 2
const PULL = 3
/** Ms a key's press shows for at least: Enter has done its work before the key is up. */
const KEY_HOLD = 120
/** Ms the light takes to go out and the shape to settle (--dur-max). */
const SETTLE = 300

/** Places too dense to change shape in, and triggers whose popup measures them while they are pressed. */
const DENSE = "table, [role=grid], [role=row], [role=toolbar]"

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** The OS query or the in-app switch, read at the press (same sources as `useReduce`). */
const reduced = () =>
  document.documentElement.dataset.motion === "reduced" || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches

const unusable = (el: Element) => el.matches(":disabled, [aria-disabled=true], [aria-readonly=true], [data-disabled]")

const primary = (e: React.PointerEvent) =>
  e.isPrimary !== false && e.button === 0 && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)

let endCurrent: (() => void) | null = null

/** Follows one pointer until it is up, cancelled or lost; `end(undefined)` means nothing was chosen. */
function follow(id: number, move: (e: PointerEvent) => void, end: (up?: PointerEvent) => void) {
  endCurrent?.()
  const stop = (e?: Event) => {
    if (e instanceof PointerEvent && e.pointerId !== id) return
    window.removeEventListener("pointermove", onMove)
    window.removeEventListener("pointerup", stop)
    window.removeEventListener("pointercancel", stop)
    window.removeEventListener("blur", stop)
    endCurrent = null
    end(e?.type === "pointerup" ? (e as PointerEvent) : undefined)
  }
  const onMove = (e: PointerEvent) => {
    if (e.pointerId === id) move(e)
  }
  window.addEventListener("pointermove", onMove)
  window.addEventListener("pointerup", stop)
  window.addEventListener("pointercancel", stop)
  window.addEventListener("blur", stop)
  endCurrent = stop
}

/* ------------------------------------------------------------------- press */

const fading = new WeakMap<Element, ReturnType<typeof setTimeout>>()

function light(el: HTMLElement, x: number, y: number) {
  el.style.setProperty("--press-x", `${Math.round(x)}px`)
  el.style.setProperty("--press-y", `${Math.round(y)}px`)
  clearTimeout(fading.get(el))
  el.dataset.lit = "on"
}

function settle(el: HTMLElement) {
  el.dataset.lit = "out"
  el.style.scale = el.style.translate = ""
  fading.set(el, setTimeout(() => delete el.dataset.lit, SETTLE))
}

const grows = (el: HTMLElement, feel: PressFeel) =>
  feel === "full" && !el.hasAttribute("aria-haspopup") && !el.closest(DENSE) && !reduced()

function pointerPress(e: React.PointerEvent<HTMLElement>, feel: PressFeel) {
  const el = e.currentTarget
  // React bubbles events out of portals: a press inside a popup is not a press on its trigger
  if (!primary(e) || !el.contains(e.target as Node) || unusable(el)) return
  const box = el.getBoundingClientRect()
  const w = Math.max(box.width, 1)
  const h = Math.max(box.height, 1)
  const full = grows(el, feel)
  const base = 1 + (e.pointerType === "touch" ? GROW.touch : GROW.mouse) / Math.max(w, h, 32)
  const { clientX, clientY } = e
  light(el, clientX - box.left, clientY - box.top)
  if (full) el.style.scale = `${base}`
  follow(
    e.pointerId,
    (m) => {
      light(el, m.clientX - box.left, m.clientY - box.top)
      if (!full) return
      const dx = m.clientX - clientX
      const dy = m.clientY - clientY
      const length = Math.hypot(dx, dy) || 1
      const nx = dx / length
      const ny = dy / length
      // rubber: 0 at rest, towards 1 far away; along: 1 for a sideways drag, -1 for an upright one, 0 on the diagonal
      const rubber = length / (length + 80)
      const along = (nx * nx - ny * ny) * rubber
      const sx = base + (along * (along > 0 ? STRETCH : SQUASH)) / w
      const sy = base - (along * (along > 0 ? SQUASH : STRETCH)) / h
      el.style.scale = `${sx.toFixed(4)} ${sy.toFixed(4)}`
      el.style.translate = `${(nx * PULL * rubber).toFixed(2)}px ${(ny * PULL * rubber).toFixed(2)}px`
    },
    () => settle(el),
  )
}

function keyPress(e: React.KeyboardEvent<HTMLElement>, feel: PressFeel) {
  const el = e.currentTarget
  if (e.repeat || e.target !== el || (e.key !== "Enter" && e.key !== " ") || e.metaKey || e.ctrlKey || e.altKey) return
  if (unusable(el)) return
  endCurrent?.()
  const w = el.offsetWidth
  const h = el.offsetHeight
  const since = performance.now()
  light(el, w / 2, h / 2)
  if (grows(el, feel)) el.style.scale = `${1 + GROW.mouse / Math.max(w, h, 32)}`
  const up = (u: Event) => {
    if (u instanceof KeyboardEvent && u.key !== e.key) return
    stop()
    setTimeout(() => settle(el), Math.max(0, KEY_HOLD - (performance.now() - since)))
  }
  const stop = () => {
    window.removeEventListener("keyup", up)
    window.removeEventListener("blur", up)
    el.removeEventListener("blur", up)
  }
  window.addEventListener("keyup", up)
  window.addEventListener("blur", up)
  el.addEventListener("blur", up)
}

type Handlers = {
  onPointerDown?: (e: never) => void
  onKeyDown?: (e: never) => void
}

/** The two handlers of a pressable, run after the caller's own. */
export function pressProps(feel: PressFeel, own: Handlers = {}) {
  if (feel === "none") return own as object
  return {
    onPointerDown(e: React.PointerEvent<HTMLElement>) {
      own.onPointerDown?.(e as never)
      pointerPress(e, feel)
    },
    onKeyDown(e: React.KeyboardEvent<HTMLElement>) {
      own.onKeyDown?.(e as never)
      keyPress(e, feel)
    },
  }
}

/* -------------------------------------------------------------------- lens */

const LENS = "[data-lens]"

/** The browser's click after a drag lands on whatever the pointer is over: the drag has already chosen. */
function swallowClick() {
  const stop = (e: Event) => {
    e.stopPropagation()
    e.preventDefault()
  }
  const win = window
  const off = () => {
    clearTimeout(timer)
    win.removeEventListener("click", stop, true)
    win.removeEventListener("pointerdown", off, true)
  }
  win.addEventListener("click", stop, { capture: true, once: true })
  // gone with the next press, or soon after when no click comes (a touch that moved)
  win.addEventListener("pointerdown", off, { capture: true, once: true })
  const timer = setTimeout(off, SETTLE)
}

/**
 * Keeps a dropped thumb where it was let go until the value has changed, so it never starts back to the old one first;
 * a change that is declined, or takes longer than the settle time, lets it go home.
 */
function untilChosen(root: HTMLElement, done: () => void) {
  const finish = () => {
    clearTimeout(timer)
    seen.disconnect()
    done()
  }
  const seen = new MutationObserver(finish)
  seen.observe(root, { subtree: true, attributeFilter: ["aria-selected", "aria-checked"] })
  const timer = setTimeout(finish, SETTLE)
  return finish
}

/**
 * Lets a thumb go to its resting place from wherever it is drawn now, as one transition. Clearing the offset alone is not
 * enough: the resting `transform` and the offset would run side by side, and CSS shortens a transition that goes back to
 * where it started, so on a quick tap the thumb ran backwards for 60 ms before it arrived.
 */
function goHome(thumb: HTMLElement, offset: "translate" | "transform") {
  finishPrevious = null
  if (!thumb.style[offset]) return
  const left = () => thumb.getBoundingClientRect().left
  const zoom = thumb.getBoundingClientRect().width / thumb.offsetWidth || 1
  const from = left()
  thumb.style.transition = "none"
  thumb.style[offset] = ""
  const x = `${(from - left()) / zoom}px`
  thumb.style[offset] = offset === "translate" ? x : `translateX(${x})`
  left() // the browser takes this as the start
  thumb.style.transition = thumb.style[offset] = ""
}

let finishPrevious: (() => void) | null = null

/** Slider: the thumb nearest the press lifts until it is let go. Base UI moves it. */
export function holdThumb(e: React.PointerEvent<HTMLElement>) {
  if (!primary(e) || unusable(e.currentTarget)) return
  const far = (el: Element) => {
    const b = el.getBoundingClientRect()
    return Math.hypot(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2)
  }
  const [thumb] = [...e.currentTarget.querySelectorAll<HTMLElement>(LENS)].sort((a, b) => far(a) - far(b))
  if (!thumb) return
  follow(e.pointerId, () => {}, () => delete thumb.dataset.held)
  thumb.dataset.held = ""
}

/** Switch: the thumb lifts, follows a sideways drag, and the side it is let go on is the value. A tap stays a click. */
export function holdSwitch(e: React.PointerEvent<HTMLElement>) {
  const root = e.currentTarget
  const thumb = root.querySelector<HTMLElement>(LENS)
  if (!thumb || !primary(e) || unusable(root)) return
  finishPrevious?.()
  const on = root.getAttribute("aria-checked") === "true"
  const travel = root.dataset.size === "sm" ? 12 : 16
  const still = reduced()
  const from = e.clientX
  let moved = false
  let next = on
  const rest = () => goHome(thumb, "transform")
  follow(
    e.pointerId,
    (m) => {
      const dx = m.clientX - from
      if (!moved && Math.abs(dx) < 4) return
      moved = true
      const at = clamp((on ? travel : 0) + dx, 0, travel)
      next = at > travel / 2
      if (still) return
      thumb.dataset.held = "drag"
      thumb.style.transform = `translateX(${at - (on ? travel : 0)}px)`
    },
    (up) => {
      delete thumb.dataset.held
      if (!moved) return
      if (up && next !== on) {
        finishPrevious = untilChosen(root, rest)
        root.click()
      } else rest()
      if (up) swallowClick()
    },
  )
  thumb.dataset.held = ""
}

/**
 * SegmentedControl and Tabs: the thumb lifts and goes to the segment under the pointer, follows a sideways drag, and the
 * segment it is let go over is selected through that segment's own click (so `onValueChange`, a controlled value and a
 * declined change all work as with a tap). The offset is an extra `translate` on top of the resting `transform`.
 */
export function holdSegments(e: React.PointerEvent<HTMLElement>) {
  const track = e.currentTarget
  const thumb = track.querySelector<HTMLElement>(LENS)
  if (!thumb || !primary(e) || track.getAttribute("aria-orientation") === "vertical") return
  finishPrevious?.()
  const items = [...track.querySelectorAll<HTMLElement>("[role=tab], [role=radio]")]
  const selected = items.findIndex((i) => (i.getAttribute("aria-selected") ?? i.getAttribute("aria-checked")) === "true")
  const pressed = items.findIndex((i) => i.contains(e.target as Node))
  if (selected < 0 || pressed < 0 || unusable(items[pressed])) return
  const still = reduced()
  const scale = track.getBoundingClientRect().width / track.offsetWidth || 1
  const offsets = items.map((i) => i.offsetLeft - items[selected].offsetLeft)
  const free = items.map((_, i) => i).filter((i) => !unusable(items[i]))
  const from = e.clientX
  let moved = false
  let over = pressed
  const go = (x: number) => {
    if (!still) thumb.style.translate = x ? `${x.toFixed(1)}px` : ""
  }
  const rest = () => goHome(thumb, "translate")
  const mark = (i: number) => {
    if (i !== over) delete items[over].dataset.over
    items[i].dataset.over = ""
    over = i
  }
  follow(
    e.pointerId,
    (m) => {
      const dx = m.clientX - from
      if (!moved && Math.abs(dx) < 6) return
      moved = true
      thumb.dataset.held = "drag"
      const x = clamp(offsets[pressed] + dx / scale, Math.min(...offsets), Math.max(...offsets))
      go(x)
      mark(free.reduce((a, b) => (Math.abs(offsets[b] - x) < Math.abs(offsets[a] - x) ? b : a)))
    },
    (up) => {
      delete thumb.dataset.held
      delete items[over].dataset.over
      const tapped = !moved && up?.target instanceof Node && items[pressed].contains(up.target)
      if (over === selected || !up || !(moved || tapped)) rest()
      else finishPrevious = untilChosen(track, rest)
      if (!moved || !up) return
      if (over !== selected) items[over].click()
      if (track.contains(document.activeElement)) items[over].focus({ preventScroll: true })
      swallowClick()
    },
  )
  thumb.dataset.held = ""
  go(offsets[pressed])
}
