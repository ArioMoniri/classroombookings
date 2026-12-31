/**
 * Flow-loop round 4, lane FE-1 (bookings): #89 a holiday is a closed day (notice with the holiday's name and the next
 * open day, no dead "Tatil" cells), #88 every booker gets her own CSV export (`?mine=1`, no fake success on a refusal),
 * #90 the empty tabs of Rezervasyonlarım link to the grid, #92 the page keeps room for the fixed phone capsule.
 * Round 6, lane BOOK-6: #89 the next bookable day (grid `nav.next`) in the phone's capsule, #146 the block tabs for desktop
 * bookers, #125 the room search across the blocks.
 * jsdom: the DOM and the requests, not the layout.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import type { Grid } from "@/lib/api/crbs";
import { ClosedDayNotice, holidayOf, isClosedDay } from "./closed-day";
import { beyondTerm } from "./outside-term";

const state = vi.hoisted(() => ({ rows: [] as unknown[], perms: ["book_single.create"], toasts: { ok: [] as string[], err: [] as string[] }, fetches: [] as string[], status: 200, search: "", compact: false, grid: null as unknown, ctx: null as unknown, dates: null as unknown, nextOpen: null as string | null, replaced: [] as string[], pushed: [] as string[] }));
vi.mock("sonner", () => ({ toast: { success: (s: string) => state.toasts.ok.push(s), error: (s: string) => state.toasts.err.push(s), message: vi.fn() } }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(state.search), useRouter: () => ({ push: (u: string) => state.pushed.push(u), replace: (u: string) => state.replaced.push(u) }), usePathname: () => "/my-bookings" }));
vi.mock("./use-is-phone", () => ({ useIsPhone: () => state.compact, useIsCompact: () => state.compact }));
vi.mock("./use-booking-format", async (orig) => ({ ...(await orig<typeof import("./use-booking-format")>()), useProfileLanguage: () => undefined }));
vi.mock("./deep-link", () => ({ useDeepLinkedBooking: () => undefined }));
vi.mock("./booking-detail-sheet", () => ({ BookingDetailSheet: () => null }));
vi.mock("./room-info-sheet", async (orig) => ({ ...(await orig<typeof import("./room-info-sheet")>()), RoomInfoSheet: () => null }));
vi.mock("./cancel-many-dialog", () => ({ CancelManyDialog: () => null }));
vi.mock("./calendar-sync", () => ({ CalendarSyncPanel: () => null }));
vi.mock("@/components/profile/my-stats", () => ({ MyStats: () => null }));
vi.mock("@/components/approvals/my-requests", () => ({ MyRequests: () => null }));
vi.mock("@/lib/api/crbs", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/crbs")>()),
  useCrbsMe: () => ({ data: { id: 2, permissions: state.perms, department_id: null } }),
  useOrgI18n: () => ({ data: undefined }),
  useProfile: () => ({ data: undefined }),
  useBookingContext: () => (state.grid || state.ctx ? { data: state.ctx ?? CONTEXT, isSuccess: true } : { data: undefined }),
  useBookingDates: () => ({ data: { today: "2026-12-23", dates: state.dates ?? DATES, weeks: [], next_open: state.nextOpen } }),
  useBookingGrid: () => ({ data: state.grid, isSuccess: !!state.grid }),
  useOrgPublic: () => ({ data: undefined }),
  useMyBookings: () => ({ data: state.rows, isLoading: false, isFetching: false }),
  useOwnedRooms: () => ({ data: [] }),
}));
vi.mock("@/components/conflicts/conflict-banner", () => ({ ConflictBanner: () => null }));
vi.mock("./book-sheet", () => ({ BookSheet: () => null }));
vi.mock("./multi-book-dialog", () => ({ MultiBookDialog: () => null }));
vi.mock("@/components/shell/term-switcher", () => ({ useActiveTerm: () => ({ term: undefined, isLoading: false }) }));
vi.mock("@/lib/api/wave1", async (orig) => ({ ...(await orig<typeof import("@/lib/api/wave1")>()), useMyRequests: () => ({ data: [] }) }));

import { BookingsView } from "./bookings-view";
import { MyBookingsView } from "./my-bookings-view";

const CONTEXT = {
  sessions: [{ id: 4, code: "2027-BAHAR", name: "Bahar 2027", start: "2027-02-01", end: "2027-06-11", is_current: true, is_selectable: true }],
  current_term_id: 4,
  room_groups: [{ id: 1, name: "A Blok", room_count: 2 }, { id: 3, name: "C Blok", room_count: 2 }],
  display: { type: "day", columns: "periods", use_room_groups: true },
  limits: {},
};
/** `/bookings/dates` calls the Saturday open (it is no holiday); the grid's `nav.next` skips it */
const DATES = [
  { date: "2027-04-23", weekday: 5, open: false, holiday: "Ulusal Egemenlik ve Çocuk Bayramı" },
  { date: "2027-04-24", weekday: 6, open: true },
  { date: "2027-04-26", weekday: 1, open: true },
];
const ROOMS = [
  { id: 1, code: "A101", name: "A 101", room_group_id: 1 },
  { id: 2, code: "A102", name: "A 102", room_group_id: 1 },
  { id: 7, code: "C605", name: "C 605", room_group_id: 3 },
  { id: 8, code: "C606", name: "C 606", room_group_id: 3 },
];

const tr = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">{ui}</I18nProvider>
    </QueryClientProvider>,
  );

/** a one-day grid of 2 rooms × 3 periods whose slots all carry the holiday closure (what /bookings/grid answers on 2027-04-23) */
const HOLIDAY = "Ulusal Egemenlik ve Çocuk Bayramı";
const holidayGrid = (): Grid =>
  ({
    display: "day",
    date: "2027-04-23",
    dates: [{ date: "2027-04-23", weekday: 5, holiday: HOLIDAY, open: false, reason: "holiday" }],
    periods: [1, 2, 3].map((id) => ({ id, name: `P${id}`, time_start: "08:00", time_end: "08:50", start_period: id, end_period: id })),
    rooms: [{ id: 1, name: "A 101", code: "A101" }, { id: 2, name: "A 102", code: "A102" }],
    slots: [1, 2].flatMap((room_id) => [1, 2, 3].map((period_id) => ({ date: "2027-04-23", period_id, room_id, status: "unavailable" as const, reason: "holiday", label: `Tatil: ${HOLIDAY}` }))),
    nav: { prev: "2027-04-22", next: "2027-04-24" },
    limits: {},
    problems: [],
  }) as unknown as Grid;

describe("#89 a holiday is a closed day", () => {
  it("isClosedDay: 18 periods with every slot closed by the holiday count as closed; an unpublished week does not", () => {
    expect(isClosedDay(holidayGrid())).toBe(true);
    expect(holidayOf(holidayGrid())).toBe(HOLIDAY);
    // the calendar names no holiday but every slot is closed → still a closed day
    const closedSlots = { ...holidayGrid(), dates: [{ date: "2027-04-23", weekday: 5, open: false, reason: "closed" }] } as Grid;
    expect(isClosedDay(closedSlots)).toBe(true);
    // #59: an unpublished week keeps its slots bookable with a confirmation
    const noWeek = { ...holidayGrid(), dates: [{ date: "2027-04-23", weekday: 5, open: false, reason: "no_week" }], slots: holidayGrid().slots.map((s) => ({ ...s, reason: "no_week" })) } as Grid;
    expect(isClosedDay(noWeek)).toBe(false);
    // one free slot on an otherwise closed day → a normal day
    const oneFree = holidayGrid();
    oneFree.dates = [{ date: "2027-04-23", weekday: 5, open: true }];
    oneFree.slots[0] = { ...oneFree.slots[0]!, status: "available", reason: null };
    expect(isClosedDay(oneFree)).toBe(false);
    // a week grid is never a closed day
    expect(isClosedDay({ ...holidayGrid(), display: "room" } as Grid)).toBe(false);
  });

  it("the notice names the holiday and offers the next open day", async () => {
    const onGo = vi.fn();
    render(
      <I18nProvider initialLocale="tr">
        <ClosedDayNotice next="2027-04-26" holiday={HOLIDAY} long={() => "Pazartesi 26 Nisan"} onGo={onGo} />
      </I18nProvider>,
    );
    const notice = screen.getByTestId("grid-closed-day");
    expect(notice).toHaveTextContent("Bu gün rezervasyona kapalı.");
    expect(notice).toHaveTextContent(`Tatil: ${HOLIDAY}`);
    expect(document.querySelectorAll("[data-status]")).toHaveLength(0);
    await userEvent.click(screen.getByTestId("grid-closed-day-next"));
    expect(onGo).toHaveBeenCalledWith("2027-04-26");
  });
});

/** an open Thursday in the given block: the first room is free all day, the second is not free at all */
const dayGrid = (group: number, date = "2027-02-04"): Grid => {
  const rooms = ROOMS.filter((x) => x.room_group_id === group);
  return {
    ...holidayGrid(),
    term: { id: 4, code: "2027-BAHAR", name: "Bahar 2027", start: "2027-02-01", end: "2027-06-11" },
    date,
    room_group_id: group,
    dates: [{ date, weekday: 4, open: true }],
    rooms,
    slots: rooms.flatMap((room, i) => [1, 2, 3].map((period_id) => ({ date, period_id, room_id: room.id, status: i === 0 ? ("available" as const) : ("timetable" as const), allow_single: i === 0 }))),
  } as unknown as Grid;
};

describe("/bookings · round 6", () => {
  beforeEach(() => {
    Object.assign(state, { perms: ["book_single.create"], search: "", compact: false, replaced: [], pushed: [], grid: dayGrid(1) });
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(String(url).includes("/bookings/rooms") ? ROOMS : {}), { status: String(url).includes("/bookings/rooms") ? 200 : 404, headers: { "content-type": "application/json" } })));
  });
  afterEach(async () => {
    // "go to the next open day" moves the focus 50 ms later and then watches it (focus-after.ts); a fast next test had its
    // focus taken away in between, and its key press went elsewhere (pod run #284). A key press ends the watch.
    await new Promise((r) => setTimeout(r, 60));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift" }));
    state.grid = null;
    state.search = "";
    state.compact = false;
    vi.unstubAllGlobals();
  });
  const holiday = () => ({ ...dayGrid(1), ...holidayGrid(), nav: { prev: "2027-04-22", next: "2027-04-26" } }) as Grid;

  it("#89: the next day is the grid's nav.next (Monday), not the Saturday /bookings/dates calls open", async () => {
    state.grid = holiday();
    tr(<BookingsView />);
    const next = within(await screen.findByTestId("grid-closed-day")).getByTestId("grid-closed-day-next");
    expect(document.querySelectorAll("[data-status]")).toHaveLength(0);
    await userEvent.click(next);
    expect(state.pushed.at(-1)).toContain("date=2027-04-26");
  });

  it("#89: no later bookable day in the term: the notice offers none, although /bookings/dates calls the Saturday open", async () => {
    state.grid = { ...holiday(), nav: { prev: "2027-04-22", next: null } } as Grid;
    tr(<BookingsView />);
    expect(await screen.findByTestId("grid-closed-day")).toHaveTextContent(HOLIDAY);
    expect(screen.queryByTestId("grid-closed-day-next")).toBeNull();
  });

  it("#89: below lg the button sits in the page capsule above the tab bar, not beside the notice (M-05)", async () => {
    state.grid = holiday();
    state.compact = true;
    tr(<BookingsView />);
    const notice = await screen.findByTestId("grid-closed-day");
    expect(notice).toHaveTextContent(`Tatil: ${HOLIDAY}`);
    expect(within(notice).queryByRole("button")).toBeNull();
    const next = screen.getByTestId("grid-closed-day-next");
    expect(next.closest('[data-slot="page-actions"]')!.className).toContain("max-lg:fixed");
    await userEvent.click(next);
    expect(state.pushed.at(-1)).toContain("date=2027-04-26");
  });

  const SHUT = { reason: "blackout", tr: "Kapalı: Bakım", en: "Closed: Maintenance", name: "Bakım" };
  const blackout = (entries: boolean) =>
    ({
      ...dayGrid(1),
      dates: [{ date: "2027-02-04", weekday: 4, open: true, closed: SHUT }],
      slots: dayGrid(1).slots.map((x) => (x.room_id === 2 && entries ? x : { ...x, status: "unavailable", reason: "policy" })),
      nav: { prev: "2027-02-03", next: "2027-02-05", next_open: "2027-02-08" },
    }) as unknown as Grid;

  it.each([false, true])("#276: a day a blackout closes says why and leads to the next open day (phone: %s)", async (phone) => {
    state.grid = blackout(false);
    state.compact = phone;
    tr(<BookingsView />);
    const notice = await screen.findByTestId("grid-closed-day");
    expect(notice).toHaveTextContent("Bu gün rezervasyona kapalı.");
    expect(notice).toHaveTextContent("Kapalı: Bakım");
    expect(document.querySelectorAll("[data-status]")).toHaveLength(0);
    // not the grid's next day, which is closed too
    await userEvent.click(screen.getByTestId("grid-closed-day-next"));
    expect(state.pushed.at(-1)).toContain("date=2027-02-08");
  });

  it("#276: classes and bookings of a day closed by a rule stay readable under the notice", async () => {
    state.grid = blackout(true);
    tr(<BookingsView />);
    expect(await screen.findByTestId("grid-closed-day")).toHaveTextContent("Kapalı: Bakım");
    expect(screen.getByTestId("booking-grid")).toBeInTheDocument();
  });

  it("#280: the week list names the week's closed days with the reason", async () => {
    state.grid = { ...dayGrid(1), date: "2027-04-22" } as Grid;
    state.search = "lens=free&scope=week";
    state.dates = [
      { date: "2027-04-21", weekday: 3, open: false, reason: "blackout", closed: SHUT },
      { date: "2027-04-22", weekday: 4, open: true },
      ...DATES.slice(0, 1),
      { date: "2027-04-25", weekday: 7, open: false, reason: "closed_day", closed: { reason: "closed_day", tr: "Pazar rezervasyona kapalı", en: "x" } },
    ];
    tr(<BookingsView />);
    const rows = within(await screen.findByTestId("free-week-closed")).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringMatching(/21.*Kapalı: Bakım$/), expect.stringMatching(/23.*Tatil: Ulusal Egemenlik ve Çocuk Bayramı$/)]);
    state.dates = null;
  });

  it.each([false, true])("R15 NAI-004: a past day says so and leads to the next open day (phone: %s)", async (phone) => {
    state.grid = dayGrid(1, "2026-12-22");
    state.nextOpen = "2027-02-01";
    state.compact = phone;
    tr(<BookingsView />);
    expect(await screen.findByTestId("grid-closed-day")).toHaveTextContent("Bu gün geçti; artık rezervasyon yapılamaz.");
    expect(screen.queryByText("Bu gün için rezerve edebileceğiniz boş ders saati yok.")).toBeNull();
    await userEvent.click(screen.getByTestId("grid-closed-day-next"));
    expect(state.pushed.at(-1)).toContain("date=2027-02-01");
    state.nextOpen = null;
  });

  it("#146: a booker on desktop has the block tabs on the page and not a second time in Diğer", async () => {
    tr(<BookingsView />);
    const tabs = within(await screen.findByTestId("group-tabs")).getAllByRole("tab");
    expect(tabs.map((x) => x.textContent)).toEqual(["A Blok (2)", "C Blok (2)"]);
    expect(tabs.filter((x) => x.tabIndex === 0)).toHaveLength(1);
    tabs[0]!.focus();
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() => expect(state.replaced.at(-1)).toContain("group=3")); // the address follows the key press
    await userEvent.click(screen.getByTestId("toolbar-more"));
    expect(within(await screen.findByTestId("filters-sheet")).queryByRole("tab", { name: "C Blok (2)" })).toBeNull();
  });

  it("#146: on phones and tablets the filters sheet stays the place for the blocks", async () => {
    state.compact = true;
    tr(<BookingsView />);
    await userEvent.click(await screen.findByTestId("filters-open"));
    expect(within(await screen.findByTestId("filters-sheet")).getByRole("tab", { name: "C Blok (2)" })).toBeInTheDocument();
    expect(screen.queryByTestId("group-tabs")).toBeNull();
  });

  // #203: every date change replaced the history entry, so the browser's back left the page
  it("#203: next, previous and today each add a history entry; the day on screen and a filter add none", async () => {
    state.grid = { ...dayGrid(1), nav: { prev: "2027-02-03", next: "2027-02-05" } } as Grid;
    state.search = "date=2027-02-04&group=1";
    const { unmount } = tr(<BookingsView />);
    await userEvent.click(await screen.findByTestId("nav-next"));
    await userEvent.click(screen.getByTestId("nav-prev"));
    await userEvent.click(screen.getByTestId("date-picker-trigger"));
    await userEvent.click(await screen.findByTestId("date-picker-today"));
    expect(state.pushed).toEqual(["2027-02-05", "2027-02-03", "2026-12-23"].map((d) => `/my-bookings?date=${d}&group=1`));
    expect(state.replaced).toEqual([]);
    unmount();
    state.grid = dayGrid(1, "2026-12-23");
    tr(<BookingsView />);
    await userEvent.click(await screen.findByTestId("date-picker-trigger"));
    await userEvent.click(await screen.findByTestId("date-picker-today"));
    screen.getByRole("tab", { name: "A Blok (2)" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() => expect(state.replaced.at(-1)).toContain("group=3"));
    expect(state.pushed).toHaveLength(3);
  });

  // GLISSE-6: a planner had five rows of controls above the grid; now one row, everything else behind "Diğer"
  it("GLISSE-6: a planner's page shows one short toolbar and the sheet holds every other control", async () => {
    state.perms = ["planning.view", "planning.admin", "book_single.create", "book_recur.create"];
    tr(<BookingsView />);
    const bar = await screen.findByTestId("bookings-toolbar");
    expect(bar).toHaveAttribute("data-mode", "full");
    // the lens (2 tabs), previous, date, next, Diğer
    expect(bar.querySelectorAll("button")).toHaveLength(6);
    const moved = ["multi-toggle", "sync-open", "print", "slot-display-open", "department-open"];
    for (const id of moved) expect(screen.queryByTestId(id)).toBeNull();
    await userEvent.click(screen.getByTestId("toolbar-more"));
    const sheet = within(await screen.findByTestId("filters-sheet"));
    for (const id of moved) expect(sheet.getByTestId(id)).toBeInTheDocument();
    expect(sheet.getByRole("tab", { name: "Dersliğe göre" })).toBeInTheDocument();
  });

  it("GLISSE-6: Görünüm (slot display) stays an administrator's control", async () => {
    tr(<BookingsView />);
    await userEvent.click(await screen.findByTestId("toolbar-more"));
    expect(within(await screen.findByTestId("filters-sheet")).queryByTestId("slot-display-open")).toBeNull();
  });

  it("GLISSE-6: Çoklu seçim closes the sheet and leaves a chip on the page that ends it", async () => {
    tr(<BookingsView />);
    await userEvent.click(await screen.findByTestId("toolbar-more"));
    await userEvent.click(await screen.findByTestId("multi-toggle"));
    await waitFor(() => expect(screen.queryByTestId("filters-sheet")).toBeNull());
    await userEvent.click(screen.getByTestId("multi-active"));
    expect(screen.queryByTestId("multi-active")).toBeNull();
  });

  it("GLISSE-6: on a phone multi-select shows its tray at once, above the tab bar, with a way out", async () => {
    state.compact = true;
    state.search = "lens=grid"; // a phone opens on the free slots, which have no multi-select
    tr(<BookingsView />);
    await userEvent.click(await screen.findByTestId("filters-open"));
    await userEvent.click(await screen.findByTestId("multi-toggle"));
    const tray = await screen.findByTestId("multi-tray");
    expect(tray.className).toContain("max-lg:bottom-[calc(var(--shell-bottom-h)+0.75rem)]");
    await userEvent.click(within(tray).getByRole("button", { name: "Temizle" }));
    expect(screen.queryByTestId("multi-tray")).toBeNull();
  });

  it("#125: 605 typed in A Blok offers C 605 in C Blok; a tap opens that block and keeps the search", async () => {
    state.compact = true;
    state.search = "date=2027-02-04&q=605&lens=free";
    tr(<BookingsView />);
    const match = await screen.findByTestId("free-match-3");
    expect(match).toHaveTextContent("C 605 · C Blok");
    expect(screen.queryByTestId("free-slots-no-match")).toBeNull();
    await userEvent.click(match);
    expect(state.replaced.at(-1)).toContain("group=3");
    expect(state.replaced.at(-1)).toContain("q=605");
  });

  it("#125: a match without a free period says that; only a room the building does not have is not found", async () => {
    state.compact = true;
    state.grid = dayGrid(3);
    state.search = "q=606&lens=free";
    const { unmount } = tr(<BookingsView />);
    expect(await screen.findByTestId("free-slots-full")).toHaveTextContent("C 606: bu gün rezerve edebileceğiniz boş ders saati yok.");
    expect(screen.queryByTestId("free-slots-no-match")).toBeNull();
    unmount();
    state.search = "q=999&lens=free";
    tr(<BookingsView />);
    expect(await screen.findByTestId("free-slots-no-match")).toHaveTextContent("“999” ile eşleşen derslik yok.");
  });
});

describe("Rezervasyonlarım · round 4", () => {
  beforeEach(() => {
    state.rows = [];
    state.perms = ["book_single.create"];
    state.toasts = { ok: [], err: [] };
    state.fetches = [];
    state.status = 200;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        state.fetches.push(url);
        if (state.status !== 200) return new Response(JSON.stringify({ code: "forbidden", permission: "system.export_bookings", message_tr: "Bu işlem için \"Rezervasyonları dışa aktarma (CSV)\" izni gerekir" }), { status: state.status, headers: { "content-type": "application/json" } });
        return new Response("\uFEFFTarih;Derslik\n", { status: 200, headers: { "content-type": "text/csv", "content-disposition": 'attachment; filename="rezervasyonlarim.csv"' } });
      }),
    );
    URL.createObjectURL = vi.fn(() => "blob:csv");
    URL.revokeObjectURL = vi.fn();
    HTMLAnchorElement.prototype.click = vi.fn();
  });

  it("#88: a staff member sees CSV indir and it asks for her own bookings (?mine=1)", async () => {
    tr(<MyBookingsView />);
    const button = screen.getByTestId("export-csv");
    expect(button.className).toContain("pointer-coarse:min-h-11");
    await userEvent.click(button);
    await waitFor(() => expect(state.fetches.filter((u) => u.includes("export.csv"))).toEqual(["/api/v1/bookings/export.csv?mine=1&lang=tr"]));
    await waitFor(() => expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1));
    expect(state.toasts.err).toEqual([]);
  });

  it("#88: a refusal shows the server's sentence and no download, never a fake success", async () => {
    state.status = 403;
    document.documentElement.lang = "tr"; // as the server renders a Turkish page
    tr(<MyBookingsView />);
    await userEvent.click(screen.getByTestId("export-csv"));
    await waitFor(() => expect(state.toasts.err).toHaveLength(1));
    expect(state.toasts.err[0]).toMatch(/dışa aktarma/i);
    document.documentElement.lang = "";
    expect(state.toasts.ok).toEqual([]);
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
  });

  it("#88: an admin keeps the all-bookings card (one export-csv on the page)", () => {
    state.perms = ["system.export_bookings"];
    tr(<MyBookingsView />);
    expect(screen.getAllByTestId("export-csv")).toHaveLength(1);
    expect(screen.getAllByTestId("export-csv")[0]!.getAttribute("href")).toBe("/api/v1/bookings/export.csv");
  });

  it("#90: the empty Yaklaşan and Geçmiş tabs link to /bookings", async () => {
    tr(<MyBookingsView />);
    const upcoming = screen.getByTestId("mine-empty-upcoming");
    expect(upcoming).toHaveTextContent("Yaklaşan rezervasyonunuz yok.");
    expect(screen.getByRole("link", { name: /rezervasyon/i })).toHaveAttribute("href", "/bookings");
    await userEvent.click(screen.getByRole("tab", { name: "Geçmiş" }));
    expect(screen.getByTestId("mine-empty-past")).toHaveTextContent("Burada bir şey yok.");
    expect(screen.getByTestId("mine-empty-link")).toHaveAttribute("href", "/bookings");
  });

  it("#92: the page reserves room for the fixed phone capsule under lg", () => {
    const { container } = tr(<MyBookingsView />);
    expect(container.firstElementChild!.className).toContain("max-lg:pb-28");
  });
});

describe("round 19: the room's week and the date arrows", () => {
  const MAINT = { reason: "blackout", tr: "Kapalı: Bakım", en: "Closed: Maintenance", name: "Bakım" };
  const roomWeek = () =>
    ({
      ...holidayGrid(),
      display: "room",
      date: "2027-04-21",
      term: { id: 4, start: "2027-02-01", end: "2027-06-11" },
      rooms: [{ id: 1, name: "A 101", code: "A101" }],
      dates: [
        { date: "2027-04-21", weekday: 3, open: true, closed: null },
        { date: "2027-04-22", weekday: 4, open: true, closed: MAINT },
        { date: "2027-04-23", weekday: 5, open: false, holiday: HOLIDAY, reason: "holiday" },
      ],
      slots: [1, 2, 3].flatMap((period_id) => [
        { date: "2027-04-21", period_id, room_id: 1, status: "available" as const },
        { date: "2027-04-22", period_id, room_id: 1, status: "unavailable" as const, reason: "policy", label: "Kapalı: Bakım" },
        { date: "2027-04-23", period_id, room_id: 1, status: "unavailable" as const, reason: "holiday", label: `Tatil: ${HOLIDAY}` },
      ]),
    }) as unknown as Grid;
  const SESSIONS = [
    { id: 3, code: "G", name: "Güz", start: "2026-09-21", end: "2027-01-10", is_current: false, is_selectable: true },
    { id: 4, code: "B", name: "Bahar", start: "2027-02-01", end: "2027-06-11", is_current: true, is_selectable: true },
  ];
  afterEach(() => void (state.ctx = null));

  it("#276: the day's header names the reason, the legend explains the shield", async () => {
    state.grid = roomWeek();
    state.search = "display=room&room=1&lens=grid";
    tr(<BookingsView />);
    const grid = await screen.findByTestId("booking-grid");
    const head = [...grid.querySelectorAll("th")].map((x) => x.textContent ?? "");
    expect(head.filter((x) => x.includes("Kapalı: Bakım"))).toHaveLength(1);
    expect(head.find((x) => x.includes("Kapalı: Bakım"))).toContain("22");
    expect(screen.getByTestId("legend-rule")).toHaveTextContent("Kural gereği kapalı");
  });

  it("#276: the phone's list of the room's week names the closed days", async () => {
    state.grid = roomWeek();
    state.search = "display=room&room=1&lens=free";
    state.compact = true;
    tr(<BookingsView />);
    const rows = within(await screen.findByTestId("free-week-closed")).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringMatching(/22.*Kapalı: Bakım$/), expect.stringMatching(/23.*Tatil/)]);
  });

  it("NAI-004: while the next day loads the arrows rest without losing the focus", async () => {
    state.grid = null;
    state.ctx = CONTEXT;
    state.search = "date=2027-01-20";
    tr(<BookingsView />);
    const next = await screen.findByTestId("nav-next");
    expect(next).not.toHaveAttribute("disabled");
    expect(next).toHaveAttribute("aria-disabled", "true");
    next.focus();
    expect(document.activeElement).toBe(next);
  });

  it("R18 NAI-007: from the term's first day the arrow leads to the last school day of the term before", async () => {
    state.ctx = { ...CONTEXT, sessions: SESSIONS };
    state.grid = { ...dayGrid(1, "2027-02-01"), term: { id: 4, start: "2027-02-01", end: "2027-06-11" }, nav: { prev: null, next: "2027-02-02" } } as unknown as Grid;
    state.search = "date=2027-02-01";
    tr(<BookingsView />);
    await userEvent.click(await screen.findByTestId("nav-prev"));
    expect(state.pushed.at(-1)).toContain("date=2027-01-08");
    expect(state.pushed.at(-1)).toContain("term=3");
  });

  it("beyondTerm: over the break both ways, straight into a neighbour, nothing at the far ends", () => {
    const [guz, bahar] = SESSIONS as [never, never];
    expect(beyondTerm(SESSIONS as never, guz)).toEqual({ prev: null, next: { date: "2027-02-01", term: 4 } });
    expect(beyondTerm(SESSIONS as never, bahar)).toEqual({ prev: { date: "2027-01-08", term: 3 }, next: null });
    const final = { ...SESSIONS[0]!, id: 9, start: "2027-01-11", end: "2027-01-22" };
    expect(beyondTerm([...SESSIONS, final] as never, final).prev).toEqual({ date: "2027-01-08", term: 3 });
  });
});
