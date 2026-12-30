/** ADM-002 / ACA-001: a single-day holiday in the calendar model, mirroring `closed_days` on the server. */
import { describe, expect, it } from "vitest";
import { assignment, fixtureIndex } from "@/test/fixtures/calendar-index";
import { checkMove, slotFree } from "./check";
import { computeHeat } from "./heat";
import { allClosed, buildModel, closedDay, eventsOf, maskOf, meetingMask, weeksOfMask } from "./index-model";

// Thursday of week 3 is a named holiday, Tuesday of week 4 an unnamed one on which class 9 was put on purpose
const index = {
  ...fixtureIndex([assignment({ id: 8, label: "MAT 101 §1", day: 4, sp: 1, ep: 2, rooms: [1] }), assignment({ id: 9, label: "MAT 102 §1", day: 2, sp: 1, ep: 2, rooms: [4], weeks: [4] })]),
  holidays: [
    { date: "2026-02-19", week: 3, day: 4, name: "Kurucular Günü", kept: [] },
    { date: "2026-02-24", week: 4, day: 2, name: "", kept: [9] },
  ],
};
const model = buildModel(index);
const ev = (id: number, week: number) => eventsOf(model, week).find((e) => e.a.id === id)!;

describe("a single-day holiday", () => {
  it("is known by week and day", () => {
    expect(closedDay(model, 3, 4)?.name).toBe("Kurucular Günü");
    expect(closedDay(model, 4, 4)).toBeNull();
    expect(allClosed(model, maskOf([3]), 4)).toBe(true);
    expect(allClosed(model, model.allMask, 4)).toBe(false);
  });

  it("takes the class off that week, unless it was put there on purpose", () => {
    expect(weeksOfMask(meetingMask(model, ev(8, 3)))).not.toContain(3);
    expect(weeksOfMask(meetingMask(model, ev(8, 3)))).toHaveLength(13);
    expect(weeksOfMask(meetingMask(model, ev(9, 4)))).toEqual([4]);
    const heat = computeHeat(model);
    expect(heat.get("3:4")?.occupied).toBe(0);
    expect(heat.get("2:4")?.occupied).toBe(2);
  });

  it("has no free slot to create on", () => {
    expect(slotFree(model, 5, 4, 10, 10, maskOf([3]))).toBe(false);
    expect(slotFree(model, 5, 4, 10, 10, maskOf([2]))).toBe(true);
  });

  it("refuses a move of that week, names the date for a move of the whole term, and lets another hour through", () => {
    const one = checkMove(model, ev(1, 3), { room: 5, day: 4, sp: 1, ep: 3, mask: maskOf([3]) });
    expect(one.hard.map((h) => h.code)).toContain("holiday");
    expect(one.hard.find((h) => h.code === "holiday")!.text).toEqual({ tr: "19.02.2026 (Kurucular Günü) tatil: tatil gününe taşınamaz", en: "19.02.2026 (Kurucular Günü) is a holiday: nothing can be moved onto a holiday" });
    const term = checkMove(model, ev(1, 3), { room: 5, day: 4, sp: 1, ep: 3, mask: model.allMask });
    expect(term.hard.map((h) => h.code)).not.toContain("holiday");
    expect(term.soft.map((h) => h.code)).toContain("holiday");
    // a drop starts out with every week of the class: the popover asks which weeks
    const drop = checkMove(model, ev(1, 3), { room: 5, day: 4, sp: 1, ep: 3, mask: maskOf([3]), open: true });
    expect(drop.hard.map((h) => h.code)).not.toContain("holiday");
    const sameDay = checkMove(model, ev(8, 3), { room: 5, day: 4, sp: 5, ep: 6, mask: maskOf([3]) });
    expect([...sameDay.hard, ...sameDay.soft].map((h) => h.code)).not.toContain("holiday");
  });
});
