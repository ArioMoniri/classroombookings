/**
 * Flow-loop round 2 enhancements: #47 the Rezervasyon hub opens expanded by default on the desktop for people whose
 * home is /reserve (Rezervasyonlarım one click away), a manual collapse is remembered; #48 the phone "Diğer" drawer
 * lists what the tab bar lacks (≤ 8 rows for a staff member, no tab route repeated). Same harness as nav-tree.test.tsx.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { translate } from "@/lib/i18n";
import { useUiStore } from "@/stores/ui";

const nav = vi.hoisted(() => ({ pathname: "/moderation/me" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import { visibleNavGroups } from "./nav-config";
import { NAV_OPENED_KEY, NavList } from "./sidebar";
import { drawerSections, MobileDrawer } from "./mobile-drawer";
import { tabsFor } from "./tab-bar";

const can = (perms: readonly string[]) => (p: string | readonly string[] | undefined) => !p || (typeof p === "string" ? [p] : p).some((x) => perms.includes(x));
const SETUP = ["setup.authentication", "setup.departments", "setup.roles", "setup.rooms", "setup.rooms_acl", "setup.schedules", "setup.sessions", "setup.settings", "setup.timetable_weeks", "setup.users"];
const ACADEMICIAN = ["book_single.create", "book_recur.create", "room.view"];
const PLANNER = ["planning.view", "planning.edit", "book_single.create", "room.view"];
const ADMIN = [...PLANNER, "planning.admin", "book_recur.create", "approvals.decide", "audit.view", ...SETUP];

function stubFetch(permissions: readonly string[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const path = new URL(url, "http://localhost").pathname;
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
      if (path === "/api/v1/auth/me") return json({ id: 7, email: "p.k@uni.edu.tr", username: "pk", full_name: "P. K.", role: "TEACHER", permissions });
      if (path === "/api/v1/requests/meetings") return json({ items: [], total: 0, page: 1, page_size: 1 });
      if (path === "/api/v1/me/classes/week") return json({ linked: true, classes: [] });
      if (path.startsWith("/api/v1/me/notifications") || path === "/api/v1/runs" || path === "/api/v1/terms" || path === "/api/v1/approvals/inbox") return json([]);
      return json({ detail: "not in this test" }, 404);
    }),
  );
}
function wrap(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider initialLocale="tr">{ui}</I18nProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  useUiStore.setState({ drawerOpen: false });
});
afterEach(() => vi.unstubAllGlobals());

describe("#47 Rezervasyon hub open by default for bookers", () => {
  it("an academician on Taleplerim sees Rezervasyonlarım without a click; the chevron collapse is remembered", async () => {
    nav.pathname = "/moderation/me";
    stubFetch(ACADEMICIAN);
    const first = wrap(<NavList collapsed={false} />);
    expect(await screen.findByTestId("nav-child-my-bookings")).toBeInTheDocument();
    expect(screen.getByTestId("nav-toggle-bookings")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("nav-hub-bookings")).toHaveAttribute("href", "/reserve");
    fireEvent.click(screen.getByTestId("nav-toggle-bookings"));
    await waitFor(() => expect(screen.queryByTestId("nav-child-my-bookings")).toBeNull());
    expect(JSON.parse(window.localStorage.getItem(NAV_OPENED_KEY)!)).toEqual({ bookings: false });
    first.unmount();
    wrap(<NavList collapsed={false} />);
    expect(await screen.findByTestId("nav-toggle-bookings")).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("nav-child-my-bookings")).toBeNull();
  });

  it("a planner's Rezervasyon hub (home /dashboard) stays collapsed off its pages", async () => {
    nav.pathname = "/dashboard";
    stubFetch(ADMIN);
    wrap(<NavList collapsed={false} />);
    expect(await screen.findByTestId("nav-toggle-bookings")).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("nav-child-my-bookings")).toBeNull();
  });
});

describe("#48 the phone drawer lists what the tab bar lacks", () => {
  const sections = (perms: readonly string[]) => drawerSections(visibleNavGroups(can(perms), { linked: true }), new Set(tabsFor(can(perms), { linked: true }).map((x) => x.href)));
  const hrefsOf = (perms: readonly string[]) => sections(perms).flatMap((s) => (s.kind === "rows" ? s.items.map((i) => i.href) : [s.link ? s.hub.href : null, ...s.children.map((c) => c.href)])).filter((h): h is string => !!h);

  it("staff: Takvim and Rezervasyonlarım under the Rezervasyon caption, Profil; none of the tabs", () => {
    const out = sections(ACADEMICIAN);
    expect(out).toEqual([
      // FLT R3 #57: Derslikler (room.view) is a drawer row under the Rezervasyon caption
      { kind: "rows", heading: "nav.hub.bookings", items: [expect.objectContaining({ href: "/bookings" }), expect.objectContaining({ href: "/my-bookings" }), expect.objectContaining({ href: "/rooms" })] },
      { kind: "rows", items: [expect.objectContaining({ href: "/profile" })] },
    ]);
    const tabs = tabsFor(can(ACADEMICIAN), { linked: true }).map((x) => x.href);
    for (const h of hrefsOf(ACADEMICIAN)) expect(tabs, h).not.toContain(h);
  });

  it("planner: a tab hub's long remainder folds behind its name, a short one is listed in place, other hubs keep their rows", () => {
    const out = sections(PLANNER);
    // Rezervasyon leaves 3 (Hızlı rezervasyon, Rezervasyonlarım, Oda bul): in place; Çizelge leaves 6: folded behind its name
    expect(out.map((s) => (s.kind === "hub" ? `${s.hub.id}${s.link ? "" : "*"}` : s.heading ?? "rows"))).toEqual(["nav.hub.bookings", "nav.hub.requests", "timetable*", "generate", "data"]);
    expect(sections(ADMIN).map((s) => (s.kind === "hub" ? `${s.hub.id}${s.link ? "" : "*"}` : s.heading ?? "rows"))).toEqual(["bookings*", "nav.hub.requests", "timetable*", "generate", "data", "setup"]);
    const tabs = tabsFor(can(PLANNER)).map((x) => x.href);
    for (const h of hrefsOf(PLANNER)) expect(tabs, h).not.toContain(h);
    // every non-tab route of the sidebar is still reachable from the drawer
    const all = visibleNavGroups(can(PLANNER)).flatMap((g) => g.items.map((i) => i.href)).filter((h) => !tabs.includes(h));
    for (const h of all) expect(hrefsOf(PLANNER), h).toContain(h);
  });

  it("rendered for a staff member: ≤ 8 rows, no tab route, Rezervasyonlarım and Tercihler one tap, Çıkış at the bottom", async () => {
    nav.pathname = "/reserve";
    stubFetch(ACADEMICIAN);
    wrap(<MobileDrawer />);
    act(() => useUiStore.getState().setDrawerOpen(true));
    const list = await screen.findByTestId("drawer-nav");
    await within(list).findByTestId("drawer-row-my-bookings");
    const rows = within(list).getAllByRole("link");
    expect(rows.map((a) => a.getAttribute("href"))).toEqual(["/bookings", "/my-bookings", "/rooms", "/profile", "/settings"]);
    expect(rows.length).toBeLessThanOrEqual(8);
    for (const a of rows) expect(a.className).toMatch(/\bh-11\b|min-h-11/);
    expect(list).toHaveTextContent(translate("tr", "nav.hub.bookings"));
    for (const href of ["/reserve", "/moderation/me", "/my-classes", "/find-room"]) expect(rows.map((a) => a.getAttribute("href"))).not.toContain(href);
    expect(screen.getByTestId("drawer-logout")).toHaveTextContent("Çıkış yap");
  });
});
