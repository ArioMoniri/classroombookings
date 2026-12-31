/**
 * R20 NAI-001: three periods were chosen and the middle one was taken meanwhile. The sheet names it, keeps what is still
 * free selected, has the lists behind it refreshed, and one can go back to them.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/api/client";
import type { Grid, GridSlot } from "@/lib/api/crbs";
import type { Locale } from "@/lib/i18n";
import { I18nProvider } from "@/lib/i18n/provider";
import { dateFormatter } from "./date-format";

const D = "2027-02-04";
const state = vi.hoisted(() => ({ taken: [] as number[], code: "conflict", creates: [] as unknown[], sel: [] as { period_id: number }[] }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/find-room", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), message: vi.fn(), error: vi.fn() } }));
const held = (p: number, kind = "booking") => ({ kind, room_id: 1, date: D, start_period: p, end_period: p, label: "", id: 1 });
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/client")>()),
  request: async (path: string, opts: { method?: string; body?: { slots?: { period_id: number }[]; period_id?: number } } = {}) => {
    if (path === "/auth/me") return { id: 7, permissions: ["book_single.create"] };
    if (path.startsWith("/approvals/rooms/")) return { room_id: 1, action: "request", summary_tr: "Onaycı", summary_en: "Approver" };
    if (path === "/bookings/multi") {
      state.sel = opts.body!.slots!;
      return { id: 3, term_id: 4, slots: state.sel.map((s) => ({ ...s, mbs_id: 100 + s.period_id, date: D, room_id: 1, room_name: "A 101", status: "free" })), can_book_single: true, can_book_recur: false };
    }
    if (path === "/bookings/multi/3" && opts.method === "DELETE") return {};
    if (path === "/bookings/multi/3/create") {
      state.creates.push(opts.body);
      const lost = state.sel.filter((s) => state.taken.includes(s.period_id));
      if (lost.length)
        throw new HttpError(409, "x", { detail: { code: "slots_unavailable", message: "slots", problems: lost.map((s) => ({ mbs_id: 100 + s.period_id, room_id: 1, date: D, period_id: s.period_id, code: state.code, message: "Refused by the evening rule", message_tr: "Akşam kuralı", ...(state.code === "conflict" ? { conflict: held(s.period_id) } : {}) })) } });
      return { created: state.sel.map((s) => ({ id: s.period_id, status: "PENDING" })) };
    }
    if (path === "/bookings" && opts.method === "POST") {
      state.creates.push(opts.body);
      const p = opts.body!.period_id!;
      if (state.taken.includes(p)) throw new HttpError(409, "x", { detail: { code: "conflict", message: "taken", conflict: held(p) } });
      return { id: 900, type: "single", status: "PENDING", date: D, weekday: 4, period_id: p, start_period: p, end_period: p, room_id: 1, room_name: "A 101" };
    }
    throw new Error(`unexpected ${opts.method ?? "GET"} ${path}`);
  },
}));

import { BookSheet } from "./book-sheet";
import { keptRun } from "./taken-slots";

const periods = [1, 2, 3, 4, 5, 6].map((n) => ({ id: n, name: `P${n}`, time_start: `${String(7 + n).padStart(2, "0")}:30`, time_end: `${String(8 + n).padStart(2, "0")}:10`, start_period: n, end_period: n, days: [1, 2, 3, 4, 5] }));
const free = (p: number): GridSlot => ({ date: D, period_id: p, room_id: 1, status: "available", allow_single: true, allow_recur: false });

function show(chosen: number[], { locale = "en" as Locale, open = periods.map((p) => p.id) } = {}) {
  const grid: Grid = { display: "day", term: { id: 4, code: "2027-BAHAR", name: "Bahar 2027", start: "2027-02-01", end: "2027-06-11" }, date: D, dates: [{ date: D, weekday: 4, open: true }], periods, rooms: [{ id: 1, name: "A 101", code: "A101", capacity: 58 }], slots: open.map(free), nav: {}, limits: {}, problems: [], timetable_state: "published" };
  const span = chosen.map(free);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const refreshed = vi.spyOn(qc, "invalidateQueries");
  const onStale = vi.fn();
  const onOpenChange = vi.fn();
  const view = render(
    <QueryClientProvider client={qc}>
      <I18nProvider initialLocale={locale}>
        <BookSheet target={{ slot: span[0]!, grid, span }} onOpenChange={onOpenChange} onStale={onStale} fmt={dateFormatter(null, locale)} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return { user: userEvent.setup(), refreshed, onStale, onOpenChange, close: view.unmount };
}
/** the button of the sheet once the approval rule is known */
const button = async (text: string) => {
  const b = await screen.findByTestId("book-submit");
  await waitFor(() => expect(b).toHaveTextContent(text));
  return b;
};

beforeEach(() => {
  state.taken = [];
  state.code = "conflict";
  state.creates = [];
});

describe("R20 NAI-001 a period of several was taken meanwhile", () => {
  it.each([
    ["en", "Request 4 periods", "P3 was just taken, so nothing was booked. The list is refreshed. P4–P5 are still selected.", "Request 2 periods"],
    ["tr", "4 ders saati için talep et", "P3 az önce doldu, bu yüzden hiçbir saat rezerve edilmedi. Liste yenilendi. P4–P5 hâlâ seçili.", "2 ders saati için talep et"],
  ] as const)("%s: names it, keeps the longest free run, refreshes, and the next press sends that run", async (locale, before, text, after) => {
    state.taken = [3];
    const { user, refreshed, onStale, onOpenChange } = show([2, 3, 4, 5], { locale });
    await user.click(await button(before));
    const alert = await screen.findByTestId("book-error");
    expect(alert).toHaveTextContent(text);
    await waitFor(() => expect(document.activeElement?.contains(alert)).toBe(true));
    expect(document.activeElement).not.toBe(document.body);
    expect(onStale).toHaveBeenCalledTimes(1);
    expect(refreshed).toHaveBeenCalledWith({ queryKey: ["crbs", "grid"] });
    expect([...screen.getByTestId("book-periods").querySelectorAll("[data-period-id]")].map((el) => el.getAttribute("data-period-id"))).toEqual(["4", "5", "6"]);
    await user.click(await button(after));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(state.sel.map((s) => s.period_id)).toEqual([4, 5]);
  });

  it("nothing is left: the button rests, another period of the day can be picked, or one goes back to the list", async () => {
    state.taken = [3, 4];
    const { user, onOpenChange, close } = show([3, 4], { open: [1, 3, 4] });
    await user.click(await button("Request 2 periods"));
    expect(await screen.findByTestId("book-error")).toHaveTextContent("P3 and P4 were just taken, so nothing was booked. The list is refreshed. Choose another period or another room.");
    expect(screen.getByTestId("book-submit")).toBeDisabled();
    expect(state.creates).toHaveLength(1);
    await user.selectOptions(screen.getByTestId("book-period"), "1");
    expect(screen.getByTestId("book-submit")).toBeEnabled();
    expect(screen.queryByTestId("book-error")).toBeNull();
    state.taken.push(1);
    await user.click(screen.getByTestId("book-submit"));
    // the button that opened the sheet is gone: the line above the list takes the focus, not the page body
    const count = document.createElement("p");
    count.tabIndex = -1;
    count.dataset.focusFallback = "";
    document.body.append(count);
    await user.click(await screen.findByTestId("book-back-to-list"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    close();
    await waitFor(() => expect(document.activeElement).toBe(count));
    count.remove();
  });

  it("one period alone is named the same way", async () => {
    state.taken = [2];
    const { user, onStale } = show([2]);
    await user.click(await button("Send request"));
    expect(await screen.findByTestId("book-error")).toHaveTextContent("P2 was just taken");
    expect(onStale).toHaveBeenCalledTimes(1);
  });

  it("a period a rule closed gives the rule, not 'taken'", async () => {
    state.taken = [5];
    state.code = "policy_blackout";
    const { user } = show([4, 5]);
    await user.click(await button("Request 2 periods"));
    const alert = await screen.findByTestId("book-error");
    expect(alert).toHaveTextContent("Some slots cannot be booked, so nothing was booked. P5: Refused by the evening rule. P4 is still selected.");
    expect(alert).not.toHaveTextContent("just taken");
  });
});

it("keptRun: the earliest of equal runs", () => {
  expect(keptRun([3, 4, 5].map(free), new Set([4])).map((s) => s.period_id)).toEqual([3]);
  expect(keptRun([3].map(free), new Set([3]))).toEqual([]);
});
