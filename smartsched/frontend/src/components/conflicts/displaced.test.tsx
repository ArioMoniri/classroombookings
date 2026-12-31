/** W3E-20: a displaced booking's owner accepts the suggested room with one tap, on Rezervasyonlarım and in the bell. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { conflictsApi, type Displaced } from "@/lib/api/booking-conflicts";
import { HttpError } from "@/lib/api/client";
import { I18nProvider } from "@/lib/i18n/provider";
import { DisplacedActions, DisplacedBookings, displacedIds } from "./displaced";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/components/bookings/use-booking-format", async (orig) => ({ ...(await orig<typeof import("@/components/bookings/use-booking-format")>()), useBookingFormat: () => ({ short: (d: string) => d.split("-").reverse().join(".") }) }));

const item = (id: number, over: Partial<Displaced> = {}): Displaced => ({
  conflict_id: id,
  conflict_ids: [id],
  booking_ids: [100 + id],
  room: "A 201",
  dates: ["2027-02-18"],
  start_period: 3,
  end_period: 4,
  held: "XYZ 101",
  suggestion: { room_id: 9, room: "B 204", capacity: 60, mode: "book", reason: { tr: "B 204 aynı saatte boş (60 kişilik)", en: "B 204 is free" } },
  ...over,
});

const wrap = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">{ui}</I18nProvider>
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.restoreAllMocks();
  toast.success.mockReset();
  toast.error.mockReset();
});

describe("DisplacedBookings", () => {
  it("stays away while nothing is displaced", async () => {
    const mine = vi.spyOn(conflictsApi, "mine").mockResolvedValue({ items: [], more: 0 });
    wrap(<DisplacedBookings />);
    await waitFor(() => expect(mine).toHaveBeenCalled());
    expect(screen.queryByTestId("displaced-bookings")).toBeNull();
  });

  it("moves the booking with one tap and reads the list again", async () => {
    const mine = vi.spyOn(conflictsApi, "mine").mockResolvedValueOnce({ items: [item(1), item(2, { suggestion: null })], more: 0 }).mockResolvedValue({ items: [item(2, { suggestion: null })], more: 0 });
    const accept = vi.spyOn(conflictsApi, "accept").mockResolvedValue({ status: "BOOKED", booking_ids: [101], room_id: 9, room: "B 204" });
    wrap(<DisplacedBookings />);
    const button = await screen.findByRole("button", { name: "B 204 dersliğini kabul et, 18.02.2027 P3–P4" });
    expect(screen.getByTestId("displaced-2")).toHaveTextContent("uygun boş derslik bulunamadı");
    await userEvent.click(button);
    expect(accept.mock.calls[0]![0]).toEqual({ conflict_id: 1, room_id: 9 });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Rezervasyonunuz B 204 dersliğine taşındı."));
    await waitFor(() => expect(screen.queryByTestId("displaced-1")).toBeNull());
    expect(mine.mock.calls.length).toBeGreaterThan(1);
  });

  it("asks for a room that needs approval, and shows the server's sentence when the room is gone", async () => {
    vi.spyOn(conflictsApi, "mine").mockResolvedValue({ items: [item(1, { suggestion: { room_id: 9, room: "B 204", mode: "request" } })], more: 0 });
    vi.spyOn(conflictsApi, "accept").mockRejectedValue(new HttpError(409, "taken", { code: "slot_taken", message: "taken", message_en: "taken", message_tr: "Önerilen derslik bu sırada doldu; hiçbir şey değişmedi." }));
    wrap(<DisplacedBookings />);
    await userEvent.click(await screen.findByRole("button", { name: /^B 204 dersliğini iste/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Önerilen derslik bu sırada doldu; hiçbir şey değişmedi."));
  });
});

describe("DisplacedActions (the bell)", () => {
  it("offers only the bookings of that notice, two at most, then the way to the rest", async () => {
    vi.spyOn(conflictsApi, "mine").mockResolvedValue({ items: [item(1), item(2), item(3), item(9)], more: 0 });
    wrap(<DisplacedActions conflictIds={[1, 2, 3]} enabled onNavigate={() => undefined} />);
    expect(await screen.findAllByRole("button")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Diğer 1 rezervasyon" })).toHaveAttribute("href", "/my-bookings");
  });

  it("asks nothing while the bell is closed", () => {
    const mine = vi.spyOn(conflictsApi, "mine");
    wrap(<DisplacedActions conflictIds={[1]} enabled={false} onNavigate={() => undefined} />);
    expect(mine).not.toHaveBeenCalled();
  });

  it("reads the ids of displaced notices only", () => {
    expect(displacedIds({ kind: "booking.displaced", data: { conflict_ids: [4, "x"] } })).toEqual([4]);
    expect(displacedIds({ kind: "booking.created", data: { conflict_ids: [4] } })).toEqual([]);
  });
});
