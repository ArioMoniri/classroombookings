/**
 * #442: the keyboard move announced "A 105 ... uygun" and the server refused the drop, because another section of the
 * course sits in that hour with the same class. The live check knows that section now, and the sentence under the
 * cursor promises nothing the server refuses.
 */
import { describe, expect, it } from "vitest";
import { assignment, fixtureIndex } from "@/test/fixtures/calendar-index";
import { cellState, checkMove } from "./model/check";
import { buildModel } from "./model/index-model";

const section = (p: Partial<Parameters<typeof assignment>[0]>) =>
  assignment({ id: 31, label: "HEM 432 §2", day: 1, sp: 1, ep: 2, rooms: [2], size: 0, prog: "Hemşirelik", prog_id: 5, year: 4, own_request: true, ...p });
const first = (p: Partial<Parameters<typeof assignment>[0]> = {}) => section({ id: 30, label: "HEM 432", rooms: [1], ...p });
const at = { room: 4, day: 1, sp: 1, ep: 2 };

function check(a: ReturnType<typeof assignment>, b: ReturnType<typeof assignment>, target = at) {
  const model = buildModel(fixtureIndex([a, b]));
  const ev = model.eventByAid.get(a.id)![0];
  const res = checkMove(model, ev, target);
  return { res, state: cellState(ev, target, res, "tr", "uygun") };
}

describe("the cell under a keyboard move", () => {
  it("names the other section of the course that the same class has at this hour", () => {
    const { res, state } = check(first(), section({}));
    expect(res.hard.map((h) => h.code)).toEqual(["cohort"]);
    expect(state).toBe("Hemşirelik 4. sınıf aynı saatte HEM 432 §2 dersinde");
  });
  it("fits at an hour without that section", () => {
    expect(check(first(), section({}), { ...at, sp: 5, ep: 6 }).state).toBe("uygun");
  });
  it("a joint lecture and a board cell without a request of its own are no clash", () => {
    expect(check(first({ joint: [31] }), section({ joint: [30] })).res.ok).toBe(true);
    expect(check(first(), section({ own_request: false })).res.ok).toBe(true);
  });
  it("knows every class year of a shared section", () => {
    const { state } = check(first({ years: [3, 4], year: 3 }), section({ label: "HEM 401", code: "HEM 401" }));
    expect(state).toBe("Hemşirelik 4. sınıf aynı saatte HEM 401 dersinde");
  });
  it("a room that is too small is not announced as fitting", () => {
    const big = first({ size: 140 });
    expect(check(big, section({ day: 5 })).state).toBe("C 201: 126 koltuk, bu ders 140 öğrenci");
    // its own room is the planner's choice: no refusal there
    expect(check(big, section({ day: 5 }), { ...at, room: 1, sp: 5, ep: 6 }).state).toBe("uygun");
  });
});
