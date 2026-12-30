/**
 * #194: a plan with nothing to assign (an exam run that seats no exam) says so once, with no success line, no headline
 * and no duty views; the form warns before such a plan is made; and a plan started from the panel gives its title the
 * focus, because the button that started it is gone.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlanDetail } from "@/lib/api/invigilation";
import { I18nProvider } from "@/lib/i18n/provider";
import fx from "./__fixtures__/add-duty-final.json";

const state = vi.hoisted(() => ({ plan: null as unknown }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/exams/invigilation" }));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/client")>()),
  request: async () => state.plan,
}));

import { PlanDetailView } from "./plan-detail";
import { PlanFormDialog } from "./plan-form";

const REASON = "Sınav çalıştırması #6 hiçbir sınavı bir salona yerleştirmemiş.";
const empty = {
  ...fx.brief_before,
  id: 9,
  status: "OPTIMAL",
  hard_score: null,
  soft_score: null,
  counts: { posts: 0, required: 0, filled: 0, missing: 0, people: 0, eligible_people: 0 },
  empty: true,
  empty_reason: { tr: REASON, en: "x" },
  headline: { tr: `Atanacak görev yok · ${REASON}`, en: "x" },
  pool: null,
  posts: [],
  people: [],
  diagnosis: [],
  objective_breakdown: {},
  stats: { max_periods: 0, fair_share_periods: 0, wall_s: 0 },
} as unknown as PlanDetail;

const wrap = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">{ui}</I18nProvider>
    </QueryClientProvider>,
  );

describe("a plan with nothing to assign", () => {
  afterEach(() => vi.clearAllMocks());

  it("says it once, without a success line, and counts nobody on duty", async () => {
    state.plan = empty;
    const { container } = wrap(<PlanDetailView planId={9} canEdit onOpenPlan={() => undefined} onRerun={() => undefined} />);
    expect(await screen.findAllByTestId("invig-empty")).toHaveLength(1);
    expect(container.textContent?.split("Atanacak görev yok")).toHaveLength(2);
    expect(container.textContent?.split(REASON)).toHaveLength(2);
    expect(screen.queryByText(/Tanı yok/)).toBeNull();
    expect(screen.queryByTestId("invig-view-posts")).toBeNull();
    expect(screen.getByTestId("invig-counts").querySelector('[data-key="people"]')).toHaveTextContent("Görev alan kişi0");
  });

  it("gives the title of a plan started here the focus", async () => {
    state.plan = empty;
    wrap(<PlanDetailView planId={9} canEdit focusTitle onOpenPlan={() => undefined} onRerun={() => undefined} />);
    const title = await screen.findByRole("heading", { level: 2 });
    await waitFor(() => expect(title).toHaveFocus());
  });

  it("the form warns before a plan on an imported board is made", async () => {
    wrap(<PlanFormDialog open mode="new" onOpenChange={() => undefined} examRunId={6} parent={null} noSeats onStarted={() => undefined} />);
    expect(await screen.findByTestId("invig-form-no-seats")).toHaveTextContent("gözetmen atanacak salon-oturum çıkmaz");
  });
});
