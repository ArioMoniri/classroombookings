/**
 * FLT R2 #43, reopened in round 6 (FL-R6-NAI-002): the bulk cancel on Rezervasyonlarım answered 200, but the dialog stayed
 * on "İşleniyor…" until every booking query had refetched, and the disabled confirm button had dropped the focus to
 * <body>. Here the list's refetch never answers: the toast, the closed dialog and the focus must not wait for it.
 */
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

interface Answer { cancelled: number[]; skipped: number[]; event_id?: number }
const state = vi.hoisted(() => ({ undo: vi.fn(), action: undefined as undefined | { label: string; onClick: () => void }, toasts: [] as string[], answer: null as null | ((v: unknown) => void), listReads: 0, listAnswer: null as null | ((v: unknown) => void) }));
vi.mock("sonner", () => ({ toast: { success: (s: string, o?: { action?: typeof state.action }) => { state.toasts.push(s); state.action = o?.action; }, error: vi.fn(), message: vi.fn() } }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/my-bookings" }));
vi.mock("./use-is-phone", () => ({ useIsPhone: () => false, useIsCompact: () => false }));
vi.mock("./use-booking-format", async (orig) => ({ ...(await orig<typeof import("./use-booking-format")>()), useProfileLanguage: () => undefined }));
vi.mock("./deep-link", () => ({ useDeepLinkedBooking: () => undefined }));
vi.mock("./booking-detail-sheet", () => ({ BookingDetailSheet: () => null }));
vi.mock("./room-info-sheet", () => ({ RoomInfoSheet: () => null }));
vi.mock("./calendar-sync", () => ({ CalendarSyncPanel: () => null }));
vi.mock("@/components/profile/my-stats", () => ({ MyStats: () => null }));
vi.mock("@/components/approvals/my-requests", () => ({ MyRequests: () => null }));

const booking = (id: number, room_name: string) => ({
  id, type: "single", status: "BOOKED", date: "2027-02-04", weekday: 4, period_id: id, period_name: `P${id}`, time_start: "11:50", time_end: "12:40", start_period: id, end_period: id,
  room_id: id, room_name, user_id: 2, user_name: "P. T.", user_hidden: false, notes: null, notes_hidden: false, is_owner: true,
});
const before = [booking(1, "A 201"), booking(2, "A 202"), booking(3, "A 203")];
const after = [before[0], before[2]];

vi.mock("@/lib/api/crbs", async (orig) => {
  const real = await orig<typeof import("@/lib/api/crbs")>();
  return {
    ...real,
    crbs: { ...real.crbs, bookings: { ...real.crbs.bookings, cancelMany: () => new Promise((resolve) => (state.answer = resolve)) } },
    useCrbsMe: () => ({ data: { id: 2, permissions: ["book_single.create"], department_id: null } }),
    useOrgI18n: () => ({ data: undefined }),
    useProfile: () => ({ data: undefined }),
    useBookingContext: () => ({ data: undefined }),
    useBookingDates: () => ({ data: { today: "2026-12-23" } }),
    useOwnedRooms: () => ({ data: [] }),
    // the first read answers at once; the refetch after the cancel waits for the test
    useMyBookings: () => useQuery({ queryKey: ["crbs", "mine"], queryFn: () => (state.listReads++ === 0 ? before : new Promise((resolve) => (state.listAnswer = resolve))) }),
  };
});
vi.mock("@/lib/api/wave1", async (orig) => {
  const real = await orig<typeof import("@/lib/api/wave1")>();
  return { ...real, wave1: { ...real.wave1, audit: { ...real.wave1.audit, undo: state.undo } }, useMyRequests: () => ({ data: [] }) };
});

import { MyBookingsView } from "./my-bookings-view";

const open = async () => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr"><MyBookingsView /></I18nProvider>
    </QueryClientProvider>,
  );
  await userEvent.click((await screen.findAllByRole("checkbox"))[1]!);
  await userEvent.click(screen.getByTestId("cancel-selected"));
  const confirm = await screen.findByRole("button", { name: "İptal et" });
  confirm.focus();
  await userEvent.keyboard("{Enter}");
  await waitFor(() => expect(state.answer).not.toBeNull());
  return confirm;
};
const answer = (v: Answer) => act(async () => state.answer!(v));

describe("#43: cancelling several bookings with a slow list", () => {
  beforeEach(() => Object.assign(state, { toasts: [], answer: null, listReads: 0, listAnswer: null }));

  it("the confirm button keeps the focus while the request runs and ignores a second Enter", async () => {
    const confirm = await open();
    expect(confirm).toHaveAttribute("aria-busy", "true");
    expect(confirm).not.toHaveAttribute("disabled");
    expect(document.activeElement).toBe(confirm);
    const first = state.answer;
    await userEvent.keyboard("{Enter}");
    expect(state.answer).toBe(first);
  });

  it("the toast and the closed dialog follow the 200, not the refetch; focus waits on the heading, then takes the next row", async () => {
    await open();
    await answer({ cancelled: [2], skipped: [] });
    expect(state.toasts).toEqual([expect.stringMatching(/1 rezervasyon/)]);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await waitFor(() => expect(state.listAnswer).not.toBeNull()); // the refetch is still running
    await waitFor(() => expect(document.activeElement?.id).toBe("mine-list"));
    await act(async () => state.listAnswer!(after));
    await waitFor(() => expect(document.activeElement?.closest("li")?.getAttribute("data-booking-id")).toBe("3"));
  });

  it("motion audit T10: the toast's Geri al brings the bookings back; without an event there is no button", async () => {
    state.undo.mockResolvedValue({ undone: 1, action: "booking.cancel", booking_ids: [2] });
    await open();
    await answer({ cancelled: [2], skipped: [], event_id: 82 });
    expect(state.action?.label).toBe("Geri al");
    await act(async () => state.action!.onClick());
    expect(state.undo).toHaveBeenCalledWith(82);
    await waitFor(() => expect(state.toasts.at(-1)).toBe("1 rezervasyon geri getirildi"));
  });

  it("a user who has moved on before the list came back keeps her place", async () => {
    await open();
    await answer({ cancelled: [2], skipped: [] });
    await waitFor(() => expect(document.activeElement?.id).toBe("mine-list"));
    const tab = screen.getByRole("tab", { name: "Geçmiş" });
    await userEvent.keyboard("{Shift}"); // any key ends the focus watch
    tab.focus();
    await act(async () => state.listAnswer!(after));
    await waitFor(() => expect(screen.queryByText("A 202")).toBeNull());
    expect(document.activeElement).toBe(tab);
  });
});
