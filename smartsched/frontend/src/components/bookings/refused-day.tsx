"use client";
/**
 * #162: a period dropdown for a day the booking calendar refuses (outside every term) stayed empty and said nothing.
 * The same notice as on the grid (#152): the server's sentence and the days around it, here only those that can still
 * be booked: a form has no use for the last day of a term that is over.
 */
import { todayIso } from "@/components/timetable/model/dates";
import { useBookingContext } from "@/lib/api/crbs";
import { GridRefused } from "./grid-refused";
import { useBookingFormat } from "./use-booking-format";

/** `onDay` moves the form to another day; without it (the date is not the form's to change) only the reason is shown. */
export function RefusedDay({ error, day, onDay }: { error: unknown; day: string; onDay?: (iso: string) => void }) {
  const fmt = useBookingFormat();
  const ctx = useBookingContext();
  if (!error) return null;
  const sessions = onDay ? (ctx.data?.sessions ?? []).filter((s) => s.is_selectable && s.end >= todayIso()) : [];
  return <GridRefused error={error} day={day} sessions={sessions} formatDate={fmt.short} onGo={(to) => onDay?.(to.date)} />;
}
