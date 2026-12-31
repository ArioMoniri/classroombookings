/** FL-R18-ADM-006: a run of exams speaks of exams, and "Sorunlar" never says 0 while exams have no room. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ScheduleRun } from "@/lib/api/schemas";
import type { Locale } from "@/lib/i18n";
import { I18nProvider } from "@/lib/i18n/provider";
import { forcedBreaksOf, PublishRunButton } from "./publish-run";
import { tabProblemCount, truthOf } from "./run-truth";
import { Verdict } from "./run-view";

const run = ScheduleRun.parse({ id: 9, term_id: 1, term_code: "2026-FINAL", kind: "EXAM", horizon: "TERM", horizon_params: { weeks: [] }, status: "FEASIBLE_PARTIAL", params: {}, objective_value: null, soft_score: null, hard_score: 100, stats: { placed: 515, events_total: 609 }, diagnosis: [], parent_run_id: null, prompt_text: null, created_at: "2026-12-20T10:00:00Z", finished_at: "2026-12-20T10:01:00Z" });
const truth = truthOf({ verdict: "exceptions", placed: 515, total: 609, unplaced: 94, hard_score: 100, broken: [], broken_count: 0, exceptions_total: 0, exceptions: [{ cause: "missing_enrolment", classes: 3, findings: 3, rule: false, label: { tr: "öğrenci sayısı verilmemiş", en: "no enrolment given" } }], unplaced_list: [{ id: 1, label: "FZT 264", request_ids: [1], weeks: null }], unplaced_count: 94, headline: { tr: "515/609 sınav yerleşti", en: "515 of 609 exams placed" } })!;
const show = (locale: Locale, node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}><I18nProvider initialLocale={locale}>{node}</I18nProvider></QueryClientProvider>);

describe("an exam run", () => {
  it.each([["tr", /\bders(?!li[kğ])/i, "94 sınavın dersliği yok"], ["en", /\bclass/i, "94 exams have no room"]] as const)("the publish dialog in %s", async (locale, word, says) => {
    show(locale, <PublishRunButton run={run} published={null} truth={truth} />);
    await userEvent.click(screen.getByTestId("run-publish"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent(says);
    expect(dialog.textContent).not.toMatch(word);
  });

  it("the verdict of an imported board and of a full run", () => {
    show("tr", <Verdict r={{ ...run, status: "FEASIBLE", stats: { solver: "cpsat", events: 5, placed: 5, events_total: 5 } } as never} outcome={{ kind: "finished" }} />);
    expect(screen.getByTestId("run-verdict")).toHaveTextContent("Bütün sınavlar yerleşti");
  });

  it("the tab counts what was not placed", () => {
    expect(tabProblemCount(truth, 0, 94)).toBe(94);
    expect(tabProblemCount(null, 2, 94)).toBe(94);
    expect(tabProblemCount(null, 0, 0)).toBe(0);
  });
});

it("forced breaks refused by the server are read in words, not in the check's English", async () => {
  const { HttpError } = await import("@/lib/api/client");
  const e = new HttpError(409, "409", { code: "forced_breaks", breaks: [{ rule: "cohort_overlap", message: "cohort 'x:Y2': A day 1 P1", message_tr: "X 2. sınıf: A Pzt P1", message_en: "X year 2: A Mon P1" }] });
  expect(["X 2. sınıf: A Pzt P1", "X year 2: A Mon P1"]).toContain(forcedBreaksOf(e)?.breaks[0].message);
});
