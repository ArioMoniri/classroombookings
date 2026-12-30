/**
 * Flow-loop round 2, booking detail sheet: #44 (the cancelled notice reads as one sentence to a screen reader and
 * `textContent`; the cancel scope options carry the number of dates they take; the confirm repeats it) and #43
 * (after a one-date cancel the focus lands on the freed grid cell, never on <body>).
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { I18nProvider } from "@/lib/i18n/provider";
import { dateFormatter } from "./date-format";

const state = vi.hoisted(() => ({ posts: [] as { path: string; body: unknown }[], status: "BOOKED", reason: null as string | null, toasts: [] as string[], extra: {} as Record<string, unknown>, requests: [] as { id: number; bookings: { id: number }[] }[] }));
vi.mock("@/lib/api/wave1", async (orig) => ({ ...(await orig<typeof import("@/lib/api/wave1")>()), useMyRequests: (enabled = true) => ({ data: enabled ? state.requests : undefined }) }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/bookings", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: (text: string) => state.toasts.push(text), message: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/client")>()),
  request: async (path: string, opts: { method?: string; body?: unknown } = {}) => {
    if (path === "/bookings/5" && !opts.method) return detail();
    if (path === "/bookings/5/series") return SERIES;
    if (path === "/bookings/5/cancel" && opts.method === "POST") {
      state.posts.push({ path, body: opts.body });
      state.status = "CANCELLED";
      state.reason = (opts.body as { reason: string | null }).reason;
      return { cancelled: [5] };
    }
    throw new Error(`unexpected ${opts.method ?? "GET"} ${path}`);
  },
}));

import { HttpError } from "@/lib/api/client";
import { crbs } from "@/lib/api/crbs";
import { BookingDetailSheet, scopeCounts } from "./booking-detail-sheet";

const EF = { date: true, period: true, room: true, view_notes: true, edit_notes: true, department: false, view_user: true, edit_user: false };
// a six-date series, D1…D6; the sheet shows D5 (2027-03-04), D2 was cancelled earlier
const DATES = ["2027-02-04", "2027-02-11", "2027-02-18", "2027-02-25", "2027-03-04", "2027-03-11"];
const SERIES = DATES.map((date, i) => ({ id: i + 1, type: "recurring", series_id: 1, status: i === 1 ? "CANCELLED" : "BOOKED", date, weekday: 4, period_id: 5, start_period: 5, end_period: 5, room_id: 1, room_name: "A 101" }));
const detail = () => ({
  ...SERIES[4],
  period_name: "P5",
  can_edit: true,
  can_cancel: true,
  status: state.status,
  cancel_reason: state.reason,
  edit_features: { one: EF, future: EF, all: EF },
  series: { id: 1, weekday: 4, timetable_week_id: null, status: "BOOKED" },
  ...state.extra,
});

/** the page's state: the sheet closes for real (#43: its own close places the focus on the freed cell) */
function Host() {
  const [id, setId] = useState<number | null>(5);
  return <BookingDetailSheet bookingId={id} onOpenChange={(o) => !o && setId(null)} fmt={dateFormatter(null, "tr")} />;
}

function renderSheet() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <Host />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe("booking detail sheet · flow-loop round 2", () => {
  beforeEach(() => {
    state.posts = [];
    state.toasts = [];
    state.status = "BOOKED";
    state.reason = null;
    state.extra = {};
    state.requests = [];
    document.body.innerHTML = "";
  });

  it("#53: a booking an admin made in the viewer's name says who, under the user line", async () => {
    state.extra = { is_owner: true, user_id: 2, created_by_id: 1, created_by_name: "S. A.", on_behalf: true };
    renderSheet();
    expect(await screen.findByTestId("detail-on-behalf")).toHaveTextContent("S. A. adınıza rezerve etti");
  });

  it("#53: the viewer's own booking has no on-behalf line", async () => {
    state.extra = { is_owner: true, user_id: 2, created_by_id: 2, created_by_name: "P. T.", on_behalf: false };
    renderSheet();
    await screen.findByText("Siz");
    expect(screen.queryByTestId("detail-on-behalf")).toBeNull();
  });

  it("#162: a day outside the term says why at the period dropdown and moves the form to a day that can be booked", async () => {
    const user = userEvent.setup();
    state.extra = { date: "2099-01-05" };
    const refused = new HttpError(409, "calendar", { detail: { code: "calendar", message: "x", message_tr: "05.01.2099 hiçbir dönemin içinde değil.", message_en: "No term covers 05.01.2099." } });
    const grid = vi.spyOn(crbs.bookings, "grid").mockRejectedValue(refused);
    vi.spyOn(crbs.bookings, "rooms").mockResolvedValue([]);
    vi.spyOn(crbs.bookings, "context").mockResolvedValue({ sessions: [{ id: 2, code: "G", name: "Güz 2098", start: "2098-09-01", end: "2098-12-26", is_current: true, is_selectable: true }] } as never);
    renderSheet();
    await user.click(await screen.findByTestId("booking-edit"));
    const form = await screen.findByTestId("booking-edit-form");
    expect(await within(form).findByTestId("grid-refused")).toHaveTextContent("05.01.2099 hiçbir dönemin içinde değil.");
    await user.click(await within(form).findByRole("button", { name: "26 Aralık gününe dön" }));
    await waitFor(() => expect(grid).toHaveBeenLastCalledWith(expect.objectContaining({ date: "2098-12-26" })));
    vi.restoreAllMocks();
  });

  it("#44: scope counts come from the live series dates on and after this one", () => {
    expect(scopeCounts(SERIES, SERIES[4]!)).toEqual({ one: 1, future: 2, all: 5 });
    expect(scopeCounts(undefined, SERIES[4]!)).toBeNull();
    expect(scopeCounts([], SERIES[4]!)).toBeNull();
  });

  it("#44: the scope options say how many dates they take and the confirm repeats the number", async () => {
    const user = userEvent.setup();
    renderSheet();
    await user.click(await screen.findByTestId("booking-cancel"));
    const dialog = await screen.findByRole("alertdialog");
    const group = within(dialog).getByRole("tablist", { name: "Uygulanacak" });
    await waitFor(() => expect(within(group).getByRole("tab", { name: "Bu ve sonrakiler (2 tarih)" })).toBeInTheDocument());
    expect(within(group).getByRole("tab", { name: "Bu tarih (1)" })).toBeInTheDocument();
    expect(within(group).getByRole("tab", { name: "Tüm seri (5 tarih)" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "1 rezervasyonu iptal et" })).toBeInTheDocument();
    await user.click(within(group).getByRole("tab", { name: "Bu ve sonrakiler (2 tarih)" }));
    expect(within(dialog).getByRole("button", { name: "2 rezervasyonu iptal et" })).toBeInTheDocument();
  });

  it("#44 + #43: one sentence in the toast and in the cancelled notice; the focus lands on the freed cell", async () => {
    const user = userEvent.setup();
    const cell = document.createElement("button");
    cell.dataset.slotKey = "2027-03-04|5|1";
    cell.textContent = "Rezerve et";
    document.body.append(cell);
    renderSheet();
    await user.click(await screen.findByTestId("booking-cancel"));
    const dialog = await screen.findByRole("alertdialog");
    await user.type(within(dialog).getByLabelText(/Gerekçe/), "Oda bakımda");
    await user.click(within(dialog).getByRole("button", { name: /(İ|i)ptal et$/ }));
    await waitFor(() => expect(state.posts).toHaveLength(1));
    expect(state.posts[0]!.body).toMatchObject({ scope: "one", reason: "Oda bakımda" });
    expect(state.toasts).toEqual(["1 rezervasyon iptal edildi · Gerekçe: Oda bakımda"]);
    // #43 (reopened in R4): the sheet closes and its own close puts the focus on the freed cell — no timer involved
    await waitFor(() => expect(screen.queryByTestId("booking-sheet")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(cell));
  });

  // round 6, ask of the P19 lane (PR #149): the withdrawal lives in the request's row, so the link opens that row
  it("a waiting booking links to its own request, where it can be withdrawn, and the sheet gets out of the way", async () => {
    state.status = "PENDING";
    state.extra = { is_owner: true };
    state.requests = [{ id: 11, bookings: [{ id: 4 }] }, { id: 12, bookings: [{ id: 5 }] }];
    renderSheet();
    const link = within(await screen.findByTestId("booking-pending")).getByRole("link", { name: "Talebi Rezervasyonlarım'da görün" });
    expect(link).toHaveAttribute("href", "/my-bookings?request=12");
    link.addEventListener("click", (e) => e.preventDefault()); // jsdom does not navigate
    await userEvent.click(link);
    // already on /my-bookings only the address changes: an open sheet would cover the row
    await waitFor(() => expect(screen.queryByTestId("booking-sheet")).toBeNull());
  });

  it("a waiting booking without a known request links to the page; someone else's goes to the inbox", async () => {
    state.status = "PENDING";
    state.extra = { is_owner: true };
    renderSheet();
    expect(within(await screen.findByTestId("booking-pending")).getByRole("link")).toHaveAttribute("href", "/my-bookings");
    cleanup();
    state.extra = { is_owner: false };
    state.requests = [{ id: 12, bookings: [{ id: 5 }] }];
    renderSheet();
    expect(within(await screen.findByTestId("booking-pending")).getByRole("link")).toHaveAttribute("href", "/approvals");
  });

  it("#44: a cancelled booking's notice is title + reason, with a boundary a screen reader hears", async () => {
    state.status = "CANCELLED";
    state.reason = "Oda bakımda";
    renderSheet();
    const notice = await screen.findByText("Bu rezervasyon iptal edildi");
    expect(notice.closest("[role=status]")!.textContent).toMatch(/iptal edildi · Gerekçe: Oda bakımda/);
  });
});
