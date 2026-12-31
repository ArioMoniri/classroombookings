import { describe, expect, it } from "vitest";
import { rowsAround } from "./source-rows";

const ALL = [
  { sheet: "Güz", header: ["Ders", "Derslik"], rows: [{ row: 2, cells: ["A", "1"] }, { row: 3, cells: ["B", "2"] }, { row: 5, cells: ["C", "3"] }] },
  { sheet: "Bahar", header: [], rows: [{ row: 3, cells: ["X", "9"] }] },
];

describe("rowsAround", () => {
  it("gives the row with one on each side, from its own sheet", () => {
    expect(rowsAround(ALL, { file: "a.xlsx", sheet: "Güz", row: 3 })).toEqual({
      header: ["Ders", "Derslik"],
      rows: [{ row: 2, cells: ["A", "1"], hit: false }, { row: 3, cells: ["B", "2"], hit: true }, { row: 5, cells: ["C", "3"], hit: false }],
    });
    expect(rowsAround(ALL, { sheet: "Bahar", row: 3 })?.rows).toHaveLength(1);
  });

  it("is absent without a table row: a page, a paragraph, a row past the limit", () => {
    expect(rowsAround(ALL, { file: "a.pdf", page: 2 })).toBeUndefined();
    expect(rowsAround(ALL, { sheet: "Güz", row: 900 })).toBeUndefined();
    expect(rowsAround([], { row: 3 })).toBeUndefined();
  });
});
