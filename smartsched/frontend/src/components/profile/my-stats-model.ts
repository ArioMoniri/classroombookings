// CH-11 (docs/design/v3/charts.md §4 rows 17 and 19, wireframe charts-user-390.svg): the user's three numbers and
// quota sentence, and the academician's weekly load by weekday. No chart library: tiles and a BarList. Pure.
// Original work.
import type { Translate } from "@/components/charts/chart-summary";
import { intlLocale, type Locale } from "@/lib/i18n";
import type { BookingOut } from "@/lib/api/crbs";
import type { MyLoad } from "@/lib/api/stats";
import { groupBookings } from "@/components/bookings/my-bookings-model";

export interface DashLike {
  /** FLT R2 #39 / #40: `upcoming` (BOOKED, from today, any creator) and `session_term` (the term `session` counts) are
   *  read when the server sends them; an older server leaves them out and the tiles fall back to `active` */
  totals: {
    active: number;
    session: number;
    all: number;
    active_periods?: number;
    upcoming?: number | null;
    /** #53: the part of `upcoming` someone else (an admin) made in the person's name */
    upcoming_on_behalf?: number | null;
    session_term?: { id: number; code: string } | null;
  };
  limits?: { max_active_bookings?: number | null };
}

export type TileKey = "active" | "term" | "open";
export type TileLabel = "charts.mine.active" | "charts.mine.upcoming" | "charts.mine.term" | "charts.mine.open";

export interface Tile {
  key: TileKey;
  value: number;
  label: TileLabel;
  /** the term the "this term" tile counts, in words ("Güz 2026-27"), when it is known */
  term?: string;
  /** #53: how many of the upcoming bookings an admin made in the person's name (only when > 0) */
  onBehalf?: number;
}

const SEASONS = [
  [/BAHAR/, "rf.preview.season.spring"],
  [/G[UÜ]Z/, "rf.preview.season.fall"],
  [/YAZ/, "rf.preview.season.summer"],
] as const;

/**
 * #147: the term as people say it, never its code. The booking context's name when it is one; a name that only repeats
 * the code (or no name) is built from the code's season and year ("2026-GUZ" → "Güz 2026-27"); else null.
 */
export function termWords(term: { code?: string | null; name?: string | null }, locale: Locale, t: Translate): string | null {
  const code = term.code?.trim() ?? "";
  const name = term.name?.trim() ?? "";
  if (name && name !== code) return name;
  const season = SEASONS.find(([rx]) => rx.test(code.toLocaleUpperCase("tr-TR")))?.[1];
  const year = /(?:19|20)\d{2}/.exec(code)?.[0];
  if (!season || !year) return null;
  const word = t(season);
  const cap = word.charAt(0).toLocaleUpperCase(intlLocale(locale)) + word.slice(1);
  return season === "rf.preview.season.fall" ? `${cap} ${year}-${String(Number(year) + 1).slice(-2)}` : `${cap} ${year}`;
}

export interface SessionLike {
  id: number;
  code: string;
  name: string;
}

/**
 * #147: the upcoming bookings outside the term the "this term" tile counts, per term and nearest first, so a 0 for
 * this term does not read as lost bookings. One submission counts once, like the tiles. A term without a readable
 * name is left out (the "Yaklaşan" tile still counts it).
 */
export function otherTermCounts(
  rows: readonly BookingOut[],
  today: string,
  currentTermId: number | null,
  sessions: readonly SessionLike[],
  locale: Locale,
  t: Translate,
): { id: number; name: string; count: number }[] {
  const byTerm = new Map<number, BookingOut[]>();
  for (const b of [...rows].sort((a, z) => a.date.localeCompare(z.date))) {
    if (b.term_id == null || b.term_id === currentTermId || b.date < today || b.status !== "BOOKED") continue;
    byTerm.set(b.term_id, [...(byTerm.get(b.term_id) ?? []), b]);
  }
  return [...byTerm].flatMap(([id, list]) => {
    const session = sessions.find((s) => s.id === id);
    const name = session ? termWords(session, locale, t) : null;
    return name ? [{ id, name, count: groupBookings(list).length }] : [];
  });
}

/**
 * FLT R2 #39: the first tile agrees with the "Yaklaşan" list: `upcoming` counts every BOOKED booking from today, also
 * one made in the person's name by an admin; without it (older server) the quota counter `active` stays.
 */
export function myTiles(dash: Pick<DashLike, "totals">, openRequests: number, term?: string | null): Tile[] {
  const upcoming = dash.totals.upcoming;
  const onBehalf = dash.totals.upcoming_on_behalf ?? 0;
  return [
    upcoming == null
      ? { key: "active", value: dash.totals.active, label: "charts.mine.active" }
      : { key: "active", value: upcoming, label: "charts.mine.upcoming", ...(onBehalf > 0 ? { onBehalf } : {}) },
    { key: "term", value: dash.totals.session, label: "charts.mine.term", ...(term ? { term } : {}) },
    { key: "open", value: openRequests, label: "charts.mine.open" },
  ];
}

/** "3 / 5 aktif rezervasyon hakkı kullanıldı"; the limit counts periods when the server sends them (T-R2-13) */
export function quotaSentence(dash: DashLike, t: Translate): string | null {
  const limit = dash.limits?.max_active_bookings;
  if (limit == null) return null;
  return t("charts.mine.quota", { used: dash.totals.active_periods ?? dash.totals.active, limit });
}

export interface LoadRow {
  day: number;
  label: string;
  periods: number;
  display: string;
}

// 2026-10-12 is a Monday: ISO weekday d is that date + (d − 1)
const weekdayName = (day: number, tag: string) => new Intl.DateTimeFormat(tag, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 9, 11 + day, 12)));

/** Monday–Friday always; Saturday and Sunday only when they have classes. 0 periods reads "ders yok". */
export function loadRows(load: Pick<MyLoad, "days">, locale: Locale, t: Translate): LoadRow[] {
  const by = new Map<number, number>();
  for (const d of load.days) by.set(d.day, (by.get(d.day) ?? 0) + d.periods);
  const days = [1, 2, 3, 4, 5, 6, 7].filter((d) => d <= 5 || (by.get(d) ?? 0) > 0);
  const tag = intlLocale(locale);
  return days.map((d) => {
    const periods = by.get(d) ?? 0;
    return { day: d, label: weekdayName(d, tag), periods, display: periods ? t("charts.load.periods", { n: periods }) : t("charts.load.none") };
  });
}

/** that weekday of the timetable, for the linked instructor (and the published run when known) */
export function timetableDayHref(day: number, instructorId: number, runId: number | null): string {
  const p = new URLSearchParams({ lens: "day", day: String(day), subject: `instructor:${instructorId}` });
  if (runId != null) p.set("run", String(runId));
  return `/timetable?${p.toString()}`;
}
