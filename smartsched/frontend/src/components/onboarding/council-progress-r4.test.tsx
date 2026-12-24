/** FLT R4 #97: a read note is shown once per file row, phase chips read "Alım: Bitti · 3,3 s". */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { CouncilJob } from "@/lib/api/council";
import { I18nProvider } from "@/lib/i18n/provider";
import { CouncilProgress, durationText, phaseText } from "./council-progress";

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

describe("CouncilProgress copy (FLT R4 #97)", () => {
  it("shows the hidden-sheet note once and phases as 'Alım: Bitti · 3,3 s'", () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } })}>
        <I18nProvider initialLocale="tr">
          <CouncilProgress job={JOB} />
        </I18nProvider>
      </QueryClientProvider>,
    );
    const row = screen.getByTestId("file-0");
    expect((row.textContent?.match(/yine de okundu/g) ?? []).length).toBe(1);
    expect(within(row).queryAllByTestId("file-read-note")).toHaveLength(0);
    const intake = within(row).getByTestId("step-intake");
    expect(intake).toHaveAttribute("aria-label", "Alım: Bitti · 3,3 s");
    expect(intake.getAttribute("title")).not.toContain("gizli");
    expect(within(row).getByTestId("step-structure")).toHaveAttribute("aria-label", "Yapı: Bitti · 1 ms");
    expect(intake.textContent).toBe("Alım"); // no " :" glue for readers of the rendered text
  });

  it("formats durations and the phase sentence", () => {
    const n = (v: number, o?: Intl.NumberFormatOptions) => new Intl.NumberFormat("tr-TR", o).format(v);
    expect(durationText(3344, n)).toBe("3,3 s");
    expect(durationText(999, n)).toBe("999 ms");
    expect(phaseText("Alım", "Bitti")).toBe("Alım: Bitti");
  });
});
