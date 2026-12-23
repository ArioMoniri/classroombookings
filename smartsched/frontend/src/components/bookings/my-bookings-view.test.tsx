/**
 * FLT R2 #39: a booking an admin made in the viewer's name says so in Rezervasyonlarım ("{name} adınıza rezerve etti"),
 * reading the #38 fields defensively (`on_behalf`, or creator ≠ owner). jsdom: the DOM, not the layout.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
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

const booking = (id: number, extra: Record<string, unknown>) => ({
  id, type: "single", status: "BOOKED", date: "2027-02-04", weekday: 4, period_id: 5, period_name: "P5", time_start: "11:50", time_end: "12:40", start_period: 5, end_period: 5,
  room_id: 11, room_name: "A 202", user_id: 2, user_name: "P. T.", user_hidden: false, notes: null, notes_hidden: false, is_owner: true, ...extra,
});
const rows = [
  booking(1, { on_behalf: true, created_by_id: 1, created_by_name: "S. A." }),
  booking(2, { date: "2027-02-05", created_by_id: 1 }), // older server shape: no on_behalf flag, creator differs
  booking(3, { date: "2027-02-06", created_by_id: 2, created_by_name: "P. T." }), // own booking
  booking(4, { date: "2027-02-07" }), // no creator fields at all
];
vi.mock("@/lib/api/crbs", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/crbs")>()),
  useCrbsMe: () => ({ data: { id: 2, permissions: ["book_single.create"], department_id: null } }),
  useOrgI18n: () => ({ data: undefined }),
  useProfile: () => ({ data: undefined }),
  useBookingContext: () => ({ data: undefined }),
  useBookingDates: () => ({ data: { today: "2026-12-23" } }),
  useMyBookings: () => ({ data: rows, isLoading: false, isFetching: false }),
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
  });
});
