"use client";
/**
 * #152: the booking grid refused the day (409 `calendar`: no term covers it, or not the chosen one). Says why and
 * offers the days around it that a term does cover: the last school day before it, the first one of the next term, or
 * the same day in the term it belongs to. Any other failure is the plain message, as before.
 */
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/admin/kit";
import { scheduleDay, type BookingSession } from "@/components/quick-reserve/quick-reserve-model";
import { crbsError } from "@/lib/api/crbs";
import { useI18n } from "@/lib/i18n/provider";
import { bookingErrorMessage } from "./booking-errors";
import { formatPattern } from "./date-format";

/** Where one can go from a day the grid refused.. */
export function daysAround(sessions: readonly BookingSession[], day: string): { own: BookingSession | null; before: BookingSession | null; after: BookingSession | null } {
  const own = sessions.find((s) => s.is_selectable && s.start <= day && day <= s.end) ?? null;
  if (own) return { own, before: null, after: null };
  const before = sessions.filter((s) => s.end < day).sort((a, b) => b.end.localeCompare(a.end))[0] ?? null;
  const after = sessions.filter((s) => s.is_selectable && s.start > day).sort((a, b) => a.start.localeCompare(b.start))[0] ?? null;
  return { own, before, after };
}

export function GridRefused({ error, day, sessions, formatDate, onGo }: { error: unknown; day: string; sessions: readonly BookingSession[]; formatDate: (day: string) => string; onGo: (to: { date: string; term: number }) => void }) {
  const { t, locale } = useI18n();
  const err = crbsError(error);
  const text = bookingErrorMessage(err, t, { formatDate, locale });
  if (err.code !== "calendar") return <Alert tone="error">{text}</Alert>;
  const { own, before, after } = daysAround(sessions, day);
  const last = before ? scheduleDay(before.end, before) : null;
  const next = own ?? after;
  return (
    <Alert tone="warning" testId="grid-refused">
      {text}
      <div className="mt-2 flex flex-wrap gap-2 empty:hidden">
        {before && last ? (
          <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={() => onGo({ date: last, term: before.id })}>
            {t("quickReserve.day.backTo", { day: formatPattern(last, "d MMMM", locale) })}
          </Button>
        ) : null}
        {next ? (
          <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={() => onGo({ date: own ? day : scheduleDay(next.start, next), term: next.id })}>
            {t("quickReserve.term.next", { term: next.name })}
          </Button>
        ) : null}
      </div>
    </Alert>
  );
}
