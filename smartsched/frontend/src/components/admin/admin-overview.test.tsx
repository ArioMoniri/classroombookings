/** IA lane B (ia-simplify §3.3, §4.2): the /admin index and the gate's crumb + section rail. */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { SETUP_PERMISSIONS } from "@/lib/permissions";

const nav = vi.hoisted(() => ({ pathname: "/admin", push: vi.fn() }));
const state = vi.hoisted(() => ({ perms: [] as string[], loading: false, userId: 7 as number | undefined }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname, useRouter: () => ({ push: nav.push, replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/permissions", async (orig) => ({
  ...(await orig<typeof import("@/lib/permissions")>()),
  usePermissions: () => ({ perms: state.perms, loading: state.loading, can: (p: string | readonly string[] | null | undefined) => (p == null ? true : (typeof p === "string" ? [p] : p).some((x) => state.perms.includes(x))), canAll: () => true, userId: state.userId, departmentId: null }),
}));
vi.mock("@/lib/api/crbs", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/crbs")>()),
  useSetupStatus: () => ({ data: { checks: { organisation_name: true, bookable_rooms: 3, room_groups: 1, schedules: 1, terms: 1, holidays: 0, timetable_weeks: 0, smtp_configured: false } }, isLoading: false }),
  useSetupRequirements: (enabled: boolean) => ({ data: undefined, isLoading: enabled, isError: false, isFetching: enabled, refetch: vi.fn() }),
  useAppVersion: () => ({ data: "2.3.1" }),
}));
vi.mock("@/components/bookings/use-booking-format", () => ({ useProfileLanguage: () => undefined }));
vi.mock("./booking-weekly", () => ({ BookingWeekly: () => null }));

import { AdminGate } from "./admin-gate";
import { AdminOverview, advancedStorageKey, groupsStorageKey } from "./admin-overview";

const ALL = [...SETUP_PERMISSIONS, "planning.view", "planning.edit", "planning.admin", "audit.view", "system.export_bookings"];
const ui = (node: React.ReactNode) => render(<I18nProvider initialLocale="tr">{node}</I18nProvider>);
/** jsdom: every media query is false (a phone / tablet); `desktop` answers "(min-width: 1280px)" with true */
function viewport(desktop: boolean) {
  vi.spyOn(window, "matchMedia").mockImplementation((q: string) => ({ matches: desktop && q.includes("1280"), media: q, onchange: null, addListener: () => undefined, removeListener: () => undefined, addEventListener: () => undefined, removeEventListener: () => undefined, dispatchEvent: () => false }) as MediaQueryList);
}

beforeEach(() => {
  nav.pathname = "/admin";
  nav.push.mockReset();
  state.perms = ALL;
  state.loading = false;
  state.userId = 7;
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("AdminOverview", () => {
  it("renders six labelled sections with two-line rows for an admin, only the permitted ones for a limited admin", () => {
    const { unmount } = ui(<AdminOverview />);
    const sections = within(screen.getByTestId("setup-sections")).getAllByRole("region");
    expect(sections).toHaveLength(6);
    for (const s of sections) expect(s).toHaveAttribute("aria-labelledby");
    expect(sections.map((s) => s.id)).toEqual(["grp-people", "grp-rooms", "grp-calendar", "grp-planning", "grp-organisation", "grp-system"]);
    // the tour anchors of the three groups the admin tour visits are kept (WG-05)
    expect(screen.getByTestId("setup-section-people")).toHaveAttribute("data-tour", "admin-group-users");
    expect(screen.getByTestId("setup-section-calendar")).toHaveAttribute("data-tour", "admin-group-timetable");
    // ENH R4 #104: below 1280 px the groups start collapsed; the header opens its rows
    fireEvent.click(screen.getByTestId("setup-group-calendar"));
    const holidays = screen.getByTestId("setup-row-holidays");
    expect(holidays).toHaveAttribute("href", "/admin/holidays");
    expect(holidays).toHaveTextContent("Tatiller");
    expect(holidays.querySelectorAll("span.block")).toHaveLength(2);
    // the readiness checklist is unchanged (links to the setup pages)
    const checklist = screen.getByRole("region", { name: /Rezervasyona hazırlık/ });
    expect(within(checklist).getAllByRole("link")).toHaveLength(8);
    expect(within(checklist).getAllByRole("link")[5]).toHaveAttribute("href", "/admin/holidays");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Kurulum");
    unmount();
    state.perms = ["setup.users"];
    ui(<AdminOverview />);
    const limited = within(screen.getByTestId("setup-sections")).getAllByRole("region");
    expect(limited.map((s) => s.id)).toEqual(["grp-people", "grp-organisation"]);
    expect(screen.queryByTestId("setup-row-ai")).toBeNull();
  });

  it("'tatil' leaves one row; the checklist and the fold step aside while searching; an unmatched query says so", () => {
    ui(<AdminOverview />);
    const input = screen.getByRole("searchbox", { name: "Ayarlarda ara" });
    fireEvent.change(input, { target: { value: "tatıl" } });
    expect(screen.getAllByTestId(/^setup-row-/)).toHaveLength(1);
    expect(screen.getByTestId("setup-row-holidays")).toBeInTheDocument();
    expect(screen.getByTestId("setup-search-count")).toHaveTextContent("1 sonuç");
    expect(screen.queryByTestId("admin-advanced")).toBeNull();
    fireEvent.change(input, { target: { value: "yok böyle bir şey" } });
    expect(screen.getByTestId("setup-search-empty")).toHaveTextContent("Eşleşen ayar yok");
    fireEvent.change(input, { target: { value: "" } });
    expect(screen.queryAllByTestId(/^setup-row-/)).toHaveLength(0);
    fireEvent.click(screen.getByTestId("setup-show-all"));
    expect(screen.getAllByTestId(/^setup-row-/).length).toBeGreaterThan(20);
    expect(screen.getByTestId("admin-advanced")).toBeInTheDocument();
  });

  it("'Gelişmiş' is closed by default, holds the server checks, export and version, and remembers the choice per user", () => {
    const { unmount } = ui(<AdminOverview />);
    const details = screen.getByTestId("admin-advanced") as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(details.querySelector("summary")?.className).toContain("min-h-11");
    expect(within(details).getByTestId("setup-requirements-loading")).toBeInTheDocument();
    expect(within(details).getByTestId("admin-export")).toHaveAttribute("href", "/my-bookings#export-title");
    expect(within(details).getByTestId("admin-version")).toHaveTextContent("Sürüm 2.3.1");
    // the user opens it: stored for them only
    details.open = true;
    fireEvent(details, new Event("toggle"));
    expect(window.localStorage.getItem(advancedStorageKey(7))).toBe("1");
    expect(window.localStorage.getItem(advancedStorageKey(8))).toBeNull();
    unmount();
    ui(<AdminOverview />);
    expect((screen.getByTestId("admin-advanced") as HTMLDetailsElement).open).toBe(true);
    // a blocked storage never throws
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    const d2 = screen.getByTestId("admin-advanced") as HTMLDetailsElement;
    d2.open = false;
    expect(() => fireEvent(d2, new Event("toggle"))).not.toThrow();
    spy.mockRestore();
  });

  // ENH R4 #104: progressive disclosure
  it("on a phone the first screen shows the checklist and six 44 px group headers with counts, no rows until a header is tapped; the choice is remembered per user", () => {
    const { unmount } = ui(<AdminOverview />);
    expect(screen.getByRole("region", { name: /Rezervasyona hazırlık/ })).toBeInTheDocument();
    const headers = screen.getAllByTestId(/^setup-group-/);
    expect(headers).toHaveLength(6);
    expect(screen.queryAllByTestId(/^setup-row-/)).toHaveLength(0);
    for (const h of headers) {
      expect(h).toHaveAttribute("aria-expanded", "false");
      expect(h.className).toContain("min-h-11");
    }
    const people = screen.getByTestId("setup-group-people");
    expect(people).toHaveAttribute("aria-controls", "grp-people-list");
    expect(people).toHaveTextContent("Kişiler ve erişim");
    expect(people).toHaveTextContent("5");
    expect(screen.getByTestId("setup-section-people")).toHaveAccessibleName("Kişiler ve erişim");
    fireEvent.click(people);
    expect(people).toHaveAttribute("aria-expanded", "true");
    expect(within(screen.getByTestId("setup-section-people")).getAllByTestId(/^setup-row-/)).toHaveLength(5);
    expect(screen.queryByTestId("setup-row-holidays")).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(groupsStorageKey(7)) ?? "{}")).toEqual({ people: true });
    unmount();
    ui(<AdminOverview />);
    expect(screen.getByTestId("setup-group-people")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("setup-group-rooms")).toHaveAttribute("aria-expanded", "false");
    // "Tümünü göster (23)" opens every group and steps aside once nothing is collapsed
    const all = screen.getByTestId("setup-show-all");
    expect(all).toHaveTextContent(/Tümünü göster \(\d+\)/);
    fireEvent.click(all);
    expect(screen.getAllByTestId(/^setup-row-/).length).toBeGreaterThan(20);
    expect(screen.queryByTestId("setup-show-all")).toBeNull();
    // the search ignores the collapse
    fireEvent.click(screen.getByTestId("setup-group-calendar"));
    expect(screen.queryByTestId("setup-row-holidays")).toBeNull();
    fireEvent.change(screen.getByRole("searchbox", { name: "Ayarlarda ara" }), { target: { value: "tatil" } });
    expect(screen.getByTestId("setup-row-holidays")).toBeInTheDocument();
    expect(screen.queryAllByTestId(/^setup-group-/)).toHaveLength(0);
  });

  it("on a desktop only the groups with an open checklist step start expanded (holidays, weeks → Takvim; SMTP → Kurum)", () => {
    viewport(true);
    ui(<AdminOverview />);
    const open = screen.getAllByTestId(/^setup-group-/).filter((h) => h.getAttribute("aria-expanded") === "true").map((h) => h.getAttribute("data-testid"));
    expect(open).toEqual(["setup-group-calendar", "setup-group-organisation"]);
    expect(screen.getByTestId("setup-row-holidays")).toBeInTheDocument();
    expect(screen.queryByTestId("setup-row-users")).toBeNull();
    // a remembered choice wins over the default
    fireEvent.click(screen.getByTestId("setup-group-calendar"));
    expect(screen.getByTestId("setup-group-calendar")).toHaveAttribute("aria-expanded", "false");
    expect(JSON.parse(window.localStorage.getItem(groupsStorageKey(7)) ?? "{}")).toEqual({ calendar: false });
  });

  it("keeps the CLS placeholder while the permissions load", () => {
    state.loading = true;
    ui(<AdminOverview />);
    expect(screen.getByTestId("admin-overview-loading").className).toContain("min-h-[80dvh]");
  });
});

describe("AdminGate: crumb + section rail instead of the tab strip", () => {
  it("on /admin/holidays: no 'Kurulum' strip, the calendar pages in the rail with the current one marked, a select below xl", () => {
    nav.pathname = "/admin/holidays";
    ui(
      <AdminGate>
        <p>page</p>
      </AdminGate>,
    );
    expect(screen.queryByRole("navigation", { name: "Kurulum" })).toBeNull();
    const rail = screen.getByTestId("section-rail");
    const links = within(rail).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["Kurulum", "Takvim", "Dönemler", "Tatiller", "Ders saatleri", "Ders haftaları"]);
    expect(within(rail).getByTestId("rail-holidays")).toHaveAttribute("aria-current", "page");
    expect(within(rail).getByTestId("rail-sessions")).not.toHaveAttribute("aria-current");
    expect(within(rail).getByTestId("rail-holidays").className).toContain("pointer-coarse:min-h-11");
    const select = screen.getByTestId("admin-section-select") as HTMLSelectElement;
    expect(select.value).toBe("/admin/holidays");
    expect([...select.options].map((o) => o.textContent)).toEqual(["Dönemler", "Tatiller", "Ders saatleri", "Ders haftaları"]);
    fireEvent.change(select, { target: { value: "/admin/weeks" } });
    expect(nav.push).toHaveBeenCalledWith("/admin/weeks");
    expect(screen.getByText("page")).toBeInTheDocument();
  });

  it("the rail lists only the pages the user may open; the index and unknown pages get no rail", () => {
    nav.pathname = "/admin/users";
    state.perms = ["setup.users"];
    const { unmount } = ui(
      <AdminGate>
        <p>users</p>
      </AdminGate>,
    );
    const rail = screen.getByTestId("section-rail");
    expect(within(rail).getAllByRole("link").map((l) => l.textContent)).toEqual(["Kurulum", "Kişiler ve erişim", "Kullanıcılar", "Erişim denetimi"]);
    unmount();
    nav.pathname = "/admin";
    state.perms = ALL;
    ui(
      <AdminGate>
        <p>index</p>
      </AdminGate>,
    );
    expect(screen.queryByTestId("section-rail")).toBeNull();
    expect(screen.getByText("index")).toBeInTheDocument();
  });

  it("a planning administrator without setup rights opens the index (it lists their pages only)", () => {
    nav.pathname = "/admin";
    state.perms = ["planning.admin"];
    ui(
      <AdminGate>
        <AdminOverview />
      </AdminGate>,
    );
    expect(screen.queryByText("Bu sayfaya erişiminiz yok")).toBeNull();
    const sections = within(screen.getByTestId("setup-sections")).getAllByRole("region");
    // Planlama ayarları (lane C) takes planning.admin too, so the Planlama section appears
    expect(sections.map((s) => s.id)).toEqual(["grp-planning", "grp-organisation", "grp-system"]);
  });
});
