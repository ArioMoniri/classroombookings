"use client";
/** Today's place in the run (week, day, period) and the week the rooms views open on. */
import { useEffect, useState } from "react";
import { minutesNow, weekDayOf } from "@/components/timetable/model/dates";
import { periodAtMinute } from "@/components/timetable/model/geometry";
import type { CalendarModel } from "@/components/timetable/model/index-model";
import { weekInRun } from "@/components/timetable/model/view-state";
import { HttpError } from "@/lib/api/client";

export interface RunNow {
  week: number;
  day: number;
  period: number | null;
}

/** null until mounted (no server/client mismatch) and when today is outside the run's dated weeks. */
export function useRunNow(model: CalendarModel | null): RunNow | null {
  const [minutes, setMinutes] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setMinutes(minutesNow());
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);
  if (!model || minutes === null) return null;
  const today = model.index.today ?? null;
  const wd = today ? weekDayOf(model.index.weeks, today) : null;
  if (!wd) return null;
  return { week: wd.week, day: wd.day, period: periodAtMinute(minutes) };
}

export function defaultWeek(model: CalendarModel | null, now: RunNow | null, requested: number | null): number | null {
  if (!model) return requested;
  return weekInRun(model.index.run.weeks ?? [], model.weeks, requested ?? now?.week ?? null);
}

/**
 * What the room page shows of the run. A `room.view`-only user gets 403 from `GET /runs/{id}/calendar-index` and
 * `GET /runs/{id}/heat`: the week grid, the classes list and the term strip are left out quietly (no empty strip, no
 * "no timetable" line; a GET 403 never toasts, lib/api/client.ts). Any other failure keeps its panel (skeleton, retry).
 */
export function roomPanels(cal: { forbidden: boolean; noRun: boolean }, heat: { error: unknown }): { timetable: boolean; heat: boolean; noRun: boolean } {
  const heatForbidden = heat.error instanceof HttpError && heat.error.status === 403;
  return { timetable: !cal.forbidden, heat: !cal.forbidden && !heatForbidden, noRun: cal.noRun && !cal.forbidden };
}
