import { describe, expect, it } from "vitest";
import { defaultTerm } from "./default-term";

const term = (name: string, date_start: string | null, is_current = false) => ({ name, date_start, is_current });
const BAHAR = "2026-02-02", FINAL = "2026-06-01", GUZ = "2026-09-21";

describe("defaultTerm", () => {
  it("opens the current term, wherever it is in the list", () => {
    expect(defaultTerm([term("FINAL", FINAL), term("GUZ", GUZ), term("BAHAR", BAHAR, true)], "2026-02-16")?.name).toBe("BAHAR");
  });
  it("between terms: the next to start, else the most recently started", () => {
    const list = [term("GUZ", GUZ), term("FINAL", FINAL), term("BAHAR", BAHAR)];
    expect(defaultTerm(list, "2026-07-15")?.name).toBe("GUZ");
    expect(defaultTerm(list, "2027-01-10")?.name).toBe("GUZ");
    expect(defaultTerm(list, "2026-01-10")?.name).toBe("BAHAR");
  });
  it("without dates the first of the list, without terms nothing", () => {
    expect(defaultTerm([term("A", null), term("B", null)], "2026-02-16")?.name).toBe("A");
    expect(defaultTerm([], "2026-02-16")).toBeUndefined();
    expect(defaultTerm(undefined, "2026-02-16")).toBeUndefined();
  });
});
