"use client"
// Source: shadcn/ui slider (style base-nova, https://ui.shadcn.com) — Licence: MIT
// Modified: yes — Liquid Glass v2: fill track, tint range, white lit thumb. API unchanged.
// Glisse sprint (2026-12-25): the thumb box (position, focus ring, hit area) and its look are two elements, so the held
// thumb lifts into a clear lens (glisse/controls.css) without changing the box Base UI measures for the value.
import { Slider as SliderPrimitive } from "@base-ui/react/slider"
import { cn } from "cn"

import { holdThumb } from "@/components/ui/glisse/press"
import "@/components/ui/glisse/controls.css"

function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  thumbLabel,
  thumbText,
  ...props
}: SliderPrimitive.Root.Props & {
  /** the name and the spoken value of each thumb: a range slider's two ends are not the same control */
  thumbLabel?: (index: number) => string
  thumbText?: (value: number, index: number) => string
}) {
  const _values = Array.isArray(value)
    ? value
    : Array.isArray(defaultValue)
      ? defaultValue
      : [min, max]

  return (
    <SliderPrimitive.Root
      className={cn("data-horizontal:w-full data-vertical:h-full", className)}
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      thumbAlignment="edge"
      {...props}
    >
      <SliderPrimitive.Control
        onPointerDown={holdThumb}
        className="relative flex w-full touch-none items-center select-none data-disabled:opacity-50 data-vertical:h-full data-vertical:min-h-40 data-vertical:w-auto data-vertical:flex-col"
      >
        <SliderPrimitive.Track
          data-slot="slider-track"
          className="relative grow overflow-hidden rounded-full bg-fill-1 select-none data-horizontal:h-1 data-horizontal:w-full data-vertical:h-full data-vertical:w-1"
        >
          <SliderPrimitive.Indicator
            data-slot="slider-range"
            className="bg-tint select-none data-horizontal:h-full data-vertical:w-full"
          />
        </SliderPrimitive.Track>
        {Array.from({ length: _values.length }, (_, index) => (
          <SliderPrimitive.Thumb
            data-slot="slider-thumb"
            key={index}
            index={index}
            getAriaLabel={thumbLabel}
            getAriaValueText={thumbText ? (_, v, i) => thumbText(v, i) : undefined}
            className="relative block size-4 shrink-0 rounded-full select-none after:absolute after:-inset-2 pointer-coarse:after:-inset-3.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus) disabled:pointer-events-none disabled:opacity-45"
          >
            <span aria-hidden data-slot="slider-knob" data-lens="knob" className="pointer-events-none absolute inset-0 rounded-full" />
          </SliderPrimitive.Thumb>
        ))}
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  )
}

export { Slider }
