/** F-01 S05, S09, S10: Taleplerim — the status word, the rejection reason on the card, withdraw asks first. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dateFormatter } from "@/components/bookings/date-format";
import { I18nProvider } from "@/lib/i18n/provider";

const state = vi.hoisted(() => ({ rows: [] as unknown[], withdraw: vi.fn(), withdrawGroup: vi.fn(), query: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(state.query) }));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/client")>()),
  request: async (path: string, opts: { method?: string } = {}) => {
    if (path === "/approvals/mine") return state.rows;
    const m = /^\/approvals\/(\d+)\/withdraw$/.exec(path);
    if (m && opts.method === "POST") return state.withdraw(Number(m[1]));
    const g = /^\/approvals\/groups\/(\d+)\/withdraw$/.exec(path);
    if (g && opts.method === "POST") return state.withdrawGroup(Number(g[1]));
    throw new Error(`unexpected ${path}`);
  },
}));

import { MyRequests } from "./my-requests";

const booking = (date: string, p: number) => ({ id: p, date, start_period: p, end_period: p, period_name: `${p}. ders`, status: "PENDING", room_id: 7 });
const req = (id: number, status: string, extra: Record<string, unknown> = {}) => ({
  id,
  status,
  step: 1,
  steps: 1,
  room_id: 7,
  room_name: "A 202",
  requester_name: "Pınar Tekin",
  requested_at: "2026-02-16T08:00:00",
  bookings: [booking("2026-02-19", 3)],
  decisions: [],
  approvers: [{ id: 1, name: "Onay Yöneticisi" }],
  competing: [],
  ...extra,
});

function renderMine(locale: "tr" | "en" = "tr", openInBookings = false) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nProvider initialLocale={locale}>
        <MyRequests fmt={dateFormatter(null, locale)} openInBookings={openInBookings} />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe("MyRequests (Taleplerim)", () => {
  beforeEach(() => {
    state.withdraw.mockReset();
    state.withdrawGroup.mockReset();
    state.rows = [
      req(1, "PENDING"),
      req(2, "REJECTED", {
        reason_code: "room_unavailable",
        note: "Bu saatte bölüm sınavı var.",
        decided_by: { id: 1, name: "Onay Yöneticisi" },
        decisions: [{ step: 1, approver_name: "Onay Yöneticisi", decision: "REJECTED", reason_code: "room_unavailable", note: "Bu saatte bölüm sınavı var.", decided_at: "2026-02-16T09:00:00" }],
      }),
      req(3, "APPROVED"),
      req(4, "WITHDRAWN"),
    ];
  });

  it("shows Bekliyor / Reddedildi / Onaylandı / Geri çekildi and the rejection reason on the card", async () => {
    renderMine();
    const list = await screen.findByTestId("my-requests");
    expect(list).toHaveTextContent("1 bekliyor");
    const status = (id: number) => list.querySelector(`[data-request-id="${id}"] [data-status]`)!.textContent;
    expect(status(1)).toBe("Bekliyor");
    expect(status(2)).toBe("Reddedildi");
    expect(status(3)).toBe("Onaylandı");
    expect(status(4)).toBe("Geri çekildi");
    expect(within(list.querySelector('[data-request-id="2"]')!).getByTestId("request-reason-line")).toHaveTextContent("Gerekçe: Derslik uygun değil: Bu saatte bölüm sınavı var.");
    // expanded: the reason block names who decided; the timeline repeats the reason
    await userEvent.click(screen.getByTestId("my-request-2"));
    expect(screen.getByTestId("request-reason")).toHaveTextContent("Karar veren: Onay Yöneticisi");
    expect(screen.getByTestId("request-timeline")).toHaveTextContent("Derslik uygun değil: Bu saatte bölüm sınavı var.");
    // only an open request can be withdrawn
    expect(screen.queryByTestId("withdraw-2")).toBeNull();
  });

  it("withdraw asks first; cancel sends nothing, confirm calls the backend", async () => {
    state.withdraw.mockImplementation(async (id: number) => req(id, "WITHDRAWN"));
    renderMine();
    await userEvent.click(await screen.findByTestId("my-request-1"));
    await userEvent.click(screen.getByTestId("withdraw-1"));
    const dialog = await screen.findByTestId("withdraw-confirm");
    expect(dialog).toHaveTextContent("A 202 talebi geri çekilsin mi?");
    await userEvent.click(within(dialog).getByRole("button", { name: "Vazgeç" }));
    expect(state.withdraw).not.toHaveBeenCalled();
    await userEvent.click(screen.getByTestId("withdraw-1"));
    await userEvent.click(await screen.findByTestId("withdraw-confirm-button"));
    await waitFor(() => expect(state.withdraw).toHaveBeenCalledWith(1));
  });

  it("T-R1-13: a two-period submission is one row with one status and the whole span; withdraw takes both", async () => {
    const two = (id: number, p: number, status = "PENDING") => req(id, status, { group_id: 9, bookings: [{ ...booking("2026-10-22", p), id, time_start: p === 6 ? "12:40" : "13:30", time_end: p === 6 ? "13:20" : "14:10" }] });
    state.rows = [two(5, 6), two(6, 7)];
    state.withdrawGroup.mockImplementation(async (gid: number) => ({ group_id: gid, withdrawn: [5, 6] }));
    renderMine();
    const list = await screen.findByTestId("my-requests");
    expect(list.querySelectorAll("ul > li")).toHaveLength(1);
    expect(list).toHaveTextContent("1 bekliyor");
    const row = within(list).getByTestId("my-request-group");
    expect(row.getAttribute("data-status")).toBe("PENDING");
    expect(within(row).getByTestId("group-slot-line")).toHaveTextContent("P6–P7 (12:40–14:10)");
    await userEvent.click(screen.getByTestId("my-request-5"));
    // #15 (R01-ACA-5): the first withdraw control takes the whole request; "Yalnız P6" is secondary, below it
    const controls = [...row.querySelectorAll<HTMLButtonElement>('button[data-testid^="withdraw"]')].map((b) => b.dataset.testid);
    expect(controls[0]).toBe("withdraw-group-9");
    expect(controls).toEqual(["withdraw-group-9", "withdraw-5", "withdraw-6"]);
    expect(within(row).getByTestId("withdraw-group-9")).toHaveTextContent("2 saatin hepsini geri çek");
    expect(within(row).getByTestId("withdraw-5")).toHaveTextContent("Yalnız 6. ders saatini geri çek");
    await userEvent.click(screen.getByTestId("withdraw-group-9"));
    await userEvent.click(await screen.findByTestId("withdraw-confirm-button"));
    // #16: one call to the group endpoint (one notice to the requester and the approvers), not one per period
    await waitFor(() => expect(state.withdrawGroup).toHaveBeenCalledTimes(1));
    expect(state.withdrawGroup).toHaveBeenCalledWith(9);
    expect(state.withdraw).not.toHaveBeenCalled();
  });

  it("reads in English", async () => {
    renderMine("en");
    const list = await screen.findByTestId("my-requests");
    expect(list.querySelector('[data-request-id="4"] [data-status]')!.textContent).toBe("Withdrawn");
    expect(within(list.querySelector('[data-request-id="2"]')!).getByTestId("request-reason-line")).toHaveTextContent("Reason: Room unavailable: Bu saatte bölüm sınavı var.");
  });
});

// #127 (R05-USR-1): on Taleplerim each room request leads to its booking in My bookings
describe("Taleplerim rows open their booking (#127)", () => {
  const two = (id: number, p: number) => req(id, "PENDING", { group_id: 9, bookings: [{ ...booking("2026-10-22", p), id: 400 + p }] });

  it("gives every row, also a submission of several periods, a link beside the row's own button", async () => {
    state.rows = [req(1, "PENDING", { bookings: [{ ...booking("2026-02-19", 3), id: 412 }] }), two(5, 6), two(6, 7), req(8, "PENDING", { bookings: [], booking_id: 430 })];
    renderMine("tr", true);
    const list = await screen.findByTestId("my-requests");
    expect(within(list).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/my-bookings?booking=412", "/my-bookings?booking=406", "/my-bookings?booking=430"]);
    const open = screen.getByTestId("request-open-1");
    expect(open).toHaveTextContent(/^Aç$/);
    expect(open).toHaveAccessibleName(/^Aç: A 202, /);
    // 44 × 44 px on touch, and never a link inside a button
    expect(open).toHaveClass("pointer-coarse:min-h-11", "pointer-coarse:min-w-11");
    expect(open.closest("button")).toBeNull();
  });

  it("offers nothing to open where the bookings already are, or for a request without a booking", async () => {
    state.rows = [req(1, "PENDING")];
    const { unmount } = renderMine();
    await screen.findByTestId("my-request-1");
    expect(screen.queryByRole("link")).toBeNull();
    unmount();
    state.rows = [req(1, "PENDING", { bookings: [] })];
    renderMine("tr", true);
    await screen.findByTestId("my-request-1");
    expect(screen.queryByRole("link")).toBeNull();
  });
});

// #65 (FL-R3-ACA-004, MOBILE.md M-04): on a phone the withdraw confirm is the bottom sheet, full width on every frame:
// the entrance scales vertically only from the bottom edge (a uniform scale left 7 px gutters on the first frame).
describe("withdraw confirm on a phone (M-04)", () => {
  it("is a bottom sheet flush with the edges, with no horizontal scale in its entrance", async () => {
    const real = window.matchMedia;
    vi.spyOn(window, "matchMedia").mockImplementation((q: string) => ({ ...(typeof real === "function" ? real.call(window, q) : {}), matches: q === "(max-width: 640px)", media: q, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }) as MediaQueryList);
    state.rows = [req(1, "PENDING")];
    renderMine();
    await userEvent.click(await screen.findByTestId("my-request-1"));
    await userEvent.click(screen.getByTestId("withdraw-1"));
    const sheet = await screen.findByTestId("withdraw-confirm");
    expect(sheet).toHaveAttribute("data-side", "bottom");
    expect(sheet).toHaveAttribute("role", "alertdialog");
    expect(sheet.className).toContain("inset-x-0!");
    expect(sheet.className).toContain("bottom-0!");
    expect(sheet.className).toContain("rounded-b-none!");
    expect(sheet.className).not.toMatch(/data-starting-style:scale-\[/);
    expect(sheet.className).toMatch(/data-starting-style:scale-y-\[0\.96\]/);
    vi.restoreAllMocks();
  });
});

describe("arriving from a link (motion audit #24)", () => {
  it("the asked row is tinted, and the tint goes after two seconds", async () => {
    state.query = "request=1";
    state.rows = [req(1, "PENDING"), req(2, "PENDING")];
    renderMine();
    const row = (await screen.findByTestId("my-request-1")).closest("li")!;
    expect(row).toHaveClass("bg-tint-soft/40");
    expect(screen.getByTestId("my-request-2").closest("li")).not.toHaveClass("bg-tint-soft/40");
    await waitFor(() => expect(row).not.toHaveClass("bg-tint-soft/40"), { timeout: 3000 });
    state.query = "";
  });
});

describe("#332 (FL-R16-NAI-001): a booking cancelled after its approval", () => {
  const gone = (date: string, p = 3) => ({ ...booking(date, p), status: "CANCELLED", cancelled_at: "2026-02-18T10:00:00" });

  it("reads 'İptal edildi', and the history ends with the cancellation", async () => {
    state.rows = [req(1, "APPROVED", { decided_at: "2026-02-17T09:00:00", bookings: [gone("2026-02-19")] })];
    renderMine();
    const row = (await screen.findByTestId("my-request-1")).closest("li")!;
    expect(row).toHaveTextContent("İptal edildi");
    expect(row).not.toHaveTextContent("Onaylandı");
    await userEvent.click(screen.getByTestId("my-request-1"));
    const steps = within(await screen.findByTestId("request-timeline")).getAllByRole("listitem");
    expect(steps.map((li) => li.dataset.kind)).toEqual(["requested", "final", "cancelled"]);
    expect(steps[2]).toHaveTextContent("Rezervasyon iptal edildi");
  });

  it("a series with one date cancelled stays approved and says how many", async () => {
    state.rows = [req(1, "APPROVED", { bookings: [gone("2026-02-19"), { ...booking("2026-02-26", 3), status: "BOOKED" }] })];
    renderMine();
    const button = await screen.findByTestId("my-request-1");
    expect(button).toHaveTextContent("Onaylandı");
    await userEvent.click(button);
    expect(await screen.findByTestId("request-timeline")).toHaveTextContent("1 tarih iptal edildi");
  });

  it("one period of a submission cancelled: each period shows its own state", async () => {
    state.rows = [req(1, "APPROVED", { group_id: 9, bookings: [gone("2026-02-19", 3)] }), req(2, "APPROVED", { group_id: 9, bookings: [{ ...booking("2026-02-19", 4), status: "BOOKED" }] })];
    renderMine();
    const row = await screen.findByTestId("my-request-group");
    expect(row).toHaveAttribute("data-status", "MIXED");
    expect(row).toHaveTextContent("İptal edildi");
    expect(row).toHaveTextContent("Onaylandı");
  });
});

describe("R17 NAI-002: the person's own note", () => {
  it("is in the opened request while it waits, once for a submission of several periods", async () => {
    const noted = (p: number) => ({ ...booking("2026-02-19", p), notes: "Projeksiyon gerekli" });
    state.query = "";
    state.rows = [req(1, "PENDING", { bookings: [noted(3)] }), req(2, "PENDING", { group_id: 4, bookings: [noted(5)] }), req(3, "PENDING", { group_id: 4, bookings: [noted(6)] })];
    renderMine();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId("my-request-1"));
    expect(await screen.findByTestId("my-request-note")).toHaveTextContent("Projeksiyon gerekli");
    await user.click(screen.getByTestId("my-request-1"));
    await waitFor(() => expect(screen.queryByTestId("my-request-note")).toBeNull());
    await user.click(document.querySelector<HTMLElement>('[data-group-id="4"] [aria-expanded]')!);
    expect(await screen.findAllByText("Projeksiyon gerekli")).toHaveLength(1);
  });
});
