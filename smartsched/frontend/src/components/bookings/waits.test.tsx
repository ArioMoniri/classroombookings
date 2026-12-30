/** W3E-23: "Boşalırsa haber ver" (wait-button.tsx) and the waiting rows of Rezervasyonlarım (my-waits.tsx), on a stubbed API. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { dateFormatter } from "./date-format";
import { MyWaits } from "./my-waits";
import { WaitButton } from "./wait-button";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const SLOT = { date: "2026-10-15", start_period: 6, end_period: 7, term_id: 2, headcount: 40 };
const wait = (extra: Record<string, unknown> = {}) => ({ id: 9, term_id: 2, date: "2026-10-15", start_period: 6, end_period: 7, time_start: "14:10", time_end: "15:50", room_id: null, room_name: null, headcount: 40, offer: null, ...extra });
const offer = (action: string, until = "2026-10-14T10:30") => ({ room_id: 3, room_name: "B 105", until, action });

let rows: Record<string, unknown>[] = [];
let calls: { method: string; path: string; body: unknown }[] = [];
let refuse: ((path: string, body: unknown) => [number, unknown] | null) | null = null;

beforeEach(() => {
  rows = [];
  calls = [];
  refuse = null;
  toast.success.mockClear();
  toast.error.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (u: string, init?: RequestInit) => {
    const path = new URL(String(u), "http://localhost").pathname.replace(/^.*\/v1/, "");
    const method = init?.method ?? "GET";
    const json = (status: number, body: unknown) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    if (method === "GET") return json(200, path === "/bookings/waits" ? rows : []);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path, body });
    const no = refuse?.(path, body);
    if (no) return json(...no);
    if (path === "/bookings/waits") {
      rows = [wait()];
      return json(201, rows[0]);
    }
    const action = (rows[0]?.offer as { action?: string } | null)?.action;
    rows = [];
    if (method === "DELETE") return json(204, null);
    return json(action === "request" ? 202 : 201, { status: action === "request" ? "PENDING" : "BOOKED", booking_ids: [1] });
  }));
});
afterEach(() => vi.unstubAllGlobals());

function mount(node: ReactNode) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">{node}</I18nProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}
const list = () => mount(<MyWaits fmt={dateFormatter(null, "tr")} today="2026-10-14" />);

describe("Boşalırsa haber ver", () => {
  it("joins the line, says that the first one gets it, and leaves with one tap", async () => {
    const user = mount(<WaitButton slot={SLOT} />);
    await user.click(await screen.findByRole("button", { name: "Boşalırsa haber ver" }));
    const line = await screen.findByTestId("wait-joined");
    expect(line).toHaveTextContent("ilk alan kazanır");
    expect(calls).toEqual([{ method: "POST", path: "/bookings/waits", body: SLOT }]);
    await waitFor(() => expect(screen.getByRole("status")).toHaveFocus());
    await user.click(screen.getByRole("button", { name: "Vazgeç" }));
    expect(await screen.findByTestId("wait-join")).toBeInTheDocument();
    expect(calls.at(-1)).toMatchObject({ method: "DELETE", path: "/bookings/waits/9" });
  });

  it("knows a slot the person already waits for, and does not mix up a room with any room", async () => {
    rows = [wait()];
    mount(<><WaitButton slot={SLOT} /><WaitButton slot={{ ...SLOT, room_id: 3 }} roomName="B 105" /></>);
    expect(await screen.findByTestId("wait-joined")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Boşalırsa haber ver: B 105" })).toBeInTheDocument();
  });

  it("shows the refusal in Turkish", async () => {
    refuse = () => [409, { detail: { code: "wait_limit", message: "at most 5", message_tr: "En çok 5 saat için sıraya girebilirsiniz." } }];
    const user = mount(<WaitButton slot={SLOT} />);
    await user.click(await screen.findByTestId("wait-join"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("En çok 5 saat için sıraya girebilirsiniz."));
  });
});

describe("Rezervasyonlarım: waiting rows", () => {
  it("nothing without rows; a waiting row has no booking button", async () => {
    list();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByTestId("my-waits")).toBeNull();
  });

  it("a waiting row names what is waited for", async () => {
    rows = [wait()];
    list();
    const row = await screen.findByTestId("wait-row-9");
    expect(row).toHaveTextContent("40 kişilik herhangi bir derslik");
    expect(row).toHaveTextContent("14:10–15:50");
    expect(screen.queryByTestId("wait-take-9")).toBeNull();
  });

  it("one tap takes the offered room", async () => {
    rows = [wait({ offer: offer("book") })];
    const user = list();
    expect(await screen.findByTestId("wait-row-9")).toHaveTextContent("Boşaldı. 10:30 saatine kadar alabilirsiniz; ilk alan kazanır.");
    await user.click(screen.getByRole("button", { name: /^Rezerve et: B 105/ }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("B 105 rezerve edildi"));
    expect(calls).toEqual([{ method: "POST", path: "/bookings/waits/9/take", body: { confirm_unpublished: false } }]);
    await waitFor(() => expect(screen.queryByTestId("my-waits")).toBeNull());
  });

  it("under an approval rule the button asks, and the next day's limit names the day", async () => {
    rows = [wait({ offer: offer("request", "2026-10-15T08:30") })];
    const user = list();
    expect(await screen.findByTestId("wait-row-9")).toHaveTextContent(/15 Eki.* 08:30 saatine kadar/);
    await user.click(screen.getByRole("button", { name: /^Talep et: B 105/ }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("B 105 için talebiniz gönderildi"));
  });

  it("an unpublished week is said first and booked only by a second press", async () => {
    rows = [wait({ offer: offer("book") })];
    refuse = (path, body) => (path.endsWith("/take") && !(body as { confirm_unpublished: boolean }).confirm_unpublished ? [409, { detail: { code: "timetable_unpublished", message: "x", message_tr: "Program henüz yayımlanmadı." } }] : null);
    const user = list();
    await user.click(await screen.findByTestId("wait-take-9"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Program henüz yayımlanmadı.");
    expect(toast.success).not.toHaveBeenCalled();
    await user.click(screen.getByTestId("wait-take-9"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(calls.map((c) => c.body)).toEqual([{ confirm_unpublished: false }, { confirm_unpublished: true }]);
  });
});
