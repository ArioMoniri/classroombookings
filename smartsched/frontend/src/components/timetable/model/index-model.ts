/**
 * The client-side calendar index (calendar.md §13): built once per run from `GET /runs/{id}/calendar-index`
 * and shared by every lens, the drag checks, the heat and compare. A lens or week switch is a lookup, never a
 * refetch. Week sets are 32-bit masks so overlap tests are a single AND.
 */
import type { CalendarIndex, IndexAssignment, IndexBlock, IndexBooking, IndexHoliday, IndexRoom, IndexUnplaced } from "@/lib/api/calendar";

export type WeekMask = number;

export function maskOf(weeks: readonly number[]): WeekMask {
  let m = 0;
  for (const w of weeks) if (w >= 1 && w <= 31) m |= 1 << (w - 1);
  return m >>> 0;
}

export function weeksOfMask(mask: WeekMask): number[] {
  const out: number[] = [];
  for (let w = 1; w <= 31; w++) if (mask & (1 << (w - 1))) out.push(w);
  return out;
}

export function hasWeek(mask: WeekMask, week: number): boolean {
  return week >= 1 && week <= 31 && (mask & (1 << (week - 1))) !== 0;
}

/** One chip: an assignment in one of its rooms (multi-room exams render one chip per room). */
export interface CalEvent {
  key: string;
  a: IndexAssignment;
  room: number;
  day: number;
  sp: number;
  ep: number;
  mask: WeekMask;
  /** cohort key "programme:year" when known */
  cohort: string | null;
  conflict: boolean;
  warning: boolean;
}

export interface CalBlock {
  key: string;
  b: IndexBlock;
  room: number;
  day: number;
  sp: number;
  ep: number;
  mask: WeekMask;
}

export interface CalBooking {
  key: string;
  bk: IndexBooking;
  room: number;
  day: number;
  sp: number;
  ep: number;
  mask: WeekMask;
}

export interface CalendarModel {
  index: CalendarIndex;
  exam: boolean;
  rooms: IndexRoom[];
  roomById: Map<number, IndexRoom>;
  buildings: string[];
  weeks: number[];
  allMask: WeekMask;
  events: CalEvent[];
  eventByAid: Map<number, CalEvent[]>;
  blocks: CalBlock[];
  bookings: CalBooking[];
  /** "room:day" → events / blocks / bookings over all weeks */
  byRoomDay: Map<string, CalEvent[]>;
  blocksByRoomDay: Map<string, CalBlock[]>;
  bookingsByRoomDay: Map<string, CalBooking[]>;
  /** "instructorId:day" and "cohort:day" → events (instructor / cohort clash checks) */
  byInstructorDay: Map<string, CalEvent[]>;
  byCohortDay: Map<string, CalEvent[]>;
  unplaced: IndexUnplaced[];
  /** "week:day" → the closed day (ADM-002), and per weekday (1–7) the weeks it is closed in */
  closed: Map<string, IndexHoliday>;
  closedByDay: WeekMask[];
}

/** "programme:year" of every class year the row belongs to (a section can be shared by several years). */
export function cohortKeys(a: Pick<IndexAssignment, "prog_id" | "year" | "years">): string[] {
  const years = a.years?.length ? a.years : a.year ? [a.year] : [];
  return a.prog_id ? [...new Set(years)].map((y) => `${a.prog_id}:${y}`) : [];
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

export function roomCap(model: Pick<CalendarModel, "exam">, room: IndexRoom | undefined): number {
  if (!room) return 0;
  return model.exam ? room.exam_capacity || room.capacity : room.capacity;
}

/**
 * The seats an event's students have. An imported exam board has one row per room, so an exam in several rooms has more
 * seats than the room of the row; the server sends the sum of them all in `cap` (#329: 58 students in two rooms of 30
 * read "58/30").
 */
export function seatsFor(model: Pick<CalendarModel, "exam" | "roomById">, e: Pick<CalEvent, "a" | "room">): number {
  // a class taught in several rooms at once lists them all on its one row: 90 students in two rooms of 58 are not "90/58"
  const ids = e.a.rooms.length > 1 && e.a.rooms.includes(e.room) ? e.a.rooms : [e.room];
  const own = ids.reduce((n, id) => n + roomCap(model, model.roomById.get(id)), 0);
  return model.exam ? Math.max(own, e.a.cap ?? 0) : own;
}

/** The rooms an event's students sit in: its own, and for an exam those of its other rows at that time (see seatsFor). */
export function roomsFor(model: Pick<CalendarModel, "exam" | "events">, e: CalEvent): number[] {
  const { ex } = e.a;
  if (!model.exam || !ex) return e.a.rooms;
  const same = model.events.filter((o) => o.a.ex === ex && o.day === e.day && (o.mask & e.mask) !== 0 && o.sp <= e.ep && e.sp <= o.ep);
  return [...new Set([...e.a.rooms, ...same.flatMap((o) => o.a.rooms)])];
}

/** The rooms' own seats and exam seats, summed (a multi-room exam): the inspector shows both (owner report 2026-11-02). */
export function roomSeats(model: Pick<CalendarModel, "roomById">, ids: readonly number[]): { capacity: number; exam: number } {
  let capacity = 0;
  let exam = 0;
  for (const id of ids) {
    const r = model.roomById.get(id);
    if (!r) continue;
    capacity += r.capacity;
    exam += r.exam_capacity;
  }
  return { capacity, exam };
}

/** The students in the room: every programme of a joint lecture sits in the same seats (BME 102: 150 + 25). */
export function seated(a: { size: number; joint_size?: number }): number {
  return a.joint_size || a.size;
}

export function isConflictReason(r: string): boolean {
  return r.startsWith("room overlap") || r.startsWith("block") || r.startsWith("seats");
}

/**
 * `prev`: the model built from the previous index of the same run. Events of assignments whose object is
 * unchanged (patchIndex and TanStack structural sharing keep them) are reused, so memoised chips skip the
 * re-render after a move (motion audit T3).
 */
export function buildModel(index: CalendarIndex, prev?: CalendarModel | null): CalendarModel {
  const exam = index.run.kind === "EXAM";
  const weeks = index.weeks.length ? index.weeks.map((w) => w.index) : Array.from({ length: 14 }, (_, i) => i + 1);
  const allMask = maskOf(weeks);
  const roomById = new Map(index.rooms.map((r) => [r.id, r]));
  const buildings = [...new Set(index.rooms.map((r) => r.building))].sort((a, b) => a.localeCompare(b, "tr"));
  const events: CalEvent[] = [];
  const eventByAid = new Map<number, CalEvent[]>();
  const byRoomDay = new Map<string, CalEvent[]>();
  const byInstructorDay = new Map<string, CalEvent[]>();
  const byCohortDay = new Map<string, CalEvent[]>();
  const reuse = prev && prev.allMask === allMask && prev.index.run.id === index.run.id ? prev.eventByAid : null;
  for (const a of index.assignments) {
    const kept = reuse?.get(a.id);
    if (kept && kept[0]?.a === a) {
      for (const ev of kept) {
        events.push(ev);
        push(eventByAid, a.id, ev);
        push(byRoomDay, `${ev.room}:${a.day}`, ev);
      }
      for (const i of a.instr_ids) push(byInstructorDay, `${i}:${a.day}`, kept[0]);
      for (const c of cohortKeys(a)) push(byCohortDay, `${c}:${a.day}`, kept[0]);
      continue;
    }
    const mask = a.weeks.length ? maskOf(a.weeks) : allMask;
    const cohort = a.prog_id && a.year ? `${a.prog_id}:${a.year}` : null;
    const conflict = a.reasons.some(isConflictReason);
    const warning = !conflict && a.reasons.some((r) => r.startsWith("capacity"));
    for (const room of a.rooms.length ? a.rooms : [0]) {
      const ev: CalEvent = { key: `${a.id}:${room}`, a, room, day: a.day, sp: a.sp, ep: a.ep, mask, cohort, conflict, warning };
      events.push(ev);
      push(eventByAid, a.id, ev);
      push(byRoomDay, `${room}:${a.day}`, ev);
    }
    const first = eventByAid.get(a.id)?.[0];
    if (!first) continue;
    for (const i of a.instr_ids) push(byInstructorDay, `${i}:${a.day}`, first);
    for (const c of cohortKeys(a)) push(byCohortDay, `${c}:${a.day}`, first);
  }
  const blocks: CalBlock[] = index.blocks.map((b) => ({ key: `b${b.id}`, b, room: b.room, day: b.day, sp: b.sp, ep: b.ep, mask: b.weeks.length ? maskOf(b.weeks) : allMask }));
  const blocksByRoomDay = new Map<string, CalBlock[]>();
  for (const b of blocks) push(blocksByRoomDay, `${b.room}:${b.day}`, b);
  const bookings: CalBooking[] = index.bookings.map((bk) => ({ key: `k${bk.id}`, bk, room: bk.room, day: bk.day, sp: bk.sp, ep: bk.ep, mask: bk.week ? maskOf([bk.week]) : 0 }));
  const bookingsByRoomDay = new Map<string, CalBooking[]>();
  for (const b of bookings) push(bookingsByRoomDay, `${b.room}:${b.day}`, b);
  const closed = new Map((index.holidays ?? []).map((h) => [`${h.week}:${h.day}`, h]));
  const closedByDay: WeekMask[] = Array.from({ length: 8 }, () => 0);
  for (const h of closed.values()) closedByDay[h.day] = ((closedByDay[h.day] ?? 0) | maskOf([h.week])) >>> 0;
  return {
    index,
    exam,
    rooms: index.rooms,
    roomById,
    buildings,
    weeks,
    allMask,
    events,
    eventByAid,
    blocks,
    bookings,
    byRoomDay,
    blocksByRoomDay,
    bookingsByRoomDay,
    byInstructorDay,
    byCohortDay,
    unplaced: index.unplaced,
    closed,
    closedByDay,
  };
}

/** The holiday on this day of this week, else null. */
export function closedDay(model: Pick<CalendarModel, "closed">, week: number, day: number): IndexHoliday | null {
  return model.closed.get(`${week}:${day}`) ?? null;
}

/** Every week of `mask` is closed on `day`: nothing can be put there. */
export function allClosed(model: Pick<CalendarModel, "closedByDay">, mask: WeekMask, day: number): boolean {
  return mask !== 0 && (mask & ~(model.closedByDay[day] ?? 0)) === 0;
}

/** The weeks a placement really meets: not on a holiday, unless an administrator put it there. Exams stay. */
export function meetingMask(model: Pick<CalendarModel, "exam" | "closed" | "closedByDay">, e: Pick<CalEvent, "a" | "day" | "mask">): WeekMask {
  const off = e.mask & (model.closedByDay[e.day] ?? 0);
  if (model.exam || !off) return e.mask;
  const kept = maskOf(weeksOfMask(off).filter((w) => closedDay(model, w, e.day)?.kept.includes(e.a.id)));
  return ((e.mask & ~off) | kept) >>> 0;
}

/**
 * The weekly series a chip belongs to, the way the server groups a move (`calendar_views.weekly_series`, round-3
 * #67): rows of the same request (or label + code), day, span and rooms. A board import keeps one row per week, so
 * the chip's own mask is one week while the series spans the term; a solver row is its own series.
 */
export function seriesOf(model: Pick<CalendarModel, "byRoomDay">, ev: CalEvent): CalEvent[] {
  const rooms = [...ev.a.rooms].sort((a, b) => a - b).join(",");
  const byRequest = ev.a.mr != null || ev.a.ex != null;
  const same = (o: CalEvent) =>
    o.day === ev.day &&
    o.sp === ev.sp &&
    o.ep === ev.ep &&
    [...o.a.rooms].sort((a, b) => a - b).join(",") === rooms &&
    (byRequest ? o.a.mr === ev.a.mr && o.a.ex === ev.a.ex : o.a.label === ev.a.label && (o.a.code ?? "") === (ev.a.code ?? ""));
  const list = (model.byRoomDay.get(`${ev.room}:${ev.day}`) ?? []).filter(same);
  return list.length ? list : [ev];
}

/** Union of the series' week masks: what "Tüm haftalar" moves. */
export function seriesMask(model: Pick<CalendarModel, "byRoomDay">, ev: CalEvent): WeekMask {
  let m = 0;
  for (const o of seriesOf(model, ev)) m |= o.mask;
  return m >>> 0;
}

export function seriesWeeks(model: Pick<CalendarModel, "byRoomDay">, ev: CalEvent): number[] {
  return weeksOfMask(seriesMask(model, ev));
}

/** Events of one week (and optional day) after filters: the per-lens visible set. */
export function eventsOf(model: CalendarModel, week: number, day?: number, keep?: (e: CalEvent) => boolean): CalEvent[] {
  const bit = week >= 1 && week <= 31 ? 1 << (week - 1) : 0;
  return model.events.filter((e) => (e.mask & bit) !== 0 && (day === undefined || e.day === day) && (!keep || keep(e)));
}

/**
 * What the header of a subject's week says: any class of the subject (its name, also in a week without one) and how many
 * different classes run in `week`. Round 16: counted over every week it said "5 ders" above a week of four.
 */
export function subjectWeek(model: CalendarModel, week: number, keep: (e: CalEvent) => boolean): { any: CalEvent | undefined; n: number } {
  return { any: model.events.find(keep), n: new Set(eventsOf(model, week, undefined, keep).map((e) => e.a.id)).size };
}

export function blocksOf(model: CalendarModel, week: number, day?: number): CalBlock[] {
  const bit = week >= 1 && week <= 31 ? 1 << (week - 1) : 0;
  return model.blocks.filter((b) => (b.mask & bit) !== 0 && (day === undefined || b.day === day));
}

export function bookingsOf(model: CalendarModel, week: number, day?: number): CalBooking[] {
  const bit = week >= 1 && week <= 31 ? 1 << (week - 1) : 0;
  return model.bookings.filter((b) => (b.mask & bit) !== 0 && (day === undefined || b.day === day));
}

/** Term-long blocks (same room/day/span in ≥ 10 weeks) summarised once for the all-day band (§7.5). */
export function termLongBlocks(model: CalendarModel, day: number): { room: number; label: string; sp: number; ep: number; weeks: number }[] {
  const out = new Map<string, { room: number; label: string; sp: number; ep: number; weeks: number }>();
  for (const b of model.blocks) {
    if (b.day !== day) continue;
    const n = weeksOfMask(b.mask).length;
    if (n < 10) continue;
    const k = `${b.room}:${b.b.label}:${b.sp}:${b.ep}`;
    if (!out.has(k)) out.set(k, { room: b.room, label: b.b.label, sp: b.sp, ep: b.ep, weeks: n });
  }
  return [...out.values()];
}
