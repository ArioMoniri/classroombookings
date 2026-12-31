/**
 * Flow-loop round 1, book sheet: #8 (one press books or requests in an unpublished week; the label names the action),
 * #18 (a started period an approver may still record says so), #23 (focus on the heading, chips on demand).
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Grid, GridSlot } from "@/lib/api/crbs";
import { I18nProvider } from "@/lib/i18n/provider";
import { clearUnsent, keepUnsent, setPerson, unsentOf, watchTyping } from "@/lib/unsent-text";
import { dateFormatter } from "./date-format";

const state = vi.hoisted(() => ({ posts: [] as unknown[], action: "request" as "request" | "book", perms: ["book_single.create"] as string[] }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/bookings", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), message: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/client")>()),
  request: async (path: string, opts: { method?: string; body?: unknown } = {}) => {
    if (path === "/auth/me") return { id: 7, permissions: state.perms };
    if (path === "/bookings/users") return [{ id: 9, name: "P. T." }];
    if (path.startsWith("/approvals/rooms/")) return { room_id: 1, action: state.action, summary_tr: "Onaycı: Bölüm sekreteri", summary_en: "Approver: department office" };
    if (path === "/bookings" && opts.method === "POST") {
      state.posts.push(opts.body);
      return { id: 900, type: "single", status: state.action === "request" ? "PENDING" : "BOOKED", date: D, weekday: 4, period_id: 5, start_period: 5, end_period: 5, room_id: 1, room_name: "A 101" };
    }
    throw new Error(`unexpected ${opts.method ?? "GET"} ${path}`);
  },
}));

import { BookSheet } from "./book-sheet";

const D = "2027-02-04";
const periods = Array.from({ length: 8 }, (_, i) => i + 1).map((n) => ({ id: n, name: `P${n}`, time_start: `${String(7 + n).padStart(2, "0")}:30`, time_end: `${String(8 + n).padStart(2, "0")}:10`, start_period: n, end_period: n, days: [1, 2, 3, 4, 5] }));
const free = (p: number, extra: Partial<GridSlot> = {}): GridSlot => ({ date: D, period_id: p, room_id: 1, status: "available", allow_single: true, allow_recur: false, ...extra });
const grid = (extra: Partial<Grid> = {}): Grid => ({
  display: "day",
  term: { id: 4, code: "2027-BAHAR", name: "Bahar 2027", start: "2027-02-01", end: "2027-06-11" },
  date: D,
  dates: [{ date: D, weekday: 4, open: true }],
  periods,
  rooms: [{ id: 1, name: "A 101", code: "A101", capacity: 58 }],
  slots: periods.map((p) => free(p.id)),
  nav: {},
  limits: {},
  problems: [],
  timetable_state: "none",
  ...extra,
});

function renderSheet(g: Grid, period = 5) {
  const slot = g.slots.find((s) => s.period_id === period)!;
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <BookSheet target={{ slot, grid: g }} onOpenChange={() => undefined} fmt={dateFormatter(null, "tr")} />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe("book sheet · flow-loop round 1", () => {
  beforeEach(() => {
    state.posts = [];
    state.action = "request";
    state.perms = ["book_single.create"];
  });

  it("#8: in an unpublished week one press sends one request with confirm_unpublished; the label says Talep et, never Yine de rezerve et", async () => {
    const user = userEvent.setup();
    renderSheet(grid());
    const submit = await screen.findByTestId("book-submit");
    await waitFor(() => expect(submit).toHaveTextContent("Talep et"));
    // the warning is on screen before any press, as information, not as a step
    expect(screen.getByTestId("book-no-timetable")).toBeInTheDocument();
    // FLT R3 #59: one short line about what changes for the person; the page banner's sentence is not repeated
    expect(screen.getByTestId("book-no-timetable-note")).toHaveTextContent("Programsız haftada talep yine de onaycıya gider.");
    expect(screen.getByTestId("book-no-timetable")).not.toHaveTextContent("yayımlanmış ders programı yok");
    expect(screen.getByTestId("book-no-timetable").querySelector("p.font-semibold")).toBeNull();
    expect(screen.queryByTestId("book-no-timetable-confirm")).toBeNull();
    await user.type(screen.getByLabelText(/Not/), "Jüri toplantısı");
    await user.click(submit);
    await waitFor(() => expect(state.posts).toHaveLength(1));
    expect(state.posts[0]).toMatchObject({ room_id: 1, date: D, period_id: 5, confirm_unpublished: true, notes: "Jüri toplantısı" });
    expect(screen.queryByText("Yine de rezerve et")).toBeNull();
  });

  it("#8: an approver's press books at once; the label is the booking verb and the note names the booking", async () => {
    state.action = "book";
    const user = userEvent.setup();
    renderSheet(grid());
    const submit = await screen.findByTestId("book-submit");
    expect(submit).toHaveTextContent("Bu saati rezerve et");
    expect(screen.getByTestId("book-no-timetable-note")).toHaveTextContent("Programsız haftada rezervasyon yine de yapılır.");
    await user.click(submit);
    await waitFor(() => expect(state.posts).toHaveLength(1));
    expect(state.posts[0]).toMatchObject({ confirm_unpublished: true });
  });

  it("HX12B-F11: one control for the period: chips for a run of free periods, the list only for a lone one", async () => {
    const all = renderSheet(grid());
    await screen.findByTestId("book-period-summary");
    expect(screen.queryByTestId("book-period")).toBeNull();
    all.unmount();
    // P5 is free, P4 and P6 are not: no run to choose from, but the period can still be moved
    renderSheet(grid({ slots: periods.map((p) => free(p.id, [2, 5, 8].includes(p.id) ? {} : { status: "booked", allow_single: false })) }));
    expect(await screen.findByTestId("book-period")).toHaveValue("5");
    expect(screen.queryByTestId("book-period-summary")).toBeNull();
  });

  it("#23: the sheet opens on its heading; the 8 chips wait behind 'Daha fazla saat ekle', the note is right under the summary", async () => {
    const user = userEvent.setup();
    renderSheet(grid({ timetable_state: "published" }));
    const title = await screen.findByText("A 101 · P5");
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(screen.queryByTestId("book-periods")).toBeNull();
    const summary = screen.getByTestId("book-period-summary");
    expect(summary).toHaveTextContent("P5 · 12:30–13:10");
    expect(screen.queryByTestId("book-no-timetable")).toBeNull();
    await user.click(screen.getByTestId("book-periods-toggle"));
    expect(screen.getByTestId("book-periods").querySelectorAll("[data-period-id]")).toHaveLength(8);
  });

  it("#18: a started period the viewer may still record carries the note in the sheet", async () => {
    const g = grid({ timetable_state: "published" });
    g.slots = g.slots.map((s) => (s.period_id === 5 ? { ...s, past: true } : s));
    renderSheet(g);
    expect(await screen.findByTestId("book-started")).toHaveTextContent("Bu ders saati başladı. Yönetici olarak geçmiş kullanımı yine de kaydedebilirsiniz.");
  });

  it("#45 (round 2): 'Kimin adına' comes before the note, so it sits above the phone keyboard line (MOBILE.md M-12)", async () => {
    state.perms = ["book_single.create", "book_single.set_user"];
    renderSheet(grid({ timetable_state: "published" }));
    const who = await screen.findByTestId("book-user");
    const notes = screen.getByLabelText(/Not/);
    // DOM order is the reading order of the sheet: the person first, the note about them after
    expect(who.compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId("book-submit")).toBeInTheDocument();
  });
});

describe("R15 NAI-002: the note survives the end of the session", () => {
  it("is back in the sheet of the same slot, with a sentence, and gone once the request was sent", async () => {
    state.posts = [];
    state.action = "request";
    sessionStorage.clear();
    setPerson("7");
    const stop = watchTyping();
    const user = userEvent.setup();
    const before = renderSheet(grid());
    await user.type(await screen.findByLabelText("Not"), "Seminer notu");
    keepUnsent("7", "/bookings?date=2027-02-04");
    stop();
    before.unmount();

    // another period of the room does not get it
    const other = renderSheet(grid(), 6);
    expect(await screen.findByLabelText("Not")).toHaveValue("");
    other.unmount();

    renderSheet(grid());
    const note = await screen.findByLabelText("Not");
    expect(note).toHaveValue("Seminer notu");
    expect(screen.getByTestId("note-back")).toHaveTextContent("Oturum bitmeden yazdığınız not yerine kondu.");
    await user.click(screen.getByTestId("book-submit"));
    await waitFor(() => expect(state.posts).toHaveLength(1));
    expect(state.posts[0]).toMatchObject({ notes: "Seminer notu" });
    await waitFor(() => expect(unsentOf("7")).toBeNull());
    clearUnsent();
    setPerson("");
  });
});
