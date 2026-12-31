/**
 * FLT R3 #61 / ENH R3 #62, model tests on the /bookings toolbar decisions.
 * #61: back after "Göster" left /bookings for /reserve because every change was a replace: applying a changed sheet
 * pushes one entry. #62: desktop bookers get the simple toolbar (≤ 6 controls), planners the full one, phones the
 * compact row.
 */
import { describe, expect, it } from "vitest";
import { filtersApplyHistory, toolbarMode } from "./bookings-view";

describe("#61 Göster and the history", () => {
  it("pushes one entry when the filters changed while the sheet was open (room search 606), nothing when unchanged", () => {
    expect(filtersApplyHistory("date=2027-02-04", "date=2027-02-04&q=606")).toBe("push");
    expect(filtersApplyHistory("date=2027-02-04&lens=free", "date=2027-02-04&lens=free")).toBe("none");
    expect(filtersApplyHistory("", "")).toBe("none");
  });
});

describe("#62 toolbar per person", () => {
  it("desktop booker → simple; planner → full; any phone or tablet → compact", () => {
    expect(toolbarMode(false, false)).toBe("simple");
    expect(toolbarMode(true, false)).toBe("full");
    expect(toolbarMode(false, true)).toBe("compact");
    expect(toolbarMode(true, true)).toBe("compact");
  });
});
