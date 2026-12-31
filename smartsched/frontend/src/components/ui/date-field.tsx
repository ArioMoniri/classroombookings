"use client"
// SmartSched DateField — a localised date field (design-system overhaul 2026-10-15, review §2 "Selects / dates").
// A native date input follows the browser, not our language (mm/dd/yyyy inside a Turkish UI); this field writes the day
// first in both languages (tr 15.10.2026, en 15/10/2026: the order of the organisation's date patterns, FL-R15-ADM-003),
// reads typed input in the same order, and opens a month grid in a Popover. Value in/out is ISO "YYYY-MM-DD" ("" = empty).
// `npm run check:design` refuses a bare date input elsewhere.
// FL-R17-ACA-001: text that is no date leaves the caller's value as it was, so nothing may act on that value: the reason
// stands under the field, a form does not submit (constraint validation) and the focus goes to the field. A screen whose
// button is not a form's submit asks `stopAtRefusedDate()` first; one that shows results for the value passes `onRefused`.
// Keyboard (APG date picker dialog): Alt+↓ or the calendar button opens; in the grid ← → ↑ ↓ move by day/week,
// PageUp/PageDown by month, Home/End to the week edges, Enter/Space picks, Escape closes and returns focus.
// Original work; references: Apple Calendar / Linear date popovers (compact month grid, today ring).
// Touch (2026-10-16): 16 px input text on phones (no iOS zoom), a 44 × 44 hit area on the calendar trigger
// (ui/hit-area.ts), month arrows / Today / Clear on the ui Button, and 44 px day cells in a wider grid on coarse pointers.
// Round 2 sweeper 3 (MOBILE M-02 on /find-room and the recurring sheet): the trigger is a REAL 44 × 44 box on coarse
// pointers, flush with the field's edge inside the 44 px field (the ::after hit area alone is clipped by an
// overflow:auto ancestor such as the recurring date table and measured 32 × 32); fine pointers keep the 28 px button.
import * as React from "react"
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react"
import { cn } from "cn"

import { Button, IconButton } from "@/components/ui/button"
import { fieldSize, fieldSurface, type FieldSize } from "@/components/ui/field-styles"
import { coarsePhoneText, coarseHitArea } from "@/components/ui/hit-area"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useI18n } from "@/lib/i18n/provider"
import { intlLocale } from "@/lib/i18n"

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/

function toDate(iso: string): Date | null {
  const m = ISO.exec(iso)
  if (!m) return null
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return d.getUTCMonth() === +m[2] - 1 ? d : null
}
function toIso(d: Date): string {
  return d.toISOString().slice(0, 10)
}
function addDays(iso: string, n: number): string {
  const d = toDate(iso)!
  d.setUTCDate(d.getUTCDate() + n)
  return toIso(d)
}
function addMonths(iso: string, n: number): string {
  const d = toDate(iso)!
  const day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + n)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(day, last))
  return toIso(d)
}

/** The separator of a numeric date: "15.10.2026" in Turkish, "15/10/2026" in English. */
const separator = (locale: string) => (locale.startsWith("tr") ? "." : "/")

/** Formats ISO → the language's numeric date, day first (tr "15.10.2026", en "15/10/2026"). */
export function formatDateField(iso: string, locale: string): string {
  return toDate(iso) ? iso.split("-").reverse().join(separator(locale)) : ""
}

/** Parses typed text: day, month, year with any separator, or ISO. */
export function parseDateField(text: string): string | null {
  const parts = text.trim().split(/[./\-\s]+/).filter(Boolean)
  if (parts.length !== 3 || parts.some((p) => !/^\d+$/.test(p))) return null
  if (parts[0].length === 4) return validIso(+parts[0], +parts[1], +parts[2])
  const year = +parts[2]
  return validIso(year < 100 ? year + 2000 : year, +parts[1], +parts[0])
}
function validIso(y: number, m: number, d: number): string | null {
  const iso = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`
  return toDate(iso) ? iso : null
}

/**
 * For a button that is not the submit of a form: a date field in the same dialog, form or page still shows text it could
 * not take. `true` puts the focus on it; the caller then does nothing (the value it holds is not what the person typed).
 */
export function stopAtRefusedDate(): boolean {
  const scope = document.activeElement?.closest('[role="dialog"], form, main') ?? document
  const el = scope.querySelector<HTMLInputElement>("input[data-refused]")
  el?.focus()
  return !!el
}

const COPY = {
  tr: { open: "Takvimi aç", prev: "Önceki ay", next: "Sonraki ay", today: "Bugün", clear: "Temizle", invalid: "Bu bir tarih değil. Örnek: 15.10.2026", between: "{min} ile {max} arasında bir gün seçin", from: "Seçilebilecek ilk gün {min}", until: "Seçilebilecek son gün {max}" },
  en: { open: "Open calendar", prev: "Previous month", next: "Next month", today: "Today", clear: "Clear", invalid: "This is not a date. Example: 15/10/2026", between: "Choose a day from {min} to {max}", from: "The first day you can choose is {min}", until: "The last day you can choose is {max}" },
} as const

type DateFieldProps = {
  value: string
  onChange: (iso: string) => void
  min?: string
  max?: string
  /** the month an empty field opens at (a start date), without refusing earlier days as `min` does */
  openAt?: string
  id?: string
  name?: string
  disabled?: boolean
  required?: boolean
  /** the caller's own validity (a server 409 on this field, FLT R2 #33): `aria-invalid` on the input itself; the
   *  field's unparsable-text state still applies on its own */
  invalid?: boolean
  size?: FieldSize
  /** why typed text was not taken, null once it was (or the field is gone): the caller drops what it showed for the value */
  onRefused?: (why: string | null) => void
  /** false: the caller shows the reason in a place of its own (the kiosk's row of controls) */
  showRefusal?: boolean
  className?: string
  "aria-label"?: string
  "aria-describedby"?: string
  "data-testid"?: string
  /** override the UI locale (tests) */
  locale?: string
}

export function DateField({
  value,
  onChange,
  min,
  max,
  openAt,
  id,
  name,
  disabled,
  required,
  invalid: invalidProp = false,
  size = "md",
  onRefused,
  showRefusal = true,
  className,
  locale: localeProp,
  "aria-label": ariaLabel,
  "aria-describedby": describedBy,
  "data-testid": testId,
}: DateFieldProps) {
  const { locale: uiLocale } = useI18n()
  const locale = localeProp ?? uiLocale
  const copy = COPY[locale.startsWith("tr") ? "tr" : "en"]
  const [text, setText] = React.useState(() => formatDateField(value, locale))
  // why the typed text was not taken: text that is no date, or a real date outside min / max (#224)
  const [refused, setRefused] = React.useState<"unreadable" | "range" | null>(null)
  const invalid = refused !== null
  const whyId = React.useId()
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [open, setOpen] = React.useState(false)
  const today = React.useMemo(() => toIso(new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()))), [])
  const [cursor, setCursor] = React.useState(value || today)
  const gridRef = React.useRef<HTMLDivElement>(null)
  const placeholder = (locale.startsWith("tr") ? ["gg", "aa", "yyyy"] : ["dd", "mm", "yyyy"]).join(separator(locale))

  // typed and not committed yet: a default that arrives late (the term's day on /find-room) must not replace it
  const [typing, setTyping] = React.useState(false)
  // re-sync the text when the value or locale changes from outside (state adjusted during render, no effect)
  const [synced, setSynced] = React.useState(`${value}|${locale}`)
  if (synced !== `${value}|${locale}`) {
    setSynced(`${value}|${locale}`)
    if (!typing) {
      setText(formatDateField(value, locale))
      setRefused(null)
    }
  }

  const inRange = (iso: string) => (!min || iso >= min) && (!max || iso <= max)
  /** a date (or none) that was chosen: it replaces whatever text the field could not read */
  const take = (iso: string) => {
    setTyping(false)
    setRefused(null)
    inputRef.current?.setCustomValidity("")
    setText(formatDateField(iso, locale))
    if (iso !== value) onChange(iso)
  }
  const commit = (raw: string) => {
    setTyping(false)
    if (!raw.trim()) {
      take("")
      return
    }
    const iso = parseDateField(raw)
    if (!iso || !inRange(iso)) {
      setRefused(iso ? "range" : "unreadable")
      // now, not after the render: the Enter that brought us here submits the form next
      inputRef.current?.setCustomValidity(copy.invalid)
      return
    }
    take(iso)
  }

  const why =
    refused === "unreadable"
      ? copy.invalid
      : refused === "range"
        ? copy[min && max ? "between" : min ? "from" : "until"].replace("{min}", formatDateField(min ?? "", locale)).replace("{max}", formatDateField(max ?? "", locale))
        : null
  // the caller's function is read through a ref: one written inline is new in every render, and telling it "taken" and
  // "refused" again each time made the page draw without end (the audit log)
  const tell = React.useRef(onRefused)
  React.useEffect(() => {
    tell.current = onRefused
  })
  React.useEffect(() => {
    inputRef.current?.setCustomValidity(why ?? "")
    tell.current?.(why)
  }, [why])
  React.useEffect(() => () => tell.current?.(null), [])

  const openPicker = (next: boolean) => {
    setOpen(next)
    if (next) setCursor(value || openAt || (min && today < min ? min : today))
  }
  React.useEffect(() => {
    if (!open) return
    const id = requestAnimationFrame(() => gridRef.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus())
    return () => cancelAnimationFrame(id)
  }, [open, cursor])

  const monthStart = cursor.slice(0, 8) + "01"
  const first = toDate(monthStart)!
  const lead = (first.getUTCDay() + 6) % 7 // Monday first (tr and the academic calendar)
  const gridStart = addDays(monthStart, -lead)
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i))
  const monthLabel = new Intl.DateTimeFormat(intlLocale(locale), { month: "long", year: "numeric", timeZone: "UTC" }).format(first)
  const weekdayFmt = new Intl.DateTimeFormat(intlLocale(locale), { weekday: "short", timeZone: "UTC" })
  const weekdays = days.slice(0, 7).map((d) => weekdayFmt.format(toDate(d)!))
  const dayLabel = new Intl.DateTimeFormat(intlLocale(locale), { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })

  const onGridKey = (e: React.KeyboardEvent) => {
    const moves: Record<string, () => string> = {
      ArrowLeft: () => addDays(cursor, -1),
      ArrowRight: () => addDays(cursor, 1),
      ArrowUp: () => addDays(cursor, -7),
      ArrowDown: () => addDays(cursor, 7),
      PageUp: () => addMonths(cursor, -1),
      PageDown: () => addMonths(cursor, 1),
      Home: () => addDays(cursor, -((toDate(cursor)!.getUTCDay() + 6) % 7)),
      End: () => addDays(cursor, 6 - ((toDate(cursor)!.getUTCDay() + 6) % 7)),
    }
    const move = moves[e.key]
    if (move) {
      e.preventDefault()
      setCursor(move())
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      if (inRange(cursor)) {
        take(cursor)
        setOpen(false)
      }
    }
  }

  return (
    <div data-slot="date-field" className={cn("inline-flex w-full min-w-0 flex-col gap-1", className)}>
      <div className="relative inline-flex w-full min-w-0">
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={text}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        aria-label={ariaLabel}
        aria-describedby={[describedBy, why && showRefusal ? whyId : null].filter(Boolean).join(" ") || undefined}
        data-refused={invalid || undefined}
        aria-invalid={invalid || invalidProp || undefined}
        data-testid={testId}
        data-value={value}
        onChange={(e) => {
          setTyping(true)
          setText(e.target.value)
        }}
        onBlur={(e) => commit(e.target.value)}
        onInvalid={(e) => {
          if (!invalid) return // an empty required field: the browser's own message
          // the reason stands under the field; no second one in a browser bubble, and the focus to the first field only
          e.preventDefault()
          const first = [...(e.currentTarget.form?.elements ?? [])].find((x) => (x as HTMLInputElement).validity && !(x as HTMLInputElement).validity.valid)
          if (first === e.currentTarget) e.currentTarget.focus()
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit(e.currentTarget.value)
          if (e.key === "ArrowDown" && e.altKey) {
            e.preventDefault()
            openPicker(true)
          }
        }}
        className={cn(fieldSurface, fieldSize[size], "w-full min-w-0 pr-9 tnum pointer-coarse:pr-11", coarsePhoneText)}
      />
      <Popover open={open} onOpenChange={openPicker}>
        <PopoverTrigger
          disabled={disabled}
          aria-label={copy.open}
          title={copy.open}
          className={cn("absolute inset-y-0 right-1 my-auto inline-flex size-(--control-h-xs) items-center justify-center rounded-md pointer-coarse:right-0 pointer-coarse:size-11 text-label-2 hover:bg-fill-2 hover:text-label-1 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-(--focus)", coarseHitArea)}
        >
          <CalendarDays aria-hidden className="size-4 stroke-[1.75]" />
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[17.5rem] gap-2 p-2.5 pointer-coarse:w-[min(21rem,calc(100vw-1.5rem))]">
          <div className="flex items-center justify-between">
            <IconButton label={copy.prev} size="sm" shape="rect" onClick={() => setCursor(addMonths(cursor, -1))} className="rounded-md text-label-2">
              <ChevronLeft aria-hidden className="size-4 stroke-[1.75]" />
            </IconButton>
            <p aria-live="polite" className="type-headline capitalize text-label-1">{monthLabel}</p>
            <IconButton label={copy.next} size="sm" shape="rect" onClick={() => setCursor(addMonths(cursor, 1))} className="rounded-md text-label-2">
              <ChevronRight aria-hidden className="size-4 stroke-[1.75]" />
            </IconButton>
          </div>
          <div ref={gridRef} role="grid" aria-label={monthLabel} onKeyDown={onGridKey} className="grid grid-cols-7 gap-0.5 pointer-coarse:gap-0">
            {weekdays.map((w) => (
              <span key={w} role="columnheader" aria-label={w} className="py-1 text-center type-caption text-label-3">{w}</span>
            ))}
            {days.map((d) => {
              const other = d.slice(0, 7) !== cursor.slice(0, 7)
              const picked = d === value
              const isToday = d === today
              const ok = inRange(d)
              return (
                <button
                  key={d}
                  type="button"
                  role="gridcell"
                  tabIndex={d === cursor ? 0 : -1}
                  aria-selected={picked}
                  aria-disabled={!ok || undefined}
                  aria-label={dayLabel.format(toDate(d)!)}
                  onClick={() => {
                    if (!ok) return
                    take(d)
                    setOpen(false)
                  }}
                  className={cn(
                    "relative inline-flex h-(--control-h-md) items-center justify-center rounded-md type-callout tnum hover:bg-fill-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--focus)",
                    other ? "text-label-3" : "text-label-1",
                    !ok && "cursor-not-allowed line-through opacity-50",
                    isToday && !picked && "font-semibold text-tint-text",
                    picked && "bg-tint text-tint-foreground hover:bg-(--accent-hover)",
                  )}
                >
                  {Number(d.slice(8))}
                </button>
              )
            })}
          </div>
          <div className="flex justify-between pt-1">
            <Button variant="ghost" size="xs" shape="rect" onClick={() => { if (inRange(today)) { take(today); setOpen(false) } }} className="rounded-md px-2 text-tint-text">{copy.today}</Button>
            {!required && value ? (
              <Button variant="ghost" size="xs" shape="rect" onClick={() => { take(""); setOpen(false) }} className="rounded-md px-2 font-normal text-label-2">{copy.clear}</Button>
            ) : null}
          </div>
        </PopoverContent>
      </Popover>
      </div>
      {why && showRefusal ? (
        <p id={whyId} role="alert" className="type-footnote text-status-infeasible-fg" data-testid="date-field-refused">
          {why}
        </p>
      ) : null}
    </div>
  )
}
