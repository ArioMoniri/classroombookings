/**
 * FL-R20-ADM-003: the administration screens while every answer is still on its way (measured on a phone: CLS 0.2-0.9).
 * The page's title and the first card's own heading are there; everything that a growing card would push is held back.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { HELD_BACK } from "@/components/common/settle-stack";
import { I18nProvider } from "@/lib/i18n/provider";

vi.mock("@/lib/i18n/server", () => ({ localizedTitle: () => () => ({}) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/admin", useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
const perms = vi.hoisted(() => () => ({ loading: false, perms: ["planning.admin", "planning.view", "setup.settings", "setup.authentication"], can: () => true, canAll: () => true, userId: 1, departmentId: null }));
vi.mock("@/lib/permissions", async (orig) => ({ ...(await orig<typeof import("@/lib/permissions")>()), usePermissions: perms }));
vi.mock("@/lib/api/shell-extra", async (orig) => ({ ...(await orig<typeof import("@/lib/api/shell-extra")>()), usePermissions: perms }));
const room = vi.hoisted(() => ({ id: 1, code: "D-101", display_name: "D-101", building_code: "D", floor: 1, capacity: 60, exam_capacity: 30, is_bookable: true, photo_url: null, notes: null, tags: [], attributes: [] }));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/client")>()),
  // the room itself is known, every other answer is still on its way
  request: (path: string) => (path === "/rooms/1" ? Promise.resolve(room) : new Promise(() => {})),
}));

import SchedulesPage from "@/app/(app)/admin/schedules/page";
import { AiAdmin } from "./admin/ai/ai-admin";
import { EmailSettingsView } from "./admin/email-settings";
import { LdapSettingsView } from "./admin/ldap-settings";
import { PlanningSettings } from "./admin/planning-settings";
import { LearningMemoryPanel } from "./learning/learning-memory-panel";
import { RoomDetail } from "./rooms/room-detail";

function show(ui: ReactNode) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="en">{ui}</I18nProvider>
    </QueryClientProvider>,
  ).container;
}
const held = (el: Element | null) => {
  expect(el).not.toBeNull();
  return el!.closest(HELD_BACK) !== null;
};

describe("administration screens while their queries run", () => {
  it("/admin/planning: the solver card with its heading; the policy, slot display, learning and advanced parts wait", () => {
    const c = show(<PlanningSettings />);
    expect(held(screen.getByRole("heading", { level: 1 }))).toBe(false);
    expect(held(screen.getByTestId("solver-loading"))).toBe(false);
    expect(screen.getByTestId("solver-loading")).toHaveTextContent("Solver");
    for (const id of ["#relaxation", "#slot-display", "#learning", "#import"]) expect(held(c.querySelector(id))).toBe(true);
  });

  it("/admin/schedules: no 'no schedule' line while the schedules load; the period times wait", () => {
    const c = show(<SchedulesPage />);
    expect(held(screen.getByRole("heading", { level: 1 }))).toBe(false);
    expect(screen.getByTestId("schedule-loading")).toBeInTheDocument();
    expect(c).not.toHaveTextContent("No schedules yet");
    expect(held(c.querySelector("form"))).toBe(true);
    expect(held(screen.getByTestId("period-grid-loading"))).toBe(true);
  });

  it("/admin/ai: the readiness card first; no key form that a stored key then replaces", () => {
    show(<AiAdmin />);
    expect(held(screen.getByTestId("ai-tab-overview"))).toBe(false);
    expect(screen.getByTestId("ai-destination-loading")).toBeInTheDocument();
    expect(screen.queryByTestId("save-key")).toBeNull();
    expect(screen.getByTestId("ai-key-loading")).toHaveAttribute("id", "ai-key");
    expect(held(screen.getByTestId("ai-key-loading"))).toBe(true);
    expect(held(screen.getByTestId("ai-overview-loading"))).toBe(true);
  });

  it("/admin/authentication: the directory settings first; identity, policy and contact wait", () => {
    const c = show(<LdapSettingsView />);
    expect(held(screen.getByTestId("ldap-loading"))).toBe(false);
    for (const id of ["#sso", "#signin-security", "#security-contact"]) expect(held(c.querySelector(id))).toBe(true);
  });

  it("/admin/email: the server setup first; the notification cards wait", () => {
    const c = show(<EmailSettingsView />);
    expect(held(screen.getByTestId("mail-loading"))).toBe(false);
    for (const id of ["#mail-notices", "#channels"]) expect(held(c.querySelector(id))).toBe(true);
  });

  it("/moderation/learning: the summary first; versions, habits, resets and erasure wait", () => {
    const c = show(<LearningMemoryPanel heading="h1" />);
    expect(held(c.querySelector("#mem-summary"))).toBe(false);
    for (const id of ["#mem-versions", "#mem-habits", "#mem-reset", "#mem-resets", "#mem-erase"]) expect(held(c.querySelector(id))).toBe(true);
  });

  it("/rooms/1: the room and the week's heading first; below 1280 px the side column waits for the week", async () => {
    const c = show(<RoomDetail id={1} />);
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("D-101");
    expect(screen.getByTestId("room-week-loading")).toHaveTextContent("Weekly occupancy");
    expect(held(screen.getByTestId("room-week-loading"))).toBe(false);
    // side by side from xl on: the column is held by the outer stack's max-xl class only
    const side = c.querySelector("#free-finder")!.closest("[data-holding]")!;
    expect(side.parentElement).toHaveAttribute("data-holding");
    expect(side.parentElement!.className).toContain("max-xl:data-holding:");
    expect(c).not.toHaveTextContent("Pick a free slot");
  });
});
