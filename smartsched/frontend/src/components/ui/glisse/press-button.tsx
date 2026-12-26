"use client"
// SmartSched: Base UI's Button with the glisse press (press.ts). A client file of its own, so ui/button.tsx keeps working
// from server components (`buttonVariants`, `<Button>` in a page). Base UI swallows pointer and key events of a disabled
// or busy button before they get here, so neither lights up.
import * as React from "react"
import { Button as ButtonPrimitive } from "@base-ui/react/button"

import { pressProps, type PressFeel } from "@/components/ui/glisse/press"
import "@/components/ui/glisse/controls.css"

export function PressButton({ onPointerDown, onKeyDown, "data-press": feel = "light", ...props }: ButtonPrimitive.Props & { "data-press"?: PressFeel }) {
  return <ButtonPrimitive data-press={feel} {...props} {...pressProps(feel, { onPointerDown, onKeyDown })} />
}
