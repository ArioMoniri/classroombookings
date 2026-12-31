/**
 * #127 (R05-USR-1): each placed class of "Taleplerim" has a link to the timetable: Derslerim for an academician
 * (/timetable needs planning.view), the calendar on her own week for a planner who teaches. The row itself still opens
 * the wish sheet, by click and by Enter.
 * #196: Derslerim opens on a week of the row's term that holds the class; without a date it opened on today's.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { Matching } from "@/lib/api/moderation";
import { classDate } from "./moderation-console";

const state = vi.hoisted(() => ({ planner: false, phone: false, sessions: [] as { id: number; start: string; end: string }[] }));
vi.mock("@/lib/permissions", () => ({ usePermissions: () => ({ loading: false, perms: [], can: () => state.planner, canAll: () => state.planner }) }));
vi.mock("./use-media", () => ({ usePhone: () => state.phone, useTouchList: () => false }));
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getVirtualItems: () => Array.from({ length: count }, (_, i) => ({ index: i, start: i * 36, key: i })),
    getTotalSize: () => count * 36,
    scrollToIndex: () => undefined,
    measureElement: () => undefined,
  }),
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/moderation/me", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

const guz = { id: 2, code: "2026-GUZ", name: "Güz 2026-27" };
const row = (request_id: number, label: string, assigned: unknown) =>
  Matching.parse({ request_id, section_id: request_id + 1000, term_id: 2, label, requested: { day: 1, start_period: 3, end_period: 5 }, definitive: {}, assigned, verdict: "satisfied", verdict_text: { tr: "Karşılandı", en: "Satisfied" }, priority: { value: 0, source: "default" } });
const items = [row(1, "PSY 277", { day: 4, weeks: [2, 3, 14], start_period: 3, end_period: 5, room_ids: [105], rooms: ["A 105"] }), row(2, "PSY 213", null)];

const mount = async (planner: boolean, phone = false) => {
  Object.assign(state, { planner, phone });
  const client = await import("@/lib/api/client");
  vi.spyOn(client, "request").mockImplementation(async (p: string) => {
    if (p === "/moderation/me")
      return { user_id: 7, instructor_id: 3, instructor_ids: [3], instructor: { id: 3, full_name: "S. E.", title: null }, visibility: "own", can_edit: false, can_add_preference: true, preferences: { pending: 0, accepted: 0, rejected: 0 }, current_term: guz, default_term_id: 2, terms: [{ ...guz, is_active: true, has_classes: true, pending_wishes: 0, covers_today: true }] } as never;
    if (p === "/approvals/mine") return [] as never;
    if (p === "/moderation/me/matchings") return { term_id: 2, run_id: 12, items, counts: { total: 2, unplaced: 1 } } as never;
    if (p === "/moderation/me/preferences") return { linked: true, instructor_id: 3, term_id: 2, counts: { pending: 0, accepted: 0, rejected: 0 }, total: 0, items: [] } as never;
    if (p === "/bookings/context") return { sessions: state.sessions } as never;
    if (p === "/moderation/me/rooms") return { items: [] } as never;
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
  const rows = await within(await screen.findByTestId("mine-table")).findAllByTestId("mod-row");
  const of = (id: number) => rows.find((r) => r.dataset.rowId === String(id))!;
  return { placed: of(1), unplaced: of(2) };
};

const GUZ = { id: 2, start: "2026-09-21", end: "2026-12-27" };
const today = (iso: string) => vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${iso}T09:00:00`) });
beforeEach(() => {
  state.sessions = [GUZ];
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("classDate (#196)", () => {
  const every = { day: 4, weeks: [] };
  it.each([
    ["the term is over: its first week", { day: 4, weeks: [1, 2, 3] }, "2026-12-30", "2026-09-24"],
    ["the term has not begun: its first week", every, "2026-08-01", "2026-09-24"],
    ["inside the term: this week, also when the class was earlier in it", every, "2026-10-16", "2026-10-15"],
    ["not held this week: the next week that has it", { day: 4, weeks: [2, 14] }, "2026-10-16", "2026-12-24"],
    ["its weeks are over: the first one", { day: 4, weeks: [2, 3] }, "2026-10-16", "2026-10-01"],
    ["no week of the term holds it", { day: 4, weeks: [20] }, "2026-10-16", null],
  ])("%s", (_, place, now, want) => {
    expect(classDate(place, GUZ, now)).toBe(want);
  });
  it("counts from the Monday of the first week and leaves out a day before the term", () => {
    expect(classDate({ day: 1, weeks: [] }, { start: "2026-09-23", end: "2026-12-27" }, "2026-08-01")).toBe("2026-09-28");
    expect(classDate({ day: 5, weeks: [1] }, { start: "2026-09-23", end: "2026-12-27" }, "2026-08-01")).toBe("2026-09-25");
  });
});

describe("the class rows of Taleplerim (#127)", () => {
  it.each([["desktop", false], ["phone", true]])("an academician's placed class opens Derslerim, a 44 px link (%s)", async (_, phone) => {
    today("2026-12-30");
    const { placed, unplaced } = await mount(false, phone);
    const link = within(placed).getByRole("link", { name: "Aç: PSY 277" });
    await waitFor(() => expect(link).toHaveAttribute("href", "/my-classes?date=2026-10-01"));
    expect(link).toHaveClass("pointer-coarse:min-h-11", "pointer-coarse:min-w-11");
    // an unplaced class is on no timetable
    expect(within(unplaced).queryByRole("link")).toBeNull();
  });

  it("a term whose dates the caller may not read: Derslerim as before", async () => {
    state.sessions = [];
    const { placed } = await mount(false);
    expect(within(placed).getByRole("link")).toHaveAttribute("href", "/my-classes");
  });

  it("a planner who teaches gets her own week of that run", async () => {
    const { placed } = await mount(true);
    expect(within(placed).getByRole("link")).toHaveAttribute("href", "/timetable?lens=week&day=4&subject=instructor%3A3&run=12");
  });

  it("the link's click and Enter are its own; the row's still open the wish sheet", async () => {
    const { placed } = await mount(false);
    const link = within(placed).getByRole("link");
    // fireEvent returns false when a handler prevented the default: the grid's Enter would have eaten the link's
    expect(fireEvent.keyDown(link, { key: "Enter" })).toBe(true);
    link.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(link);
    expect(screen.queryByTestId("wish-sheet")).toBeNull();
    fireEvent.click(placed);
    expect(await screen.findByTestId("wish-sheet")).toBeInTheDocument();
  });
});
