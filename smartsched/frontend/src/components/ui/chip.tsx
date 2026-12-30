"use client"
// SmartSched Liquid Glass v2 — Chip. Original work. Filter / token capsule.
// References: Apple Mail & Photos iOS 26 filter capsules, Linear filter chips, Kinetics "Choice Chips"
// (feel reference only, no code). Selected = tint-soft fill + a check that pops in (transform/opacity only,
// springs.bouncySubtle CSS mirror, motion.md §3.2). No width animation: the check slot appears instantly.
// Touch: 44 px tall on coarse pointers (fix-h-2026-10-18; sm takes the md height, T-R2-05 / R2-S-03) and the chip and its
// remove button keep a 44 × 44 hit area (ui/hit-area.ts) across, so a scrolling chip row never clips it (MOBILE.md M-02). The remove button is 30 px wide so its
// hit area stays inside the chip's own end padding.
import * as React from "react"
import { CheckIcon, XIcon } from "lucide-react"
import { cn } from "cn"

import { pressProps } from "@/components/ui/glisse/press"
import "@/components/ui/glisse/controls.css"
import { coarseHitArea } from "@/components/ui/hit-area"

type ChipProps = Omit<React.ComponentProps<"button">, "onChange"> & {
  /** toggle chips: pass `selected` + `onSelectedChange`; static token chips: omit both */
  selected?: boolean
  onSelectedChange?: (selected: boolean) => void
  icon?: React.ReactNode
  size?: "sm" | "md"
  /** renders a trailing remove button with this accessible label (from the caller: the chip has no language) */
} & ({ onRemove: () => void; removeLabel: string } | { onRemove?: undefined; removeLabel?: undefined })

function Chip({ className, selected, onSelectedChange, icon, removeLabel, onRemove, size = "md", children, onClick, onPointerDown, onKeyDown, ...props }: ChipProps) {
  // Press (glisse sprint 2026-12-25): light, grow and stretch; a chip with a remove button is two joined halves, so only
  // the light there (glisse/press.ts)
  const feel = onRemove ? "light" : "full"
  const toggle = typeof selected === "boolean"
  // HX12B-F13 / PER-F15 (fix-h-2026-10-18): on touch the chip itself is 44 px tall (MOBILE.md M-02 measures the box,
  // not the ::after), so no screen needs its own `pointer-coarse:min-h-11` any more
  const height = size === "sm" ? "h-6 pointer-coarse:h-7 pointer-coarse:min-h-11 type-footnote px-2.5" : "h-7 pointer-coarse:min-h-11 type-callout px-3"
  return (
    <span data-slot="chip" className="inline-flex shrink-0 items-center max-[18rem]:max-w-full">
      <button
        type="button"
        data-press={feel}
        aria-pressed={toggle ? selected : undefined}
        onClick={(event) => {
          onClick?.(event)
          if (!event.defaultPrevented && toggle) onSelectedChange?.(!selected)
        }}
        className={cn(
          "relative inline-flex items-center gap-1.5 rounded-full font-medium whitespace-nowrap select-none transition-[background-color,color,scale,translate] duration-(--press-ms,var(--dur-fast)) ease-(--press-ease,var(--spring-snappy)) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus) disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-3.5 [&_svg]:shrink-0",
          coarseHitArea,
          height,
          // like Button: at 150 % text and more a long label takes a second line
          "max-[18rem]:h-auto max-[18rem]:py-1 max-[18rem]:text-left max-[18rem]:whitespace-normal",
          selected
            ? "bg-tint-soft text-tint-text shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--accent)_30%,transparent)]"
            : "bg-fill-2 text-label-1 shadow-[inset_0_0_0_1px_var(--hairline)] hover:bg-fill-1",
          onRemove && "rounded-r-none pr-2",
          className
        )}
        {...props}
        {...pressProps(feel, { onPointerDown, onKeyDown })}
      >
        {toggle ? (
          selected ? (
            <span
              aria-hidden
              className="-ml-0.5 flex animate-in zoom-in-50 fade-in duration-(--spring-bouncy-subtle-ms) ease-(--spring-bouncy-subtle)"
            >
              <CheckIcon className="stroke-[2.5]" />
            </span>
          ) : null
        ) : null}
        {icon}
        {children}
      </button>
      {onRemove ? (
        <button
          type="button"
          aria-label={removeLabel}
          onClick={onRemove}
          className={cn(
            "relative inline-flex items-center justify-center rounded-r-full pr-2 pl-1 text-label-3 transition-colors hover:text-label-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus) pointer-coarse:pr-2.5 pointer-coarse:pl-2 [&_svg]:size-3",
            coarseHitArea,
            size === "sm" ? "h-6 pointer-coarse:h-7 pointer-coarse:min-h-11" : "h-7 pointer-coarse:min-h-11",
            selected ? "bg-tint-soft" : "bg-fill-2 shadow-[inset_0_1px_0_0_var(--hairline),inset_0_-1px_0_0_var(--hairline),inset_-1px_0_0_0_var(--hairline)] hover:bg-fill-1"
          )}
        >
          <XIcon className="stroke-[2.25]" />
        </button>
      ) : null}
    </span>
  )
}

export { Chip, type ChipProps }
