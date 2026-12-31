/** The last check's import findings: #439 (the fields follow the term whose code is typed; weeks dated outside it need a
 * yes with both ranges in sight), #440 (a file nothing came of says so), #441 (sheet types and fields in words). */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewOut, type CouncilJob } from "@/lib/api/council";
import { I18nProvider } from "@/lib/i18n/provider";
import { CommitPanel } from "./commit-panel";
import { CouncilProgress } from "./council-progress";
import { ReviewPanel } from "./review-panel";

const TERMS = [
  { id: 1, code: "2026-BAHAR", name: "Bahar 2026", week_count: 15 },
  { id: 2, code: "2027-BAHAR", name: "Bahar 2027", week_count: 14 },
];
const JOB = {
  id: 9, status: "READY", ai_mode: "heuristic", phase: null, progress: 100, year_hint: null, summary: {},
  files: [{ index: 0, filename: "bahar_2026.xlsx", status: "DONE", kinds: [], counts: { booking: 3 }, steps: [], route: "fast:planning-list" }],
  plan: { groups: [{ key: "g0", code: "2026-BAHAR", name: "2026 Bahar", kind: "REGULAR", year: 2026, files: [0], week_count: 15, start_date: "2026-02-09", end_date: null, confidence: 0.9, evidence: [] }], global_files: [], unassigned_files: [] },
} as unknown as CouncilJob;
const REFUSED = {
  detail: {
    code: "weeks_outside_term", message: "15 weeks of the file lie outside the term 2027-BAHAR.", message_tr: "Dosyadaki 15 hafta 2027-BAHAR döneminin dışında.",
    term_code: "2027-BAHAR", weeks: 15, file_start: "2026-02-09", file_end: "2026-05-24", term_start: "2027-02-01", term_end: "2027-05-14", assumed_year: null,
  },
};
const DRY = { on_conflict: "keep", counts: { terms: { create: 0, update: 1, unchanged: 0, conflict: 0 } }, rows: [], rows_total: 0, conflicts_total: 0 };

let bodies: Record<string, unknown>[] = [];
beforeEach(() => {
  bodies = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
    const url = String(input instanceof Request ? input.url : input);
    if (/\/commit$/.test(url)) {
      const body = JSON.parse(String(init?.body)) as { term: { code: string }; confirm_outside_dates?: boolean };
      bodies.push(body);
      if (body.term.code === "2027-BAHAR" && !body.confirm_outside_dates) return json(REFUSED, 409);
      return json({ ...DRY, result: { term_code: body.term.code, term_changes: body.confirm_outside_dates ? [{ field: "week_count", from: 14, to: 15 }, { field: "end_date", from: null, to: "2027-05-14" }] : [] } });
    }
    return json(/\/terms/.test(url) ? TERMS : []);
  }));
});
afterEach(() => vi.unstubAllGlobals());

const wrap = (ui: React.ReactNode, locale: "tr" | "en" = "tr") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale={locale}>{ui}</I18nProvider>
    </QueryClientProvider>,
  );
const type = (id: string, value: string) => fireEvent.change(screen.getByTestId(id), { target: { value } });

describe("#439: the fields follow the term whose code is typed", () => {
  const panel = (onCommit = vi.fn()) => {
    wrap(<CommitPanel job={JOB} blocking={0} busy={false} result={null} onCommit={onCommit} />);
    return onCommit;
  };

  it("shows an existing term's own name and length, read only, and a new term's as proposed or typed", async () => {
    panel();
    await screen.findByTestId("onboarding-term-match");
    expect(screen.getByTestId("term-name")).toHaveValue("Bahar 2026");
    type("term-code", "2027-bahar"); // any case: the term is the same
    expect(screen.getByTestId("onboarding-term-match")).toHaveTextContent("Var olan dönem: 2027-BAHAR (14 hafta)");
    expect(screen.getByTestId("term-name")).toHaveValue("Bahar 2027");
    expect(screen.getByTestId("term-weeks")).toHaveValue(14);
    expect(screen.getByTestId("term-name")).toHaveAttribute("readonly");
    expect(screen.getByTestId("term-weeks")).toHaveAttribute("readonly");
    type("term-code", "2029-BAHAR"); // a new one: never the name of the term typed over
    expect(screen.getByTestId("term-name")).toHaveValue("2026 Bahar");
    expect(screen.getByTestId("term-name")).not.toHaveAttribute("readonly");
    type("term-name", "Bahar 2029");
    type("term-weeks", "13");
    fireEvent.click(screen.getByTestId("onboarding-diff-button"));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({ term: { code: "2029-BAHAR", name: "Bahar 2029", week_count: 13 } });
    expect(bodies[0]).not.toHaveProperty("confirm_outside_dates");
  });

  it("shows both date ranges and writes nothing until a person ticks it, for that term only", async () => {
    const onCommit = panel();
    await screen.findByTestId("onboarding-term-match");
    type("term-code", "2027-bahar");
    fireEvent.click(screen.getByTestId("onboarding-commit-button"));
    const box = await screen.findByTestId("onboarding-outside-dates");
    expect(bodies[0]).toMatchObject({ term: { code: "2027-BAHAR", name: "Bahar 2027", week_count: 14 } });
    for (const text of ["Dosyadaki haftalar 2027-BAHAR döneminin dışında", "2026", "2027", "geri alınamaz"]) expect(box).toHaveTextContent(text);
    expect(within(box).getAllByRole("definition")).toHaveLength(2);
    expect(screen.queryByTestId("onboarding-commit-confirm")).toBeNull();
    for (const id of ["onboarding-diff-button", "onboarding-commit-button", "onboarding-commit-capsule-button"]) expect(screen.getByTestId(id)).toBeDisabled();

    fireEvent.click(within(box).getByRole("checkbox", { name: "Yine de 2027-BAHAR dönemine yaz" }));
    fireEvent.click(screen.getByTestId("onboarding-commit-button"));
    const dialog = await screen.findByTestId("onboarding-commit-confirm");
    expect(bodies[1]).toMatchObject({ dry_run: true, confirm_outside_dates: true });
    expect(within(dialog).getByTestId("onboarding-term-changes")).toHaveTextContent("2027-BAHAR · hafta sayısı: 14 → 15");
    expect(within(dialog).getByTestId("onboarding-term-changes")).toHaveTextContent("bitiş tarihi: yok →");
    fireEvent.click(within(dialog).getByTestId("onboarding-commit-confirm-button"));
    expect(onCommit).toHaveBeenCalledWith(expect.objectContaining({ confirm_outside_dates: true }));

    // another term: the yes was not given for it
    type("term-code", "2026-BAHAR");
    expect(screen.queryByTestId("onboarding-outside-dates")).toBeNull();
    fireEvent.click(screen.getByTestId("onboarding-diff-button"));
    await waitFor(() => expect(bodies).toHaveLength(3));
    expect(bodies[2]).not.toHaveProperty("confirm_outside_dates");
  });
});

describe("#440: a file nothing came of", () => {
  it("says so on its row", () => {
    const said = "Bu dosyada kullanılabilir bir satır bulunamadı.";
    wrap(<CouncilProgress job={{ ...JOB, files: [{ ...JOB.files[0]!, counts: {}, message: said }] }} />);
    expect(screen.getByTestId("file-message")).toHaveTextContent(said);
    expect(screen.getByTestId("file-message")).toHaveClass("text-label-1");
  });
});

describe("#441: the answers of a question are words", () => {
  const labels = { calendar: { tr: "Takvim / tatiller", en: "Calendar / holidays" }, other: { tr: "Başka bir tablo", en: "Another table" } };
  const fields = { "": { tr: "Kullanılmıyor", en: "Not used" }, capacity: { tr: "Kapasite", en: "Capacity" } };
  const review = ReviewOut.parse({
    job_id: 9, status: "REVIEW", blocking: 2, threshold: 0.75, plan: null,
    items: [
      { id: "cls:0:0", kind: "classification", title: "takvim.xlsx / Takvim: bu sayfanın türü anlaşılamadı. Türünü seçin.", blocking: true, decision: null, current: { kind: "other" }, options: ["calendar", "other"], option_labels: labels },
      { id: "map:0:0:1", kind: "mapping", title: "x", blocking: true, decision: null, current: { field: "capacity" }, options: ["", "capacity"], option_labels: fields },
    ],
  });
  it.each([["tr", ["Takvim / tatiller", "Başka bir tablo", "Kullanılmıyor", "Kapasite"]], ["en", ["Calendar / holidays", "Another table", "Not used", "Capacity"]]] as const)("in %s", (locale, words) => {
    const onDecide = vi.fn();
    wrap(<ReviewPanel review={review} busy={false} onDecide={onDecide} />, locale);
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(words);
    const row = screen.getByTestId("review-cls:0:0");
    fireEvent.change(within(row).getByRole("combobox"), { target: { value: "calendar" } });
    fireEvent.click(within(row).getAllByRole("button")[0]!);
    expect(onDecide).toHaveBeenCalledWith([{ id: "cls:0:0", action: "edit", value: { kind: "calendar" } }]);
  });
});
