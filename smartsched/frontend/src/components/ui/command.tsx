"use client"
// Source: shadcn/ui command (style base-nova, https://ui.shadcn.com) on cmdk (MIT) — Licence: MIT
// Modified: yes — Liquid Glass v2 Spotlight/Raycast-style palette: large borderless search, fill selection. API unchanged.
// Glisse sprint (2026-12): it grows down from its search field (.gl-palette), and results fade at the edges of the list
// (.gl-edges, glisse/transitions.css) in place of the line under the field (kept where scroll timelines are missing).
// Phones (2026-10-16): CommandDialog is a full-height bottom sheet (ui/dialog phone layout, MOBILE.md M-04); on
// touch the input fills its 44 px row and items are at least 44 px tall (M-02: 36 px rows overlapped hit areas).

import * as React from "react"
import { Command as CommandPrimitive } from "cmdk"
import { cn } from "cn"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  InputGroup,
  InputGroupAddon,
} from "@/components/ui/input-group"
import { SearchIcon, CheckIcon } from "lucide-react"
import "@/components/ui/glisse/transitions.css"

function Command({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive>) {
  return (
    <CommandPrimitive
      data-slot="command"
      className={cn(
        "flex size-full flex-col overflow-hidden rounded-[inherit]! bg-transparent p-1.5 text-label-1",
        className
      )}
      {...props}
    />
  )
}

function CommandDialog({
  title = "Command Palette",
  description = "Search for a command to run...",
  children,
  className,
  showCloseButton = false,
  ...props
}: Omit<React.ComponentProps<typeof Dialog>, "children"> & {
  title?: string
  description?: string
  className?: string
  showCloseButton?: boolean
  children: React.ReactNode
}) {
  return (
    <Dialog {...props}>
      <DialogContent
        className={cn(
          "gl-palette top-[16%] translate-y-0 overflow-hidden rounded-3xl! p-0 sm:max-w-xl",
          // phones: the dialog's bottom sheet at its full height (the input stays at the top, above the
          // keyboard, and the sheet does not jump while results filter); the list takes the rest
          // the dialog body is a column (T-R1-03): the Command fills it and the list takes the rest
          "max-sm:h-[calc(100dvh-3rem)] max-sm:overflow-hidden max-sm:rounded-b-none! max-sm:**:data-[slot=command]:min-h-0 max-sm:**:data-[slot=command]:flex-1 max-sm:**:data-[slot=command-list]:max-h-none max-sm:**:data-[slot=command-list]:min-h-0 max-sm:**:data-[slot=command-list]:flex-1",
          className
        )}
        showCloseButton={showCloseButton}
      >
        {/* inside the popup: beside it, the header stayed on the page after the palette closed, and on a phone (sticky,
            not sr-only) it took 56 px of the shell's row from every page (FL-R18-ACA-003) */}
        <div className="sr-only">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </div>
        {children}
      </DialogContent>
    </Dialog>
  )
}

function CommandInput({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Input>) {
  return (
    <div data-slot="command-input-wrapper" className="px-1 pb-1.5 hairline-b">
      <InputGroup className="mt-1 h-11! rounded-2xl! border-0! bg-transparent! shadow-none! hover:bg-transparent! has-[[data-slot=command-input]:focus-visible]:outline-2 has-[[data-slot=command-input]:focus-visible]:-outline-offset-2 has-[[data-slot=command-input]:focus-visible]:outline-(--focus) *:data-[slot=input-group-addon]:pl-2!">
        <CommandPrimitive.Input
          data-slot="command-input"
          className={cn(
            "w-full bg-transparent type-title-3 tracking-[-0.01em] text-label-1 outline-hidden pointer-coarse:h-11 placeholder:text-label-3 disabled:cursor-not-allowed disabled:opacity-50",
            className
          )}
          {...props}
        />
        <InputGroupAddon>
          <SearchIcon className="size-5 shrink-0 text-label-3" />
        </InputGroupAddon>
      </InputGroup>
    </div>
  )
}

function CommandList({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.List>) {
  return (
    <CommandPrimitive.List
      data-slot="command-list"
      className={cn(
        "gl-edges no-scrollbar max-h-80 scroll-py-6 overflow-x-hidden overflow-y-auto pt-1.5 outline-hidden",
        className
      )}
      {...props}
    />
  )
}

function CommandEmpty({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Empty>) {
  return (
    <CommandPrimitive.Empty
      data-slot="command-empty"
      className={cn("px-3 py-6 type-callout text-label-2", className)}
      {...props}
    />
  )
}

function CommandGroup({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      data-slot="command-group"
      className={cn(
        "overflow-hidden p-0.5 text-label-1 **:[[cmdk-group-heading]]:px-2.5 **:[[cmdk-group-heading]]:pt-2 **:[[cmdk-group-heading]]:pb-1 **:[[cmdk-group-heading]]:type-caption **:[[cmdk-group-heading]]:font-semibold **:[[cmdk-group-heading]]:tracking-[0.02em] **:[[cmdk-group-heading]]:text-label-3",
        className
      )}
      {...props}
    />
  )
}

function CommandSeparator({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Separator>) {
  return (
    <CommandPrimitive.Separator
      data-slot="command-separator"
      className={cn("-mx-1.5 my-1 h-px bg-hairline", className)}
      {...props}
    />
  )
}

function CommandItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Item>) {
  return (
    <CommandPrimitive.Item
      data-slot="command-item"
      className={cn(
        "group/command-item relative flex h-9 pointer-coarse:min-h-11 cursor-default items-center gap-2.5 rounded-md px-2.5 type-callout text-label-1 outline-hidden select-none data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 data-selected:bg-fill-1 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg]:text-label-2 [&_svg:not([class*='size-'])]:size-4 data-selected:*:[svg]:text-label-1",
        className
      )}
      {...props}
    >
      {children}
      <CheckIcon className="ml-auto opacity-0 group-has-data-[slot=command-shortcut]/command-item:hidden group-data-[checked=true]/command-item:opacity-100" />
    </CommandPrimitive.Item>
  )
}

function CommandShortcut({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="command-shortcut"
      className={cn(
        "ml-auto type-caption tracking-[0.08em] text-label-3 group-data-selected/command-item:text-label-2",
        className
      )}
      {...props}
    />
  )
}

export {
  Command,
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
}
