import { describe, expect, it } from "vitest";
import { DataIssues } from "./shell-extra";

describe("data notes of a run", () => {
  it("reads an imported board's answer, whose solver totals are null (FL-R20-RTB-004)", () => {
    const group = { code: "missing_enrolment", title: { tr: "Öğrenci sayısı girilmemiş sınavlar", en: "Exams without an enrolment" }, count: 99, items: [] };
    const read = DataIssues.parse({ run_id: 6, totals: { issues: 99, events_total: null, placed: null, unplaced: null, by_group: { missing_enrolment: 99 } }, groups: [group] });
    expect(read.groups.map((g) => g.count)).toEqual([99]);
    expect(read.totals).toMatchObject({ issues: 99, events_total: 0, placed: 0, unplaced: 0 });
  });
});
