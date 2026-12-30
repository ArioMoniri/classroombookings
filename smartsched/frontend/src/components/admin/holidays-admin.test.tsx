/** T-R2-02 (pod runs 255/256): /admin/holidays asks for its list once, for the chosen term, so a row (and the focus on its
 * "sil") is never rebuilt when the terms arrive, and no other term's holiday can be deleted meanwhile. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { crbs, type Session } from "@/lib/api/crbs";
import { HolidaysAdmin } from "./holidays-admin";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/holidays", useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

afterEach(() => vi.restoreAllMocks());

it("waits for the terms, then lists the current term's holidays only", async () => {
  let terms: (s: Session[]) => void = () => undefined;
  vi.spyOn(crbs.bookingAdmin, "sessions").mockReturnValue(new Promise<Session[]>((ok) => (terms = ok)));
  const list = vi.spyOn(crbs.holidays, "list").mockResolvedValue([{ id: 4, term_id: 7, name: "Bahar tatili", date_start: "2026-05-01", date_end: "2026-05-01" }] as Awaited<ReturnType<typeof crbs.holidays.list>>);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale="tr">
        <HolidaysAdmin />
      </I18nProvider>
    </QueryClientProvider>,
  );
  await act(async () => new Promise((ok) => setTimeout(ok, 30)));
  expect(list).not.toHaveBeenCalled();
  expect(screen.queryByTestId("holiday-list")).toBeNull();
  // no term is open for booking yet (a fresh installation) and the current one is not the first of the list
  await act(async () =>
    terms([
      { term_id: 9, name: "2026-FINAL", is_selectable: false, is_current: false },
      { term_id: 7, name: "2026-BAHAR", is_selectable: false, is_current: true },
    ] as Session[]),
  );
  expect(await screen.findByRole("button", { name: "Bahar tatili sil" })).toBeTruthy();
  expect(list.mock.calls).toEqual([[7]]);
});

// ADM-001: a holiday over existing bookings names them before it is saved
it("a longer holiday asks about the bookings it covers and saves only after the answer", async () => {
  vi.spyOn(crbs.bookingAdmin, "sessions").mockResolvedValue([{ term_id: 7, name: "2026-BAHAR", is_selectable: true, is_current: true, date_start: "2026-02-16", date_end: "2026-06-05" }] as Session[]);
  vi.spyOn(crbs.holidays, "list").mockResolvedValue([{ id: 4, term_id: 7, name: "Bahar tatili", date_start: "2026-05-01", date_end: "2026-05-01" }] as Awaited<ReturnType<typeof crbs.holidays.list>>);
  const impact = vi.spyOn(crbs.holidays, "impact").mockResolvedValue({ count: 1, bookings: [{ id: 5, date: "2026-05-04", time_start: "09:30", time_end: "10:20", room_id: 1, room: "A 101", user_name: "T. K.", series_id: null, requested: false }] });
  const update = vi.spyOn(crbs.holidays, "update").mockResolvedValue({} as never);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale="tr">
        <HolidaysAdmin />
      </I18nProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByTestId("holiday-edit"));
  // another name covers nothing new: no question
  fireEvent.change(within(await screen.findByRole("dialog")).getByLabelText("Ad"), { target: { value: "Bahar arası" } });
  const end = screen.getByTestId("holiday-edit-end");
  fireEvent.change(end, { target: { value: "05.05.2026" } });
  fireEvent.blur(end);
  fireEvent.click(screen.getByTestId("holiday-save"));
  const dialog = await screen.findByRole("alertdialog");
  expect(impact).toHaveBeenCalledWith(7, "2026-05-01", "2026-05-05");
  expect(dialog).toHaveTextContent("Bu tarihlerde 1 rezervasyon var");
  expect(update).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Yine de kaydet" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith(4, { name: "Bahar arası", date_start: "2026-05-01", date_end: "2026-05-05" }));
});
