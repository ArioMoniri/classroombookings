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
const mount = async (payload: unknown, calendar?: unknown) => {
  const client = await import("@/lib/api/client");
  const spy = vi.spyOn(client, "request").mockImplementation(async (p: string) => {
    if (p === "/me/classes/week") return payload as never;
    if (p === "/moderation/me/matchings") return { items: [], counts: { unplaced: 0 } } as never;
    if (p === "/calendar/export/options" && calendar) return calendar as never;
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

// #64 (FL-R3-ACA-002/005): today is marked, past days read muted; on phones prev / next are 44 px icon buttons and the
// reserve / calendar actions sit under the title. #66: "Takvime ekle" opens the existing calendar sheet from Derslerim.
describe("Derslerim · today marker and phone toolbar", () => {
  const cls = (uid: string, date: string) => ({ uid, date, start: "09:00", end: "09:50", codes: ["PSY 278"], section: null, title: null, rooms: ["A-204"], week: 12 });
  const stubPhone = (phone: boolean) => {
    const real = window.matchMedia;
    vi.spyOn(window, "matchMedia").mockImplementation((q: string) => ({ ...(typeof real === "function" ? real.call(window, q) : {}), matches: phone && q === "(max-width: 640px)", media: q, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }) as MediaQueryList);
  };

  it("exactly one aria-current=date heading in the current week, with 'Bugün' and the accent; past days are muted", async () => {
    params.date = null;
    const spy = await mount(week([cls("a", "2026-12-21"), cls("b", "2026-12-22"), cls("c", "2026-12-23"), cls("d", "2026-12-24")]));
    await screen.findAllByTestId("my-class");
    const current = document.querySelectorAll('[aria-current="date"]');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent("23 Aralık");
    expect(current[0]).toHaveTextContent("Bugün");
    expect(current[0]).toHaveClass("text-tint-text");
    const past = screen.getByTestId("my-classes-day-2026-12-22").querySelector("h2")!;
    expect(past).toHaveClass("text-label-2");
    expect(past).not.toHaveAttribute("aria-current");
    const future = screen.getByTestId("my-classes-day-2026-12-24").querySelector("h2")!;
    expect(future).toHaveClass("text-label-1");
    spy.mockRestore();
  });

  it("another week has no today marker", async () => {
    params.date = "2027-01-04";
    const spy = await mount(week([cls("a", "2027-01-05")], "2027-01-04"));
    await screen.findByTestId("my-class");
    expect(document.querySelectorAll('[aria-current="date"]')).toHaveLength(0);
    expect(screen.queryByTestId("my-classes-today-chip")).toBeNull();
    spy.mockRestore();
  });

  it("phone: prev / next are 44 px icon buttons with aria-labels; reserve and 'Takvime ekle' sit under the title (#66)", async () => {
    stubPhone(true);
    params.date = null;
    const spy = await mount(week([cls("c", "2026-12-23")]));
    const prev = await screen.findByTestId("my-classes-prev");
    expect(prev).toHaveAttribute("aria-label", "Önceki hafta");
    expect(prev).toHaveClass("size-11");
    expect(prev.textContent).toBe("");
    expect(screen.getByTestId("my-classes-next")).toHaveAttribute("aria-label", "Sonraki hafta");
    const tools = screen.getByTestId("my-classes-tools");
    expect(tools).toContainElement(screen.getByTestId("my-classes-reserve"));
    expect(tools).toContainElement(screen.getByTestId("my-classes-ics"));
    expect(screen.getByTestId("my-classes-ics")).toHaveTextContent("Takvime ekle");
    expect(screen.getByTestId("my-classes-reserve")).toHaveClass("pointer-coarse:min-h-11");
    spy.mockRestore();
    vi.restoreAllMocks();
  });

  it("desktop: the week buttons keep their words and 'Takvime ekle' is in the header (#66)", async () => {
    stubPhone(false);
    params.date = null;
    const spy = await mount(week([cls("c", "2026-12-23")]));
    const prev = await screen.findByTestId("my-classes-prev");
    expect(prev).toHaveTextContent("Önceki hafta");
    expect(screen.queryByTestId("my-classes-tools")).toBeNull();
    expect(screen.getByTestId("my-classes-ics")).toBeInTheDocument();
    spy.mockRestore();
    vi.restoreAllMocks();
  });
});

// #64 re-test (FL-R5-ACA-002): a day without a class still gets its "Bugün" section in the current week, and on phones
// the header holds only prev / next; reserve + "Takvime ekle" sit in the Bugün strip (this week) or under the list
describe("Derslerim · today without a class, one-row phone header (#64)", () => {
  const cls = (uid: string, date: string) => ({ uid, date, start: "09:00", end: "09:50", codes: ["PSY 278"], section: null, title: null, rooms: ["A-204"], week: 12 });
  const stubPhone = (phone: boolean) => {
    const real = window.matchMedia;
    vi.spyOn(window, "matchMedia").mockImplementation((q: string) => ({ ...(typeof real === "function" ? real.call(window, q) : {}), matches: phone && q === "(max-width: 640px)", media: q, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }) as MediaQueryList);
  };

  it("Thu 24 Dec has no class: the week still has exactly one aria-current=date heading, 'Bugün', and a 'ders yok' line in date order", async () => {
    params.date = null;
    const spy = await mount({ ...week([cls("a", "2026-12-21"), cls("b", "2026-12-22"), cls("c", "2026-12-23")]), today: "2026-12-24" });
    await screen.findAllByTestId("my-class");
    const current = document.querySelectorAll('[aria-current="date"]');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent("24 Aralık");
    expect(current[0]).toHaveTextContent("Bugün");
    expect(current[0]).toHaveClass("text-tint-text");
    const today = screen.getByTestId("my-classes-day-2026-12-24");
    expect(today).toHaveAttribute("data-today", "true");
    expect(screen.getByTestId("my-classes-today-empty")).toHaveTextContent("Bugün · ders yok");
    expect(today.querySelectorAll('[data-testid="my-class"]')).toHaveLength(0);
    const order = [...document.querySelectorAll('[data-testid^="my-classes-day-"]')].map((s) => s.getAttribute("data-testid"));
    expect(order).toEqual(["my-classes-day-2026-12-21", "my-classes-day-2026-12-22", "my-classes-day-2026-12-23", "my-classes-day-2026-12-24"]);
    expect(screen.queryByTestId("my-classes-empty")).toBeNull();
    spy.mockRestore();
  });

  it("another week never gets the empty today section", async () => {
    params.date = "2027-01-04";
    const spy = await mount(week([cls("a", "2027-01-05")], "2027-01-04"));
    await screen.findByTestId("my-class");
    expect(document.querySelectorAll('[aria-current="date"]')).toHaveLength(0);
    expect(screen.queryByTestId("my-classes-today-empty")).toBeNull();
    spy.mockRestore();
  });

  it("phone, this week: the header group holds only prev / next; reserve + 'Takvime ekle' sit in the Bugün strip", async () => {
    stubPhone(true);
    params.date = null;
    const spy = await mount({ ...week([cls("a", "2026-12-21")]), today: "2026-12-24" });
    const prev = await screen.findByTestId("my-classes-prev");
    const header = prev.closest('[role="group"]')!;
    expect(header.querySelectorAll("a, button")).toHaveLength(2);
    expect(header.querySelector('[data-testid="my-classes-reserve"]')).toBeNull();
    const tools = screen.getByTestId("my-classes-tools");
    expect(screen.getByTestId("my-classes-day-2026-12-24")).toContainElement(tools);
    expect(tools).toContainElement(screen.getByTestId("my-classes-reserve"));
    expect(tools).toContainElement(screen.getByTestId("my-classes-ics"));
    expect(screen.getByTestId("my-classes-reserve")).toHaveAttribute("href", "/reserve");
    spy.mockRestore();
    vi.restoreAllMocks();
  });

  it("phone, another week: the tools row follows the list (bottom of the page), with the week's Monday preselected", async () => {
    stubPhone(true);
    params.date = "2027-01-04";
    const spy = await mount(week([cls("a", "2027-01-05")], "2027-01-04"));
    await screen.findByTestId("my-class");
    const tools = screen.getByTestId("my-classes-tools");
    const day = screen.getByTestId("my-classes-day-2027-01-05");
    expect(day.compareDocumentPosition(tools) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId("my-classes-reserve")).toHaveAttribute("href", "/reserve?date=2027-01-04");
    spy.mockRestore();
    vi.restoreAllMocks();
  });
});

// #205: "Takvime ekle" opened a three-step sheet that stopped at step 1 when the organisation has export switched off
describe("Derslerim · calendar export switched off (#205)", () => {
  const classes = [{ uid: "a", date: "2026-12-23", start: "09:00", end: "09:50", codes: ["PSY 278"], section: null, title: null, rooms: ["A-204"], week: 12 }];

  it("the reason is on the page in the button's place", async () => {
    params.date = null;
    const spy = await mount(week(classes), { enabled: false, scopes: [] });
    expect(await screen.findByTestId("my-classes-ics-off")).toHaveTextContent("Takvim aktarımı kurumunuzda kapalı.");
    expect(screen.queryByRole("button", { name: "Takvime ekle" })).toBeNull();
    spy.mockRestore();
  });

  it("switched on: the button, no reason", async () => {
    params.date = null;
    const spy = await mount(week(classes), { enabled: true, scopes: [] });
    expect(await screen.findByRole("button", { name: "Takvime ekle" })).toBeVisible();
    await waitFor(() => expect(screen.getByTestId("my-classes-ics")).not.toHaveClass("invisible"));
    expect(screen.queryByTestId("my-classes-ics-off")).toBeNull();
    spy.mockRestore();
  });
});

// #337 (FL-R16-ACA-004, FL-R14-ACA-002): on a slow connection the press showed nothing, and three of them moved one week
describe("Derslerim · changing the week on a slow connection", () => {
  const classes = [{ uid: "a", date: "2026-12-22", start: "09:00", end: "09:50", codes: ["PSY 278"], section: null, title: null, rooms: ["A-204"], week: 12 }];

  it("three quick presses go three weeks back; the header names that week and the old list is marked busy", async () => {
    params.date = null;
    const spy = await mount(week(classes));
    const prev = await screen.findByTestId("my-classes-prev");
    expect(screen.getByTestId("my-classes-days")).toHaveAttribute("aria-busy", "false");
    spy.mockImplementation((p: string) => (p === "/me/classes/week" ? new Promise(() => undefined) : Promise.resolve({ items: [], counts: { unplaced: 0 } } as never)));
    for (let i = 0; i < 3; i++) {
      replace.mockImplementationOnce(() => undefined); // a slow router: the address has not moved yet
      await userEvent.click(prev);
    }
    expect(replace).toHaveBeenLastCalledWith("/my-classes?date=2026-11-30");
    expect(screen.getByTestId("my-classes-week")).toHaveTextContent("30 Kasım – 6 Aralık");
    expect(screen.getByTestId("my-classes-week")).toHaveTextContent("Yükleniyor");
    expect(screen.getByTestId("my-classes-days")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByTestId("my-classes-days")).toHaveAttribute("data-stale", "true");
    params.date = "2026-12-14"; // the address follows step by step: a step on the way does not take the view back
    spy.rerender();
    expect(screen.getByTestId("my-classes-week")).toHaveTextContent("30 Kasım – 6 Aralık");
    params.date = "2026-11-30";
    spy.rerender();
    await waitFor(() => expect(spy).toHaveBeenCalledWith("/me/classes/week", expect.objectContaining({ query: { date: "2026-11-30" } })));
    expect(screen.getByTestId("my-classes-week")).toHaveTextContent("30 Kasım – 6 Aralık");
    spy.mockRestore();
  });

  it("#335 (FL-R16-ACA-002): between 640 and 1023 px the buttons stand under the title", async () => {
    params.date = null;
    const spy = await mount(week(classes));
    const header = (await screen.findByRole("heading", { level: 1 })).parentElement!.parentElement!;
    expect(header).toHaveClass("sm:max-lg:flex-col", "sm:max-lg:items-start");
    spy.mockRestore();
  });
});

describe("Derslerim · holidays and the ends of the term", () => {
  const cls = { uid: "a", date: "2027-01-05", start: "09:00", end: "09:50", codes: ["PSY 278"], section: null, title: null, rooms: ["A-204"], week: 14 };
  it("ACA-001: a holiday keeps its day, with its name, although its classes are gone", async () => {
    params.date = "2027-01-04";
    const spy = await mount({ ...week([cls], "2027-01-04"), holidays: [{ date: "2027-01-06", name: "Kış arası" }, { date: "2027-01-07", name: "" }, { date: "2027-01-09", name: "" }] });
    const day = await screen.findByTestId("my-classes-day-2027-01-06");
    expect(day).toHaveTextContent("Tatil: Kış arası");
    expect(day).toHaveTextContent("Ders yok");
    expect(screen.getByTestId("my-classes-day-2027-01-07")).toHaveTextContent("Tatil");
    expect(screen.queryByTestId("my-classes-day-2027-01-09")).toBeNull(); // a Saturday
    expect(screen.queryByTestId("my-classes-empty")).toBeNull();
    spy.mockRestore();
  });

  it("R18 ACA-005: a week of a term that has no timetable yet says so, and Next is open", async () => {
    params.date = "2027-02-08";
    const spy = await mount({ ...week([], "2027-02-08"), min_week: "2026-09-14", max_week: "2027-05-31", outside: { state: "unpublished", term: "Bahar 2027", date: "2027-02-08" } });
    expect(await screen.findByTestId("my-classes-empty")).toHaveTextContent("Bahar 2027 ders programı henüz yayımlanmadı. Dönemin başlangıcı: 8 Şubat 2027.");
    expect(screen.getByTestId("my-classes-next")).not.toHaveAttribute("aria-disabled", "true");
    spy.mockRestore();
  });

  it("ACA-002: past the end it says that the term is over, and Next stops there", async () => {
    params.date = "2027-06-07";
    replace.mockClear();
    const spy = await mount({ ...week([], "2027-06-07"), min_week: "2027-02-08", max_week: "2027-06-07", outside: { state: "ended", term: "2026-2027 Bahar", date: "2027-06-04" } });
    expect(await screen.findByTestId("my-classes-empty")).toHaveTextContent("Dönem 4 Haziran 2027 tarihinde bitti (2026-2027 Bahar).");
    const next = screen.getByTestId("my-classes-next");
    expect(next).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(next);
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByTestId("my-classes-prev")).not.toHaveAttribute("aria-disabled", "true");
    spy.mockRestore();
  });

  it("ACA-002: the same before the start", async () => {
    params.date = "2027-02-08";
    const spy = await mount({ ...week([], "2027-02-08"), min_week: "2027-02-08", max_week: "2027-06-07", outside: { state: "not_started", term: "2026-2027 Bahar", date: "2027-02-15" } });
    expect(await screen.findByTestId("my-classes-empty")).toHaveTextContent("Dönem 15 Şubat 2027 tarihinde başlıyor");
    expect(screen.getByTestId("my-classes-prev")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByTestId("my-classes-next")).not.toHaveAttribute("aria-disabled", "true");
    spy.mockRestore();
  });
});
