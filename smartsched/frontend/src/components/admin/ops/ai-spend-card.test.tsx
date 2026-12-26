/** W3E-07: the AI spend card shows recorded usage only: no $0 for a call without a recorded cost, no empty tiles. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { aiAdminApi, type OrgState } from "@/lib/api/ai-admin";
import { I18nProvider } from "@/lib/i18n/provider";
import { AiSpendCard } from "./ai-spend-card";

const org = (over: Partial<OrgState> = {}): OrgState => ({ day_tokens: 0, month_tokens: 1200, month_cost_usd: 3.5, month_calls: 4, budget_tokens: 0, budget_cost_usd: 0, pct: null, state: "none", soft_pct: 80, month: "2026-12", ...over });

function show(o: OrgState | null) {
  const spy = vi.spyOn(aiAdminApi, "summary");
  if (o) spy.mockResolvedValue({ org: o, by_feature: [], feature_labels: {} });
  else spy.mockRejectedValue(new Error("offline"));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <AiSpendCard />
      </I18nProvider>
    </QueryClientProvider>,
  );
}
afterEach(() => vi.restoreAllMocks());

describe("AiSpendCard", () => {
  it("shows the recorded cost and the budget", async () => {
    show(org({ budget_cost_usd: 10, pct: 35, state: "ok" }));
    expect(await screen.findByTestId("ops-ai-cost")).toHaveTextContent(/3,5/);
    expect(screen.getByTestId("ops-ai-budget")).toHaveTextContent("%35");
    expect(screen.getByRole("link")).toHaveAttribute("href", "/admin/ai?tab=usage");
  });

  it("says a cost is not recorded instead of $0", async () => {
    show(org({ month_cost_usd: 0 }));
    expect(await screen.findByTestId("ops-ai-cost")).toHaveTextContent("Kayıtlı maliyet yok");
  });

  it("says there was no use this month, and that loading failed", async () => {
    show(org({ month_calls: 0, month_tokens: 0, month_cost_usd: 0 }));
    expect(await screen.findByTestId("ops-ai-empty")).toBeInTheDocument();
    expect(screen.queryByTestId("ops-ai-cost")).toBeNull();
  });

  it("reports a failed load", async () => {
    show(null);
    expect(await screen.findByRole("alert")).toHaveTextContent("Yapay zekâ kullanımı alınamadı");
  });
});
