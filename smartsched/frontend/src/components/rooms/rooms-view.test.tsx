/**
 * /rooms for a room.view-only reader (#119): no planning request (GET /terms, GET /runs) is made, the page renders
 * with the occupancy columns empty; a planner still gets the run queries. #120: the room link is a 44 px touch
 * target on coarse pointers (MOBILE.md M-02).
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { RoomsView } from "./rooms-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/rooms", useSearchParams: () => new URLSearchParams() }));

const ROOMS = [
  { id: 1, building_id: 1, building_code: "A", code: "A101", display_name: "A 101", floor: 1, capacity: 60, exam_capacity: 30, tags: [], is_bookable: true, notes: null, photo_url: null },
  { id: 2, building_id: 1, building_code: "A", code: "A102", display_name: "A 102", floor: 1, capacity: 40, exam_capacity: 20, tags: ["PC"], is_bookable: true, notes: null, photo_url: null },
];
const TERM = { id: 7, code: "2026-GUZ", name: "2026 Güz", kind: "REGULAR", start_date: "2026-09-21", end_date: "2027-01-10", week_count: 14, periods_json: null, is_active: true, is_current: true };

let calls: string[] = [];
function mockApi(perms: string[]) {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const u = String(url);
      const path = u.replace(/^https?:\/\/[^/]+/, "").replace(/^\/api\/v1/, "");
      calls.push(path.split("?")[0]);
      const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
      if (path.startsWith("/auth/me")) return json({ id: 1, username: "u", email: "u@x", full_name: "U", role: "TEACHER", permissions: perms, department_id: null, is_active: true });
      if (path.startsWith("/rooms")) return json(ROOMS);
      if (path.startsWith("/buildings")) return json([{ id: 1, code: "A", name: "A" }]);
      if (perms.includes("planning.view")) {
        if (path.startsWith("/terms")) return json([TERM]);
        if (path.startsWith("/runs")) return json([]);
      }
      return json({ detail: "Forbidden" }, 403);
    }),
  );
}

function renderIt() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nProvider initialLocale="tr">
        <RoomsView />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("/rooms as a room.view-only reader (#119)", () => {
  it("renders the rooms without asking for terms or runs", async () => {
    mockApi(["room.view", "book_single.create"]);
    renderIt();
    expect(await screen.findByText("A 101")).toBeInTheDocument();
    await waitFor(() => expect(calls).toContain("/auth/me"));
    await new Promise((r) => setTimeout(r, 50));
    expect(calls.filter((p) => p === "/terms" || p === "/runs")).toEqual([]);
    // no occupancy to show: the week column stays "—", and no "no timetable" line either (that is a planner state)
    expect(screen.queryByText(/henüz bir program yok|Bu dönem için/i)).toBeNull();
  });

  it("a planner still gets the term and run queries", async () => {
    mockApi(["room.view", "planning.view"]);
    renderIt();
    expect(await screen.findByText("A 101")).toBeInTheDocument();
    await waitFor(() => expect(calls).toContain("/runs"));
    expect(calls).toContain("/terms");
  });
});

describe("/rooms room links on touch (#120)", () => {
  it("the room link carries the 44 px coarse-pointer target classes", async () => {
    mockApi(["room.view"]);
    renderIt();
    const link = (await screen.findByText("A 101")).closest("a");
    expect(link).toHaveAttribute("href", "/rooms/1");
    expect(link?.className).toMatch(/pointer-coarse:min-h-11/);
    expect(link?.className).toMatch(/pointer-coarse:min-w-11/);
  });
});
