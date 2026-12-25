// Source: glisse (https://github.com/0kzh/glisse, commit 91ea5e9) — src/internal/lens.ts (BEZEL, bezel, lensMap, graph,
// fitBackdropLens), after https://kube.io/blog/liquid-glass-css-svg/. Licence: MIT © 2026 Kelvin Zhang (./LICENSE).
// Modified: yes — rounded boxes only, no dispersion, light or WebKit path (the rim is CSS), no animation: one static filter
// per size. Loaded on demand by use-glass-refraction.ts, only where refraction-switch.ts allows it.
//
// Chromium runs an SVG filter named in `backdrop-filter`. Near the rim each point shows the page from further in, by Snell's
// law through a squircle bezel. Two passes, one per axis: each map is grey, because Chromium converts a coloured map to a
// wide-gamut display's colours before it displaces by them; the axis a pass leaves alone reads the map's constant half alpha.
const NS = "http://www.w3.org/2000/svg"
const SAMPLES = 64

/** How far the bezel bends, 1 at the edge to 0 where it meets the flat of the glass, `t` of the way in (index 1.5). */
const BEZEL = (() => {
  const bends = Array.from({ length: SAMPLES }, (_, i) => {
    const t = Math.max(0.004, i / (SAMPLES - 1))
    const surface = (1 - (1 - t) ** 4) ** 0.25
    const incident = Math.atan((1 - t) ** 3 / surface ** 3)
    return Math.tan(incident - Math.asin(Math.sin(incident) / 1.5)) * (0.6 + surface)
  })
  const most = Math.max(...bends)
  return bends.map((b) => b / most)
})()

export function bezel(t: number): number {
  const at = Math.min(1, Math.max(0, t)) * (SAMPLES - 1)
  const lower = Math.floor(at)
  const a = BEZEL[lower]!
  return a + (BEZEL[Math.min(lower + 1, SAMPLES - 1)]! - a) * (at - lower)
}

export type Box = { width: number; height: number; radius: number }

/** The width of the band that bends: three tenths of the shorter side, as glisse has it, 14 px at most. */
export const depthOf = ({ width, height }: Box) => Math.min(14, 0.3 * Math.min(width, height))

/** The pull at a point measured from the centre: x and y from -1 to 1, 0 past the band and outside the box. */
export function pullAt(x: number, y: number, box: Box): [number, number] {
  const [halfW, halfH] = [box.width / 2, box.height / 2]
  const depth = depthOf(box)
  const round = Math.min(Math.max(box.radius, depth), halfW, halfH)
  const qx = Math.abs(x) - halfW + round
  const qy = Math.abs(y) - halfH + round
  const corner = qx > 0 && qy > 0
  const length = corner ? Math.hypot(qx, qy) : Math.max(qx, qy)
  const inside = round - length
  if (inside <= 0 || inside >= depth) return [0, 0]
  const amount = bezel(inside / depth)
  if (corner) return [(Math.sign(x) * qx * amount) / length, (Math.sign(y) * qy * amount) / length]
  return qx > qy ? [Math.sign(x) * amount, 0] : [0, Math.sign(y) * amount]
}

function map(box: Box, axis: 0 | 1): string | null {
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(box.width)
  canvas.height = Math.round(box.height)
  const pen = canvas.getContext("2d")
  if (!pen) return null
  const image = pen.createImageData(canvas.width, canvas.height)
  for (let row = 0, i = 0; row < canvas.height; row++) {
    for (let column = 0; column < canvas.width; column++, i += 4) {
      const pull = pullAt(column + 0.5 - box.width / 2, row + 0.5 - box.height / 2, box)[axis]
      image.data[i] = image.data[i + 1] = image.data[i + 2] = Math.round(127.5 - 127.5 * pull)
      image.data[i + 3] = 255
    }
  }
  pen.putImageData(image, 0, 0)
  return canvas.toDataURL()
}

function svg(name: string, attributes: Record<string, string | number>, ...children: SVGElement[]): SVGElement {
  const element = document.createElementNS(NS, name)
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value))
  element.append(...children)
  return element
}

let made = 0

/** Draws a bend for this box and adds it to the page. `null` when the box has no size yet or there is no canvas. */
export function createBend(box: Box): { filter: string; remove(): void } | null {
  if (box.width < 8 || box.height < 8) return null
  const maps = [map(box, 0), map(box, 1)]
  if (!maps[0] || !maps[1]) return null
  const id = `glass-bend-${++made}`
  const area = { x: 0, y: 0, width: box.width, height: box.height }
  const scale = 2 * depthOf(box)
  const pass = (axis: 0 | 1, source: string): SVGElement[] => [
    svg("feImage", { ...area, href: maps[axis]!, preserveAspectRatio: "none", result: `grey-${axis}` }),
    svg("feComponentTransfer", { in: `grey-${axis}`, result: `pull-${axis}` }, svg("feFuncA", { type: "linear", slope: 0, intercept: 0.5 })),
    svg("feDisplacementMap", { ...area, in: source, in2: `pull-${axis}`, scale, xChannelSelector: axis ? "A" : "R", yChannelSelector: axis ? "R" : "A", result: `bent-${axis}` }),
  ]
  const filter = svg(
    "filter",
    { ...area, id, filterUnits: "userSpaceOnUse", primitiveUnits: "userSpaceOnUse", "color-interpolation-filters": "sRGB" },
    ...pass(0, "SourceGraphic"),
    ...pass(1, "bent-0"),
  )
  const host = svg("svg", { width: 0, height: 0, "aria-hidden": "true", style: "position:absolute;pointer-events:none" }, filter)
  document.body.append(host)
  return { filter: `url("#${id}")`, remove: () => host.remove() }
}
