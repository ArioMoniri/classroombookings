/**
 * Round-3 #70 / #69: one exception count - the sum of the groups the report lists - and broken rules grouped by rule
 * with Turkish text throughout.
 */
import { describe, expect, it } from "vitest";
import { brokenGroups, brokenText, exceptionsShown, headlineOf, problemCount, truthOf } from "./run-truth";

const four = truthOf({
  verdict: "exceptions", placed: 687, total: 719, unplaced: 32, hard_score: 100, broken: [], broken_count: 0, exceptions_total: 403,
  exceptions: [
    { cause: "D1", classes: 158, findings: 158, rule: true, label: { tr: "planlayıcının küçük dersliği korundu", en: "planner's small room kept" } },
    { cause: "D2", classes: 199, findings: 100, rule: true, label: { tr: "sabit saat çakışması", en: "fixed clash" } },
    { cause: "manual", classes: 46, findings: 46, rule: true, label: { tr: "elle taşındı", en: "moved by hand" } },
    { cause: "missing_enrolment", classes: 76, findings: 76, rule: false, label: { tr: "öğrenci sayısı verilmemiş", en: "no enrolment" } },
  ],
  headline: { tr: "687/719 ders yerleşti · kesin kurallar korundu; 403 kabul edilmiş istisna listelendi", en: "687 of 719 classes placed · hard rules held; 403 accepted exception(s) listed" },
})!;

describe("one exception count (#70)", () => {
  it("the verdict count is the sum of the listed groups, in the headline and in 'Sorun'", () => {
    expect(exceptionsShown(four).total).toBe(158 + 199 + 46 + 76);
    expect(headlineOf(four, "tr")).toBe("687/719 ders yerleşti · kesin kurallar korundu; 479 kabul edilmiş istisna listelendi");
    expect(headlineOf(four, "en")).toContain("479 accepted exception(s)");
    expect(problemCount(four)).toBe(479);
  });
});

describe("broken rules grouped by rule (#69)", () => {
  const entry = (i: number) => ({
    rule: "locked_room", request_ids: [600 + (i % 40)], explained: false, reason: null, by_name: null, at: null,
    message: `ING 202 §${10 + (i % 40)}: locked to A${101 + (i % 9)}, placed in B203 in week(s) [${1 + (i % 15)}]`,
    message_tr: `ING 202 §${10 + (i % 40)}: kilitli derslik A${101 + (i % 9)}, yerleştiği derslik B203 in ${1 + (i % 15)}. hafta`,
  });
  it("200 room × week entries of one rule are one group of 40 classes with the first class as the example", () => {
    const groups = brokenGroups(Array.from({ length: 200 }, (_, i) => entry(i)), true);
    expect(groups).toEqual([{ rule: "locked_room", classes: 40, example: "ING 202 §10" }]);
  });
  it("the cell-first sentence names the first class after the cell; most frequent rule first", () => {
    const cell = { rule: "room_double_booking", request_ids: [1, 2], explained: true, reason: "onay", by_name: null, at: null, message: "C201 week 3 day 1 P2: HEM 242, MAT 112 §1", message_tr: "C201 · 3. hafta Pzt P2: HEM 242, MAT 112 §1" };
    const groups = brokenGroups([cell, entry(0), entry(1), entry(2)], true);
    expect(groups.map((g) => g.rule)).toEqual(["locked_room", "room_double_booking"]);
    expect(groups[1]).toMatchObject({ classes: 2, example: "HEM 242" });
  });
  it("no English ' in ' survives in the Turkish sentence", () => {
    expect(brokenText(entry(0), true)).toBe("ING 202 §10: kilitli derslik A101, yerleştiği derslik B203, 1. hafta");
    expect(brokenText(entry(0), false)).toContain(" in week(s) [1]");
  });
});
