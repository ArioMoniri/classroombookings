/**
 * Round 20, naive user, /bookings: FL-R20-NAI-006 (between two terms the page opens on the next term's first bookable
 * day, and never asks for the empty one) and 003 (the generated building tab reads in the page's language).
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Locale } from "@/lib/i18n";
import { I18nProvider } from "@/lib/i18n/provider";

const nav = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(nav.search), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/bookings" }));
vi.mock("@/lib/use-hydrated", () => ({ useHydrated: () => true }));
vi.mock("./use-is-phone", () => ({ useIsPhone: () => false, useIsCompact: () => false }));
vi.mock("./use-booking-format", async (orig) => ({ ...(await orig<typeof import("./use-booking-format")>()), useProfileLanguage: () => undefined }));

import { BookingsView } from "./bookings-view";

const GUZ = { id: 2, code: "2026-GUZ", name: "Güz 2026-27", start: "2026-09-21", end: "2026-12-27", is_current: false, is_selectable: true };
const BAHAR = { id: 4, code: "2027-BAHAR", name: "Bahar 2027", start: "2027-02-01", end: "2027-05-14", is_current: false, is_selectable: true };
const periods = [1, 2].map((n) => ({ id: n, name: `P${n}`, time_start: `0${7 + n}:30`, time_end: `0${8 + n}:10`, start_period: n, end_period: n, days: [1, 2, 3, 4, 5] }));

let today = "2026-12-31";
let grids: URLSearchParams[] = [];
let refused = 0;

function answer(u: URL): [number, unknown] {
  const p = u.pathname;
  const q = u.searchParams;
  const sessions = [BAHAR, GUZ].map((s) => ({ ...s, is_current: s.start <= today && today <= s.end }));
  if (p.endsWith("/bookings/context"))
    return [200, { sessions, current_term_id: 4, room_groups: [{ id: 1, name: "A Blok", building: "A", room_count: 2 }, { id: 2, name: "B Blok", building: null, room_count: 1 }], display: { type: "day", columns: "periods", use_room_groups: true }, date_patterns: {}, permissions: ["book_single.create"], limits: {}, active_bookings: 0 }];
  // the first days of the term are closed: the first one to book on is the Wednesday
  if (p.endsWith("/bookings/dates")) return [200, { term_id: 4, today, next_open: today > "2027-02-03" ? today : "2027-02-03", weeks: [], dates: [] }];
  if (p.endsWith("/bookings/grid")) {
    grids.push(q);
    const d = q.get("date") ?? today;
    if (d < BAHAR.start) {
      refused++;
      return [409, { detail: { code: "calendar", message: "no term", message_tr: "yok", message_en: "none" } }];
    }
    return [200, { display: "day", room_group_id: 1, term: BAHAR, date: d, dates: [{ date: d, weekday: 3, open: true }], periods, rooms: [{ id: 1, name: "A 101", code: "A101" }], slots: periods.map((x) => ({ date: d, period_id: x.id, room_id: 1, status: "available", allow_single: true })), nav: {}, limits: {}, problems: [] }];
  }
  if (p.endsWith("/auth/me")) return [200, { id: 2, email: "a@example.test", display_name: "A.", roles: [], permissions: ["book_single.create"] }];
  if (p.endsWith("/slot-display") || p.endsWith("/org/public") || p.endsWith("/settings")) return [200, {}];
  return [200, []];
}

function mount(locale: Locale = "tr") {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale={locale}>
        <BookingsView />
      </I18nProvider>
    </QueryClientProvider>,
  );
}
const askedDays = () => [...new Set(grids.map((q) => q.get("date")))];

beforeEach(() => {
  nav.search = "";
  today = "2026-12-31";
  grids = [];
  refused = 0;
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-31T09:00:00") });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const [status, body] = answer(new URL(String(url), "http://localhost"));
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("R20 NAI-006 between two terms", () => {
  it("opens the next term's first bookable day and never asks for the empty one", async () => {
    mount();
    expect(await screen.findByTestId("date-picker-trigger")).toHaveTextContent("3 Şubat 2027");
    expect(askedDays()).toEqual(["2027-02-03"]);
    expect(grids[0]!.get("term_id")).toBe("4");
    expect(refused).toBe(0);
  });

  it("a linked day is still answered as it is", async () => {
    nav.search = "date=2026-12-31";
    mount();
    expect(await screen.findByTestId("grid-refused")).toBeInTheDocument();
    expect(askedDays()).toEqual(["2026-12-31"]);
  });

  it("inside a term nothing changes: the server opens its own today", async () => {
    today = "2027-02-10";
    vi.setSystemTime(new Date("2027-02-10T09:00:00"));
    mount();
    expect(await screen.findByTestId("date-picker-trigger")).toHaveTextContent("10 Şubat 2027");
    expect(askedDays()).toEqual([null]);
  });
});

describe("R20 NAI-003 the building tabs", () => {
  it.each([["en", "Block A (2)"], ["tr", "A Blok (2)"]] as const)("%s: the generated group reads %s, a typed name stays", async (locale, name) => {
    mount(locale);
    const tabs = await screen.findByTestId("group-tabs");
    await waitFor(() => expect(tabs).toHaveTextContent(name));
    expect(tabs).toHaveTextContent("B Blok (1)");
  });
});
