import { describe, expect, it } from "vitest";
import { matchTerms } from "./commit-panel";

const only = (...args: Parameters<typeof matchTerms>) => {
  const hits = matchTerms(...args);
  return hits.length === 1 ? hits[0]! : null;
};
const T = (id: number, code: string, week_count = 14) => ({ id, code, name: code, week_count });

describe("matchTerms (R3-M-04: offer the existing term the files belong to)", () => {
  it("finds the same code, else the one term with the group's season word and year", () => {
    expect(only([T(1, "2026-BAHAR", 19)], "2026-BAHAR", 2026)?.id).toBe(1);
    expect(only([T(1, "2026-BAHAR", 19)], "BAHAR", null)?.id).toBe(1);
    expect(only([T(1, "2026-BAHAR", 19), T(2, "2026-GUZ")], "bahar", 2026)?.id).toBe(1);
    expect(only([T(1, "2025-BAHAR"), T(2, "2026-BAHAR")], "BAHAR", 2026)?.id).toBe(2);
  });
  it("offers nothing when it is not one clear term", () => {
    expect(only([T(1, "2025-BAHAR"), T(2, "2026-BAHAR")], "BAHAR", null)).toBeNull();
    expect(only([T(1, "2026-GUZ")], "BAHAR", 2026)).toBeNull();
    expect(only([T(1, "2026-BAHAR-CSV")], "", 2026)).toBeNull();
    expect(only([T(1, "2026-BAHARX")], "BAHAR", 2026)).toBeNull();
  });
  it("lists every term of the season, in any spelling the grid import reads (R20 ADM-008)", () => {
    const codes = (code: string, year: number | null) => matchTerms([T(1, "2026-BAHAR"), T(2, "2027-BAHAR"), T(3, "2026-GUZ"), T(4, "2027-FINAL")], code, year).map((x) => x.code);
    expect(codes("BAHAR", null)).toEqual(["2026-BAHAR", "2027-BAHAR"]);
    expect(codes("Spring", null)).toEqual(["2026-BAHAR", "2027-BAHAR"]);
    expect(codes("GÜZ", null)).toEqual(["2026-GUZ"]);
    expect(codes("2027-BAHAR", null)).toEqual(["2027-BAHAR"]);
    expect(codes("FINAL", null)).toEqual(["2027-FINAL"]);
    expect(codes("YAZ", null)).toEqual([]);
  });
});
