/**
 * Live conflict preview (calendar.md §9.2): a pure, < 1 ms check of one target slot against the index,
 * mirroring the server's rules in app/services/calendar_views.py `check_candidate` (same codes, same
 * TR/EN sentences), so the preview and the committed result agree.
 */
import { PERIODS, PERIODS_PER_DAY } from "@/lib/time";
import type { IndexRoom, Text2 } from "@/lib/api/calendar";
import { isUnnamedHoliday } from "@/lib/holiday";
import { allClosed, closedDay, cohortKeys, roomCap, roomsFor, seriesOf, weeksOfMask, type CalEvent, type CalendarModel, type WeekMask } from "./index-model";
import { dayEnd, dayStart, transition, transitionPeriod } from "./periods";

export type Severity = "hard" | "soft";
export interface CheckIssue {
  code: string;
  severity: Severity;
  text: Text2;
  withKey?: string;
  withAid?: number;
}

export interface MoveTarget {
  room: number;
  day: number;
  sp: number;
  ep: number;
  /** weeks the move applies to (mask); defaults to the moving event's weeks */
  mask?: WeekMask;
  /** a drop: `mask` is the week on screen, but the move starts out with every week of the row (`initialScope`), so a
   * holiday is a conflict only when it takes all of those */
  open?: boolean;
}

export interface CheckResult {
  ok: boolean;
  hard: CheckIssue[];
  soft: CheckIssue[];
  /** chip keys to ring red while hovering (culprits) */
  culprits: string[];
}

/** same code and sentence as the server's `app/services/exam_time.py` */
export const EXAM_TIME = "exam_time";
const EXAM_TIME_TEXT: Text2 = {
  tr: "Bu sınavın gününü ve saatini üniversite belirledi. Değiştirirseniz öğrencilere ve gözetmenlere haber verilmesi gerekir.",
  en: "The university set the day and hour of this exam. If you change them, the students and invigilators must be told.",
};

const DAY_TR = ["", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
const DAY_EN = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function spanText(sp: number, ep: number): string {
  const a = PERIODS[Math.min(PERIODS_PER_DAY, Math.max(1, sp)) - 1];
  const b = PERIODS[Math.min(PERIODS_PER_DAY, Math.max(1, ep)) - 1];
  return `${a.start}–${b.end}`;
}

export function whenText(day: number, sp: number, ep: number): Text2 {
  return { tr: `${DAY_TR[day] ?? day} ${spanText(sp, ep)}`, en: `${DAY_EN[day] ?? day} ${spanText(sp, ep)}` };
}

const overlap = (a0: number, a1: number, b0: number, b1: number) => a0 <= b1 && b0 <= a1;

/**
 * ADM-002, as `closed_days.move_issue` on the server: a move whose every week is closed on `day` is a conflict; a move
 * of several weeks goes through and names the dates the class then skips.
 */
export function holidayIssue(model: Pick<CalendarModel, "closed" | "closedByDay">, mask: WeekMask, day: number): CheckIssue | null {
  const hits = weeksOfMask(mask & (model.closedByDay[day] ?? 0)).map((w) => closedDay(model, w, day)!);
  if (!hits.length) return null;
  const dates = hits.slice(0, 3).map((h) => `${h.date.split("-").reverse().join(".")}${isUnnamedHoliday(h.name) ? "" : ` (${h.name})`}`).join(", ") + (hits.length > 3 ? ` +${hits.length - 3}` : "");
  const be = hits.length === 1 ? "is a holiday" : "are holidays";
  if (allClosed(model, mask, day)) return { code: "holiday", severity: "hard", text: { tr: `${dates} tatil: tatil gününe taşınamaz`, en: `${dates} ${be}: nothing can be moved onto a holiday` } };
  return { code: "holiday", severity: "soft", text: { tr: `${dates} tatil: bu tarihte ders yapılmaz, öteki haftalar taşınır`, en: `${dates} ${be}: no class then, the other weeks move` } };
}

/**
 * The rooms a class sits in after a move to `room`, as the server resolves `keep_rooms` (#396): one of its own rooms
 * means that it keeps them all, another room takes the whole class.
 */
export function keptRooms(a: { rooms: readonly number[] }, room: number): readonly number[] {
  return a.rooms.includes(room) ? a.rooms : [room];
}

/** The rooms the exam's other board rows hold at the target time (an imported exam board has a row per room): they stay
 * where they are and seat their share of the students. */
function roomsBeside(model: CalendarModel, moving: CalEvent, target: MoveTarget, mask: WeekMask, self: ReadonlySet<number>, own: readonly number[]): number[] {
  const { ex } = moving.a;
  if (!model.exam || !ex) return [];
  const rows = model.events.filter((o) => o.a.ex === ex && !self.has(o.a.id) && o.day === target.day && (o.mask & mask) !== 0 && overlap(target.sp, target.ep, o.sp, o.ep));
  return [...new Set(rows.flatMap((o) => o.a.rooms))].filter((r) => !own.includes(r));
}

/** Check placing the assignment(s) of `moving` at `target`. `ignore` = assignment ids that move in the same gesture. */
function checkOne(model: CalendarModel, moving: CalEvent, target: MoveTarget, ignore: ReadonlySet<number>, size: number): CheckResult {
  const hard: CheckIssue[] = [];
  const soft: CheckIssue[] = [];
  const culprits: string[] = [];
  const a = moving.a;
  const mask = target.mask ?? moving.mask;
  const self = new Set<number>([a.id, ...ignore]);
  if (target.sp < 1 || target.ep > PERIODS_PER_DAY || target.sp > target.ep || target.day < 1 || target.day > 7) {
    const [from, to] = [dayStart(), dayEnd()];
    hard.push({ code: "out_of_range", severity: "hard", text: { tr: `Ders saati ${from}–${to} aralığının dışına taşıyor`, en: `The span leaves the ${from}–${to} day` } });
    return { ok: false, hard, soft, culprits };
  }
  // another room or hour on the day it already sits on is no move onto the holiday
  const holiday = target.day === moving.day ? null : holidayIssue(model, target.open ? moving.mask : mask, target.day);
  if (holiday) (holiday.severity === "hard" ? hard : soft).push(holiday);
  // FL-R14-ADM-001: the university sets the time of an exam; only its room changes without force and a reason
  if (model.exam && !a.open_time && (target.day !== moving.day || target.sp !== moving.sp || target.ep !== moving.ep)) hard.push({ code: EXAM_TIME, severity: "hard", text: EXAM_TIME_TEXT });
  const rooms = keptRooms(a, target.room).map((id) => model.roomById.get(id)).filter((r): r is IndexRoom => !!r);
  if (!model.roomById.has(target.room)) {
    hard.push({ code: "unknown_room", severity: "hard", text: { tr: "Bilinmeyen derslik", en: "Unknown room" } });
    return { ok: false, hard, soft, culprits };
  }
  for (const room of rooms) checkRoom(room);
  const beside = roomsBeside(model, moving, target, mask, self, rooms.map((r) => r.id)).map((id) => model.roomById.get(id)).filter((r): r is IndexRoom => !!r);
  const seating = [...rooms, ...beside];
  const cap = seating.reduce((n, r) => n + roomCap(model, r), 0);
  if (size && cap < size) {
    const code = seating.map((r) => r.name).join(" + ");
    soft.push({
      code: "capacity",
      severity: "soft",
      text: model.exam
        ? { tr: `${code}: ${cap} sınav koltuğu, bu sınav ${size} öğrenci`, en: `${code}: ${cap} exam seats, this exam has ${size} students` }
        : { tr: `${code}: ${cap} koltuk, bu ders ${size} öğrenci`, en: `${code}: ${cap} seats, this class has ${size} students` },
    });
  }
  const overlapped = new Set<number>();
  for (const room of rooms) checkOccupied(room);

  function checkRoom(room: IndexRoom) {
    const code = room.name;
    if (!room.bookable) hard.push({ code: "not_bookable", severity: "hard", text: { tr: `${code} kullanıma kapalı`, en: `${code} is not bookable` } });
    if (room.tags.includes("TIP") && !a.rooms.includes(room.id) && !a.tags.includes("TIP")) {
      soft.push({ code: "tip", severity: "soft", text: { tr: `${code} TIP dersliği (tıp eğitimine ayrılmış)`, en: `${code} is a TIP room (reserved for medical teaching)` } });
    }
    if (a.needs_pc && !room.tags.includes("PC")) {
      hard.push({ code: "pc", severity: "hard", text: { tr: `Bu ders bilgisayar laboratuvarı istiyor; ${code} PC dersliği değil`, en: `This class needs a computer lab; ${code} is not a PC room` } });
    }
    for (const b of model.blocksByRoomDay.get(`${room.id}:${target.day}`) ?? []) {
      if ((b.mask & mask) === 0 || !overlap(target.sp, target.ep, b.sp, b.ep)) continue;
      const w = whenText(target.day, b.sp, b.ep);
      hard.push({ code: "block", severity: "hard", withKey: b.key, text: { tr: `${code} önceden dolu: ${b.b.label} (${w.tr})`, en: `${code} is pre-occupied: ${b.b.label} (${w.en})` } });
      culprits.push(b.key);
      break;
    }
    for (const bk of model.bookingsByRoomDay.get(`${room.id}:${target.day}`) ?? []) {
      if ((bk.mask & mask) === 0 || !overlap(target.sp, target.ep, bk.sp, bk.ep)) continue;
      hard.push({ code: "booking", severity: "hard", withKey: bk.key, text: { tr: `${code} rezerve edilmiş: ${bk.bk.title}`, en: `${code} is booked: ${bk.bk.title}` } });
      culprits.push(bk.key);
      break;
    }
  }

  function checkOccupied(room: IndexRoom) {
    const code = room.name;
    let seatLoad = 0;
    const seen = new Set<number>(); // one exam counts once in a room, however many rows it has there
    for (const o of model.byRoomDay.get(`${room.id}:${target.day}`) ?? []) {
      if (self.has(o.a.id) || (o.mask & mask) === 0 || !overlap(target.sp, target.ep, o.sp, o.ep)) continue;
      if (model.exam) {
        if (a.ex && o.a.ex === a.ex) continue; // the exam's own other cells take no seat from it
        if (seen.has(o.a.ex ?? -o.a.id)) continue;
        seen.add(o.a.ex ?? -o.a.id);
        // an exam in several rooms fills them by their seats, as the server counts it
        const held = roomsFor(model, o).reduce((n, id) => n + roomCap(model, model.roomById.get(id)), 0);
        seatLoad += held ? o.a.size * (roomCap(model, room) / held) : o.a.size;
        continue;
      }
      if (overlapped.has(o.a.id)) continue; // said once for a class that shares two rooms
      overlapped.add(o.a.id);
      const w = whenText(o.day, o.sp, o.ep);
      hard.push({ code: "room_overlap", severity: "hard", withKey: o.key, withAid: o.a.id, text: { tr: `${o.a.label} ile çakışıyor (${code} ${w.tr})`, en: `Clashes with ${o.a.label} (${code} ${w.en})` } });
      culprits.push(o.key);
    }
    const seats = roomCap(model, room);
    const load = Math.round(seatLoad);
    const own = seating.length > 1 && cap ? Math.round((a.size * seats) / cap) : a.size;
    if (model.exam && load && load + own > seats) {
      hard.push({ code: "seats", severity: "hard", text: { tr: `${code} sınav kapasitesi aşılıyor: ${load + own} > ${seats}`, en: `${code} exam seats exceeded: ${load + own} > ${seats}` } });
    }
  }
  const seen = new Set<number>();
  a.instr_ids.forEach((iid, i) => {
    for (const o of model.byInstructorDay.get(`${iid}:${target.day}`) ?? []) {
      if (self.has(o.a.id) || seen.has(o.a.id) || (o.mask & mask) === 0 || !overlap(target.sp, target.ep, o.sp, o.ep)) continue;
      seen.add(o.a.id);
      const name = a.instr[i] ?? "?";
      const w = whenText(o.day, o.sp, o.ep);
      hard.push({ code: "instructor", severity: "hard", withKey: o.key, withAid: o.a.id, text: { tr: `${name} aynı saatte ${o.a.label} dersinde (${w.tr})`, en: `${name} teaches ${o.a.label} at the same time (${w.en})` } });
      culprits.push(o.key);
    }
  });
  for (const cohort of cohortKeys(a)) {
    const year = cohort.split(":")[1];
    for (const o of model.byCohortDay.get(`${cohort}:${target.day}`) ?? []) {
      if (self.has(o.a.id) || seen.has(o.a.id) || (o.mask & mask) === 0 || !overlap(target.sp, target.ep, o.sp, o.ep)) continue;
      // #442: another section of the course clashes too, as the server's planner-level check says, unless the two are
      // one joint lecture or one of them is a board cell that is only guessed to be that section
      if (o.a.code && o.a.code === a.code && (!a.own_request || !o.a.own_request || a.joint?.includes(o.a.id))) continue;
      seen.add(o.a.id);
      hard.push({ code: "cohort", severity: "hard", withKey: o.key, withAid: o.a.id, text: { tr: `${a.prog ?? ""} ${year}. sınıf aynı saatte ${o.a.label} dersinde`, en: `${a.prog ?? ""} year ${year} has ${o.a.label} at the same time` } });
      culprits.push(o.key);
    }
  }
  if (a.locked) soft.push({ code: "locked", severity: "soft", text: { tr: "Kilitli ders: taşıma kilidi korur", en: "Locked class: the move keeps it locked" } });
  const tp = transitionPeriod();
  if (target.sp <= tp && target.ep >= tp && target.ep > target.sp) {
    const tr = transition();
    soft.push({ code: "p12", severity: "soft", text: { tr: `Aralık ${tr.start}–${tr.end} geçiş saatini içeriyor`, en: `The span includes the ${tr.start}–${tr.end} transition (P${tp})` } });
  }
  return { ok: hard.length === 0, hard, soft, culprits };
}

/** The other groups of the same joint lecture (one lesson listed once per programme), one event per group. */
export function jointPartners(model: Pick<CalendarModel, "eventByAid" | "byRoomDay">, ev: CalEvent): CalEvent[] {
  const out = new Map<string, CalEvent>();
  for (const row of seriesOf(model, ev))
    for (const aid of row.a.joint ?? []) {
      const o = model.eventByAid.get(aid)?.[0];
      if (o) out.set(String(o.a.mr ?? o.a.id), out.get(String(o.a.mr ?? o.a.id)) ?? o);
    }
  return [...out.values()];
}

/**
 * Check a move of `moving` and, unless `alone`, of the other groups of its joint lecture: they go to the same cell in
 * the same action, so they never clash with each other, their seats add up and their own cohorts count too.
 */
export function checkMove(model: CalendarModel, moving: CalEvent, target: MoveTarget, ignore: ReadonlySet<number> = new Set(), alone = false): CheckResult {
  const partners = alone || !moving.a.joint?.length ? [] : jointPartners(model, moving);
  if (!partners.length) return checkOne(model, moving, target, ignore, moving.a.size);
  const rows = [moving, ...partners].flatMap((e) => seriesOf(model, e));
  const all = new Set([...ignore, ...rows.map((e) => e.a.id)]);
  const res = checkOne(model, moving, target, all, partners.reduce((n, p) => n + p.a.size, moving.a.size));
  if (res.hard.some((h) => h.code === "out_of_range" || h.code === "unknown_room")) return res;
  const said = new Set(res.hard.map((h) => h.text.en));
  for (const p of partners) {
    const own = checkOne(model, p, { ...target, sp: target.sp + p.sp - moving.sp, ep: target.ep + p.ep - moving.ep, mask: target.mask ?? moving.mask }, all, 0);
    for (const h of own.hard) if (!said.has(h.text.en)) res.hard.push(h);
    for (const h of own.hard) said.add(h.text.en);
    res.culprits.push(...own.culprits.filter((c) => !res.culprits.includes(c)));
  }
  res.ok = res.hard.length === 0;
  return res;
}

/** What only an administrator may do and the server refuses, although the grid draws it as a warning (its seats may be
 * the planner's own choice): a new room that is too small, a medicine room. */
const REFUSED = new Set(["capacity", "tip"]);

/** One sentence on the cell under a keyboard move: what stands in the way, or `fits` when nothing does (#442). */
export function cellState(ev: CalEvent, target: MoveTarget, check: CheckResult, lang: "tr" | "en", fits: string): string {
  const refused = ev.a.rooms.includes(target.room) ? undefined : check.soft.find((s) => REFUSED.has(s.code));
  return (check.hard[0] ?? refused)?.text[lang] ?? fits;
}

/** Summary capsule for a multi-move: "6 ders · 5 uygun · 1 çakışma". */
export function multiSummary(results: CheckResult[]): { total: number; ok: number; bad: number } {
  const ok = results.filter((r) => r.ok).length;
  return { total: results.length, ok, bad: results.length - ok };
}

/** Is a slot free for quick-create (no event, block or booking in the given weeks)? */
export function slotFree(model: CalendarModel, room: number, day: number, sp: number, ep: number, mask: WeekMask): boolean {
  if (allClosed(model, mask, day)) return false; // a holiday: nothing is put there
  const key = `${room}:${day}`;
  const hit = <T extends { sp: number; ep: number; mask: WeekMask }>(list: T[] | undefined) => (list ?? []).some((x) => (x.mask & mask) !== 0 && overlap(sp, ep, x.sp, x.ep));
  return !hit(model.byRoomDay.get(key)) && !hit(model.blocksByRoomDay.get(key)) && !hit(model.bookingsByRoomDay.get(key));
}
