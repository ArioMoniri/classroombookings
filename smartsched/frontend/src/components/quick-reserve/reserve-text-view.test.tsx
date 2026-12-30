/**
 * W3E-16 on the page: the line fills the form's own fields, says what it read, asks when a day or an hour has two
 * readings, hands back unknown words, and never sends a booking. The stub answers like the backend: 409 for a day
 * outside the term, rooms by `POST /rooms/find`.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDay } from "./quick-reserve-model";
import { I18nProvider } from "@/lib/i18n/provider";
import type { Locale } from "@/lib/i18n";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/reserve" }));
vi.mock("@/lib/use-hydrated", () => ({ useHydrated: () => true }));
vi.mock("./today-strip", () => ({ TodayStrip: () => null }));
vi.mock("@/components/bookings/use-booking-format", async (orig) => ({ ...(await orig<typeof import("@/components/bookings/use-booking-format")>()), useProfileLanguage: () => undefined }));

import { QuickReserveView } from "./quick-reserve-view";

const TODAY = "2026-10-14"; // Wednesday
const TERM = { id: 2, code: "2026-GUZ", name: "Güz 2026-27", start: "2026-09-21", end: "2026-12-27", is_current: true, is_selectable: true };
const HOLIDAY = "2026-10-29";
// P1 09:10 … P8 16:10, 50 minutes each
const periods = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: 100 + n, name: `P${n}`, time_start: `${String(8 + n).padStart(2, "0")}:10`, time_end: `${9 + n}:00`, start_period: n, end_period: n, days: [1, 2, 3, 4, 5] }));
const weekday = (iso: string) => ((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
const row = (id: number, code: string, capacity: number) => ({ room_id: id, code, name: code, building: code[0], capacity, exam_capacity: 0, tags: [], features: [], status: "free", action: "book", start_period: 6, end_period: 7, reason: { tr: "Uygun", en: "Fits" }, reasons: [], fit: { waste_pct: 0, score: capacity / 1000 }, free_dates: 1, open_dates: 1, period_ids: [106, 107], period_id: 106 });

let span = 4;
let fullPeriods: number[] = [];
let finds: Record<string, unknown>[] = [];
let posts: string[] = [];
let usual: number[] = [];

function answer(u: URL, init?: RequestInit): [number, unknown] {
  const path = u.pathname;
  if ((init?.method ?? "GET") !== "GET") posts.push(path.replace(/^.*\/v1/, ""));
  if (path.endsWith("/bookings/context")) return [200, { sessions: [TERM], current_term_id: 2, room_groups: [], display: { type: "day", columns: "periods", use_room_groups: false }, date_patterns: {}, permissions: ["book_single.create"], limits: {}, active_bookings: 0, slot_display: { quick_span: span } }];
  if (path.endsWith("/bookings/slot-display")) return [200, { quick_span: span }];
  if (path.endsWith("/bookings/dates")) {
    const dates = [];
    for (let d = TERM.start; d <= TERM.end; d = addDay(d, 1)) dates.push({ date: d, weekday: weekday(d), open: d !== HOLIDAY, holiday: d === HOLIDAY ? "Cumhuriyet Bayramı" : null });
    return [200, { term_id: 2, today: TODAY, weeks: [], dates }];
  }
  if (path.endsWith("/bookings/grid")) {
    const d = u.searchParams.get("date")!;
    if (d < TERM.start || d > TERM.end) return [409, { detail: { code: "calendar", message: `${d} is outside term`, message_tr: `${d} dönemin dışında.`, message_en: `${d} is outside the term.` } }];
    return [200, { display: "day", term: TERM, date: d, dates: [{ date: d, weekday: weekday(d), open: true }], periods, rooms: [{ id: 1, name: "A 101", code: "A101" }], slots: periods.map((p) => ({ date: d, period_id: p.id, room_id: 1, status: fullPeriods.includes(p.start_period) ? "timetable" : "available", allow_single: true })), nav: {}, limits: {}, problems: [] }];
  }
  if (path.endsWith("/auth/me")) return [200, { id: 1, email: "a@example.test", display_name: "A.", roles: [], permissions: ["book_single.create"] }];
  if (path.endsWith("/rooms/facets")) return [200, [{ id: 5, name: "Projeksiyon", type: "BOOLEAN", kind: "BOOLEAN" }]];
  if (path.endsWith("/buildings")) return [200, [{ id: 1, code: "A", name: "A Blok" }, { id: 2, code: "B", name: "B Blok" }]];
  if (path.endsWith("/rooms/find")) {
    finds.push(JSON.parse(String(init?.body)));
    return [200, { term_id: 2, slots: [], closed_dates: [], results: fullPeriods.length ? [] : [row(1, "A 101", 40), row(2, "A 204", 60), row(3, "B 105", 80)], alternatives: [], usual }];
  }
  return [200, []];
}

function mount(locale: Locale = "tr") {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale={locale}>
        <QuickReserveView />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}
async function say(user: ReturnType<typeof userEvent.setup>, text: string) {
  await screen.findByTestId("qr-days");
  const input = screen.getByTestId("qr-text-input");
  await user.clear(input);
  await user.click(input);
  await user.paste(text);
  await user.keyboard("{Enter}");
}
const checked = (group: string) => within(screen.getByTestId(group)).queryAllByRole("radio").filter((el) => el.getAttribute("aria-checked") === "true").map((el) => el.getAttribute("data-testid"));

beforeEach(() => {
  span = 4;
  fullPeriods = [];
  finds = [];
  posts = [];
  usual = [];
  vi.stubGlobal("fetch", vi.fn(async (u: string, init?: RequestInit) => {
    const [status, body] = answer(new URL(String(u), "http://localhost"), init);
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("W3E-16 the line on /reserve", () => {
  it("shows one input and nothing else before the person types", async () => {
    mount();
    await screen.findByTestId("qr-days");
    const box = screen.getByTestId("qr-text");
    expect(within(box).getByRole("textbox", { name: "Ne istediğinizi yazın" })).toBeInTheDocument();
    expect(within(box).queryAllByRole("button")).toHaveLength(0);
    expect(screen.getByTestId("qr-text-result")).toBeEmptyDOMElement();
  });

  it("fills day, hour, length, people, building and feature, says so, and sends no booking", async () => {
    const user = mount();
    await say(user, "yarın 14:00-16:00 40 kişilik projektörlü derslik B blokta, çiçekli");
    await waitFor(() => expect(checked("qr-days")).toEqual(["qr-day-2026-10-15"]));
    await waitFor(() => expect(checked("qr-slots")).toEqual(["qr-slot-p106"]));
    expect(screen.getByTestId("qr-length-2")).toHaveAttribute("aria-checked", "true");
    expect(checked("qr-people")).toEqual(["qr-people-40"]);
    expect(screen.getByTestId("qr-feature-5")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("qr-building-B")).toHaveTextContent("B Blok");
    expect(screen.getByTestId("qr-text-understood")).toHaveTextContent(/Anlaşılan: Yarın, 15 Ekim · .*14:10–16:00 · 40\+ kişi · Projeksiyon · B Blok/);
    expect(screen.getByTestId("qr-text-unknown")).toHaveTextContent("Anlaşılmayan: çiçekli");
    await waitFor(() => expect(finds.at(-1)).toMatchObject({ date: "2026-10-15", start: 6, duration_periods: 2, headcount: 40, features: [{ field: 5 }], buildings: ["B"] }));
    expect(posts.every((p) => p === "/rooms/find")).toBe(true);
    expect(screen.getByTestId("qr-submit")).toHaveAttribute("aria-disabled", "true"); // a room is still the person's choice
  });

  it("a named room is selected when it is free; Ctrl+Enter in the box books nothing", async () => {
    const user = mount("en");
    await say(user, "A204 tomorrow 10:10");
    await waitFor(() => expect(screen.getByTestId("qr-summary")).toHaveTextContent("A 204 · Tomorrow"));
    screen.getByTestId("qr-text-input").focus();
    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(posts.every((p) => p === "/rooms/find")).toBe(true);
    await say(user, "C 999 tomorrow 10:10");
    expect(await screen.findByTestId("qr-text-note")).toHaveTextContent("C 999 cannot be booked at this time");
  });

  it("an hour with two readings stays empty until one is tapped; only readings that exist on the day are offered", async () => {
    const user = mount();
    await say(user, "yarın 2-4 arası");
    const ask = await screen.findByTestId("qr-text-ask");
    await waitFor(() => expect(within(ask).getAllByRole("button").map((b) => b.textContent)).toEqual(["14:00–16:00"]));
    await waitFor(() => expect(checked("qr-slots")).toEqual([]));
    expect(screen.getByTestId("qr-count")).toHaveTextContent("Önce bir saat seçin.");
    await user.click(within(ask).getByRole("button"));
    await waitFor(() => expect(checked("qr-slots")).toEqual(["qr-slot-p106"]));
    expect(screen.queryByTestId("qr-text-ask")).toBeNull();
    expect(screen.getByTestId("qr-length-2")).toHaveAttribute("aria-checked", "true");
  });

  it("'gelecek cuma öğleden sonra' asks for the day, then for the hour", async () => {
    const user = mount();
    await say(user, "gelecek cuma öğleden sonra");
    await screen.findAllByTestId("qr-text-ask");
    expect(checked("qr-days")).toEqual([]);
    await user.click(screen.getByRole("button", { name: "23 Ekim Cuma" }));
    await waitFor(() => expect(screen.getAllByTestId("qr-text-ask")).toHaveLength(1));
    await user.click(await screen.findByRole("button", { name: "13:10" }));
    await waitFor(() => expect(checked("qr-slots")).toEqual(["qr-slot-p105"]));
    await waitFor(() => expect(finds.at(-1)).toMatchObject({ date: "2026-10-23", start: 5 }));
  });

  it("a chip answers the question too", async () => {
    const user = mount();
    await say(user, "gelecek cuma");
    await screen.findByTestId("qr-text-ask");
    await user.click(screen.getByTestId("qr-day-2026-10-19"));
    expect(screen.queryByTestId("qr-text-ask")).toBeNull();
    expect(checked("qr-days")).toEqual(["qr-day-2026-10-19"]);
  });

  it("a day outside the term keeps the page's own refusal; a past day and a holiday say why", async () => {
    const user = mount();
    await say(user, "20 Ocak 10:10");
    expect(await screen.findByTestId("qr-day-refused")).toHaveTextContent("2027-01-20 dönemin dışında.");
    await say(user, "dün");
    expect(await screen.findByTestId("qr-text-ask")).toHaveTextContent("13 Ekim Salı geçti");
    expect(checked("qr-days")).toEqual([]);
    await say(user, "29 Ekim 10:10");
    expect(await screen.findByTestId("qr-text-note")).toHaveTextContent("29 Ekim Perşembe · Tatil: Cumhuriyet Bayramı");
  });

  it("an hour that is full or outside the day is not replaced by another one; the full one can be waited for", async () => {
    fullPeriods = [6];
    const user = mount();
    await say(user, "yarın 14:00");
    expect(await screen.findByTestId("qr-text-note")).toHaveTextContent("O saatte rezerve edilebilecek derslik yok");
    expect(checked("qr-slots")).toEqual(["qr-slot-p106"]);
    await user.click(await screen.findByTestId("wait-join"));
    expect(posts).toContain("/bookings/waits");
    await say(user, "yarın 21:30");
    await waitFor(() => expect(screen.getByTestId("qr-text-note")).toHaveTextContent("Bu günde o saatte ders saati yok"));
  });

  it("a full hour can be tapped: no room to reserve, the way to wait for one", async () => {
    fullPeriods = [6];
    const user = mount();
    await say(user, "yarın");
    const chip = await screen.findByTestId("qr-slot-p106");
    expect(chip).toHaveAccessibleName(/, dolu$/);
    await user.click(chip);
    expect(within(await screen.findByTestId("qr-empty")).getByRole("button", { name: "Boşalırsa haber ver" })).toBeInTheDocument();
    expect(posts).not.toContain("/bookings");
  });

  it("a longer time than the administrator offers here is said, with the way to it", async () => {
    span = 1;
    const user = mount();
    await say(user, "yarın 14:00-16:00");
    const note = await screen.findByTestId("qr-text-note");
    expect(note).toHaveTextContent("İstediğiniz süre burada seçilemiyor (en çok 1 ders).");
    expect(within(note).getByRole("link")).toHaveAttribute("href", "/find-room?date=2026-10-15");
  });

  it("a second line changes only what it names; taps win over the line; an emptied line leaves the form", async () => {
    const user = mount();
    await say(user, "yarın 35 kişilik");
    await waitFor(() => expect(checked("qr-people")).toEqual(["qr-people-35"]));
    await user.click(screen.getByTestId("qr-people-80"));
    expect(checked("qr-people")).toEqual(["qr-people-80"]);
    expect(screen.getByTestId("qr-text-understood")).not.toHaveTextContent("kişi");
    await say(user, "cuma 3. ders");
    await waitFor(() => expect(checked("qr-slots")).toEqual(["qr-slot-p103"]));
    expect(checked("qr-people")).toEqual(["qr-people-80"]);
    await user.clear(screen.getByTestId("qr-text-input"));
    expect(screen.getByTestId("qr-text-result")).toBeEmptyDOMElement();
  });

  it("says so when nothing was understood", async () => {
    const user = mount("en");
    await say(user, "hello world");
    expect(await screen.findByTestId("qr-text-result")).toHaveTextContent("No day, time, number of people or room found.");
    expect(screen.getByTestId("qr-text-unknown")).toHaveTextContent("Not understood: hello world");
  });
});

describe("W3E-15 the rooms the person usually books", () => {
  const order = () => within(screen.getByTestId("qr-rooms")).getAllByRole("radio").map((el) => el.getAttribute("data-testid"));

  it("no history: no heading, the list as before", async () => {
    mount();
    await screen.findByTestId("qr-rooms");
    expect(finds.at(-1)).toMatchObject({ usual: true });
    expect(screen.queryByTestId("qr-usual")).toBeNull();
    expect(screen.queryByTestId("qr-other")).toBeNull();
    expect(order()).toEqual(["qr-room-A 101", "qr-room-A 204", "qr-room-B 105"]);
  });

  it("the usual rooms lead under their own heading, once each, and none is chosen for the person", async () => {
    usual = [3, 1];
    const user = mount();
    expect(await screen.findByTestId("qr-usual")).toHaveTextContent("Genellikle kullandığınız");
    expect(screen.getByTestId("qr-other")).toHaveTextContent("Diğer boş derslikler");
    expect(order()).toEqual(["qr-room-B 105", "qr-room-A 101", "qr-room-A 204"]);
    expect(checked("qr-rooms")).toEqual([]);
    await user.click(screen.getByRole("radio", { name: /^B 105.*Genellikle kullandığınız/ }));
    expect(screen.getByTestId("qr-summary")).toHaveTextContent("B 105");
  });

  it("only usual rooms are free: no second heading", async () => {
    usual = [1, 2, 3];
    mount();
    await screen.findByTestId("qr-usual");
    expect(screen.queryByTestId("qr-other")).toBeNull();
  });
});
