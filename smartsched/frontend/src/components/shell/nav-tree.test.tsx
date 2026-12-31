/**
 * ia-simplify-2026-12 §3.1 / §3.2 / §5 lane A: the sidebar is a tree of at most seven hubs per role and every former
 * row (§1.1) is a hub or a child for the role that had it; the phone tab bar has four tabs plus Diğer per role; TR and
 * EN labels exist for every row and no role sees one label twice. The rendered tree opens the current page's hub,
 * marks one row current, and answers Right / Left on a hub.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { translate, type MessageKey } from "@/lib/i18n";

const nav = vi.hoisted(() => ({ pathname: "/analytics/heatmap" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import { ALL_NAV_ITEMS, homeHref, NAV_HUBS, visibleNavGroups, visibleNavItems } from "./nav-config";
import { currentHref, NavList } from "./sidebar";
import { tabsFor } from "./tab-bar";

const can = (perms: readonly string[]) => (p: string | readonly string[] | undefined) => !p || (typeof p === "string" ? [p] : p).some((x) => perms.includes(x));

const SETUP = ["setup.authentication", "setup.departments", "setup.roles", "setup.rooms", "setup.rooms_acl", "setup.schedules", "setup.sessions", "setup.settings", "setup.timetable_weeks", "setup.users"];
const ROLES = {
  admin: ["planning.view", "planning.edit", "planning.admin", "book_single.create", "book_recur.create", "room.view", "approvals.decide", "audit.view", ...SETUP],
  planner: ["planning.view", "planning.edit", "book_single.create", "room.view"],
  academician: ["book_single.create", "book_recur.create", "room.view"],
  approver: ["book_single.create", "book_recur.create", "room.view", "approvals.decide"],
  limitedAdmin: ["setup.users"],
  facultyAi: ["book_single.create", "book_recur.create", "room.view", "ai.usage_faculty"],
} as const;
type Role = keyof typeof ROLES;

const hubIds = (role: Role) => visibleNavGroups(can(ROLES[role])).map((g) => g.hub.id);
const hrefs = (role: Role) => visibleNavItems(can(ROLES[role])).map((i) => i.href);

describe("§3.1 sidebar hubs per role", () => {
  it("admin: 7 hubs, 22 children (27 rows were 19 open + 8 folded)", () => {
    expect(hubIds("admin")).toEqual(["overview", "bookings", "requests", "timetable", "generate", "data", "setup"]);
    expect(visibleNavGroups(can(ROLES.admin)).flatMap((g) => g.children)).toHaveLength(22);
  });
  it("planner without setup rights: 6 hubs (no Kurulum), Onaylar not a child", () => {
    expect(hubIds("planner")).toEqual(["overview", "bookings", "requests", "timetable", "generate", "data"]);
    expect(hrefs("planner")).not.toContain("/approvals");
    expect(hrefs("planner")).not.toContain("/admin");
  });
  it("academician: Rezervasyon · Taleplerim · Derslerim · Boş derslik bul · Profil (5); approver adds Onaylar (6)", () => {
    expect(hubIds("academician")).toEqual(["bookings", "my-requests", "my-classes", "find-room", "profile"]);
    expect(hubIds("approver")).toEqual(["bookings", "my-requests", "my-classes", "find-room", "approvals", "profile"]);
    // the academician's Rezervasyon is the quick reservation with the grid and their own bookings under it
    const [bookings] = visibleNavGroups(can(ROLES.academician));
    expect(bookings!.hub.href).toBe("/reserve");
    // FLT R3 #57: the read-only Derslikler joins the hub for room.view holders
    expect(bookings!.children.map((c) => c.href)).toEqual(["/bookings", "/my-bookings", "/rooms"]);
  });
  it("limited admin (setup.users only): Rezervasyon at the grid · Kurulum (Kullanıcılar) · Profil", () => {
    const groups = visibleNavGroups(can(ROLES.limitedAdmin));
    expect(groups.map((g) => g.hub.id)).toEqual(["bookings", "setup", "profile"]);
    expect(groups[0]!.hub.href).toBe("/bookings");
    expect(groups[1]!.children.map((c) => c.href)).toEqual(["/admin/users"]);
  });
  it("a faculty AI manager gets one extra row after Rezervasyon; administrators never see it", () => {
    expect(hubIds("facultyAi")).toEqual(["bookings", "ai-usage", "my-requests", "my-classes", "find-room", "profile"]);
    expect(hrefs("admin")).not.toContain("/ai/faculty");
  });
  it("every role has at most 7 hubs", () => {
    for (const role of Object.keys(ROLES) as Role[]) expect(hubIds(role).length, role).toBeLessThanOrEqual(7);
  });
  it("Derslerim leaves the tree once the account is known to be unlinked", () => {
    expect(visibleNavGroups(can(ROLES.academician), { linked: false }).map((g) => g.hub.id)).toEqual(["bookings", "my-requests", "find-room", "profile"]);
    expect(visibleNavGroups(can(ROLES.academician), { linked: true }).map((g) => g.hub.id)).toContain("my-classes");
  });
});

describe("§1.1 every route stays reachable for the role that had it", () => {
  const TABLE: [string, Role[]][] = [
    ["/reserve", ["admin", "planner", "academician", "approver"]],
    ["/bookings", ["admin", "planner", "academician", "approver", "limitedAdmin"]],
    ["/my-bookings", ["admin", "planner", "academician", "approver"]],
    ["/find-room", ["admin", "planner", "academician", "approver"]],
    ["/approvals", ["admin", "approver"]],
    ["/moderation/me", ["academician", "approver"]],
    ["/my-classes", ["academician", "approver"]],
    ["/dashboard", ["admin", "planner"]],
    ["/onboarding", ["admin", "planner"]],
    ["/import", ["admin", "planner"]],
    ["/requests", ["admin", "planner"]],
    ["/generate", ["admin", "planner"]],
    ["/moderation", ["admin", "planner"]],
    ["/rooms", ["admin", "planner", "academician", "approver"]],
    ["/programs/new", ["admin", "planner"]],
    ["/timetable", ["admin", "planner"]],
    ["/runs", ["admin", "planner"]],
    ["/runs/compare", ["admin", "planner"]],
    ["/analytics/heatmap", ["admin", "planner"]],
    ["/analytics/forecast", ["admin", "planner"]],
    ["/exams/invigilation", ["admin", "planner"]],
    ["/exams/advisor", ["admin", "planner"]],
    ["/admin/conflicts", ["admin", "planner"]],
    ["/admin/users", ["admin", "limitedAdmin"]],
    ["/admin/ops", ["admin"]],
    ["/admin/ai", ["admin"]],
    ["/ai/faculty", ["facultyAi"]],
    ["/admin/integrations", ["admin"]],
    ["/admin/catalog", ["admin", "planner"]],
    ["/admin", ["admin", "limitedAdmin"]],
    ["/profile", ["academician", "approver", "limitedAdmin"]],
  ];
  it.each(TABLE)("%s", (href, roles) => {
    for (const role of roles) expect(hrefs(role), `${role} lacks ${href}`).toContain(href);
  });
  it("/settings left the sidebar (the user menu's Tercihler row opens it)", () => {
    for (const role of Object.keys(ROLES) as Role[]) expect(hrefs(role)).not.toContain("/settings");
  });
});

describe("labels", () => {
  const labelsOf = (role: Role, locale: "tr" | "en") => visibleNavItems(can(ROLES[role])).map((i) => translate(locale, i.labelKey));
  it("TR and EN texts exist for every row (no key leaks)", () => {
    for (const item of ALL_NAV_ITEMS) for (const locale of ["tr", "en"] as const) expect(translate(locale, item.labelKey), item.labelKey).not.toBe(item.labelKey);
    for (const key of ["nav.hub.overview", "nav.hub.bookings", "nav.hub.requests", "nav.hub.timetable", "nav.hub.generate", "nav.hub.data", "nav.hub.setup", "nav.child.calendar", "nav.child.analysis", "nav.child.conflicts", "nav.prefs", "nav.tab.myClasses", "nav.tab.requests", "nav.tab.findRoom"] as MessageKey[])
      for (const locale of ["tr", "en"] as const) expect(translate(locale, key), key).not.toBe(key);
  });
  it("no role sees one label twice, in either language", () => {
    for (const role of Object.keys(ROLES) as Role[])
      for (const locale of ["tr", "en"] as const) {
        const labels = labelsOf(role, locale);
        expect(new Set(labels).size, `${role}/${locale}: ${labels.join(", ")}`).toBe(labels.length);
      }
  });
  it("hub labels are one word (§4.1 copy) and the group word 'Rezervasyonlar' is gone", () => {
    for (const hub of NAV_HUBS.filter((h) => h.id !== "ai-usage" && h.id !== "find-room" && h.id !== "my-requests")) expect(translate("tr", hub.labelKey).split(" ")).toHaveLength(1);
    expect(translate("tr", "nav.hub.bookings")).toBe("Rezervasyon");
    expect(translate("tr", "nav.more")).toBe("Daha fazla");
  });
});

describe("§3.2 phone tab bar: four tabs + Diğer per role", () => {
  const tabHrefs = (role: Role, linked?: boolean) => tabsFor(can(ROLES[role]), { linked }).map((t) => t.href);
  it("tables", () => {
    expect(tabHrefs("admin")).toEqual(["/dashboard", "/bookings", "/requests", "/timetable"]);
    expect(tabHrefs("planner")).toEqual(["/dashboard", "/bookings", "/requests", "/timetable"]);
    expect(tabHrefs("academician")).toEqual(["/reserve", "/moderation/me", "/my-classes", "/find-room"]);
    expect(tabHrefs("academician", false)).toEqual(["/reserve", "/moderation/me", "/bookings", "/find-room"]);
    expect(tabHrefs("approver")).toEqual(["/reserve", "/approvals", "/moderation/me", "/find-room"]);
    expect(tabHrefs("limitedAdmin")).toEqual(["/bookings", "/my-bookings", "/find-room", "/admin"]);
  });
  it("labels are distinct and present in both languages", () => {
    for (const role of Object.keys(ROLES) as Role[])
      for (const locale of ["tr", "en"] as const) {
        const labels = tabsFor(can(ROLES[role])).map((t) => translate(locale, t.labelKey));
        expect(new Set(labels).size).toBe(labels.length);
        for (const l of labels) expect(l).not.toMatch(/^nav\./);
      }
  });
  it("a planner's g t opens Çizelge, an academician's Taleplerim", () => {
    const key = (role: Role) => visibleNavItems(can(ROLES[role])).find((i) => i.key === "t")?.href;
    expect(key("planner")).toBe("/timetable");
    expect(key("academician")).toBe("/moderation/me");
    expect(visibleNavItems(can(ROLES.admin)).find((i) => i.key === "s")?.href).toBe("/admin");
  });
});

describe("home", () => {
  it("planners /dashboard, anyone who may book /reserve, otherwise the grid", () => {
    expect(homeHref(can(ROLES.planner))).toBe("/dashboard");
    expect(homeHref(can(ROLES.academician))).toBe("/reserve");
    expect(homeHref(can(ROLES.limitedAdmin))).toBe("/bookings");
  });
});

describe("currentHref: the longest matching row is the one current row", () => {
  it("picks /runs/compare over /runs and the exact page over a prefix", () => {
    expect(currentHref("/runs/compare", "", ["/runs", "/runs/compare", "/generate"])).toBe("/runs/compare");
    expect(currentHref("/runs/12", "", ["/runs", "/runs/compare"])).toBe("/runs");
    expect(currentHref("/admin/users", "", ["/admin", "/admin/users"])).toBe("/admin/users");
    expect(currentHref("/profile", "", ["/admin", "/bookings"])).toBeUndefined();
  });
});

function stubFetch(permissions: readonly string[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const path = new URL(url, "http://localhost").pathname;
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
      if (path === "/api/v1/auth/me") return json({ id: 7, email: "p.k@uni.edu.tr", username: "pk", full_name: "P. K.", role: "ADMIN", permissions });
      if (path === "/api/v1/requests/meetings") return json({ items: [], total: 4, page: 1, page_size: 1 });
      if (path === "/api/v1/approvals/inbox") return json([]);
      if (path === "/api/v1/me/classes/week") return json({ linked: true, classes: [] });
      if (path.startsWith("/api/v1/me/notifications") || path === "/api/v1/runs" || path === "/api/v1/terms") return json([]);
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

describe("rendered tree", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("on /analytics/heatmap the Çizelge hub is open, the heatmap child is the one current row, the Analiz caption sits above it", async () => {
    nav.pathname = "/analytics/heatmap";
    stubFetch(ROLES.planner);
    wrap(<NavList collapsed={false} />);
    const tree = await screen.findByTestId("nav-tree");
    await waitFor(() => expect(within(tree).getAllByTestId(/^nav-hub-/)).toHaveLength(6));
    expect(screen.getByTestId("nav-toggle-timetable")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("nav-toggle-data")).toHaveAttribute("aria-expanded", "false");
    const current = tree.querySelectorAll("[aria-current=page]");
    expect([...current].map((e) => e.getAttribute("data-testid"))).toEqual(["nav-child-analytics-heatmap"]);
    expect(within(screen.getByTestId("nav-children-timetable")).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/runs", "/admin/conflicts", "/analytics/heatmap", "/analytics/forecast", "/exams/invigilation", "/exams/advisor"]);
    expect(screen.getByTestId("nav-children-timetable")).toHaveTextContent(/Analiz/);
    // the former "Daha fazla" disclosure is gone; children of a closed hub are not in the DOM
    expect(screen.queryByText(/Daha fazla/)).toBeNull();
    expect(screen.queryByTestId("nav-child-import")).toBeNull();
    // 44 px rows on touch (MOBILE.md M-02), hub and child alike
    for (const a of within(tree).getAllByRole("link")) expect(a.className).toContain("pointer-coarse:min-h-11");
    // the Talepler hub reads its count after the label
    const requests = screen.getByTestId("nav-hub-requests");
    await waitFor(() => expect(requests).toHaveAttribute("aria-label", "Talepler, 4 inceleme bekliyor"));
    expect(requests.textContent!.startsWith("Talepler4")).toBe(true);
  });

  it("Right opens a hub, Left closes it, the chevron toggles; the tour anchor stays on the hub", async () => {
    nav.pathname = "/dashboard";
    stubFetch(ROLES.planner);
    wrap(<NavList collapsed={false} />);
    const data = await screen.findByTestId("nav-hub-data");
    expect(data).toHaveAttribute("data-open", "false");
    fireEvent.keyDown(data, { key: "ArrowRight" });
    await waitFor(() => expect(screen.getByTestId("nav-children-data")).toBeInTheDocument());
    expect(within(screen.getByTestId("nav-children-data")).getAllByRole("link").map((a) => a.getAttribute("data-testid"))).toEqual(["nav-child-onboarding", "nav-child-import", "nav-child-programs-new", "nav-child-admin-catalog", "nav-child-rooms"]);
    fireEvent.keyDown(data, { key: "ArrowLeft" });
    await waitFor(() => expect(screen.queryByTestId("nav-children-data")).toBeNull());
    fireEvent.click(screen.getByTestId("nav-toggle-data"));
    await waitFor(() => expect(screen.getByTestId("nav-children-data")).toBeInTheDocument());
    expect(screen.getByTestId("nav-hub-overview")).toHaveAttribute("data-tour", "nav-dashboard");
    expect(screen.getByTestId("nav-child-onboarding")).toHaveAttribute("data-tour", "nav-onboarding");
  });

  it("the icon rail shows hubs only, with a dot for a count", async () => {
    nav.pathname = "/requests";
    stubFetch(ROLES.planner);
    wrap(<NavList collapsed />);
    const tree = await screen.findByTestId("nav-tree");
    await waitFor(() => expect(within(tree).getAllByTestId(/^nav-hub-/)).toHaveLength(6));
    expect(tree.querySelectorAll("[data-testid^=nav-child-]")).toHaveLength(0);
    expect(tree.querySelectorAll("[data-testid^=nav-toggle-]")).toHaveLength(0);
    await waitFor(() => expect(within(screen.getByTestId("nav-hub-requests")).getByTestId("nav-dot")).toBeInTheDocument());
  });

  it("an academician's tree: five hubs, Rezervasyon open on /bookings with Takvim current", async () => {
    nav.pathname = "/bookings";
    stubFetch(ROLES.academician);
    wrap(<NavList collapsed={false} />);
    const tree = await screen.findByTestId("nav-tree");
    await waitFor(() => expect(within(tree).getAllByTestId(/^nav-hub-/).map((e) => e.getAttribute("data-testid"))).toEqual(["nav-hub-bookings", "nav-hub-my-requests", "nav-hub-my-classes", "nav-hub-find-room", "nav-hub-profile"]));
    expect([...tree.querySelectorAll("[aria-current=page]")].map((e) => e.getAttribute("data-testid"))).toEqual(["nav-child-bookings"]);
    expect(screen.getByTestId("nav-hub-bookings")).toHaveAttribute("href", "/reserve");
  });
});
