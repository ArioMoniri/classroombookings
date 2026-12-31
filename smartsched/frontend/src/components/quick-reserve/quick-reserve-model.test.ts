/** W3-SLOT quick reserve (docs/design/v3/quick-reserve.md): the pure model behind /reserve. */
import { describe, expect, it } from "vitest";
import type { DateInfo, Grid, GridPeriod, GridSlot } from "@/lib/api/crbs";
import type { FindRow } from "@/lib/api/wave1";
import { DEFAULT_SLOT_DISPLAY, type SlotDisplay } from "@/components/bookings/slot-display";
import { wantedSlot, hourChoices, dayChips, defaultSlot, findQuery, lengthChoices, rankRooms, roomAction, allNeedRequest, slotOptions, spanFor } from "./quick-reserve-model";

const D = "2026-02-16"; // Monday
const P = (id: number, start: string, end: string, n = id): GridPeriod => ({ id, name: `P${n}`, time_start: start, time_end: end, start_period: n, end_period: n, days: [1, 2, 3, 4, 5] });
const periods = [P(1, "08:30", "09:20"), P(2, "09:30", "10:20"), P(3, "10:30", "11:20"), P(4, "11:30", "12:20"), P(17, "21:10", "22:00")];
const free = (p: number, room = 1): GridSlot => ({ date: D, period_id: p, room_id: room, status: "available", allow_single: true });
const taken = (p: number, room = 1): GridSlot => ({ date: D, period_id: p, room_id: room, status: "timetable", reason: "timetable", label: "MAT" });
const grid = (slots: GridSlot[]): Grid => ({ display: "day", term: { id: 1, code: "B", name: "Bahar", start: "2026-02-02", end: "2026-06-12" }, date: D, dates: [{ date: D, weekday: 1, open: true }], periods, rooms: [{ id: 1, name: "A 101", code: "A101" }, { id: 2, name: "A 102", code: "A102" }], slots, nav: {}, limits: {}, problems: [] });
const sd = (patch: Partial<SlotDisplay> = {}): SlotDisplay => ({ ...DEFAULT_SLOT_DISPLAY, ...patch });

describe("day chips", () => {
  it("today, tomorrow, then school days; closed days stay (disabled, with the reason); weekends that are closed are left out", () => {
    const dates: DateInfo[] = [
      { date: "2026-02-16", weekday: 1, open: true },
      { date: "2026-02-17", weekday: 2, open: true },
      { date: "2026-02-18", weekday: 3, open: false, holiday: "Kandil" },
      { date: "2026-02-19", weekday: 4, open: false, reason: "range_max" },
      { date: "2026-02-20", weekday: 5, open: true },
      { date: "2026-02-21", weekday: 6, open: false },
      { date: "2026-02-22", weekday: 7, open: false },
      { date: "2026-02-23", weekday: 1, open: true },
    ];
    const chips = dayChips(dates, D, 7);
    expect(chips.map((c) => c.date)).toEqual(["2026-02-16", "2026-02-17", "2026-02-18", "2026-02-19", "2026-02-20", "2026-02-23"]);
    expect(chips.map((c) => c.kind)).toEqual(["today", "tomorrow", "day", "day", "day", "day"]);
    expect(chips[2]).toMatchObject({ closed: true, holiday: "Kandil" });
    expect(chips[3]).toMatchObject({ closed: true, holiday: null });
  });
});

describe("school days", () => {
  it("days the schedule has no periods on are not offered", async () => {
    const { schoolWeekdays } = await import("./quick-reserve-model");
    const school = schoolWeekdays(periods);
    expect([...school!]).toEqual([1, 2, 3, 4, 5]);
    const dates: DateInfo[] = [
      { date: "2026-10-17", weekday: 6, open: true },
      { date: "2026-10-18", weekday: 7, open: true },
      { date: "2026-10-19", weekday: 1, open: true },
    ];
    expect(dayChips(dates, "2026-10-17", 7, school).map((c) => c.date)).toEqual(["2026-10-19"]);
    expect(schoolWeekdays([{ days: null }])).toBeNull();
  });
});

describe("the term's edge (#152)", () => {
  const term = { start: "2026-09-21", end: "2026-12-27" };
  it("the schedule is read from a weekday inside the term", async () => {
    const { scheduleDay } = await import("./quick-reserve-model");
    expect(scheduleDay("2026-10-17", term)).toBe("2026-10-19"); // a Saturday looks ahead to Monday
    expect(scheduleDay("2026-12-26", term)).toBe("2026-12-25"); // Monday 28 December is outside: the Friday before
    expect(scheduleDay("2027-01-05", term)).toBe("2026-12-25");
    expect(scheduleDay("2027-01-05", { start: "2027-02-01", end: "2027-05-14" })).toBe("2027-02-01");
    expect(scheduleDay("2026-12-26")).toBe("2026-12-28"); // no term known: as before
  });
  it("the term of a day: the chosen one when it covers the day, else the open term that does", async () => {
    const { termForDay } = await import("./quick-reserve-model");
    const s = [{ id: 4, start: "2027-02-01", end: "2027-05-14", is_selectable: true }, { id: 2, ...term, is_selectable: true }, { id: 1, start: "2026-02-02", end: "2026-06-28", is_selectable: false }];
    expect(termForDay(s, 2, null)).toBe(2);
    expect(termForDay(s, 2, "2026-12-01")).toBe(2);
    expect(termForDay(s, 2, "2027-02-04")).toBe(4);
    expect(termForDay(s, 2, "2026-12-28")).toBe(2);
    expect(termForDay(s, 2, "2026-03-02")).toBe(2); // not open for bookings
  });
});

describe("slot options", () => {
  const g = grid([free(1), taken(1, 2), taken(2), taken(2, 2), free(3), free(3, 2), free(4), free(17)]);
  it("periods: one option per visible period; started ones are left out; Dolu when no room is free", () => {
    const opts = slotOptions(g, sd(), { date: D, time: "08:40" }, true);
    expect(opts.map((o) => o.key)).toEqual(["p2", "p3", "p4", "p17"]);
    expect(opts.find((o) => o.key === "p2")!.full).toBe(true);
    expect(opts.find((o) => o.key === "p3")!.full).toBe(false);
    expect(slotOptions(g, sd({ last_period: 11 }), undefined, true).map((o) => o.key)).toEqual(["p1", "p2", "p3", "p4"]);
  });
  it("without every room in the grid (room groups) 'Dolu' is not claimed", () => {
    expect(slotOptions(g, sd(), undefined, false).every((o) => !o.full)).toBe(true);
  });
  it("blocks: one option per block start, mapped onto its period", () => {
    const opts = slotOptions(g, sd({ unit: "blocks", block_minutes: 30, last_period: 2 }), { date: D, time: "08:40" }, true);
    expect(opts.map((o) => o.time)).toEqual(["09:00", "09:30", "10:00"]);
    expect(opts.map((o) => o.periodId)).toEqual([1, 2, 2]);
  });
  it("the default is the first option that is not full", () => {
    const opts = slotOptions(g, sd(), { date: D, time: "08:40" }, true);
    expect(defaultSlot(opts)?.key).toBe("p3");
    expect(defaultSlot([])).toBeNull();
  });
});

describe("length and span", () => {
  const g = grid([]);
  it("periods: consecutive visible periods from the start; lengths within the admin's range", () => {
    const visible = g.periods;
    const p3 = slotOptions(g, sd(), undefined, false).find((o) => o.key === "p3")!;
    expect(spanFor(visible, p3, 2, sd())?.map((p) => p.id)).toEqual([3, 4]);
    expect(lengthChoices(visible, p3, sd({ quick_span: 4 }))).toEqual([1, 2]); // P3, P4; P17 is hours later
    expect(lengthChoices(visible, p3, sd())).toEqual([1]);
  });
  it("blocks: the minutes cover whole periods", () => {
    const s = sd({ unit: "blocks", block_minutes: 30, quick_span: 4 });
    const opt = slotOptions(g, s, undefined, false).find((o) => o.time === "09:00")!;
    expect(spanFor(g.periods, opt, 2, s)?.map((p) => p.id)).toEqual([1, 2]); // 09:00-10:00 → P1 + P2
    expect(lengthChoices(g.periods, opt, s)).toEqual([1, 2, 3, 4]);
  });
});

describe("find query", () => {
  it("one date, the span's grid periods, only bookable rooms, no flex", () => {
    const span = [periods[2]!, periods[3]!];
    expect(findQuery({ date: D, termId: 1, span, headcount: 30, features: [5] })).toEqual({
      term_id: 1,
      date: D,
      start: 3,
      duration_periods: 2,
      headcount: 30,
      features: [{ field: 5 }],
      include_busy: false,
      include_requestable: true,
      flex: { periods: 0 },
      limit: 60,
      usual: true,
    });
  });
});

describe("ranking", () => {
  const row = (code: string, extra: Partial<FindRow>): FindRow => ({ room_id: Number(code.replace(/\D/g, "")), code, name: code, building: null, capacity: 40, exam_capacity: 0, tags: [], features: [], status: "free", action: "book", start_period: 3, end_period: 3, reason: null, fit: { waste_pct: 0, score: 1 }, reasons: [], busy_with: null, free_dates: 1, open_dates: 1, per_date: null, period_ids: [3], period_id: 3, ...extra }) as FindRow;
  it("bookable rows only; server fit penalty (lower first), then recently used, direct before request, smaller room, code", () => {
    const rows = [
      row("B201", { fit: { waste_pct: 0, score: 0.5 } }),
      row("A103", { action: "request", status: "requestable" }),
      row("A102", { capacity: 60 }),
      row("A101", { capacity: 60 }),
      row("A104", {}),
      row("C301", { status: "busy", action: "none" }),
      row("A105", { status: "mine_pending", action: "none" }),
    ];
    const ranked = rankRooms(rows, new Set([102]));
    expect(ranked.map((r) => r.code)).toEqual(["B201", "A102", "A104", "A101", "A103", "A105"]);
    expect(roomAction(ranked[4]!)).toBe("request");
    expect(roomAction(ranked[5]!)).toBe("mine");
    expect(roomAction(ranked[0]!)).toBe("book");
    // round 20, NAI-008: the resting button says "Request" only when no room can be booked directly
    expect(allNeedRequest(ranked)).toBe(false);
    expect(allNeedRequest(ranked.slice(4))).toBe(true);
    expect(allNeedRequest(ranked.slice(5))).toBe(false);
    expect(allNeedRequest([])).toBe(false);
  });

  // #12 (PER-F13 reopened): `fit.score` is a penalty (wasted seats + surplus tags; find_room.py sorts it ascending), so
  // the smallest adequate room comes first, never the roomiest
  it("#12: the server fit score is a penalty: lower first, so the smallest adequate room leads (60, 96, 126, 156)", () => {
    const rows = [
      row("A204", { capacity: 156, fit: { waste_pct: 0.87, score: 0.87 } }),
      row("C201", { capacity: 126, fit: { waste_pct: 0.84, score: 0.84 } }),
      row("A105", { capacity: 60, fit: { waste_pct: 0.67, score: 0.67 } }),
      row("A102", { capacity: 96, fit: { waste_pct: 0.79, score: 0.79 } }),
    ];
    expect(rankRooms(rows, new Set()).map((r) => r.capacity)).toEqual([60, 96, 126, 156]);
  });
});

describe("Bugün strip model (ia-simplify §4.4)", () => {
  const cls = (start: string, end: string, date = "2026-12-23"): import("./quick-reserve-model").TodayClass => ({ uid: `${date}${start}`, date, start, end, codes: ["PSY 278"], section: "1", rooms: ["A-204"] });
  const bk = (id: number, status: string, start: string | null, end: string | null, date = "2026-12-23"): import("./quick-reserve-model").TodayBooking => ({ id, date, status, time_start: start, time_end: end, period_name: "3. ders", room_name: "B-101" });

  it("merges today's classes and live bookings by start time; other days and cancelled bookings are left out", async () => {
    const { todayRows } = await import("./quick-reserve-model");
    const rows = todayRows("2026-12-23", [cls("13:00", "13:50"), cls("09:00", "09:50"), cls("09:00", "09:50", "2026-12-24")], [bk(1, "BOOKED", "10:00", "10:50"), bk(2, "CANCELLED", "11:00", "11:50"), bk(3, "PENDING", "15:00", "15:50"), bk(4, "BOOKED", "08:00", "08:50", "2026-12-22")]);
    expect(rows.map((r) => `${r.kind} ${r.start}`)).toEqual(["class 09:00", "booking 10:00", "class 13:00", "booking 15:00"]);
    expect(rows[0]).toMatchObject({ title: "PSY 278 (1)", room: "A-204", pending: false, end: "09:50" });
    expect(rows[3]).toMatchObject({ title: "", room: "B-101", pending: true });
  });

  it("a booking without times keeps its period name; a class without a room says so with null", async () => {
    const { todayRows } = await import("./quick-reserve-model");
    const rows = todayRows("2026-12-23", [{ ...cls("09:00", "09:50"), rooms: [] }], [bk(1, "BOOKED", null, null)]);
    expect(rows[0]!.room).toBeNull();
    expect(rows[1]).toMatchObject({ start: "3. de", end: "" });
  });

  it("the next free slot skips full slots and the ones that start inside my own class or booking", async () => {
    const { nextFreeSlot, todayRows } = await import("./quick-reserve-model");
    const rows = todayRows("2026-12-23", [cls("09:00", "09:50")], [bk(1, "BOOKED", "10:00", "10:50")]);
    const o = (time: string, full = false) => ({ key: `b${time}`, periodId: 1, time, full });
    expect(nextFreeSlot([o("09:00"), o("10:00"), o("11:00", true), o("12:00")], rows)?.time).toBe("12:00");
    expect(nextFreeSlot([o("09:00"), o("10:00")], rows)).toBeNull();
    expect(nextFreeSlot([o("09:50")], rows)?.time).toBe("09:50");
  });
});

describe("W3E-16: a spoken time on the day's own slots", () => {
  // P1 08:30, P2 09:30, P3 10:30, P4 11:30 (50 minutes each), P17 21:10
  const all = [1, 2, 3, 4, 17].map((p) => free(p));
  const at = (want: Parameters<typeof wantedSlot>[0], patch: Partial<SlotDisplay> = {}, slots = all) => {
    const d = sd({ quick_span: 4, ...patch });
    const w = wantedSlot(want, slotOptions(grid(slots), d, undefined, true), periods, d, 1);
    return [w.slot?.key ?? null, w.length, w.problem];
  };
  it("the period the start falls in, or the next one after a break; every period the span touches (the backend's rule)", () => {
    expect(at({ start: "09:30", end: "11:20" })).toEqual(["p2", 2, null]);
    expect(at({ start: "09:20", end: "11:20" })).toEqual(["p2", 2, null]); // 09:20 is the end of P1
    expect(at({ start: "09:00", end: "11:00" })).toEqual(["p1", 3, null]);
    expect(at({ start: "10:30" })).toEqual(["p3", null, null]);
  });
  it("lesson numbers and lengths", () => {
    expect(at({ period: 3, lastPeriod: 4 })).toEqual(["p3", 2, null]);
    expect(at({ period: 2, periods: 3 })).toEqual(["p2", 3, null]);
    expect(at({ start: "09:30", minutes: 120 })).toEqual(["p2", 2, null]); // "2 saat" = two lessons
    expect(at({ start: "09:30", minutes: 90 })).toEqual(["p2", 2, null]);
    expect(at({ minutes: 120 })).toEqual(["p1", 2, null]); // no hour said: the usual first free slot
  });
  it("says what does not fit and never takes another slot instead", () => {
    expect(at({ start: "07:00" })).toEqual([null, null, "outside"]);
    expect(at({ start: "23:00" })).toEqual([null, null, "outside"]);
    expect(at({ period: 9 })).toEqual([null, null, "outside"]);
    expect(at({ start: "09:30" }, {}, [free(1), taken(2), taken(2, 2), free(3), free(4)])).toEqual(["p2", null, "full"]); // kept: one can wait for it
    expect(at({ start: "09:30", end: "12:20" }, { quick_span: 2 })).toEqual(["p2", null, "length"]);
    expect(at({ start: "11:30", periods: 2 })).toEqual(["p4", null, "length"]); // nothing follows P4
    const now = { date: D, time: "10:00" };
    expect(wantedSlot({ start: "08:30" }, slotOptions(grid(all), sd(), now, true), periods, sd(), 1).problem).toBe("started");
  });
  it("blocks: the block the start falls in, the length in blocks", () => {
    const blocks = { unit: "blocks", block_minutes: 30, quick_span: 8 } as const;
    expect(at({ start: "09:45", end: "11:00" }, blocks)).toEqual(["b09:30", 3, null]);
    expect(at({ period: 3 }, blocks)).toEqual(["b10:30", null, null]);
    expect(at({ start: "09:30", minutes: 60 }, blocks)).toEqual(["b09:30", 2, null]);
  });
  it("a question about the hour offers only what the day has", () => {
    const o = slotOptions(grid([taken(1), taken(1, 2), free(2), free(3), free(4), free(17)]), sd(), undefined, true);
    const ask = { why: "part", said: "sabah", day: false, time: true, options: [], window: { from: "08:00", to: "12:00" } } as const;
    expect(hourChoices({ ...ask, options: [] }, o, periods, sd(), 1)).toEqual([{ start: "09:30" }, { start: "10:30" }, { start: "11:30" }]);
    const two = { why: "choice" as const, said: "9", day: false, time: true, options: [{ time: { start: "09:30" } }, { time: { start: "02:00" } }] };
    expect(hourChoices(two, o, periods, sd(), 1)).toEqual([{ start: "09:30" }]);
    expect(hourChoices(two, [], [], sd())).toEqual([{ start: "09:30" }]);
  });
});

describe("round 11: closed days and hours", () => {
  const day = (date: string, closed: boolean) => ({ date, weekday: ((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7) + 1, open: !closed, ...(closed ? { reason: "blackout", closed: { reason: "blackout", tr: "Kapalı: Bakım", en: "Closed: Maintenance" } } : {}) });

  it("#276: a closed day carries the server's reason; a week of closed days still leaves one day to choose", async () => {
    const { dayChips } = await import("./quick-reserve-model");
    const dates = ["2027-02-08", "2027-02-09", "2027-02-10", "2027-02-11", "2027-02-12"].map((d) => day(d, d !== "2027-02-12"));
    const chips = dayChips(dates, "2027-02-08", 3);
    expect(chips.map((c) => [c.date, c.closed])).toEqual([["2027-02-08", true], ["2027-02-09", true], ["2027-02-12", false]]);
    expect(chips[0]!.why?.tr).toBe("Kapalı: Bakım");
  });

  it("#277: an hour a rule closes in every room is closed, not full", async () => {
    const { slotOptions } = await import("./quick-reserve-model");
    const { DEFAULT_SLOT_DISPLAY } = await import("@/components/bookings/slot-display");
    const D = "2027-02-08";
    const periods = [1, 2, 3].map((n) => ({ id: n, name: `P${n}`, time_start: `1${n}:00`, time_end: `1${n}:50`, start_period: n, end_period: n }));
    const slots = [{ date: D, period_id: 1, room_id: 1, status: "available", allow_single: true }, { date: D, period_id: 2, room_id: 1, status: "timetable" }, { date: D, period_id: 3, room_id: 1, status: "unavailable", reason: "policy" }];
    const rules = [{ date: D, rule: "quiet_hours", tr: "x", en: "x", period_ids: [3], room_ids: [1], everywhere: true }];
    const grid = { display: "day", date: D, dates: [day(D, false)], periods, rooms: [{ id: 1, name: "A 101", code: "A101" }], slots, rules, nav: {} } as unknown as import("@/lib/api/crbs").Grid;
    expect(slotOptions(grid, DEFAULT_SLOT_DISPLAY, undefined, true).map((o) => [o.full, !!o.blocked])).toEqual([[false, false], [true, false], [true, true]]);
    // one block of several on the grid: "full" is not claimed, the rule is
    expect(slotOptions(grid, DEFAULT_SLOT_DISPLAY, undefined, false).map((o) => [o.full, !!o.blocked])).toEqual([[false, false], [false, false], [true, true]]);
  });
});
