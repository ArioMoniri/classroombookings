import { describe, expect, it } from "vitest";
import { isUnnamedHoliday } from "./holiday";

describe("ADM-004: a closed day nobody named", () => {
  it("is told apart from a named one", () => {
    for (const x of [null, undefined, "", " ", "Tatil", "TATİL", "tatil", "Holiday"]) expect(isUnnamedHoliday(x)).toBe(true);
    for (const x of ["23 Nisan", "Bahar tatili", "Resmî tatil"]) expect(isUnnamedHoliday(x)).toBe(false);
  });
});
