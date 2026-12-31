"use client";
/**
 * Round 16 (FL-R16-NAI-003): on a day outside every term the grid is refused, and with it went the date bar: two dead
 * arrows with nothing between them. The bar now keeps its date picker, over all the terms the reader may open, and the
 * arrows lead to the last school day before the break and to the first one after it.
 */
import { scheduleDay, type BookingSession } from "@/components/quick-reserve/quick-reserve-model";
import { DatePicker } from "./date-picker";
import { addDays, type DateFormatter } from "./date-format";
import { daysAround } from "./grid-refused";
import { isWeekend } from "./slot-display";

export interface TermDay {
  date: string;
  term: number;
}

/** Where the arrows go from a day outside every term; nulls inside one (its own grid knows its neighbours). */
export function outsideTerm(sessions: readonly BookingSession[], day: string): { prev: TermDay | null; next: TermDay | null } {
  const { before, after } = daysAround(sessions, day);
  const at = (s: BookingSession | null) => (s ? { date: scheduleDay(s === before ? s.end : s.start, s), term: s.id } : null);
  return { prev: at(before), next: at(after) };
}

/**
 * FL-R18-NAI-007: past the first or the last day of a term the arrow leads to the next school day of the term on that side,
 * the same days the arrows of the break between them lead to; it was dead there, and only the date picker led out.
 */
export function beyondTerm(sessions: readonly BookingSession[], term: { id: number; start: string; end: string }): { prev: TermDay | null; next: TermDay | null } {
  const others = sessions.filter((s) => s.id !== term.id);
  const from = (edge: string, step: -1 | 1): TermDay | null => {
    let day = addDays(edge, step);
    while (isWeekend(day)) day = addDays(day, step);
    const { own } = daysAround(others, day); // two terms back to back, or one inside the other
    return own ? { date: day, term: own.id } : outsideTerm(others, day)[step < 0 ? "prev" : "next"];
  };
  return { prev: from(term.start, -1), next: from(term.end, 1) };
}

export function OutsideTermPicker({ day, sessions, today, fmt, onGo, compact, size, className }: { day: string; sessions: readonly BookingSession[]; today?: string; fmt: DateFormatter; onGo: (to: TermDay) => void; compact?: boolean; size?: "sm" | "md"; className?: string }) {
  const open = sessions.filter((s) => s.is_selectable);
  if (!open.length) return null;
  const termOf = (d: string) => open.find((s) => s.start <= d && d <= s.end);
  return (
    <DatePicker
      value={day}
      onChange={(d) => {
        const s = termOf(d);
        if (s) onGo({ date: d, term: s.id });
      }}
      dates={[]}
      weeks={[]}
      termStart={[day, ...open.map((s) => s.start)].sort()[0]!}
      termEnd={[day, ...open.map((s) => s.end)].sort().at(-1)!}
      enabled={(d) => !!termOf(d)}
      today={today}
      fmt={fmt}
      compact={compact}
      size={size}
      className={className}
    />
  );
}
