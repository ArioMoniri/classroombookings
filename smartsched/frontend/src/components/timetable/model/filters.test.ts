/**
 * Round-3 #68: "PHAR 240" on a board-import run found nothing although the class sat on the board that week. The
 * match is decided on the model, with the /classes fold, and lands on the week's first matching chip whatever the
 * lens or room columns show.
 */
import { describe, expect, it } from "vitest";
import { assignment, fixtureIndex } from "@/test/fixtures/calendar-index";
import { EMPTY_FILTERS, eventFilter, fold, queryMatchesRoom, searchTarget } from "./filters";
import { buildModel, eventsOf, seriesWeeks, subjectWeek } from "./index-model";

// a per-week board import: PHAR 240 §1 in D 106 (a room outside the first lens' columns), Monday P1–P3, weeks 1–3
const index = fixtureIndex([
  assignment({ id: 1564, label: "PHAR 240 §1", day: 1, sp: 1, ep: 3, rooms: [6], weeks: [3], mr: 9001, origin: "GRID_IMPORT" }),
  assignment({ id: 1563, label: "PHAR 240 §1", day: 1, sp: 1, ep: 3, rooms: [6], weeks: [2], mr: 9001, origin: "GRID_IMPORT" }),
  assignment({ id: 1562, label: "PHAR 240 §1", day: 1, sp: 1, ep: 3, rooms: [6], weeks: [1], mr: 9001, origin: "GRID_IMPORT" }),
  assignment({ id: 1570, label: "PHAR 240 §2", day: 4, sp: 1, ep: 3, rooms: [6], weeks: [3], mr: 9002, origin: "GRID_IMPORT" }),
]);
index.rooms.push({ id: 6, code: "D106", name: "D 106", building: "D", capacity: 60, exam_capacity: 30, tags: [], bookable: true, photo_url: null });
const model = buildModel(index);

describe("calendar search (R1-S-26 / #68)", () => {
  it("folds like /classes: 'phar240' and 'PHAR 240' find PHAR 240 §1, a room code never swallows a course query", () => {
    expect(fold("PHAR 240")).toBe("phar240");
    expect(model.rooms.some((r) => queryMatchesRoom("PHAR 240", r))).toBe(false);
    for (const q of ["PHAR 240", "phar240", "PHAR"]) {
      const kept = eventsOf(model, 3).filter(eventFilter(model, { ...EMPTY_FILTERS, query: q }));
      expect(kept.map((e) => e.a.label)).toContain("PHAR 240 §1");
    }
  });

  it("Enter lands on the current day's match first, else the week's earliest, never on 'no match' while one exists", () => {
    const week3 = eventsOf(model, 3).filter(eventFilter(model, { ...EMPTY_FILTERS, query: "PHAR 240" }));
    expect(searchTarget(week3, 4)?.a.id).toBe(1570); // Thursday is on screen: its own chip
    expect(searchTarget(week3, 3)?.a.id).toBe(1564); // Wednesday has none: Monday's chip, the board switches day
    expect(searchTarget([], 3)).toBeNull();
  });
});

describe("weekly series of a board import (#67)", () => {
  it("one row per week reads as a series of weeks 1–3; a solver row is its own series", () => {
    const phar = eventsOf(model, 3).find((e) => e.a.id === 1564)!;
    expect(seriesWeeks(model, phar)).toEqual([1, 2, 3]);
    const other = eventsOf(model, 3).find((e) => e.a.id === 1570)!;
    expect(seriesWeeks(model, other)).toEqual([3]);
    const solver = eventsOf(model, 3).find((e) => e.a.label === "BME 419 §1")!;
    expect(seriesWeeks(model, solver)).toHaveLength(14);
  });
});

describe("#339 (FL-R16-ADM-002): the header of a subject's week", () => {
  // two weekly classes; one of them moved in week 3 only: the server split its row in two
  const split = buildModel(
    fixtureIndex([
      assignment({ id: 1, label: "PSY 277 §1", day: 1, sp: 1, ep: 3, rooms: [6], weeks: [1, 2, 4], instr_ids: [157] }),
      assignment({ id: 2, label: "PSY 277 §1", day: 5, sp: 7, ep: 8, rooms: [6], weeks: [3], instr_ids: [157] }),
      assignment({ id: 3, label: "PSY 101 §1", day: 2, sp: 1, ep: 3, rooms: [6], weeks: [1, 2, 3, 4], instr_ids: [157] }),
    ]),
  );
  const mine = (e: { a: { instr_ids: number[] } }) => e.a.instr_ids.includes(157);
  it("counts the classes of the week on screen, not the rows of all weeks", () => {
    expect([1, 3, 4].map((w) => subjectWeek(split, w, mine).n)).toEqual([2, 2, 2]);
  });
  it("a week without a class still knows the subject", () => {
    expect(subjectWeek(split, 9, mine)).toMatchObject({ n: 0, any: { a: { id: 1 } } });
  });
});
