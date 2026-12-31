/** #152 on /bookings: the grid refuses a day outside the term (409 `calendar`). The page kept the date picker's skeleton
 *  for ever, so nobody could leave that day from the page; it now offers the last school day before it and the next term. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(nav.search), useRouter: () => ({ push: nav.push, replace: nav.replace }), usePathname: () => "/bookings" }));
vi.mock("@/lib/use-hydrated", () => ({ useHydrated: () => true }));
vi.mock("./use-is-phone", () => ({ useIsPhone: () => false, useIsCompact: () => false }));
vi.mock("./use-booking-format", async (orig) => ({ ...(await orig<typeof import("./use-booking-format")>()), useProfileLanguage: () => undefined }));

import { BookingsView } from "./bookings-view";

const sessions = [
  { id: 4, code: "2027-BAHAR", name: "Bahar 2027", start: "2027-02-01", end: "2027-05-14", is_current: true, is_selectable: true },
  { id: 2, code: "2026-GUZ", name: "Güz 2026-27", start: "2026-09-21", end: "2026-12-27", is_current: false, is_selectable: true },
];

function mount() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <BookingsView />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

beforeEach(() => {
  nav.replace.mockClear();
  nav.push.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const p = new URL(String(url), "http://localhost").pathname;
    const refused = p.endsWith("/bookings/grid");
    const body = refused
      ? { detail: { code: "calendar", message: "no term covers 05.01.2027", message_tr: "05.01.2027 hiçbir dönemin içinde değil.", message_en: "No term covers 05.01.2027." } }
      : p.endsWith("/bookings/context") ? { sessions, current_term_id: 4, room_groups: [], display: { type: "day", columns: "periods", use_room_groups: false }, date_patterns: {}, permissions: ["book_single.create"], limits: {}, active_bookings: 0 }
      : p.endsWith("/auth/me") ? { id: 2, email: "a@example.test", display_name: "A.", roles: [], permissions: ["book_single.create"] }
      : p.endsWith("/slot-display") || p.endsWith("/org/public") || p.endsWith("/settings") ? {} : [];
    return new Response(JSON.stringify(body), { status: refused ? 409 : 200, headers: { "Content-Type": "application/json" } });
  }));
});

describe("#152 /bookings on a day outside every term", () => {
  it("offers the last school day before it and the first one of the next term", async () => {
    nav.search = "date=2027-01-05&group=1";
    const user = mount();
    const note = await screen.findByTestId("grid-refused");
    expect(note).toHaveTextContent("05.01.2027 hiçbir dönemin içinde değil.");
    await user.click(screen.getByRole("button", { name: "25 Aralık gününe dön" }));
    expect(nav.replace).toHaveBeenLastCalledWith("/bookings?date=2026-12-25&group=1&term=2", { scroll: false });
    await user.click(screen.getByRole("button", { name: "Bahar 2027 dönemine geç" }));
    expect(nav.replace).toHaveBeenLastCalledWith("/bookings?date=2027-02-01&group=1&term=4", { scroll: false });
    await waitFor(() => expect(screen.queryByTestId("date-picker-loading")).toBeNull());
  });

  it("a day of another term than the chosen one opens in its own term", async () => {
    nav.search = "date=2027-03-01&term=2";
    const user = mount();
    await user.click(await screen.findByRole("button", { name: "Bahar 2027 dönemine geç" }));
    expect(nav.replace).toHaveBeenLastCalledWith("/bookings?date=2027-03-01&term=4", { scroll: false });
    expect(screen.queryByRole("button", { name: /gününe dön/ })).toBeNull();
  });
});

describe("#334 (FL-R16-NAI-003): the date bar on a day outside every term", () => {
  it("shows the day, and its arrows lead to the terms around the break", async () => {
    nav.search = "date=2027-01-05&group=1";
    const user = mount();
    await screen.findByTestId("grid-refused");
    expect(screen.getByTestId("date-picker-trigger")).toHaveTextContent("5 Ocak 2027");
    await user.click(screen.getByTestId("nav-next"));
    expect(nav.push).toHaveBeenLastCalledWith("/bookings?date=2027-02-01&group=1&term=4", { scroll: false });
    await user.click(screen.getByTestId("nav-prev"));
    expect(nav.push).toHaveBeenLastCalledWith("/bookings?date=2026-12-25&group=1&term=2", { scroll: false });
  });

  it("picks a day of any open term; the days of the break cannot be picked", async () => {
    nav.search = "date=2027-01-05";
    const user = mount();
    await screen.findByTestId("grid-refused");
    await user.click(screen.getByTestId("date-picker-trigger"));
    const day = (d: string) => document.querySelector<HTMLButtonElement>(`button[data-day="${d}"]`);
    await waitFor(() => expect(day("2027-01-06")).toBeDisabled());
    await user.click(screen.getByRole("button", { name: "Sonraki ay" }));
    await user.click(day("2027-02-03")!);
    expect(nav.push).toHaveBeenLastCalledWith("/bookings?date=2027-02-03&term=4", { scroll: false });
  });
});
