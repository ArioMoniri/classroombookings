/** FLT R4 #97: a read note is shown once per file row. L491: one progress row and one live region. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { CouncilJob } from "@/lib/api/council";
import { I18nProvider } from "@/lib/i18n/provider";
import { CouncilProgress } from "./council-progress";

const NOTE = "'Sayfa2' sayfası çalışma kitabında gizli; yine de okundu";
const step = (id: number, agent: string, duration_ms: number, message: string | null) => ({ id, file_index: 0, agent, status: "DONE", attempt: 1, started_at: "2026-10-18T09:00:00", finished_at: "2026-10-18T09:00:03", duration_ms, model: null, input_tokens: 0, output_tokens: 0, cost_usd: 0, message });
const JOB = {
  id: 1,
  status: "REVIEW",
  mode: "auto",
  ai_mode: "heuristic",
  lang: "tr",
  year_hint: null,
  progress: 100,
  phase: null,
  files: [{ index: 0, filename: "bahar_v5.xlsx", size: 10, status: "REVIEW", route_kind: "structured", route: "fast:planning-list", kinds: [], counts: {}, rule_texts: 0, message: NOTE, steps: [step(1, "intake", 3344, NOTE), step(2, "structure", 1, null)] }],
  cross_steps: [],
  plan: null,
  summary: {},
  usage: {},
  commits: [],
  error: null,
  created_at: "2026-10-18T09:00:00",
  finished_at: null,
} as unknown as CouncilJob;

const show = (job: CouncilJob, client: QueryClient) => (
  <QueryClientProvider client={client}>
    <I18nProvider initialLocale="tr">
      <CouncilProgress job={job} />
    </I18nProvider>
  </QueryClientProvider>
);
const client = () => new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });

describe("CouncilProgress (FLT R4 #97, L491)", () => {
  it("shows the hidden-sheet note once and no per-step marks", () => {
    render(show(JOB, client()));
    const row = screen.getByTestId("file-0");
    expect((row.textContent?.match(/yine de okundu/g) ?? []).length).toBe(1);
    expect(within(row).queryAllByTestId("file-read-note")).toHaveLength(0);
    expect(within(row).queryByText(/Yapı|Alım/)).toBeNull();
    expect(screen.getAllByRole("progressbar")).toHaveLength(1);
    expect(screen.getByTestId("onboarding-news")).toBeEmptyDOMElement(); // an opened old job announces nothing
  });

  it("says each file as it finishes, then the job, and names the step a file failed at", () => {
    const file = (index: number, status: string, steps: unknown[] = []) => ({ ...JOB.files[0], index, filename: `f${index}.xlsx`, status, message: null, steps });
    const at = (status: string, ...files: unknown[]) => ({ ...JOB, status, files }) as unknown as CouncilJob;
    const running = { ...step(1, "extract", 0, null), status: "RUNNING" };
    const c = client();
    const view = render(show(at("RUNNING", file(0, "RUNNING", [running]), file(1, "PENDING")), c));
    expect(screen.getByTestId("file-0")).toHaveTextContent("Okunuyor · Çıkarma");
    const news = screen.getByTestId("onboarding-news");
    expect(news).toHaveAttribute("role", "status");
    view.rerender(show(at("RUNNING", file(0, "DONE"), file(1, "RUNNING", [running])), c));
    expect(news).toHaveTextContent("f0.xlsx okundu.");
    view.rerender(show(at("RUNNING", file(0, "DONE"), file(1, "FAILED", [{ ...running, status: "FAILED" }])), c));
    expect(news).toHaveTextContent("f1.xlsx okunamadı.");
    expect(screen.getByTestId("file-1")).toHaveTextContent("Başarısız · Çıkarma");
    view.rerender(show(at("REVIEW", file(0, "DONE"), file(1, "FAILED")), c));
    expect(news).toHaveTextContent("Okuma bitti: 1 dosya okundu, 1 dosya okunamadı.");
  });
});
