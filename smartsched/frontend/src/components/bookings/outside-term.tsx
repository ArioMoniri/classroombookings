"use client";
/**
 * Round 16 (FL-R16-NAI-003): on a day outside every term the grid is refused, and with it went the date bar: two dead
 * arrows with nothing between them. The bar now keeps its date picker, over all the terms the reader may open, and the
 * arrows lead to the last school day before the break and to the first one after it.
 */
import { scheduleDay, type BookingSession } from "@/components/quick-reserve/quick-reserve-model";
import { DatePicker } from "./date-picker";
import type { DateFormatter } from "./date-format";
import { daysAround } from "./grid-refused";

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
