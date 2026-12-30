/**
 * #145: /rooms/[id] for a reader without timetable access links to the room's week on the booking grid; a planner keeps
 * the timetable link and never sees the other one.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { RoomDetail, TermStrip } from "./room-detail";

const nav = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/rooms/5", useSearchParams: () => new URLSearchParams(nav.search) }));

const ROOM = { id: 5, building_id: 1, building_code: "A", code: "A105", display_name: "A 105", floor: 1, capacity: 60, exam_capacity: 60, tags: [], is_bookable: true, notes: null, photo_url: null };
const TERM = { id: 7, code: "2026-GUZ", name: "Güz 2026-27", kind: "REGULAR", start_date: "2026-09-21", end_date: "2027-01-10", week_count: 14, periods_json: null, is_active: true, is_current: true };

const GUZ = { id: 2, code: "2026-GUZ", name: "Güz 2026-27", start: "2026-09-21", end: "2026-12-27", is_current: false, is_selectable: true };
const BAHAR = { id: 4, code: "2027-BAHAR", name: "Bahar 2027", start: "2027-02-06", end: "2027-05-15", is_current: true, is_selectable: true };

let calls: string[] = [];
let sessions: object[] | null = null;
function mockApi(perms: string[], room: object = ROOM) {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const path = String(url).replace(/^https?:\/\/[^/]+/, "").replace(/^\/api\/v1/, "");
      calls.push(path.split("?")[0]!);
      const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
      if (path.startsWith("/auth/me")) return json({ id: 1, username: "u", email: "u@x", full_name: "U", role: "TEACHER", permissions: perms, department_id: null, is_active: true });
      if (path.startsWith("/rooms")) return json(path.startsWith("/rooms/") ? room : [room]);
      if (path.startsWith("/bookings/context") && sessions) return json({ sessions, current_term_id: null, room_groups: [], display: { type: "day", columns: "periods", use_room_groups: false }, date_patterns: {}, permissions: perms, limits: {}, active_bookings: 0 });
      if (perms.includes("planning.view")) {
        if (path.startsWith("/terms")) return json([TERM]);
        if (path.startsWith("/runs")) return json([]);
      }
      return json({ detail: "Forbidden" }, 403);
    }),
  );
}

function renderIt() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <RoomDetail id={5} />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  nav.search = "";
  sessions = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("room page: the way to the room's week (#145)", () => {
  it("a room.view-only reader gets the booking grid's room view, on the day she came with", async () => {
    nav.search = "date=2027-02-04";
    mockApi(["room.view", "book_single.create"]);
    renderIt();
    const link = await screen.findByTestId("room-open-grid");
    expect(link).toHaveAttribute("href", "/bookings?display=room&room=5&date=2027-02-04");
    expect(link).toHaveTextContent("Dersliğin haftasını aç");
    expect(link.className).toContain("pointer-coarse:min-h-11");
    expect(screen.queryByTestId("room-open-calendar")).toBeNull();
    expect(calls.filter((p) => p === "/terms" || p.startsWith("/runs"))).toEqual([]);
  });

  it("without ?date= the link has none", async () => {
    mockApi(["room.view"]);
    renderIt();
    expect(await screen.findByTestId("room-open-grid")).toHaveAttribute("href", "/bookings?display=room&room=5");
  });

  describe("on a day outside every term the link opens the nearest week the grid has", () => {
    const href = async (today: string, terms: object[]) => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${today}T12:00:00`) });
      sessions = terms;
      mockApi(["room.view"]);
      renderIt();
      return (await screen.findByTestId("room-open-grid")).getAttribute("href");
    };
    it("inside a term: this week, as before", async () => {
      expect(await href("2026-12-23", [BAHAR, GUZ])).toBe("/bookings?display=room&room=5");
    });
    it("in the break: the first school day of the next term (it starts on a Saturday)", async () => {
      expect(await href("2026-12-30", [BAHAR, GUZ])).toBe("/bookings?display=room&room=5&date=2027-02-08&term=4");
    });
    it("after the last term: its last school day", async () => {
      expect(await href("2027-06-20", [BAHAR, GUZ])).toBe("/bookings?display=room&room=5&date=2027-05-14&term=4");
    });
    it("a linked day outside every term moves too", async () => {
      nav.search = "date=2027-01-05";
      expect(await href("2026-12-23", [BAHAR, GUZ])).toBe("/bookings?display=room&room=5&date=2027-02-08&term=4");
    });
    it("no term at all: one sentence and no link", async () => {
      sessions = [];
      mockApi(["room.view"]);
      renderIt();
      expect(await screen.findByTestId("room-no-week")).toHaveTextContent("Rezervasyona açık bir dönem olmadığı için dersliğin haftası açılamıyor.");
      expect(screen.queryByTestId("room-open-grid")).toBeNull();
    });
  });

  it("a closed room is not on the booking grid: no link", async () => {
    mockApi(["room.view"], { ...ROOM, is_bookable: false });
    renderIt();
    await screen.findByTestId("room-detail");
    await waitFor(() => expect(calls).toContain("/auth/me"));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId("room-open-grid")).toBeNull();
  });

  it("a planner keeps the timetable link only", async () => {
    mockApi(["room.view", "planning.view"]);
    renderIt();
    expect(await screen.findByTestId("room-open-calendar")).toHaveAttribute("href", expect.stringContaining("/timetable?lens=week&subject=room:5"));
    expect(screen.queryByTestId("room-open-grid")).toBeNull();
  });
});

describe("term occupancy (#198)", () => {
  it.each([["tr", "%12"], ["en", "12%"]] as const)("each week prints its share in figures (%s)", (locale, share) => {
    const cells = [1, 2].flatMap((week) => [1, 2, 3, 4, 5, 6, 7].map((day) => ({ week, day, occupancy: week === 1 ? 0.12 : 0.6, in_term: true })));
    render(
      <I18nProvider initialLocale={locale}>
        <TermStrip cells={cells} week={1} onWeek={() => undefined} />
      </I18nProvider>,
    );
    const rows = screen.getAllByRole("button");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(share);
    for (const r of rows) expect(r.textContent).toContain("%");
  });
});
