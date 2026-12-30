"use client"
// SmartSched: Base UI's Button with the glisse press (press.ts). A client file of its own, so ui/button.tsx keeps working
// from server components (`buttonVariants`, `<Button>` in a page). Base UI swallows pointer and key events of a disabled
// or busy button before they get here, so neither lights up.
import * as React from "react"
import { Button as ButtonPrimitive } from "@base-ui/react/button"

import { pressProps, type PressFeel } from "@/components/ui/glisse/press"
import { usePressOnce } from "@/components/ui/press-once"
import "@/components/ui/glisse/controls.css"

/** `once`: the button starts work, so the second click of a double press is dropped (press-once.ts). */
export function PressButton({ onPointerDown, onKeyDown, "data-press": feel = "light", once, onClickCapture, ...props }: ButtonPrimitive.Props & { "data-press"?: PressFeel; once?: boolean }) {
  const pressOnce = usePressOnce()
  const capture: typeof onClickCapture = once
    ? (e) => {
        pressOnce(e)
        if (!e.isPropagationStopped()) onClickCapture?.(e)
      }
    : onClickCapture
  return <ButtonPrimitive data-press={feel} {...props} onClickCapture={capture} {...pressProps(feel, { onPointerDown, onKeyDown })} />
}
