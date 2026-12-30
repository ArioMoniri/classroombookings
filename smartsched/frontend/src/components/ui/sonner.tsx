"use client"
// Source: shadcn/ui sonner (style base-nova, https://ui.shadcn.com) on sonner (MIT, emilkowalski/sonner) — Licence: MIT
// Modified: yes — Liquid Glass v2 toasts: thick material, specular edge, status-tinted icons, max 3 visible; motion retimed
// to springs.smooth in globals.css ([data-sonner-toast]). API unchanged.

// T-R1-06 / T-R1-07 (R1-S-33, R1-M-16): on phones the toasts stack above the tab bar (--shell-bottom-h, globals.css)
// instead of covering it, the close button is named in the user's language ("Bildirimi kapat"), and a toast lasts
// 4 s by default (a welcome toast passes 3 s itself).
// R15 NAI-005: and above the footer of an open sheet or phone dialog (ui/footer-lift), whose buttons they covered.
// The blur is the thick material's token, so reduced transparency and more contrast turn it off (#200).
// Glisse sprint (2026-12): only the front toast blurs what is behind it (glisse/transitions.css).
// T-R2-05 (R2-A-13, R2-M-13): on coarse pointers the close button is a real 44 × 44 box at the toast's end (sonner's own
// 20 px circle hung off the top-left corner, where no hit area can grow); the toast pads its end for it.

import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"
import { useT } from "@/lib/i18n/provider"
import "@/components/ui/glisse/transitions.css"

/** Sonner's phone breakpoint is 600 px: below it the stack sits above the tab bar. */
export const TOASTER_MOBILE_OFFSET = { bottom: "calc(max(var(--shell-bottom-h, 0px), var(--modal-footer-h, 0px)) + 0.5rem)", left: "1rem", right: "1rem" }

/** From 600 px up. The tab bar stays up to 1024 px (tablets), so the stack keeps clear of it there as well (#219); on a
 *  desktop the variable is 0 and Sonner's normal 24 px inset is left. */
export const TOASTER_OFFSET = { bottom: "max(1.5rem, calc(max(var(--shell-bottom-h, 0px), var(--modal-footer-h, 0px)) + 0.5rem))", right: "max(1.5rem, env(safe-area-inset-right))" }

/** Toast part classes (sonner `toastOptions.classNames`); exported for the touch contract test. A toast with two buttons
 *  puts them on a row of their own: beside them its text had a few characters per line. */
export const TOAST_CLASSNAMES = {
  toast:
    "cn-toast !shadow-(--shadow-3) [-webkit-backdrop-filter:var(--mat-thick-filter)] [backdrop-filter:var(--mat-thick-filter)] !type-callout !gap-2.5 !px-4 !py-3 pointer-coarse:!pr-12 has-[[data-cancel]]:!flex-wrap [&:has([data-cancel])>[data-content]]:!basis-[calc(100%-2rem)] [&:has([data-cancel])>[data-action]]:!ml-0",
  title: "!font-semibold !text-label-1",
  description: "!text-label-2",
  actionButton: "!rounded-full !bg-tint !text-tint-foreground !font-medium pointer-coarse:!h-11 pointer-coarse:!px-4",
  cancelButton: "!rounded-full !bg-fill-2 !text-label-1 pointer-coarse:!h-11 pointer-coarse:!px-4",
  closeButton:
    "pointer-coarse:!size-11 pointer-coarse:!left-auto pointer-coarse:!right-1 pointer-coarse:!top-1/2 pointer-coarse:!-translate-y-1/2 pointer-coarse:!transform-none pointer-coarse:!rounded-full pointer-coarse:!border-0 pointer-coarse:!bg-transparent pointer-coarse:!shadow-none pointer-coarse:[&_svg]:!size-4",
} as const

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()
  const t = useT()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      offset={TOASTER_OFFSET}
      mobileOffset={TOASTER_MOBILE_OFFSET}
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4 text-status-feasible-fg" />,
        info: <InfoIcon className="size-4 text-tint-text" />,
        warning: <TriangleAlertIcon className="size-4 text-status-warning-fg" />,
        error: <OctagonXIcon className="size-4 text-status-infeasible-fg" />,
        loading: <Loader2Icon className="size-4 animate-spin text-label-2" />,
      }}
      style={
        {
          "--normal-bg": "var(--mat-thick)",
          "--normal-text": "var(--label-1)",
          "--normal-border": "var(--hairline)",
          "--border-radius": "var(--radius-2xl)",
        } as React.CSSProperties
      }
      toastOptions={{
        duration: 4000,
        closeButtonAriaLabel: t("common.closeToast"),
        classNames: TOAST_CLASSNAMES,
      }}
      visibleToasts={3}
      {...props}
    />
  )
}

export { Toaster }
