"use client"
// Route content transition (glisse sprint 2026-12, transitions lane; docs/design/v2/motion.md §3.1). Original work.
// The new page renders at once, at its place; a veil of the page colour above it clears in 180 ms (glisse/transitions.css).
// Nothing waits, moves or remounts: `children` keep their element, only the veil is keyed by the path. No veil on the
// first load (it would hold back the first paint) nor under reduced motion.
import * as React from "react"
import { usePathname } from "next/navigation"

import "@/components/ui/glisse/transitions.css"

/**
 * `except`: a section with its own RouteFade further in (/admin, whose rail stays while its pages change). Inside it
 * this one only answers to entering and leaving the section.
 */
export function RouteFade({ except, children }: { except?: string; children: React.ReactNode }) {
  const pathname = usePathname() ?? ""
  const place = except && pathname.startsWith(`${except}/`) ? `${except}/` : pathname
  const [shown, setShown] = React.useState({ place, turns: 0 })
  if (shown.place !== place) setShown({ place, turns: shown.turns + 1 })
  return (
    <div className="gl-route" data-slot="route-fade">
      {children}
      {shown.turns > 0 ? <div key={shown.turns} aria-hidden className="gl-route-veil" data-slot="route-veil" /> : null}
    </div>
  )
}
