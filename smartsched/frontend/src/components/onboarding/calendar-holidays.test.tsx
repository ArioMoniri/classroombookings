/** Holidays of an uploaded academic calendar: one question each in the review (never part of "accept all"), and plain
 * sentences about every calendar row in the diff and the result. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommitOut, ReviewOut, type CouncilJob } from "@/lib/api/council";
import { I18nProvider } from "@/lib/i18n/provider";
import { CommitPanel } from "./commit-panel";
import { predictedRoute } from "./copy";
import { ACCEPTED_FORMATS } from "./file-drop";
import { holidayTerm } from "./onboarding-flow";
import { ReviewPanel } from "./review-panel";

const choices = (tr: string) => [
  { code: "merge", label_tr: tr, label_en: "Add as a holiday" },
  { code: "keep_new", label_tr: "Ekleme", label_en: "Do not add" },
];
const GUZ = { id: 1, code: "2026-GUZ", name: "Güz" };
const base = { kind: "holiday", blocking: false, decision: null, file_index: 0 };
const review = ReviewOut.parse({
  job_id: 4,
  status: "READY",
  blocking: 0,
  threshold: 0.8,
  plan: null,
  items: [
    { ...base, id: "h:1", title: "Cumhuriyet Bayramı: 29.10.2026 (2026-GUZ dönemi)", state: "new", terms: [GUZ], notes: [], choices: choices("Tatil olarak ekle") },
    { ...base, id: "h:2", title: "Arife: 28.10.2026", state: "new", terms: [GUZ], notes: [{ code: "half_day", tr: "Dosyada yarım gün yazıyor.", en: "The file says half a day." }], choices: choices("Bütün gün tatil yap") },
    { ...base, id: "h:3", title: "Bayram: 19.05.2027", state: "new", terms: [{ code: "2027-BAHAR", name: "Bahar" }, { code: "2027-FINAL", name: "Final" }], notes: [], choices: choices("Tatil olarak ekle") },
    { ...base, id: "h:4", title: "Yılbaşı: 01.01.2027", state: "there", terms: [], notes: [{ code: "there", tr: "Zaten var: 2026-GUZ, Yılbaşı.", en: "Already there: 2026-GUZ, Yılbaşı." }], choices: [] },
  ],
});

describe("holidays of a calendar in the review", () => {
  const setup = () => {
    const onDecide = vi.fn();
    render(
      <I18nProvider initialLocale="tr">
        <ReviewPanel review={review} busy={false} onDecide={onDecide} />
      </I18nProvider>,
    );
    return onDecide;
  };

  it("asks about each one and never offers to accept them together", async () => {
    const onDecide = setup();
    const user = userEvent.setup();
    expect(screen.getByRole("region", { name: "Takvimdeki tatiller" })).toBeInTheDocument();
    expect(screen.queryByTestId("review-accept-all")).toBeNull();
    const add = within(screen.getByTestId("review-h:1")).getByRole("button", { name: "Tatil olarak ekle" });
    expect(add).toHaveClass("pointer-coarse:min-h-11");
    await user.click(add);
    expect(onDecide).toHaveBeenLastCalledWith([{ id: "h:1", action: "accept" }]);
    await user.click(within(screen.getByTestId("review-h:1")).getByRole("button", { name: "Ekleme" }));
    expect(onDecide).toHaveBeenLastCalledWith([{ id: "h:1", action: "reject" }]);
  });

  it("says what is odd about a half day, asks for the term when two have the day, and has no buttons for one already there", async () => {
    const onDecide = setup();
    const user = userEvent.setup();
    const half = screen.getByTestId("review-h:2");
    expect(half).toHaveTextContent("Dosyada yarım gün yazıyor.");
    expect(within(half).getByRole("button", { name: "Bütün gün tatil yap" })).toBeInTheDocument();
    const two = screen.getByTestId("review-h:3");
    await user.selectOptions(within(two).getByRole("combobox", { name: "Eklenecek dönem" }), "2027-FINAL");
    await user.click(within(two).getByRole("button", { name: "Tatil olarak ekle" }));
    expect(onDecide).toHaveBeenLastCalledWith([{ id: "h:3", action: "edit", value: { term: "2027-FINAL" } }]);
    const there = screen.getByTestId("review-h:4");
    expect(there).toHaveTextContent("Zaten var: 2026-GUZ, Yılbaşı.");
    expect(within(there).queryByRole("button")).toBeNull();
  });

  it("offers the term most of the holidays belong to", () => {
    expect(holidayTerm(review.items)).toBe("2026-GUZ");
    expect(holidayTerm([])).toBeNull();
  });
});

const CAL = {
  added: [{ name: "Cumhuriyet Bayramı", start_date: "2026-10-29", end_date: "2026-10-29", term: "2026-GUZ" }],
  already: [],
  not_added: [{ name: "Kar tatili", start_date: "2027-01-05", end_date: "2027-01-04", term: null, reason: "reversed" }],
  counts: { added: 1, already: 2, not_added: 1, rejected: 0, undecided: 3, exam_rows: 1, other_rows: 5 },
};
const DRY = { on_conflict: "keep", counts: { holidays: { create: 1, update: 0, unchanged: 2, conflict: 0 } }, rows: [], rows_total: 0, conflicts_total: 0, result: { term_code: "2026-GUZ", calendar: CAL } };
const TERMS = [{ id: 1, code: "2026-GUZ", name: "2026 Güz", week_count: 16 }];
const JOB = { id: 4, files: [{ index: 0, filename: "takvim.xlsx" }], plan: { groups: [], global_files: [0] }, summary: {}, year_hint: null } as unknown as CouncilJob;
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

describe("the calendar in the diff and the result", () => {
  beforeEach(() =>
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => json(/\/commit$/.test(new URL(String(input instanceof Request ? input.url : input), "http://localhost").pathname) ? DRY : TERMS))),
  );
  afterEach(() => vi.unstubAllGlobals());
  const panel = (result: CommitOut | null, decided = "") => (
    <QueryClientProvider client={client}>
      <I18nProvider initialLocale="tr">
        <CommitPanel job={JOB} blocking={0} busy={false} result={result} onCommit={() => undefined} decided={decided} termHint="2026-GUZ" />
      </I18nProvider>
    </QueryClientProvider>
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  it("offers the holidays' term, says in the diff what will come of every row, and drops the diff on a new decision", async () => {
    const { rerender } = render(panel(null));
    await screen.findByTestId("onboarding-term-match");
    expect(screen.getByTestId("term-code")).toHaveValue("2026-GUZ");
    await userEvent.setup().click(screen.getByTestId("onboarding-diff-button"));
    const box = await screen.findByTestId("onboarding-calendar");
    for (const line of [
      "1 tatil eklenecek (2026-GUZ)",
      "2 tatil zaten var, ikinci kez eklenmez",
      "3 tatil için karar verilmedi, eklenmeyecek",
      "Eklenemeyen: Kar tatili. Bitiş tarihi başlangıçtan önce.",
      "Takvimdeki 1 sınav haftası satırı yalnız okundu: sınav eklenmez, sınav tarihi değişmez",
      "Takvimdeki öteki 5 satır yalnız okundu, bir şey eklenmez",
    ])
      expect(box).toHaveTextContent(line);
    rerender(panel(null, "[h:1]"));
    expect(screen.queryByTestId("onboarding-diff")).toBeNull();
  });

  it("says it again after writing, also to a screen reader", () => {
    const result = CommitOut.parse({ term_id: 1, term_code: "2026-GUZ", term_created: false, files: [0], fast_path: [], general: {}, constraints_created: [], constraints_rejected: [], changes: DRY.counts, calendar: CAL });
    render(panel(result));
    expect(screen.getByTestId("onboarding-calendar")).toHaveTextContent("1 tatil eklendi (2026-GUZ)");
    expect(screen.getByTestId("onboarding-result-status").textContent).toContain("sınav tarihi değişmez");
  });
});

describe("web pages", () => {
  it("are accepted and read on the server", () => {
    expect(ACCEPTED_FORMATS).toEqual(expect.arrayContaining([".html", ".htm", ".xls"]));
    expect(predictedRoute("liste.htm")).toBe("direct");
  });
});
