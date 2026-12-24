/**
 * Round-5 #70 re-test (FL-R5-ADM-017): a FEASIBLE_PARTIAL run with a truth renders its accepted exceptions as one
 * `li` per group (`exception-group`, its count in `data-classes`), and the headline's number is their sum.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import type { ScheduleRun } from "@/lib/api/schemas";
import { truthOf } from "./run-truth";
import { Verdict } from "./run-view";

const truth = truthOf({
  verdict: "exceptions", placed: 515, total: 530, unplaced: 15, hard_score: 100, broken: [], broken_count: 0, exceptions_total: 271,
  exceptions: [
    { cause: "D1", classes: 130, findings: 130, rule: true, label: { tr: "planlayıcının kilitlediği derslik sınıfa küçük", en: "the planner's locked room is too small or lacks a feature" } },
    { cause: "D2", classes: 113, findings: 60, rule: true, label: { tr: "aynı saate sabitlenmiş iki dersin çakışması", en: "two classes the planning list fixes at the same time clash" } },
    { cause: "week_split", classes: 15, findings: 15, rule: true, label: { tr: "kilitli ders başka derslikte", en: "a locked class uses another room" } },
    { cause: "outside_pool", classes: 13, findings: 13, rule: true, label: { tr: "havuz dışı derslikte çakışma", en: "overlaps in rooms outside the room pool" } },
    { cause: "missing_enrolment", classes: 26, findings: 26, rule: false, label: { tr: "öğrenci sayısı verilmemiş", en: "no enrolment given; a fallback size was used" } },
  ],
  unplaced_list: [], unplaced_count: 15,
  headline: { tr: "515/530 ders yerleşti · kesin kurallar korundu; 271 kabul edilmiş istisna listelendi", en: "515 of 530 classes placed · hard rules held; 271 accepted exception(s) listed" },
})!;

// the fields `Verdict` reads (status, solver stats, diagnosis, prompt): a solver run, not an imported board
const run7 = { id: 7, status: "FEASIBLE_PARTIAL", stats: { solver: "cpsat", events: 530, events_total: 530, placed: 515 }, diagnosis: [], prompt_text: null, error: null, finished_at: "2026-12-20T10:00:00Z" } as unknown as ScheduleRun;

describe("#70: /runs/7 verdict lists the exception groups as li items whose counts sum to the headline number", () => {
  it("five li, data-classes summing to 297, the headline says 297", () => {
    render(
      <I18nProvider initialLocale="en">
        <Verdict r={run7} truth={truth} outcome={{ kind: "finished" }} />
      </I18nProvider>,
    );
    const verdict = screen.getByTestId("run-verdict");
    expect(verdict).toHaveAttribute("data-state", "exceptions");
    expect(verdict.querySelector("p")).toHaveTextContent("515 of 530 classes placed · hard rules held; 297 accepted exception(s) listed");
    const items = screen.getAllByTestId("exception-group");
    expect(items).toHaveLength(5);
    expect(screen.getByTestId("verdict-exceptions").querySelectorAll("li")).toHaveLength(5);
    const sum = items.reduce((a, li) => a + Number(li.getAttribute("data-classes")), 0);
    expect(sum).toBe(297);
    expect(screen.getByTestId("verdict-exceptions")).toHaveAttribute("data-total", "297");
    expect(items[0]).toHaveTextContent("the planner's locked room is too small or lacks a feature · 130 classes");
    expect(items[4]).toHaveTextContent("no enrolment given; a fallback size was used · 26 classes");
  });
});
