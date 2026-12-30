/** ADM-001: /admin/conflicts lists the bookings whose day was closed after they were made. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

vi.mock("@/components/conflicts/conflict-banner", () => ({ ConflictBanner: () => null }));
vi.mock("@/components/bookings/booking-detail-sheet", () => ({ BookingDetailSheet: ({ bookingId }: { bookingId: number | null }) => (bookingId ? <p>open {bookingId}</p> : null) }));
vi.mock("@/lib/api/shell-extra", async (orig) => ({ ...(await orig<typeof import("@/lib/api/shell-extra")>()), usePermissions: () => ({ perms: ["planning.edit"], can: () => true, me: undefined }) }));
vi.mock("@/lib/api/crbs", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/crbs")>()),
  useOrgI18n: () => ({ data: undefined }),
  useProfile: () => ({ data: undefined }),
  useBookingContext: () => ({ data: { current_term_id: 2, sessions: [] }, isSuccess: true, isLoading: false }),
  useBookingConflicts: () => ({ data: [], isSuccess: true, isError: false, isLoading: false, isFetching: false, refetch: vi.fn() }),
  useClosedDayBookings: () => ({ data: { count: 1, days: [{ date: "2026-04-23", term_id: 2, name: "", bookings: [{ id: 5, date: "2026-04-23", time_start: "09:30", time_end: "10:20", room_id: 1, room: "A 101", user_name: "T. K.", series_id: null, requested: false }] }] } }),
}));

import { ConflictsAdmin } from "./conflicts-admin";

it("names the closed day in the reader's language and opens a booking from it", () => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="en">
        <ConflictsAdmin />
      </I18nProvider>
    </QueryClientProvider>,
  );
  const section = screen.getByTestId("closed-day-bookings");
  expect(section).toHaveTextContent("Bookings on a closed day");
  expect(section).toHaveTextContent("Holiday");
  expect(section).toHaveTextContent("not cancelled automatically");
  fireEvent.click(screen.getByTestId("covered-5"));
  expect(screen.getByText("open 5")).toBeInTheDocument();
});
