/**
 * Lane IA-D (ia-simplify-2026-12.md §5 lane D): the MyRequests (Taleplerim) empty states point to the academician
 * home, /reserve, with a 44 px action. The planner console is untouched by this lane.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/moderation/me", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

const me = (linked: boolean) => ({ user_id: 7, instructor_id: linked ? 3 : null, instructor_ids: linked ? [3] : [], instructor: linked ? { id: 3, full_name: "S. E.", title: null } : null, visibility: "own", can_edit: false, can_add_preference: false, preferences: { pending: 0, accepted: 0, rejected: 0 }, current_term: { id: 2, code: "2026-GUZ", name: "Güz 2026-27" } });

const mount = async (linked: boolean) => {
  const client = await import("@/lib/api/client");
  const spy = vi.spyOn(client, "request").mockImplementation(async (p: string) => {
    if (p === "/moderation/me") return me(linked) as never;
    if (p === "/approvals/mine") return [] as never;
    if (p === "/moderation/me/matchings") return { items: [], counts: { total: 0, unplaced: 0 } } as never;
    throw new Error(p);
  });
  const { MyRequests } = await import("./moderation-console");
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <MyRequests />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return spy;
};

describe("Taleplerim empty states → /reserve", () => {
  it("an unlinked account with no requests: 'Henüz talebiniz yok' with 'Boş derslik ayırt'", async () => {
    const spy = await mount(false);
    expect(await screen.findByTestId("mine-unlinked")).toHaveTextContent("Henüz talebiniz yok");
    const a = screen.getByTestId("mine-empty-reserve");
    expect(a).toHaveAttribute("href", "/reserve");
    expect(a).toHaveTextContent("Boş derslik ayırt");
    expect(a).toHaveClass("pointer-coarse:min-h-11");
    spy.mockRestore();
  });

  it("a linked account with no requests this term gets the same action", async () => {
    const spy = await mount(true);
    expect(await screen.findByTestId("mine-empty-reserve")).toHaveAttribute("href", "/reserve");
    expect(screen.getByText("Güz 2026-27 döneminde planlama talebiniz yok.")).toBeInTheDocument();
    spy.mockRestore();
  });
});
