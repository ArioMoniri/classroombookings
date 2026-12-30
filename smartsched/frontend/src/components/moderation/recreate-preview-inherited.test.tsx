/**
 * ENH R5 #126: the preview's "Yerleşemeyen" tile always says how many are new ("10 (0 yeni)"), and an unplaceable
 * row that was already without a room in the baseline run carries an inherited marker (`data-inherited="1"`), so
 * the planner sees at once that the re-solve lost nothing.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { RecreatePreview } from "./recreate-preview";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/moderation", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/permissions", () => ({ usePermissions: () => ({ loading: false, perms: ["planning.view", "planning.edit"], can: () => true, canAll: () => true }) }));
// jsdom has no layout: render every row (the real virtualiser measures them in the browser)
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getVirtualItems: () => Array.from({ length: count }, (_, i) => ({ index: i, start: i * 36, key: i })),
    getTotalSize: () => count * 36,
    scrollToIndex: () => undefined,
    measureElement: () => undefined,
  }),
}));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const place = { day: 1, start_period: 3, end_period: 5, time: "10:10–12:30", when: { tr: "Pazartesi 10:10–12:30", en: "Monday 10:10–12:30" }, room_ids: [21], rooms: ["B 201"], weeks: [3] };
const diff = {
  run_id: 8, base_run_id: 7, compare_to_run_id: 7, compared_to: "published", chain: [7], status: "FEASIBLE_PARTIAL", ready: true, is_active: false,
  counts: { moved: 0, unchanged: 3, newly_placed: 0, unplaceable: 2, newly_unplaced: 0, affected_people: 0 },
  unplaceable: [
    { request_id: 1, label: "ACU 141", was_placed: false, reason: { code: "unplaced", text: { tr: "Yerleşmedi", en: "Not placed" } } },
    { request_id: 2, label: "ING 302", was_placed: true, from: place, reason: { code: "base_conflict", text: { tr: "Yayımdaki hücresi artık kesin bir kuralı bozuyor", en: "Its published cell now breaks a hard rule" } } },
  ],
};

afterEach(() => vi.unstubAllGlobals());

describe("preview · inherited unplaceable rows (#126)", () => {
  it("the tile reads '2 (0 yeni)' and only the row that was already unplaced carries the marker", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (/\/moderation\/runs\/8\/diff/.test(url)) return json(diff);
      if (/\/constraints/.test(url)) return json([]);
      if (/\/runs\/8(\?|$)/.test(url)) return json({ detail: "not here" }, 404);
      return json({ items: [], total: 0 });
    }));
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <I18nProvider initialLocale="tr">
          <RecreatePreview runId={8} />
        </I18nProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByTestId("count-unplaceable")).toHaveTextContent("2 (0 yeni)");
    // the group control renders tabs or radios, whichever the SegmentedControl picks
    await userEvent.click(screen.queryByRole("tab", { name: /Yerleşemeyen/ }) ?? screen.getByRole("radio", { name: /Yerleşemeyen/ }));
    const rows = await screen.findAllByTestId("diff-row");
    const inherited = screen.getAllByTestId("diff-inherited");
    expect(inherited).toHaveLength(1);
    expect(inherited[0]).toHaveAttribute("data-inherited", "1");
    expect(inherited[0]).toHaveTextContent("#7");
    const row = inherited[0]!.closest('[data-testid="diff-row"]')!;
    expect(row).toHaveTextContent("ACU 141");
    expect(rows.find((r) => r.textContent?.includes("ING 302"))!.querySelector("[data-inherited]")).toBeNull();
    expect(screen.queryByTestId("soft-same-weights")).toBeNull();
  });

  it("says that both soft scores use one set of weights when the draft's own score differs", async () => {
    const scores = { hard: { before: 100, after: 100 }, soft: { before: 82, after: 81, rescored: true, own_after: 97 } };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (/\/moderation\/runs\/8\/diff/.test(url)) return json({ ...diff, scores });
      if (/\/constraints/.test(url)) return json([]);
      return json({ items: [], total: 0 });
    }));
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <I18nProvider initialLocale="tr">
          <RecreatePreview runId={8} />
        </I18nProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByTestId("diff-summary")).toHaveTextContent("82 → 81");
    expect(screen.getByTestId("soft-same-weights")).toHaveTextContent("97");
  });
});
