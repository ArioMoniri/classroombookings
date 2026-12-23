/**
 * Lane IA-D (ia-simplify-2026-12.md §4.4): Derslerim links back to the academician home (/reserve) from the header
 * and from an empty week, the day preselected when another week is open; rows keep 44 px and the 4 px grid.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

const params = { date: null as string | null };
// `replace` behaves like the router: the new ?date= is read by the next render (the test rerenders)
const replace = vi.fn((href: string) => {
  params.date = new URL(href, "http://x").searchParams.get("date");
});
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(params.date ? { date: params.date } : {}), usePathname: () => "/my-classes", useRouter: () => ({ push: vi.fn(), replace }) }));

const week = (classes: unknown[], weekStart = "2026-12-21") => ({ week_start: weekStart, week_end: "2026-12-27", prev: "2026-12-14", next: "2026-12-28", today: "2026-12-23", linked: true, term_id: 2, classes });
const mount = async (payload: unknown) => {
  const client = await import("@/lib/api/client");
  const spy = vi.spyOn(client, "request").mockImplementation(async (p: string) => {
    if (p === "/me/classes/week") return payload as never;
    if (p === "/moderation/me/matchings") return { items: [], counts: { unplaced: 0 } } as never;
    throw new Error(p);
  });
  const { MyClassesView } = await import("./my-classes-view");
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // a fresh element each time: React skips a subtree whose element reference did not change
  const tree = () => (
    <QueryClientProvider client={qc}>
      <I18nProvider initialLocale="tr">
        <MyClassesView />
      </I18nProvider>
    </QueryClientProvider>
  );
  const { rerender } = render(tree());
  return Object.assign(spy, { rerender: () => rerender(tree()) });
};

describe("Derslerim → /reserve", () => {
  it("an empty week offers 'Boş derslik ayırt' to /reserve; the header link is there too", async () => {
    params.date = null;
    const spy = await mount(week([]));
    expect(await screen.findByTestId("my-classes-empty")).toHaveTextContent("Bu hafta yayımlanan çizelgede dersiniz yok.");
    expect(screen.getByTestId("my-classes-empty-reserve")).toHaveAttribute("href", "/reserve");
    expect(screen.getByTestId("my-classes-reserve")).toHaveAttribute("href", "/reserve");
    expect(screen.getByTestId("my-classes-reserve")).toHaveClass("pointer-coarse:min-h-11");
    spy.mockRestore();
  });

  it("another week preselects its Monday on /reserve; class rows are 44 px", async () => {
    params.date = "2027-01-04";
    const spy = await mount(week([{ uid: "a", date: "2027-01-05", start: "09:00", end: "09:50", codes: ["PSY 278"], section: null, title: null, rooms: ["A-204"], week: 14 }], "2027-01-04"));
    const row = await screen.findByTestId("my-class");
    expect(row).toHaveClass("min-h-11");
    expect(row).toHaveTextContent("09:00–09:50PSY 278A-204");
    expect(screen.getByTestId("my-classes-reserve")).toHaveAttribute("href", "/reserve?date=2027-01-04");
    spy.mockRestore();
  });

  // #13 (R01-ACA-1, regression of T-R1-12): the week buttons live inside `actions={w ? … : null}`; without the previous
  // week kept as placeholder the group unmounted while the next week loaded and the focus fell to <body>
  it("#13: 'Önceki hafta' keeps the focus while the next week loads (the previous week stays as placeholder)", async () => {
    params.date = null;
    const spy = await mount(week([{ uid: "a", date: "2026-12-22", start: "09:00", end: "09:50", codes: ["PSY 278"], section: null, title: null, rooms: ["A-204"], week: 12 }]));
    const prev = await screen.findByTestId("my-classes-prev");
    spy.mockImplementation((p: string) => (p === "/me/classes/week" ? new Promise(() => undefined) : Promise.resolve({ items: [], counts: { unplaced: 0 } } as never)));
    await userEvent.click(prev);
    expect(replace).toHaveBeenCalledWith("/my-classes?date=2026-12-14");
    spy.rerender();
    await waitFor(() => expect(spy).toHaveBeenCalledWith("/me/classes/week", expect.objectContaining({ query: { date: "2026-12-14" } })));
    expect(screen.getByTestId("my-classes-prev")).toBe(prev);
    expect(document.activeElement).toBe(prev);
    spy.mockRestore();
  });
});
