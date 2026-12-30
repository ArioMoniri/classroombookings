/**
 * #330 (FL-R16-ACA-001): on a room's page a teacher got a "Bu dersliği rezerve et" that did nothing and a finder without
 * a time. The button and the listed times now open the booking sheet for this room, from the booking grid's own answer;
 * whoever may not book the room reads why in the button's place.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { RoomDetail } from "./room-detail";
import { roomWeekDay } from "./room-free-times";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/rooms/5", useSearchParams: () => new URLSearchParams("date=2026-11-10") }));

const ROOM = { id: 5, building_id: 1, building_code: "A", code: "A105", display_name: "A 105", floor: 1, capacity: 60, exam_capacity: 60, tags: [], is_bookable: true, notes: null, photo_url: null };
const GUZ = { id: 2, code: "2026-GUZ", name: "Güz 2026-27", start: "2026-09-21", end: "2026-12-27", is_current: true, is_selectable: true };
const DAYS = ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13"];
const PERIODS = [1, 2, 3].map((i) => ({ id: i, name: `${i}. ders`, time_start: `0${i + 8}:00`, time_end: `0${i + 8}:40`.replace("010", "10").replace("011", "11"), start_period: i, end_period: i }));
type Slot = { date: string; period_id: number; status: string; reason?: string };
const grid = (free: [string, number][], over: Record<string, unknown> = {}, blocked = false) => ({
  display: "room",
  term: { id: 2, code: "2026-GUZ", name: "Güz 2026-27", start: GUZ.start, end: GUZ.end },
  date: "2026-11-10",
  dates: DAYS.map((date, i) => ({ date, weekday: i + 1, open: true })),
  periods: PERIODS,
  rooms: [{ id: 5, name: "A 105", code: "A105", capacity: 60, owner_faculty: blocked ? "Tıp Fakültesi" : null }],
  slots: DAYS.flatMap((date) => PERIODS.map((p): Slot & { room_id: number; allow_single?: boolean } => (free.some(([d, n]) => d === date && n === p.id) ? { date, period_id: p.id, room_id: 5, status: "available", allow_single: true } : { date, period_id: p.id, room_id: 5, status: blocked ? "unavailable" : "timetable", reason: blocked ? "permissions" : undefined }))),
  nav: { prev: "2026-11-02", next: "2026-11-16" },
  limits: {},
  problems: [],
  ...over,
});

let perms = ["room.view", "book_single.create"];
let room: Record<string, unknown> = ROOM;
let answer: (q: URLSearchParams) => unknown = () => grid([]);
let asked: URLSearchParams[] = [];

beforeEach(() => {
  perms = ["room.view", "book_single.create"];
  room = ROOM;
  asked = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const u = new URL(String(url), "http://x");
      const path = u.pathname.replace(/^\/api\/v1/, "");
      const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
      if (path === "/auth/me") return json({ id: 1, username: "u", email: "u@example.test", full_name: "U", role: "TEACHER", permissions: perms, department_id: null, is_active: true });
      if (path === "/rooms/5") return json(room);
      if (path === "/bookings/context") return json({ sessions: [GUZ], current_term_id: 2, room_groups: [], display: { type: "day", columns: "periods", use_room_groups: false }, date_patterns: {}, permissions: perms, limits: {}, active_bookings: 0 });
      if (path === "/bookings/dates") return json({ term_id: 2, today: "2026-11-10", weeks: [], dates: [] });
      if (path === "/bookings/grid") {
        asked.push(u.searchParams);
        return json(answer(u.searchParams));
      }
      if (path === "/rooms") return json([room]);
      return json({ detail: "Forbidden" }, 403);
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

function show() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <RoomDetail id={5} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

describe("#330 booking from the room's page without the planning run", () => {
  it("lists the room's real free times and opens the booking step from the button and from a time", async () => {
    answer = () => grid([["2026-11-09", 1], ["2026-11-10", 2], ["2026-11-10", 3], ["2026-11-12", 1]]);
    const user = show();
    const list = await screen.findByTestId("free-slots");
    // yesterday's free time is over
    expect(within(list).getAllByTestId("free-slot").map((b) => b.getAttribute("data-slot-key"))).toEqual(["2026-11-10|2|5", "2026-11-10|3|5", "2026-11-12|1|5"]);
    expect(Object.fromEntries(asked[0]!)).toMatchObject({ display: "room", room_id: "5", date: "2026-11-10" });
    // the button: the first free time from the asked day on
    await user.click(screen.getByTestId("room-book"));
    const sheet = await screen.findByTestId("book-sheet");
    expect(sheet).toHaveTextContent("A 105 · 2. ders");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("book-sheet")).toBeNull());
    await user.click(within(list).getAllByTestId("free-slot").at(-1)!);
    expect(await screen.findByTestId("book-sheet")).toHaveTextContent("A 105 · 1. ders");
  });

  it("two periods in a row: only the starts that have them, and the sheet holds both", async () => {
    answer = () => grid([["2026-11-09", 1], ["2026-11-10", 2], ["2026-11-10", 3]]);
    const user = show();
    await screen.findByTestId("free-slots");
    await user.click(document.querySelector('[data-testid="room-free-times"] [data-value="2"]')!);
    expect(screen.getAllByTestId("free-slot")).toHaveLength(1);
    await user.click(screen.getByTestId("free-slot"));
    expect(await screen.findByTestId("book-sheet")).toHaveTextContent("A 105 · 2. ders–3. ders");
  });

  it("a week without a free time: the next one that has some", async () => {
    answer = (q) => (q.get("date") === "2026-11-16" ? grid([["2026-11-12", 3]], { date: "2026-11-16" }) : grid([]));
    show();
    expect(await screen.findAllByTestId("free-slot")).toHaveLength(1);
    expect(asked.map((q) => q.get("date"))).toEqual(["2026-11-10", "2026-11-16"]);
    expect(screen.getByTestId("room-book")).toBeEnabled();
  });

  it("no free time to the end of the term: the card says so and there is no button", async () => {
    answer = () => grid([], { nav: { prev: null, next: null } });
    show();
    expect(await screen.findByTestId("room-free-none")).toHaveTextContent("Bu hafta rezerve edebileceğiniz boş ders saati yok.");
    expect(screen.queryByTestId("room-book")).toBeNull();
  });

  it.each([
    ["no booking right", () => void (perms = ["room.view"]), "Derslik rezerve etme izniniz yok."],
    ["a closed room", () => void (room = { ...ROOM, is_bookable: false }), "Bu derslik rezervasyona kapalı."],
    ["a room of one faculty", () => void (answer = () => grid([], {}, true)), "Bu dersliği yalnızca Tıp Fakültesi rezerve edebilir."],
  ])("%s: the reason stands in the button's place", async (_, set, text) => {
    set();
    show();
    expect(await screen.findByTestId("room-may-not-book")).toHaveTextContent(text);
    expect(screen.queryByTestId("room-book")).toBeNull();
    expect(screen.queryByTestId("room-free-times")).toBeNull();
  });
});

describe("the week the grid can show", () => {
  const BAHAR = { ...GUZ, id: 4, start: "2027-02-06", end: "2027-05-15" };
  it("inside a term the day itself, in a break the next term, else the last one", () => {
    expect(roomWeekDay([GUZ, BAHAR], "2026-11-10")).toEqual({ date: "2026-11-10" });
    expect(roomWeekDay([GUZ, BAHAR], "2026-12-30")).toEqual({ date: "2027-02-08", term: 4 });
    expect(roomWeekDay([GUZ, BAHAR], "2027-06-20")).toEqual({ date: "2027-05-14", term: 4 });
    expect(roomWeekDay([], "2026-12-30")).toBeNull();
  });
});
