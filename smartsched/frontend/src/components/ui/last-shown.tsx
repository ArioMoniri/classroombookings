"use client"
// A panel keeps what it shows while it closes (2026-12-31). Most callers open a sheet or dialog with a selected item
// (`open={id !== null}`) and render nothing without one, so the content vanished in the first frame of the exit and an
// empty white panel slid away. The root says whether it is open; the content repeats its last open children until the
// popup unmounts. An uncontrolled root (a trigger) has no such state and is left alone.

import * as React from "react"

const PanelOpen = React.createContext<boolean | undefined>(undefined)

/** Wraps a Sheet or Dialog root; `open` is its controlled state, undefined when it has none. */
export function PanelOpenProvider({ open, children }: { open: boolean | undefined; children: React.ReactNode }) {
  return <PanelOpen.Provider value={open}>{children}</PanelOpen.Provider>
}

/** The popup's children; while the panel is closing, the ones of its last open render. */
export function LastShown({ children }: { children: React.ReactNode }) {
  const open = React.useContext(PanelOpen)
  const [shown, setShown] = React.useState(children)
  if (open !== false && shown !== children) setShown(children)
  return open === false ? shown : children
}
