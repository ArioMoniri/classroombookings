/** UI gap audit 2026-10-08: the pure helpers and the shell banner behind the admin and shell fixes. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

const nav = vi.hoisted(() => ({ pathname: "/admin" }));
const org = vi.hoisted(() => ({ data: undefined as Record<string, unknown> | undefined }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname, useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/api/crbs", async (orig) => ({ ...(await orig<typeof import("@/lib/api/crbs")>()), useOrgPublic: () => ({ data: org.data }) }));

import { weeksBetween } from "@/lib/api/crbs";
import { MaintenanceBanner } from "@/components/shell/app-shell";
import { ALL_NAV_ITEMS } from "@/components/shell/nav-config";
import { holidayDays } from "./holidays-admin";

describe("holidayDays (CRBS holiday.field.duration: 1 + diff)", () => {
  it("counts both ends", () => {
    expect(holidayDays({ date_start: "2026-04-23", date_end: "2026-04-23" })).toBe(1);
    expect(holidayDays({ date_start: "2026-03-30", date_end: "2026-04-03" })).toBe(5);
    // across a month end (UTC day maths, no time-zone or summer-time drift)
    expect(holidayDays({ date_start: "2026-03-28", date_end: "2026-04-01" })).toBe(5);
  });
});

describe("weeksBetween (TermIn.week_count for a new session)", () => {
  it("rounds up to whole weeks, between 1 and 60", () => {
    expect(weeksBetween("2026-02-09", "2026-05-29")).toBe(16);
    expect(weeksBetween("2026-09-21", "2026-09-21")).toBe(1);
    expect(weeksBetween("2026-09-21", "2026-09-01")).toBe(1);
    expect(weeksBetween("2020-01-01", "2030-01-01")).toBe(60);
  });
});

describe("sidebar Users entry", () => {
  it("opens the full user screen, not the old settings tab", () => {
    const items = ALL_NAV_ITEMS;
    const users = items.find((i) => i.labelKey === "nav.users");
    expect(users?.href).toBe("/admin/users");
    expect(items.some((i) => i.href.includes("tab=users"))).toBe(false);
  });
});

function renderBanner() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale="tr">
        <MaintenanceBanner />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe("MaintenanceBanner (CRBS layout.php: every page)", () => {
  beforeEach(() => {
    nav.pathname = "/admin";
    org.data = { maintenance_mode: true, maintenance_message: "Bu akşam 22:00'de bakım var." };
  });

  it("shows the organisation's message on any page", () => {
    nav.pathname = "/my-bookings";
    renderBanner();
    expect(screen.getByTestId("shell-maintenance")).toHaveTextContent("Bakım modu açık. Bu akşam 22:00'de bakım var.");
  });

  it("falls back to the default text", () => {
    org.data = { maintenance_mode: true, maintenance_message: null };
    renderBanner();
    expect(screen.getByTestId("shell-maintenance")).toHaveTextContent("Bakım modu açık.");
  });

  it("stays out of /bookings (its own 503 screen or bypass notice) and when maintenance is off", () => {
    nav.pathname = "/bookings";
    const { unmount } = renderBanner();
    expect(screen.queryByTestId("shell-maintenance")).toBeNull();
    unmount();
    nav.pathname = "/admin";
    org.data = { maintenance_mode: false };
    renderBanner();
    expect(screen.queryByTestId("shell-maintenance")).toBeNull();
  });
});

/* ------------------------------------------------------------- IA lane B: six Kurulum sections (ia-simplify §3.3) */
import { translate, type MessageKey } from "@/lib/i18n";
import { ADMIN_GROUPS, ADMIN_INDEX_PERMISSIONS, ADMIN_SECTIONS, SETUP_PERMISSIONS, routeRequirement } from "@/lib/permissions";
import { ALL_SETUP_SECTIONS, groupSetupSections, setupSectionFor, setupSectionsFor } from "./wave1-sections";

/** every tab of the old strip (spec §1.2) plus the two pages that were sidebar-only */
const FORMER_TABS = [
  "/admin/users", "/admin/roles", "/admin/departments", "/admin/rooms", "/admin/access", "/admin/approval-rules", "/admin/booking-rules",
  "/admin/sessions", "/admin/holidays", "/admin/schedules", "/admin/weeks", "/admin/conflicts", "/admin/settings", "/admin/authentication",
  "/admin/email", "/admin/ai", "/admin/ops", "/admin/catalog", "/admin/welcome", "/admin/audit", "/admin/kvkk", "/admin/integrations",
];
const ALL_PERMS = [...SETUP_PERMISSIONS, "planning.view", "planning.edit", "planning.admin", "audit.view", "system.export_bookings"];

describe("Kurulum sections (ia-simplify §3.3)", () => {
  it("has at most six sections and every former tab sits in exactly one of them", () => {
    expect(ADMIN_GROUPS.length).toBeLessThanOrEqual(6);
    const hrefs = ALL_SETUP_SECTIONS.map((s) => s.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    for (const href of FORMER_TABS) expect(hrefs, href).toContain(href);
    for (const s of ALL_SETUP_SECTIONS) expect(ADMIN_GROUPS).toContain(s.group);
  });

  it("orders the pages as the spec table (people first, audit last) and groups them without empties", () => {
    const groups = groupSetupSections(setupSectionsFor(ALL_PERMS));
    expect(groups.map((g) => g.id)).toEqual(["people", "rooms", "calendar", "planning", "organisation", "system"]);
    expect(groups[0]!.items.map((s) => s.id)).toEqual(["users", "roles", "departments", "access", "authentication"]);
    expect(groups[1]!.items.map((s) => s.id)).toEqual(["rooms", "approval-rules", "booking-rules", "conflicts"]);
    expect(groups[2]!.items.map((s) => s.id)).toEqual(["sessions", "holidays", "schedules", "weeks"]);
    expect(groups[5]!.items.map((s) => s.id)).toEqual(["ai", "integrations", "ops", "audit"]);
  });

  it("a limited admin (setup.users) sees only the sections holding a page they may open", () => {
    const groups = groupSetupSections(setupSectionsFor(["setup.users"]));
    expect(groups.map((g) => g.id)).toEqual(["people", "organisation"]);
    expect(groups.flatMap((g) => g.items.map((s) => s.id))).toEqual(["users", "access", "kvkk"]);
    // the index opens for them (it lists only theirs); a user with no setup page at all stays out
    expect(ADMIN_INDEX_PERMISSIONS).toContain("setup.users");
    expect(ADMIN_INDEX_PERMISSIONS).toContain("audit.view");
    expect(ADMIN_INDEX_PERMISSIONS).not.toContain("book_single.create");
    expect(routeRequirement("/admin")).toBe(ADMIN_INDEX_PERMISSIONS);
  });

  it("finds the section of a page and its sub-paths; the integrations gallery keeps the sidebar's guard", () => {
    expect(setupSectionFor("/admin/holidays")?.group).toBe("calendar");
    expect(setupSectionFor("/admin/users/12")?.id).toBe("users");
    expect(setupSectionFor("/admin")).toBeUndefined();
    // IA lane C: Planlama ayarları is a page of the Planlama section (its cards are ⌘K rows)
    expect(setupSectionFor("/admin/planning")?.group).toBe("planning");
    expect(setupSectionFor("/admin/planning")?.cardAnchors?.map((c) => c.id)).toEqual(["solver", "relaxation", "slot-display", "learning", "import"]);
    expect(routeRequirement("/admin/integrations")).toEqual(["setup.settings", "planning.admin"]);
    // CRBS parity: the requirements of the old pages are unchanged
    expect(ADMIN_SECTIONS.find((s) => s.id === "weeks")?.permission).toEqual(["setup.timetable_weeks", "planning.edit"]);
  });

  it("names every section, the search and the fold in TR and EN", () => {
    const keys: MessageKey[] = [
      ...ADMIN_GROUPS.map((g) => `crbs.admin.group.${g}` as MessageKey),
      "crbs.admin.lead", "crbs.admin.search", "crbs.admin.searchEmpty", "crbs.admin.searchCount", "crbs.admin.searchClear",
      "crbs.admin.advanced", "crbs.admin.advancedHint", "crbs.admin.crumb", "crbs.admin.sectionPages", "crbs.admin.page",
    ];
    for (const k of keys) {
      const tr = translate("tr", k, { n: 2 });
      const en = translate("en", k, { n: 2 });
      expect(tr, k).not.toBe(k);
      expect(en, k).not.toBe(k);
      expect(tr, k).not.toMatch(/\.$/);
    }
    expect(translate("tr", "crbs.admin.group.people")).toBe("Kişiler ve erişim");
    expect(translate("en", "crbs.admin.group.system")).toBe("System");
    expect(translate("en", "crbs.admin.searchCount", { n: 1 })).toBe("1 result");
  });
});
