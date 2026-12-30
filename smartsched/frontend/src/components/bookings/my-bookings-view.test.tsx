/**
 * FLT R2 #39: a booking an admin made in the viewer's name says so in Rezervasyonlarım ("{name} adınıza rezerve etti"),
 * reading the #38 fields defensively (`on_behalf`, or creator ≠ owner). jsdom: the DOM, not the layout.
 * FLT R6 #139: "CSV indir" keeps the keyboard focus during and after the download.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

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

const dates = vi.hoisted(() => ({ value: { data: { today: "2026-12-23" } } as { data?: { today: string }; isPending?: boolean } }));
const asked = vi.hoisted(() => [] as [unknown, boolean][]);
const booking = (id: number, extra: Record<string, unknown>) => ({
  id, type: "single", status: "BOOKED", date: "2027-02-04", weekday: 4, period_id: 5, period_name: "P5", time_start: "11:50", time_end: "12:40", start_period: 5, end_period: 5,
  room_id: 11, room_name: "A 202", user_id: 2, user_name: "P. T.", user_hidden: false, notes: null, notes_hidden: false, is_owner: true, ...extra,
});
const rows = [
  booking(1, { on_behalf: true, created_by_id: 1, created_by_name: "S. A." }),
  booking(2, { date: "2027-02-05", created_by_id: 1 }), // older server shape: no on_behalf flag, creator differs
  booking(3, { date: "2027-02-06", created_by_id: 2, created_by_name: "P. T." }), // own booking
  booking(4, { date: "2027-02-07", closed: { reason: "holiday", tr: "Tatil: Kış arası", en: "Holiday: Kış arası" } }), // no creator fields at all; its day was closed later
];
vi.mock("@/lib/api/crbs", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/crbs")>()),
  useCrbsMe: () => ({ data: { id: 2, permissions: ["book_single.create"], department_id: null } }),
  useOrgI18n: () => ({ data: undefined }),
  useProfile: () => ({ data: undefined }),
  useBookingContext: () => ({ data: undefined }),
  useBookingDates: () => dates.value,
  useMyBookings: (q: unknown, enabled = true) => (asked.push([q, enabled]), { data: rows, isLoading: false, isFetching: false }),
  useOwnedRooms: () => ({ data: [] }),
}));
vi.mock("@/lib/api/wave1", async (orig) => ({ ...(await orig<typeof import("@/lib/api/wave1")>()), useMyRequests: () => ({ data: [] }) }));

import { bookedOnBehalfBy, MyBookingsView } from "./my-bookings-view";

describe("FLT R2 #39: a booking made in your name", () => {
  it("bookedOnBehalfBy reads on_behalf, else creator ≠ owner; never without a creator name", () => {
    expect(bookedOnBehalfBy({ user_id: 2, on_behalf: true, created_by_id: 1, created_by_name: "S. A." })).toBe("S. A.");
    expect(bookedOnBehalfBy({ user_id: 2, created_by_id: 1, created_by_name: "S. A." })).toBe("S. A.");
    expect(bookedOnBehalfBy({ user_id: 2, created_by_id: 1 })).toBeNull();
    expect(bookedOnBehalfBy({ user_id: 2, created_by_id: 2, created_by_name: "P. T." })).toBeNull();
    expect(bookedOnBehalfBy({ user_id: 2, on_behalf: false, created_by_id: 1, created_by_name: "S. A." })).toBeNull();
    expect(bookedOnBehalfBy({ user_id: 2 })).toBeNull();
  });

  it("the row carries the quiet line with the creator's masked name; own rows do not", () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <I18nProvider initialLocale="tr"><MyBookingsView /></I18nProvider>
      </QueryClientProvider>,
    );
    expect(screen.getByTestId("mine-on-behalf-1")).toHaveTextContent("S. A. adınıza rezerve etti");
    expect(screen.queryByTestId("mine-on-behalf-2")).toBeNull();
    expect(screen.queryByTestId("mine-on-behalf-3")).toBeNull();
    expect(screen.queryByTestId("mine-on-behalf-4")).toBeNull();
    expect(screen.getAllByText(/adınıza rezerve etti/)).toHaveLength(1);
    // ADM-001: a booking on a day that was closed later says so
    expect(screen.getByTestId("mine-closed-4")).toHaveTextContent("Kapalı güne denk geliyor (Tatil: Kış arası)");
    expect(screen.queryByTestId("mine-closed-1")).toBeNull();
  });
});

describe("FLT R6 #139: CSV indir with the keyboard", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("Enter downloads once and the button keeps the focus during and after the download", async () => {
    let answer: (r: Response) => void = () => undefined;
    const exports: string[] = [];
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      if (!String(url).includes("export.csv")) return Promise.resolve(new Response("{}", { status: 404 }));
      exports.push(String(url));
      return new Promise<Response>((resolve) => (answer = resolve));
    }));
    URL.createObjectURL = vi.fn(() => "blob:csv");
    URL.revokeObjectURL = vi.fn();
    const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <I18nProvider initialLocale="tr"><MyBookingsView /></I18nProvider>
      </QueryClientProvider>,
    );
    const button = screen.getByTestId("export-csv");
    button.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(button).toHaveAttribute("aria-busy", "true"));
    // jsdom does not blur a disabled button as a browser does: the attribute is the cause, so it is asserted too
    expect(button).not.toHaveAttribute("disabled");
    expect(document.activeElement).toBe(button);
    await userEvent.keyboard("{Enter}");
    await act(async () => answer(new Response("Tarih;Derslik\n", { status: 200, headers: { "content-type": "text/csv" } })));
    await waitFor(() => expect(button).not.toHaveAttribute("aria-busy", "true"));
    expect(exports).toHaveLength(1);
    expect(download).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(button);
    download.mockRestore();
  });
});

describe("#162: upcoming needs today before it asks", () => {
  it("does not list past bookings as upcoming while the day is unknown", () => {
    dates.value = { data: undefined, isPending: true };
    asked.length = 0;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <I18nProvider initialLocale="tr"><MyBookingsView /></I18nProvider>
      </QueryClientProvider>,
    );
    expect(asked.every(([, enabled]) => enabled === false)).toBe(true);
    expect(screen.queryByTestId("mine-on-behalf-1")).toBeNull();
    dates.value = { data: { today: "2026-12-23" } };
  });
});
