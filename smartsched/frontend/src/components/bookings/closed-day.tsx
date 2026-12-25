"use client";
/**
 * HX12B-F01 / PER-F11: a day with no bookable periods (a weekend, a closed weekday) says so in one sentence and
 * offers the next open day, on every viewport — never a blank grid.
 * FLT R4 #89: a holiday is a closed day too. The grid API answers a holiday with its 18 periods and every slot
 * `unavailable` with `reason: "holiday"`, so a check on `periods.length` alone drew 360 dead "Tatil" cells and a
 * "Rezerve edilemez" sheet; the day's `DateInfo.holiday` (or all slots closed) now counts as closed as well.
 */
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { useI18n } from "@/lib/i18n/provider";
import type { DateInfo, Grid } from "@/lib/api/crbs";
import { cn } from "@/lib/utils";

const CLOSED_REASONS = new Set(["holiday", "closed"]);

/** The `DateInfo` of the day a one-day grid shows (the grid lists it in `dates`). */
export function closedDayInfo(g: Pick<Grid, "date" | "dates"> | undefined): DateInfo | undefined {
  return g?.dates?.find((d) => d.date === g.date) ?? g?.dates?.[0];
}

/** The holiday's name when the shown day is one, else null. */
export function holidayOf(g: Pick<Grid, "date" | "dates"> | undefined): string | null {
  return closedDayInfo(g)?.holiday ?? null;
}

/**
 * The grid shows one day that cannot be booked at all: no period, a holiday (`DateInfo.holiday`), or every slot
 * closed by the calendar (`reason` holiday / closed). An unpublished week (`reason: "no_week"`) is not closed: its
 * slots stay bookable with a confirmation (#59).
 */
export function isClosedDay(g: Grid | undefined): boolean {
  if (!g || g.display !== "day") return false;
  if (g.periods.length === 0) return true;
  if (holidayOf(g)) return true;
  const slots = g.slots ?? [];
  return slots.length > 0 && slots.every((s) => s.status === "unavailable" && CLOSED_REASONS.has(s.reason ?? ""));
}

/**
 * The first open date after `after` in the term's date list (from `/bookings/dates`), else null. `open` knows the term's
 * range, holidays and timetable weeks but not the weekdays without periods, so the grid's own `nav.next` (which skips
 * both) goes first and this is the fallback (#89, FL-R6-NAI-004: a Friday holiday led to the closed Saturday).
 */
export function nextOpenDate(dates: readonly Pick<DateInfo, "date" | "open">[] | undefined, after: string): string | null {
  if (!dates) return null;
  return [...dates].filter((d) => d.date > after && d.open).sort((a, b) => (a.date < b.date ? -1 : 1))[0]?.date ?? null;
}

/** "… gününe git": beside the notice on desktop; below lg in the page's capsule above the tab bar (MOBILE.md M-05). */
export function ClosedDayNextButton({ next, long, onGo, size = "sm", className }: { next: string; long: (day: string) => string; onGo: (day: string) => void; size?: "sm" | "md"; className?: string }) {
  const { t } = useI18n();
  return (
    <Button size={size} className={cn("pointer-coarse:min-h-11", className)} onClick={() => onGo(next)} data-testid="grid-closed-day-next">
      {t("reserve.free.goNext", { date: long(next) })}
    </Button>
  );
}

export function ClosedDayNotice({ next, long, onGo, holiday = null }: { /** null: no next open day, or the button is in the page capsule (below lg) */ next: string | null; long: (day: string) => string; onGo: (day: string) => void; /** #89: the holiday's name ("Tatil: Ulusal Egemenlik ve Çocuk Bayramı") */ holiday?: string | null }) {
  const { t } = useI18n();
  return (
    <Alert
      tone="neutral"
      data-testid="grid-closed-day"
      title={t("reserve.free.closedDay")}
      action={next ? <ClosedDayNextButton next={next} long={long} onGo={onGo} /> : null}
    >
      {holiday ? <span data-testid="grid-closed-day-holiday">{t("crbs.slot.reason.holiday", { name: holiday })}</span> : null}
    </Alert>
  );
}
