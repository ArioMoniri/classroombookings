"use client"
// Source: shadcn/ui table (style base-nova, https://ui.shadcn.com) — Licence: MIT
// Modified: yes — Liquid Glass v2 list rhythm: 36 px rows, inset hairlines, quiet uppercase-free headers,
// fill hover, tint-soft selection. API unchanged.

import * as React from "react"
import { cn } from "cn"

function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div
      data-slot="table-container"
      className="relative w-full overflow-x-auto"
    >
      <table
        data-slot="table"
        className={cn("w-full caption-bottom border-separate border-spacing-0 type-callout", className)}
        {...props}
      />
    </div>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("[&_th]:shadow-[inset_0_-1px_0_0_var(--hairline)]", className)}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child_td]:shadow-none", className)}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "bg-fill-3 font-medium [&_td]:shadow-[inset_0_1px_0_0_var(--hairline)]",
        className
      )}
      {...props}
    />
  )
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "transition-colors duration-(--dur-fast) hover:bg-fill-3 has-aria-expanded:bg-fill-3 data-[state=selected]:bg-tint-soft [&>td]:shadow-[inset_0_-1px_0_0_var(--hairline)]",
        className
      )}
      {...props}
    />
  )
}

/**
 * ADM-001: `pin="end"` keeps the row's actions in view when the table is wider than its box (the users table at 768
 * and 1440 px had its "…" off screen). The cell is opaque, and the columns fade out under its left edge: the sign that
 * the table scrolls sideways. Without overflow the fade lies on its own colour and is not seen. A wrapper with another
 * surface sets `[--table-surface:…]`.
 */
const PIN_END =
  "sticky right-0 z-[2] bg-(--table-surface,var(--mat-regular-solid)) before:pointer-events-none before:absolute before:top-0 before:bottom-px before:right-full before:w-4 before:bg-linear-to-l before:from-(--table-surface,var(--mat-regular-solid)) before:to-transparent"

function TableHead({ pin, className, ...props }: React.ComponentProps<"th"> & { pin?: "end" }) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-9 px-3 text-left align-middle type-footnote font-semibold whitespace-nowrap text-label-2 [&:has([role=checkbox])]:pr-0",
        pin === "end" && PIN_END,
        className
      )}
      {...props}
    />
  )
}

function TableCell({ pin, className, ...props }: React.ComponentProps<"td"> & { pin?: "end" }) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "h-9 px-3 py-1.5 align-middle whitespace-nowrap text-label-1 [&:has([role=checkbox])]:pr-0",
        pin === "end" && PIN_END,
        className
      )}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-3 type-footnote text-label-3", className)}
      {...props}
    />
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
