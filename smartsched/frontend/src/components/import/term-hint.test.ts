/** FLT R4 #100: the season hint matches the file's year; without one it names the season's term nearest the target. */
import { describe, expect, it } from "vitest";
import { likelyTerm, seasonOf, termMismatch, yearsOf } from "./term-hint";

const T = (id: number, name: string) => ({ id, name });
const GUZ = { name: "Güz 2026-27" };

describe("yearsOf", () => {
  it("reads single years and academic years, ignores version tags", () => {
    expect(yearsOf("bahar_2026_listesi")).toEqual([2026]);
    expect(yearsOf("Güz 2026-27")).toEqual([2026, 2027]);
    expect(yearsOf("guz_2025_2026")).toEqual([2025, 2026]);
    expect(yearsOf("2025/26 bahar")).toEqual([2025, 2026]);
    expect(yearsOf("bahar_derslik_planlama_listesi_v5")).toEqual([]);
    expect(yearsOf("PHAR 240 2.0")).toEqual([]);
  });
});

describe("termMismatch (FLT R4 #100)", () => {
  it("names the term of the file's season and year, not the first season match", () => {
    const terms = [T(1, "2027-BAHAR"), T(2, "2026-BAHAR"), T(3, "Güz 2026-27")];
    expect(termMismatch("derslik_planlama_2026_bahar.xlsx", GUZ, terms)?.likely).toEqual({ id: 2, name: "2026-BAHAR" });
    expect(termMismatch("bahar_2027.xlsx", GUZ, terms)?.likely?.id).toBe(1);
    // academic-year names match on either year
    expect(termMismatch("bahar_2026-27.xlsx", GUZ, [T(4, "Bahar 2026-27"), T(5, "Bahar 2025-26")])?.likely?.id).toBe(4);
  });

  it("without a year in the file name prefers the season's term nearest the target, the earlier one on a tie", () => {
    const terms = [T(1, "Bahar 2027"), T(2, "Bahar 2026"), T(3, "Güz 2026-27")];
    const m = termMismatch("bahar_derslik_planlama_listesi_v5.xlsx", GUZ, terms);
    expect(m?.likely).toEqual({ id: 2, name: "Bahar 2026" });
    expect(m?.season).toBe("spring");
    expect(likelyTerm("spring", [], { name: "Güz 2024-25" }, [T(1, "Bahar 2027"), T(2, "Bahar 2026")])?.id).toBe(2);
  });

  it("names nothing when the file's year has no term, and stays quiet when the seasons agree", () => {
    const terms = [T(1, "Bahar 2027"), T(2, "Bahar 2026")];
    const m = termMismatch("bahar_2024.xlsx", GUZ, terms);
    expect(m).not.toBeNull();
    expect(m?.likely).toBeNull();
    expect(m?.season).toBe("spring");
    expect(termMismatch("guz_2026.xlsx", GUZ, terms)).toBeNull();
    expect(termMismatch("liste.xlsx", GUZ, terms)).toBeNull();
    expect(seasonOf("2026-BAHAR")).toBe("spring");
  });
});
