/**
 * Flow-loop round 4, lane FE-1 (bookings): #89 a holiday is a closed day (notice with the holiday's name and the next
 * open day, no dead "Tatil" cells), #88 every booker gets her own CSV export (`?mine=1`, no fake success on a refusal),
 * #90 the empty tabs of Rezervasyonlarım link to the grid, #92 the page keeps room for the fixed phone capsule.
 * jsdom: the DOM and the requests, not the layout.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import type { Grid } from "@/lib/api/crbs";
import { ClosedDayNotice, holidayOf, isClosedDay, nextOpenDate } from "./closed-day";

const state = vi.hoisted(() => ({ rows: [] as unknown[], perms: ["book_single.create"], toasts: { ok: [] as string[], err: [] as string[] }, fetches: [] as string[], status: 200 }));
vi.mock("sonner", () => ({ toast: { success: (s: string) => state.toasts.ok.push(s), error: (s: string) => state.toasts.err.push(s), message: vi.fn() } }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/my-bookings" }));
vi.mock("./use-is-phone", () => ({ useIsPhone: () => false, useIsCompact: () => false }));
vi.mock("./use-booking-format", async (orig) => ({ ...(await orig<typeof import("./use-booking-format")>()), useProfileLanguage: () => undefined }));
vi.mock("./deep-link", () => ({ useDeepLinkedBooking: () => undefined }));
vi.mock("./booking-detail-sheet", () => ({ BookingDetailSheet: () => null }));
vi.mock("./room-info-sheet", () => ({ RoomInfoSheet: () => null }));
vi.mock("./cancel-many-dialog", () => ({ CancelManyDialog: () => null }));
vi.mock("./calendar-sync", () => ({ CalendarSyncPanel: () => null }));
vi.mock("@/components/profile/my-stats", () => ({ MyStats: () => null }));
vi.mock("@/components/approvals/my-requests", () => ({ MyRequests: () => null }));
vi.mock("@/lib/api/crbs", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/crbs")>()),
  useCrbsMe: () => ({ data: { id: 2, permissions: state.perms, department_id: null } }),
  useOrgI18n: () => ({ data: undefined }),
  useProfile: () => ({ data: undefined }),
  useBookingContext: () => ({ data: undefined }),
  useBookingDates: () => ({ data: { today: "2026-12-23" } }),
  useMyBookings: () => ({ data: state.rows, isLoading: false, isFetching: false }),
  useOwnedRooms: () => ({ data: [] }),
}));
vi.mock("@/lib/api/wave1", async (orig) => ({ ...(await orig<typeof import("@/lib/api/wave1")>()), useMyRequests: () => ({ data: [] }) }));

import { MyBookingsView } from "./my-bookings-view";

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

  it("nextOpenDate: the first open date after the shown day from /bookings/dates (the weekend is skipped)", () => {
    const dates = [
      { date: "2027-04-22", open: true },
      { date: "2027-04-23", open: false },
      { date: "2027-04-24", open: false },
      { date: "2027-04-25", open: false },
      { date: "2027-04-26", open: true },
    ];
    expect(nextOpenDate(dates, "2027-04-23")).toBe("2027-04-26");
    expect(nextOpenDate(dates, "2027-04-26")).toBeNull();
    expect(nextOpenDate(undefined, "2027-04-23")).toBeNull();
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
    await waitFor(() => expect(state.fetches.filter((u) => u.includes("export.csv"))).toEqual(["/api/v1/bookings/export.csv?mine=1"]));
    await waitFor(() => expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1));
    expect(state.toasts.err).toEqual([]);
  });

  it("#88: a refusal shows the server's sentence and no download, never a fake success", async () => {
    state.status = 403;
    tr(<MyBookingsView />);
    await userEvent.click(screen.getByTestId("export-csv"));
    await waitFor(() => expect(state.toasts.err).toHaveLength(1));
    expect(state.toasts.err[0]).toMatch(/dışa aktarma/i);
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
