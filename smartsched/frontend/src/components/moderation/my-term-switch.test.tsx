/**
 * #63 (FL-R3-ACA-001): Taleplerim opens on the person's default term, not the active one. On 23 Dec the active term
 * is Bahar 2027 (no classes for her) while her four published classes and her pending PSY 277 wish are in Güz 2026-27:
 * the console must render Güz first, with "Tercih ekle", and offer a 44 px switcher; Bahar then says the term has no
 * classes and keeps the switcher as the way out (no "Tercih ekle" that is not on the page).
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { Matching } from "@/lib/api/moderation";

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getVirtualItems: () => Array.from({ length: count }, (_, i) => ({ index: i, start: i * 36, key: i })),
    getTotalSize: () => count * 36,
    scrollToIndex: () => undefined,
    measureElement: () => undefined,
  }),
}));
// like Next: useSearchParams follows native history and Back
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const subscribe = (l: () => void) => {
    const { pushState } = window.history;
    window.history.pushState = (...a) => (pushState.apply(window.history, a), l());
    window.addEventListener("popstate", l);
    return () => {
      window.history.pushState = pushState;
      window.removeEventListener("popstate", l);
    };
  };
  return { useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search)), usePathname: () => "/moderation/me", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) };
});

const bahar = { id: 4, code: "2027-BAHAR", name: "Bahar 2027" };
const guz = { id: 2, code: "2026-GUZ", name: "Güz 2026-27" };
const row = (request_id: number, label: string) => Matching.parse({
  request_id,
  section_id: request_id + 1000,
  term_id: 2,
  label,
  instructors: [{ id: 3, name: "S. E." }],
  requested: { day: 1, start_period: 3, end_period: 5, room_text: "Derslik", tags: [] },
  definitive: { rooms: [] },
  verdict: "satisfied",
  verdict_text: { tr: "Karşılandı", en: "Satisfied" },
  priority: { value: 0, source: "default" },
  teacher_preferences: [],
});
const guzRows = [row(1, "PSY 277"), row(2, "PSY 277"), row(3, "PSY 213"), row(4, "PSI 213")];

const me = (withTerms: boolean) => ({
  user_id: 7,
  instructor_id: 3,
  instructor_ids: [3],
  instructor: { id: 3, full_name: "S. E.", title: null },
  visibility: "own",
  can_edit: false,
  can_add_preference: true,
  preferences: { pending: 1, accepted: 0, rejected: 0 },
  current_term: bahar,
  ...(withTerms
    ? { default_term_id: 2, terms: [{ ...bahar, is_active: true, has_classes: false, pending_wishes: 0, covers_today: true }, { ...guz, is_active: false, has_classes: true, pending_wishes: 1, covers_today: false }] }
    : {}),
});

const mount = async (withTerms: boolean) => {
  const client = await import("@/lib/api/client");
  const calls: { path: string; term: unknown }[] = [];
  const spy = vi.spyOn(client, "request").mockImplementation(async (p: string, o?: { query?: Record<string, unknown> }) => {
    if (p === "/moderation/me") return me(withTerms) as never;
    if (p === "/approvals/mine") return [] as never;
    if (p === "/moderation/me/matchings") {
      calls.push({ path: p, term: o?.query?.term_id });
      const items = o?.query?.term_id === 2 ? guzRows : [];
      return { term_id: o?.query?.term_id, items, counts: { total: items.length, unplaced: 0 } } as never;
    }
    if (p === "/moderation/me/preferences") return { linked: true, instructor_id: 3, term_id: o?.query?.term_id ?? null, counts: { pending: o?.query?.term_id === 2 ? 1 : 0, accepted: 0, rejected: 0 }, total: 0, items: [] } as never;
    if (p === "/moderation/me/rooms") return { rooms: [] } as never;
    // the fallbacks while /moderation/me has no terms (#55 not yet deployed): own history and today's classes
    if (p === "/moderation/people/3/history") return { instructor: { id: 3, name: "S. E." }, accessibility: "yes", terms: [{ term_id: 2, term_code: guz.code, term_name: guz.name, items: guzRows, counts: { total: 4 } }] } as never;
    if (p === "/me/classes/week") return { week_start: "2026-12-21", week_end: "2026-12-27", prev: "2026-12-14", next: "2026-12-28", today: "2026-12-23", linked: true, term_id: 2, classes: [] } as never;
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
  return { spy, calls };
};

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/moderation/me");
});

describe("#63 Taleplerim opens on the term with the person's classes", () => {
  it("with me.terms = [Bahar (no classes), Güz (classes)] the console renders Güz first and offers the switcher", async () => {
    const { calls } = await mount(true);
    const table = await screen.findByTestId("mine-table");
    expect(table).toHaveTextContent("PSY 277");
    expect(table).toHaveTextContent("PSI 213");
    // the matchings were asked for Güz, never for the active Bahar
    expect(calls.map((c) => c.term)).toEqual([2]);
    expect(screen.getByTestId("wish-open")).toBeInTheDocument();
    expect(await screen.findByTestId("my-wishes-counts")).toHaveTextContent("1 bekliyor");
    // the switcher names both terms, Güz with its pending wish, and is a radiogroup (44 px on touch via the track)
    const sw = screen.getByTestId("mine-term");
    expect(sw).toHaveTextContent("Dönem");
    expect(screen.getByTestId("mine-term-2")).toHaveTextContent("Güz 2026-27 · 1 bekliyor");
    expect(screen.getByTestId("mine-term-2")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("mine-term-4")).toHaveTextContent("Bahar 2027");
    expect(screen.queryByTestId("mine-empty-term")).toBeNull();
  });

  it("switching to Bahar shows the term has no classes, hides 'Tercih ekle' and keeps the switcher", async () => {
    const { calls } = await mount(true);
    await screen.findByTestId("mine-table");
    await userEvent.click(screen.getByTestId("mine-term-4"));
    const empty = await screen.findByTestId("mine-empty-term");
    expect(empty).toHaveTextContent("Bu dönemde dersiniz yok");
    expect(empty).toHaveTextContent("Bahar 2027 döneminde planlama talebiniz yok.");
    expect(screen.queryByTestId("wish-open")).toBeNull();
    expect(screen.getByTestId("mine-term")).toBeInTheDocument();
    await waitFor(() => expect(calls.map((c) => c.term)).toEqual([2, 4]));
  });

  it("R18 ACA-002: the chosen term is in the address, and Back shows the one before it", async () => {
    await mount(true);
    await screen.findByTestId("mine-table");
    await userEvent.click(screen.getByTestId("mine-term-4"));
    expect(window.location.search).toBe("?term=4");
    await screen.findByTestId("mine-empty-term");
    act(() => window.history.back());
    await waitFor(() => expect(screen.getByTestId("mine-term-2")).toHaveAttribute("aria-checked", "true"));
    expect(await screen.findByTestId("mine-table")).toHaveTextContent("PSY 277");
  });

  it("without the backend fields the default comes from the person's own history and today's classes", async () => {
    const { calls } = await mount(false);
    // the console never waits for the fallback reads: the first call may still name the active term, the settled one is Güz
    await waitFor(() => expect(calls.at(-1)?.term).toBe(2));
    const table = await screen.findByTestId("mine-table");
    expect(table).toHaveTextContent("PSY 277");
    expect(screen.getByTestId("mine-term-2")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("mine-term-4")).toHaveAttribute("aria-checked", "false");
  });
});

describe("myTermChoices", () => {
  it("prefers default_term_id, then today's term with classes, then the newest term with classes, then the active term", async () => {
    const { myTermChoices } = await import("./moderation-console");
    const base = { current_term: { ...bahar, kind: null, start_date: null, end_date: null, week_count: null, published_run_id: null }, default_term_id: null, terms: [] };
    const history = { instructor: { id: 3, name: "S. E.", title: null, linked_user: true }, accessibility: "yes" as const, terms: [{ term_id: 2, term_code: guz.code, term_name: guz.name, run: null, source: "run" as const, counts: { total: 4 }, match_rate: null, items: [], bookings: [], learned: [] }, { term_id: 1, term_code: "2026-YAZ", term_name: "Yaz 2026", run: null, source: "run" as const, counts: { total: 2 }, match_rate: null, items: [], bookings: [], learned: [] }] };
    expect(myTermChoices({ ...base, default_term_id: 1, terms: [{ id: 1, code: "x", name: null, is_active: false, has_classes: true, pending_wishes: 0, covers_today: false }] }, undefined, 2).defaultId).toBe(1);
    expect(myTermChoices(base, history, 1).defaultId).toBe(1);
    expect(myTermChoices(base, history, null).defaultId).toBe(2);
    expect(myTermChoices(base, undefined, null)).toEqual({ options: [{ id: 4, code: bahar.code, name: bahar.name, hasClasses: false, pending: 0 }], defaultId: 4 });
    expect(myTermChoices(base, history, null).options.map((o) => o.id)).toEqual([4, 2, 1]);
  });
});
