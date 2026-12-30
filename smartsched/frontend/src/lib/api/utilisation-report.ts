"use client";
/** `GET /analytics/utilisation` (backend services/utilisation_report.py): a term's booked, used and empty room
 * hours, seat fill and busiest hours. */
import { useQuery } from "@tanstack/react-query";
import type { Pair } from "./analytics";
import { buildUrl, request } from "./client";

export interface HourCounts {
  open: number;
  classes: number;
  booked: number;
  used: number;
  empty: number;
  /** the empty hours that end by 18:00 */
  empty_day: number;
  pct: number;
  /** students per seat in use, percent; null when no class size is known */
  seat_fill: number | null;
  /** the weekday and period with the largest share of the open hours in use */
  peak: { day: number; period: number; start: string; end: string; pct: number; label: Pair } | null;
}
export interface ReportRoom extends HourCounts {
  room_id: number;
  code: string;
  name: string;
  seats: number | null;
}
export interface ReportBuilding extends HourCounts {
  building: string;
  label: Pair;
  rooms: ReportRoom[];
}
export interface TermReportData {
  term_id: number;
  term_code: string;
  term_name: string;
  weeks: number[];
  days: number;
  total: HourCounts & { rooms: number };
  buildings: ReportBuilding[];
  notes: { code: string; text: Pair }[];
  definitions: Record<string, Pair>;
  empty: boolean;
}

export const termReportCsvUrl = (termId: number) => buildUrl("/analytics/utilisation", { term_id: termId, format: "csv" });

export function useTermReport(termId: number) {
  return useQuery({
    queryKey: ["analytics", "utilisation", termId],
    queryFn: () => request<TermReportData>("/analytics/utilisation", { query: { term_id: termId } }),
  });
}
