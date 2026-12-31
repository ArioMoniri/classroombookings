/**
 * R20 NAI-001: some of the periods in the booking sheet were taken (or closed by a rule) after it opened. The 409 of
 * `POST /bookings/multi/{id}/create` names them (`problems[].period_id`), so the sheet can say which ones, leave them
 * out, and keep the rest selected.
 */
import { Held, type CrbsError, type Grid, type GridSlot } from "@/lib/api/crbs";

export interface RefusedSlot {
  period_id: number;
  /** the refusal of this one period, for `bookingErrorMessage` */
  error: CrbsError;
}

/** The chosen periods the server named; empty when the refusal is about something else. */
export function refusedSlots(err: CrbsError, chosen: readonly GridSlot[]): RefusedSlot[] {
  const problems = Array.isArray(err.data.problems) ? (err.data.problems as Record<string, unknown>[]) : [];
  const named = problems.flatMap((p) => {
    const slot = chosen.find((s) => s.period_id === p.period_id);
    if (!slot) return [];
    const held = Held.safeParse(p.conflict);
    return [{ period_id: slot.period_id, error: { status: err.status, code: typeof p.code === "string" ? p.code : null, message: typeof p.message === "string" ? p.message : err.message, conflict: held.success ? held.data : null, data: p } }];
  });
  if (named.length) return named;
  return err.code === "conflict" && chosen.length === 1 ? [{ period_id: chosen[0]!.period_id, error: err }] : [];
}

/** Somebody booked it (a class or a reserved block has its own sentence). */
export const isTaken = (r: RefusedSlot): boolean => r.error.code === "conflict" && (r.error.conflict?.kind ?? "booking") === "booking";

/** The grid with these periods of one room and day no longer free. */
export function withoutPeriods(grid: Grid, at: Pick<GridSlot, "room_id" | "date">, gone: ReadonlySet<number>): Grid {
  if (!gone.size) return grid;
  return { ...grid, slots: grid.slots.map((s) => (s.room_id === at.room_id && s.date === at.date && gone.has(s.period_id) ? { ...s, status: "booked" as const } : s)) };
}

/** The longest run of the chosen periods without the lost ones (the earliest of equal runs). */
export function keptRun(chosen: readonly GridSlot[], gone: ReadonlySet<number>): GridSlot[] {
  let best: GridSlot[] = [];
  let cur: GridSlot[] = [];
  for (const s of chosen) {
    cur = gone.has(s.period_id) ? [] : [...cur, s];
    if (cur.length > best.length) best = cur;
  }
  return best;
}
