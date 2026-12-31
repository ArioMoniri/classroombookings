/** Round-4 flow loop, lane FE-2: #97 (the commit's live-region sentence has separators) and ENH #106 (Fark leads
 * until a diff for the current inputs exists, then Yaz). */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CommitOut, CouncilJob } from "@/lib/api/council";
import { I18nProvider } from "@/lib/i18n/provider";
import { CommitPanel, commitSummary } from "./commit-panel";

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
const DRY = { on_conflict: "keep", counts: { meeting_requests: { create: 39, update: 0, unchanged: 0, conflict: 0 } }, rows: [], rows_total: 0, conflicts_total: 0, result: { term_code: "2026-BAHAR-R4T" } };
beforeEach(() =>
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input instanceof Request ? input.url : input), "http://localhost");
    return /\/commit$/.test(url.pathname) ? json(DRY) : json([]);
  })),
);
afterEach(() => vi.unstubAllGlobals());

const JOB = {
  id: 3,
  files: [{ index: 0, filename: "bahar_v5.xlsx" }],
  plan: { groups: [{ key: "g0", code: "2026-BAHAR-R4T", name: "Bahar 2026", kind: "REGULAR", year: 2026, files: [0], week_count: 14, start_date: null, end_date: null, confidence: 0.9, evidence: [] }], global_files: [], unassigned_files: [] },
  year_hint: 2026,
  summary: {},
} as unknown as CouncilJob;
const RESULT = { term_code: "2026-BAHAR-R4T", files: [0], fast_path: [], general: { merges_applied: 1 }, constraints_created: [], constraints_rejected: [], constraints_total: 39, changes: { constraints: { create: 39, update: 0, unchanged: 0, conflict: 0 }, instructors: { create: 12, update: 0, unchanged: 3, conflict: 0 } } } as unknown as CommitOut;

const wrap = (result: CommitOut | null) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <CommitPanel job={JOB} blocking={0} busy={false} result={result} onCommit={() => undefined} />
      </I18nProvider>
    </QueryClientProvider>,
  );

describe("commit result for a screen reader (FLT R4 #97)", () => {
  it("joins the lines with ' · ' in one status sentence; the visible block is not the live region", () => {
    wrap(RESULT);
    const status = screen.getByTestId("onboarding-result-status");
    expect(status).toHaveAttribute("role", "status");
    expect(status.textContent).toContain("2026-BAHAR-R4T dönemine yazıldı · Kurallar: 39 yeni · 0 değişti · Öğretim elemanları: 12 yeni · 0 değişti · 1 birleştirme uygulandı");
    expect(status.textContent).not.toMatch(/[a-zıü][A-ZİÜ]/);
    expect(screen.getByTestId("onboarding-result")).not.toHaveAttribute("role", "status");
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(commitSummary(["a", "", null, " b "])).toBe("a · b");
  });
});

describe("Fark before Kaydet (ENH R4 #106)", () => {
  it("Farkı göster is primary until the diff ran, then Yaz; a changed input brings 'Farkı yenile' back", async () => {
    wrap(null);
    const diff = screen.getByTestId("onboarding-diff-button");
    const write = screen.getByTestId("onboarding-commit-button");
    const capsule = screen.getByTestId("onboarding-commit-capsule-button");
    expect(diff).toHaveAttribute("data-primary", "true");
    expect(write).not.toHaveAttribute("data-primary");
    await waitFor(() => expect(write).toBeEnabled()); // once the terms are read (R20 ADM-008); the gate is the blocking count, not the diff
    expect(capsule).toHaveAttribute("data-action", "diff");
    expect(capsule).toHaveTextContent("Farkı göster");
    const user = userEvent.setup();
    await user.click(diff);
    await screen.findByTestId("onboarding-diff");
    expect(diff).not.toHaveAttribute("data-primary");
    expect(write).toHaveAttribute("data-primary", "true");
    expect(capsule).toHaveAttribute("data-action", "write");
    expect(capsule).toHaveTextContent("Yaz");
    await user.type(screen.getByTestId("term-code"), "X");
    await waitFor(() => expect(diff).toHaveAttribute("data-primary", "true"));
    expect(diff).toHaveTextContent("Farkı yenile");
    expect(write).not.toHaveAttribute("data-primary");
  });
});

it("the confirm counts exam requests too: an exam file does not say 0", async () => {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input instanceof Request ? input.url : input), "http://localhost");
    return /\/commit$/.test(url.pathname) ? json({ ...DRY, counts: { exam_requests: { create: 922, update: 0, unchanged: 0, conflict: 0 } } }) : json([]);
  }));
  wrap(null);
  const write = screen.getByTestId("onboarding-commit-button");
  await waitFor(() => expect(write).toBeEnabled());
  await userEvent.setup().click(write);
  expect(await screen.findByTestId("onboarding-commit-confirm")).toHaveTextContent("dönemine 922 yeni talep yazılacak");
});
