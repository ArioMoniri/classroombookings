/**
 * W3-SLOT quick reserve (docs/design/v3/quick-reserve.md): pure, unit-tested pieces behind /reserve.
 * Step 1 "Ne zaman?" = a day chip + a slot in the administrator's unit (periods, or 15/30/60-minute blocks mapped onto
 * the periods) + a length; step 2 "Nerede?" = POST /rooms/find for exactly that span, ranked; step 3 books it.
 */
import type { BookingContext, DateInfo, Grid, GridPeriod } from "@/lib/api/crbs";
import type { FindQuery, FindRow } from "@/lib/api/wave1";
import { isSelectable } from "@/components/bookings/grid-model";
import { foldText } from "@/components/helper/intents";
import type { Ask, TimeWant } from "./reserve-text";
import { blockStarts, coverPeriods, lengthOptions, minutes, periodVisible, type SlotDisplay } from "@/components/bookings/slot-display";

export interface DayChip {
  date: string;
  kind: "today" | "tomorrow" | "day";
  closed: boolean;
  holiday: string | null;
  reason: string | null;
  /** #276: the server's words for a closed day (a blackout, an exam week) */
  why?: DateInfo["closed"];
}

/** ISO weekdays (1 = Monday) the schedule has periods on, from the periods' `days`; null when unknown. */
export function schoolWeekdays(periods: readonly Pick<GridPeriod, "days">[]): ReadonlySet<number> | null {
  const days = new Set(periods.flatMap((p) => p.days ?? []));
  return days.size ? days : null;
}

/** Today, tomorrow and the next school days from `today` (`count` chips). A closed weekday stays, disabled with its
 *  reason (it explains the week); a closed weekend day, and any day the schedule has no periods on, is left out. */
export function dayChips(dates: readonly DateInfo[], today: string, count = 7, school: ReadonlySet<number> | null = null): DayChip[] {
  const out: DayChip[] = [];
  const tomorrow = addDay(today, 1);
  for (const d of [...dates].filter((x) => x.date >= today).sort((a, b) => a.date.localeCompare(b.date))) {
    const weekend = d.weekday === 6 || d.weekday === 7;
    if (!d.open && weekend && !d.holiday) continue;
    if (school && !school.has(d.weekday)) continue;
    out.push({ date: d.date, kind: d.date === today ? "today" : d.date === tomorrow ? "tomorrow" : "day", closed: !d.open || !!d.holiday, holiday: d.holiday ?? null, reason: d.reason ?? null, ...(d.closed ? { why: d.closed } : {}) });
    // #276: a run of closed days (a blackout week) never fills the row: the last chip is the first day one can book on
    if (out.length > count) out.splice(count - 1, 1);
    if (out.length >= count && out.some((c) => !c.closed)) break;
  }
  return out;
}

export function addDay(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export interface SlotOption {
  /** stable key: p<period id> or b<HH:MM> */
  key: string;
  /** the period the slot starts in */
  periodId: number;
  /** HH:MM the slot starts */
  time: string;
  /** no room in the grid is free then (only claimed when the grid holds every room) */
  full: boolean;
  /** #277: a booking rule closes this time in every room; it is not "full", and waiting would not help */
  blocked?: boolean;
}

export interface Now {
  date: string;
  time: string;
}

/**
 * The day's slot choices in the administrator's unit: visible periods (or block starts inside them) that have not
 * started yet. `allRooms`: the grid lists every room the user may book, so "no free room" can be said ("Dolu").
 */
export function slotOptions(grid: Grid, sd: SlotDisplay, now: Now | undefined, allRooms: boolean): SlotOption[] {
  const weekday = grid.dates.find((d) => d.date === grid.date)?.weekday;
  const visible = grid.periods.filter((p) => periodVisible(p, sd) && (!weekday || !p.days?.length || p.days.includes(weekday)));
  const isToday = !!now && now.date === grid.date;
  const pastOk = (periodId: number) => grid.slots.some((s) => s.period_id === periodId && s.date === grid.date && s.past && isSelectable(s));
  const freeIn = (periodId: number) => grid.slots.some((s) => s.period_id === periodId && s.date === grid.date && isSelectable(s));
  const ruled = new Set((grid.rules ?? []).filter((r) => r.everywhere && r.date === grid.date).flatMap((r) => r.period_ids));
  const started = (time: string, periodId: number) => isToday && minutes(time) < minutes(now!.time) && !pastOk(periodId);
  const raw = sd.unit === "blocks" ? blockStarts(visible, sd).map((b) => ({ key: `b${b.time}`, periodId: b.periodId, time: b.time })) : [...visible].sort((a, b) => minutes(a.time_start) - minutes(b.time_start)).map((p) => ({ key: `p${p.id}`, periodId: p.id, time: p.time_start.slice(0, 5) }));
  return raw.filter((o) => !started(o.time, o.periodId)).map((o) => {
    // the server looked at every block's rooms for the rule, so this needs no whole-building grid
    const blocked = ruled.has(o.periodId);
    return { ...o, full: blocked || (allRooms && !freeIn(o.periodId)), ...(blocked ? { blocked } : {}) };
  });
}

export function defaultSlot(options: readonly SlotOption[]): SlotOption | null {
  return options.find((o) => !o.full) ?? null;
}

function consecutive(periods: readonly GridPeriod[], startId: number): GridPeriod[] {
  const sorted = [...periods].sort((a, b) => minutes(a.time_start) - minutes(b.time_start));
  const i = sorted.findIndex((p) => p.id === startId);
  if (i < 0) return [];
  const out = [sorted[i]!];
  for (let k = i + 1; k < sorted.length; k++) {
    if (minutes(sorted[k]!.time_start) - minutes(out[out.length - 1]!.time_end) > 20) break;
    out.push(sorted[k]!);
  }
  return out;
}

/** The whole periods a choice of `length` units covers (bookings stay per period), or null when it does not fit. */
export function spanFor(visible: readonly GridPeriod[], slot: SlotOption, length: number, sd: SlotDisplay): GridPeriod[] | null {
  if (sd.unit === "blocks") return coverPeriods(visible, slot.time, length * sd.block_minutes);
  const run = consecutive(visible, slot.periodId);
  return run.length >= length ? run.slice(0, length) : null;
}

/** Lengths (in the unit) offered for a start: the administrator's range, cut to what still fits that day. */
export function lengthChoices(visible: readonly GridPeriod[], slot: SlotOption, sd: SlotDisplay): number[] {
  return lengthOptions(sd, 64).filter((n) => spanFor(visible, slot, n, sd) !== null);
}

export interface WantedSlot {
  slot: SlotOption | null;
  /** the length asked for, in the unit; null: none asked, or none of the lengths on offer */
  length: number | null;
  /** outside: no lesson then · started: already begun · full: no room free · length: longer (or shorter) than quick reserve offers */
  problem: "outside" | "started" | "full" | "length" | null;
}

/**
 * W3E-16: what was said about the time ("14:00-16:00", "3. ders", "2 saat") on the chosen day's own slots. The clock
 * rule is the backend's for bookings and find-room (`normalize.time_range_to_periods`): the start is the period it falls
 * in, or the next one when it falls in a break, and every period the span touches counts. `picked` is a slot the person
 * tapped: only a length still applies to it. A slot that cannot be booked is not replaced by another one.
 */
export function wantedSlot(want: TimeWant, options: readonly SlotOption[], visible: readonly GridPeriod[], sd: SlotDisplay, weekday?: number, picked?: SlotOption | null): WantedSlot {
  const day = visible.filter((p) => !weekday || !p.days?.length || p.days.includes(weekday)).sort((a, b) => minutes(a.time_start) - minutes(b.time_start));
  const none = (problem: WantedSlot["problem"]): WantedSlot => ({ slot: null, length: null, problem });
  const placed = !picked && (want.start !== undefined || want.period !== undefined);
  let slot = picked ?? null;
  let from = -1;
  if (placed) {
    const s = want.start ? minutes(want.start) : 0;
    from = want.period !== undefined ? day.findIndex((p) => p.start_period <= want.period! && want.period! <= p.end_period) : s < minutes(day[0]?.time_start ?? "24:00") ? -1 : day.findIndex((p) => minutes(p.time_end) > s);
    const p = day[from];
    if (!p) return none("outside");
    const inside = options.filter((o) => o.periodId === p.id);
    slot = (sd.unit === "blocks" && want.start ? inside.filter((o) => minutes(o.time) <= Math.max(s, minutes(p.time_start))).at(-1) : inside[0]) ?? null;
    if (!slot) return none("started");
  } else if (!slot) slot = defaultSlot(options);
  if (!slot) return none(null);
  const full = placed && slot.full ? "full" : null; // it stays chosen: step 2 offers to wait for it (W3E-23)
  const begin = minutes(slot.time);
  if (from < 0) from = day.findIndex((p) => p.id === slot.periodId);
  // the last period the span touches
  let last = from;
  let until: number | null = null;
  if (placed && want.end) until = minutes(want.end);
  else if (placed && want.lastPeriod !== undefined) last = Math.max(from, day.findIndex((p) => p.start_period <= want.lastPeriod! && want.lastPeriod! <= p.end_period));
  else if (want.periods) last = from + want.periods - 1;
  else if (want.minutes) {
    // "2 saat" is two lessons with their breaks: counted in lessons, not cut at the clock
    const pitch = day[from + 1] ? minutes(day[from + 1]!.time_start) - minutes(day[from]!.time_start) : 0;
    if (sd.unit === "blocks") until = begin + want.minutes;
    else last = from + Math.max(1, Math.round(want.minutes / (want.minutes % 60 && pitch > 0 && pitch <= 90 ? pitch : 60))) - 1;
  } else return { slot, length: null, problem: full };
  let length: number;
  if (sd.unit === "blocks") {
    const end = until ?? (day[last] ? minutes(day[last]!.time_end) : Infinity);
    length = Math.ceil((end - begin) / sd.block_minutes);
  } else {
    if (until !== null) last = Math.max(from, day.filter((p) => minutes(p.time_start) < until!).length - 1);
    length = last - from + 1;
  }
  return lengthChoices(visible, slot, sd).includes(length) ? { slot, length, problem: full } : { slot, length: null, problem: full ?? "length" };
}

/** The free slots a question about the hour offers: the readings that exist on this day, or the first ones in a window. */
export function hourChoices(ask: Ask, options: readonly SlotOption[], visible: readonly GridPeriod[], sd: SlotDisplay, weekday?: number, count = 4): TimeWant[] {
  if (ask.window) {
    const { from, to } = ask.window;
    return options.filter((o) => !o.full && o.time >= from && o.time < to).slice(0, count).map((o) => ({ start: o.time }));
  }
  return ask.options.flatMap((o) => (o.time && (options.length ? wantedSlot(o.time, options, visible, sd, weekday).slot : (o.time.start ?? "12:00") >= "07:00") ? [o.time] : []));
}

/** "A 204" = "a204" = "A-204" */
export const roomKey = (text: string) => foldText(text).replace(/[^a-z0-9]/g, "");

/** POST /rooms/find for one date and exactly the span (grid period numbers), bookable rooms only, no alternatives. */
export function findQuery(q: { date: string; termId?: number; span: readonly GridPeriod[]; headcount: number; features: readonly number[]; buildings?: readonly string[] }): FindQuery {
  const first = q.span[0]!;
  const last = q.span[q.span.length - 1]!;
  return {
    term_id: q.termId,
    date: q.date,
    start: first.start_period,
    duration_periods: last.end_period - first.start_period + 1,
    headcount: q.headcount,
    features: q.features.map((field) => ({ field })),
    ...(q.buildings?.length ? { buildings: [...q.buildings] } : {}),
    include_busy: false,
    include_requestable: true,
    flex: { periods: 0 },
    limit: 60,
    usual: true,
  };
}

export type RoomAction = "book" | "request" | "mine";

export function roomAction(r: FindRow): RoomAction {
  if (r.status === "mine_pending") return "mine";
  return r.action === "request" ? "request" : "book";
}

/** Every room one could still choose goes through approval: "Request" is true before a room is chosen. */
export function allNeedRequest(rows: readonly FindRow[]): boolean {
  const open = rows.map(roomAction).filter((a) => a !== "mine");
  return open.length > 0 && open.every((a) => a === "request");
}

const ACTION_RANK: Record<RoomAction, number> = { book: 0, request: 1, mine: 2 };

/**
 * The short ranked list (quick-reserve.md §4.3): rows one can book or request (and the caller's own waiting request,
 * marked), server fit score first, then rooms used in the last 60 days, direct before "Talep", smaller room, code.
 * `fit.score` is a penalty (find_room.py: wasted seats + 0.15 per surplus tag; the backend sorts it ascending), so the
 * lowest score, the smallest adequate room, leads (#12, PER-F13: sorted descending, the roomiest room came first).
 */
export function rankRooms(rows: readonly FindRow[], recent: ReadonlySet<number>): FindRow[] {
  return rows
    .filter((r) => r.status === "mine_pending" || r.action === "book" || r.action === "request")
    .map((r, i) => ({ r, i }))
    .sort((a, b) => {
      const s = (a.r.fit?.score ?? 0) - (b.r.fit?.score ?? 0);
      if (Math.abs(s) > 1e-9) return s;
      const rec = Number(recent.has(b.r.room_id)) - Number(recent.has(a.r.room_id));
      if (rec) return rec;
      const act = ACTION_RANK[roomAction(a.r)] - ACTION_RANK[roomAction(b.r)];
      if (act) return act;
      const cap = (a.r.capacity ?? 9999) - (b.r.capacity ?? 9999);
      if (cap) return cap;
      return a.r.code.localeCompare(b.r.code, "tr") || a.i - b.i;
    })
    .map((x) => x.r);
}

/**
 * W3E-15 "Genellikle kullandığınız": the person's usual rooms (the backend names them, from their own bookings, and only
 * when free now) move to the top of the list, most used first; the rest keeps its order. No room is listed twice.
 */
export function splitUsual(rooms: readonly FindRow[], usual: readonly number[]): { usual: FindRow[]; rest: FindRow[] } {
  const top = usual.flatMap((id) => rooms.filter((r) => r.room_id === id && roomAction(r) !== "mine"));
  return { usual: top, rest: rooms.filter((r) => !top.includes(r)) };
}

const isWeekend = (iso: string) => [0, 6].includes(new Date(`${iso}T12:00:00Z`).getUTCDay());

/**
 * The day whose grid tells the schedule's periods: the Monday–Friday on or after `iso` (a weekday's day grid lists the
 * periods with their `days`). #152: always a day of the term, because the grid answers 409 for any other: on the term's
 * last weekend it is the Friday before, and before the term starts its first weekday.
 */
export function scheduleDay(iso: string, term?: Pick<BookingSession, "start" | "end"> | null): string {
  let d = term && iso < term.start ? term.start : term && iso > term.end ? term.end : iso;
  while (isWeekend(d)) d = addDay(d, 1);
  if (term && d > term.end) {
    d = term.end;
    while (isWeekend(d)) d = addDay(d, -1);
  }
  return d;
}

/** One term of `/bookings/context` (`sessions`). */
export type BookingSession = BookingContext["sessions"][number];

/** The term step 1 works in: `base` while it covers the chosen day (or no day is chosen), else the open term that does. */
export function termForDay(sessions: readonly Pick<BookingSession, "id" | "start" | "end" | "is_selectable">[], base: number | undefined, day: string | null): number | undefined {
  const covers = (s: Pick<BookingSession, "start" | "end">) => !!day && s.start <= day && day <= s.end;
  const own = sessions.find((s) => s.id === base);
  if (!day || !own || covers(own)) return base;
  return sessions.find((s) => s.is_selectable && covers(s))?.id ?? base;
}

/** The first term open for bookings that starts after `term` ends. */
export function nextTerm(sessions: readonly BookingSession[], term: BookingSession): BookingSession | null {
  return sessions.filter((s) => s.is_selectable && s.start > term.end).sort((a, b) => a.start.localeCompare(b.start))[0] ?? null;
}

/** The last day of the term's list one can book on (open, no holiday, a day the schedule has periods on). */
export function lastSchoolDay(dates: readonly DateInfo[], school: ReadonlySet<number> | null): string | null {
  return dates.reduce<string | null>((last, d) => (d.open && !d.holiday && (!school || school.has(d.weekday)) && (!last || d.date > last) ? d.date : last), null);
}

// ---- the "Bugün" strip (ia-simplify-2026-12.md §4.4): today's own classes and bookings, and the next slot that is
// free for this person, so the home screen answers "what is on today, when can I grab a room" with no new endpoint.

/** one class of `GET /me/classes/week` (the fields the strip reads) */
export interface TodayClass {
  uid: string;
  date: string;
  start: string;
  end: string;
  codes: readonly string[];
  section?: string | null;
  rooms: readonly string[];
}

/** one own booking of `GET /bookings/mine` (the fields the strip reads) */
export interface TodayBooking {
  id: number;
  date: string;
  status: string;
  time_start?: string | null;
  time_end?: string | null;
  period_name?: string | null;
  room_name: string;
}

export interface TodayRow {
  key: string;
  kind: "class" | "booking";
  /** HH:MM; a booking without times keeps its period name in `start` and an empty `end` */
  start: string;
  end: string;
  /** course codes ("PSY 278", with the section when there is one), or empty for a booking */
  title: string;
  room: string | null;
  /** a booking that still waits for an approver */
  pending: boolean;
}

/** Today's rows, classes and live bookings together, by start time. Cancelled bookings and other days are left out. */
export function todayRows(today: string, classes: readonly TodayClass[] | undefined, bookings: readonly TodayBooking[] | undefined): TodayRow[] {
  const out: TodayRow[] = [];
  for (const c of classes ?? []) {
    if (c.date !== today) continue;
    out.push({ key: `c${c.uid}`, kind: "class", start: c.start.slice(0, 5), end: c.end.slice(0, 5), title: `${c.codes.join(" / ")}${c.section ? ` (${c.section})` : ""}`, room: c.rooms.length ? c.rooms.join(", ") : null, pending: false });
  }
  for (const b of bookings ?? []) {
    if (b.date !== today || b.status === "CANCELLED") continue;
    out.push({ key: `b${b.id}`, kind: "booking", start: (b.time_start ?? b.period_name ?? "").slice(0, 5), end: (b.time_end ?? "").slice(0, 5), title: "", room: b.room_name, pending: b.status === "PENDING" });
  }
  return out.sort((a, b) => a.start.localeCompare(b.start) || a.kind.localeCompare(b.kind));
}

/** The first slot of the day that has a free room and does not start inside one of my own rows. */
export function nextFreeSlot(options: readonly SlotOption[], rows: readonly TodayRow[]): SlotOption | null {
  const busy = (time: string) => rows.some((r) => r.end && r.start <= time && time < r.end);
  return options.find((o) => !o.full && !busy(o.time)) ?? null;
}
