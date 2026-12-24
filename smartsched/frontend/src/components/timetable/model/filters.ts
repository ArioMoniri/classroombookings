/**
 * Sidebar filters (calendar.md §5.2) applied to rooms (columns/rows) and events (chips), plus the
 * Turkish-aware search fold shared with /classes (İ/ı, diacritics, spaces: "phar240" finds "PHAR 240").
 */
import type { IndexRoom } from "@/lib/api/calendar";
import type { CalEvent, CalendarModel } from "./index-model";

export type StatusFilter = "conflict" | "warning" | "locked" | "partial" | "preoccupied" | "booking";

export interface CalendarFilters {
  buildings: string[];
  slots: number[];
  tags: string[];
  status: StatusFilter[];
  minCap: number;
  query: string;
  /** Day timeline "Şu an boş" */
  freeNow: boolean;
}

export const EMPTY_FILTERS: CalendarFilters = { buildings: [], slots: [], tags: [], status: [], minCap: 0, query: "", freeNow: false };

export const CAPACITY_BUCKETS = [30, 40, 58, 64, 72, 96, 120, 156] as const;

/** Turkish casefold + diacritic fold + no spaces. */
export function fold(text: string | null | undefined): string {
  return (text ?? "")
    .replace(/İ/g, "i")
    .replace(/I/g, "ı")
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ç/g, "c")
    .replace(/ö/g, "o")
    .replace(/ü/g, "u")
    .replace(/â/g, "a")
    .replace(/î/g, "i")
    .replace(/û/g, "u")
    .replace(/\s+/g, "");
}

export function activeFilterCount(f: CalendarFilters): number {
  return f.buildings.length + f.slots.length + f.tags.length + f.status.length + (f.minCap > 0 ? 1 : 0) + (f.query.trim() ? 1 : 0) + (f.freeNow ? 1 : 0);
}

export function roomPasses(f: CalendarFilters, r: IndexRoom): boolean {
  if (f.buildings.length && !f.buildings.includes(r.building)) return false;
  if (f.tags.length && !f.tags.some((t) => r.tags.includes(t))) return false;
  if (f.minCap > 0 && r.capacity < f.minCap) return false;
  return true;
}

export function eventPasses(f: CalendarFilters, e: CalEvent): boolean {
  if (f.slots.length && !f.slots.includes(e.a.slot)) return false;
  if (f.status.length) {
    const s = new Set<StatusFilter>();
    if (e.conflict) s.add("conflict");
    if (e.warning) s.add("warning");
    if (e.a.locked) s.add("locked");
    if (!f.status.some((x) => s.has(x))) return false;
  }
  const q = fold(f.query);
  if (q) {
    const hay = fold(`${e.a.label} ${e.a.code ?? ""} ${e.a.name ?? ""} ${e.a.prog ?? ""} ${e.a.instr.join(" ")}`);
    if (!hay.includes(q)) return false;
  }
  return true;
}

/** Does a query look like a room code ("A 204", "a204")? Then it filters rooms instead of chips. */
export function queryMatchesRoom(query: string, r: IndexRoom): boolean {
  const q = fold(query);
  return q.length > 0 && (fold(r.name) === q || fold(r.code) === q);
}

/**
 * One predicate for "does this chip show under these filters" (round-3 R1-S-26: the phone agenda ignored the filters,
 * the board applied them through its room columns): the room filters (building, tag, capacity, a room-code query) and
 * the event filters (faculty, status, a course / instructor query).
 */
export function eventFilter(model: Pick<CalendarModel, "rooms">, f: CalendarFilters): (e: CalEvent) => boolean {
  const roomQuery = f.query.trim() !== "" && model.rooms.some((r) => queryMatchesRoom(f.query, r));
  const roomFiltered = roomQuery || f.buildings.length > 0 || f.tags.length > 0 || f.minCap > 0;
  const rooms = roomFiltered ? new Set((roomQuery ? model.rooms.filter((r) => queryMatchesRoom(f.query, r)) : model.rooms).filter((r) => roomPasses(f, r)).map((r) => r.id)) : null;
  const ef = roomQuery ? { ...f, query: "" } : f;
  return (e) => (rooms === null || rooms.has(e.room)) && eventPasses(ef, e);
}

/**
 * Enter in the search (round-1 R1-S-26, round-3 #68): the chip to land on among the week's matches, chosen from the
 * model rather than the DOM - the day board shows one day and virtualises its room columns, so the match may not be
 * rendered yet. The current day's earliest class first, then the earliest of the week.
 */
export function searchTarget(events: readonly CalEvent[], day: number): CalEvent | null {
  if (!events.length) return null;
  const rank = (e: CalEvent) => (e.day === day ? 0 : 1);
  return [...events].sort((a, b) => rank(a) - rank(b) || a.day - b.day || a.sp - b.sp || a.room - b.room)[0] ?? null;
}
