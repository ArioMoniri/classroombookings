// A department secretary (`planning.department`): "Taleplerim" shows the classes of their departments and lets them
// propose; there is no history or class link of their own, and the menu and the home lead there.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { homeHref, visibleNavItems } from "@/components/shell/nav-config";
import { tabsFor } from "@/components/shell/tab-bar";
import { Matching } from "@/lib/api/moderation";
import { I18nProvider } from "@/lib/i18n/provider";

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getVirtualItems: () => Array.from({ length: count }, (_, i) => ({ index: i, start: i * 36, key: i })),
    getTotalSize: () => count * 36,
    scrollToIndex: () => undefined,
    measureElement: () => undefined,
  }),
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/moderation/me", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

const term = { id: 2, code: "2026-GUZ", name: "Güz 2026-27" };
const row = Matching.parse({
  request_id: 1,
  section_id: 1001,
  term_id: 2,
  label: "PSY 277",
  requested: { day: 1, start_period: 3, end_period: 5, room_text: "Derslik", tags: [] },
  assigned: { day: 1, start_period: 3, end_period: 5, room_ids: [4], rooms: ["A 308"] },
  definitive: { rooms: [] },
  verdict: "satisfied",
  verdict_text: { tr: "Karşılandı", en: "Satisfied" },
  priority: { value: 0, source: "default" },
  teacher_preferences: [],
});

afterEach(() => vi.restoreAllMocks());

it("shows the department's classes with the proposal button and nothing of a person", async () => {
  const client = await import("@/lib/api/client");
  vi.spyOn(client, "request").mockImplementation(async (p: string) => {
    if (p === "/moderation/me") return { user_id: 7, instructor_id: null, visibility: "department", departments: ["Psikoloji"], can_add_preference: true, current_term: term, default_term_id: 2, terms: [{ ...term, is_active: true, has_classes: true, pending_wishes: 0, covers_today: true }] } as never;
    if (p === "/approvals/mine") return [] as never;
    if (p === "/moderation/me/matchings") return { term_id: 2, run_id: 1, visibility: "department", items: [row], counts: {}, match_rate: 1, total: 1, offset: 0 } as never;
    if (p === "/moderation/me/preferences") return { linked: false, term_id: 2, counts: {}, total: 0, items: [] } as never;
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
  expect(await screen.findByTestId("mine-table")).toHaveTextContent("PSY 277");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Bölüm talepleri");
  expect(screen.getByTestId("my-requests")).toHaveTextContent("Psikoloji");
  expect(screen.getByTestId("wish-open")).toBeInTheDocument();
  expect(screen.queryByTestId("mine-history")).toBeNull();
  expect(screen.queryByTestId("mine-class-open")).toBeNull();
  expect(screen.queryByTestId("mine-unlinked")).toBeNull();
});

it("leads a secretary to the department's requests and to no planning page", () => {
  const perms = ["planning.department", "room.view"];
  const can = (p: string | readonly string[] | undefined) => !p || (typeof p === "string" ? [p] : p).some((x) => perms.includes(x));
  expect(homeHref(can as never)).toBe("/moderation/me");
  const hrefs = visibleNavItems(can as never).map((i) => i.href);
  expect(hrefs).toContain("/moderation/me");
  for (const closed of ["/requests", "/timetable", "/runs", "/generate", "/my-classes"]) expect(hrefs).not.toContain(closed);
  expect(tabsFor(can as never)[0]?.href).toBe("/moderation/me");
});
