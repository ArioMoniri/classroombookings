/**
 * Flow loop round 11, small findings on the set-up screens: features as cards on a phone (#289), no internal names
 * (#290), 44 px breadcrumb links on touch (#292). jsdom has no layout: class contracts, like loop-r2-laneF.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import tr from "../../../messages/tr.json";

const phone = vi.hoisted(() => ({ value: false }));
const data = vi.hoisted(() => ({
  features: [
    { id: 1, name: "Projeksiyon", kind: "BOOLEAN", options: [], unit: null, solver_tag: null, category: "av", icon: "projector", filterable: true, public: true, pos: 0 },
    { id: 2, name: "Bilgisayar", kind: "NUMBER", options: [], unit: "adet", solver_tag: "PC", category: "lab", icon: null, filterable: true, public: false, pos: 1 },
  ],
  rooms: [{ id: 7, code: "A101", display_name: "A 101", room_group: "A Blok", fields: { "1": true, "2": 20 } }],
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/admin/rooms", useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/bookings/use-is-phone", () => ({ useIsPhone: () => phone.value, useIsCompact: () => phone.value }));
vi.mock("@/lib/api/crbs", async (orig) => ({ ...(await orig<typeof import("@/lib/api/crbs")>()), useAdminRooms: () => ({ data: data.rooms, isLoading: false }) }));
vi.mock("@/lib/api/wave1", async (orig) => ({ ...(await orig<typeof import("@/lib/api/wave1")>()), useFeatures: () => ({ data: data.features, isLoading: false, isError: false }) }));

import { wave1 } from "@/lib/api/wave1";
import { FeaturesTab } from "./features-admin";
import { IconPicker, ICONS } from "./icons";
import { GROUP_KEYS } from "./roles-admin";
import { SectionRail } from "./section-rail";
import { ALL_SETUP_SECTIONS } from "./wave1-sections";

const wrap = (ui: ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale="tr">{ui}</I18nProvider>
    </QueryClientProvider>,
  );
afterEach(() => void (phone.value = false));

describe("features on a phone (#289, M-07)", () => {
  it("are cards: name, type and tag in sight, 44 px actions; no table", () => {
    phone.value = true;
    wrap(<FeaturesTab />);
    expect(document.querySelector("table")).toBeNull();
    expect(screen.getByTestId("feature-card-2")).toHaveTextContent("BilgisayarSayı (adet) · PC");
    expect(screen.getByRole("button", { name: "Projeksiyon düzenle" })).toHaveClass("pointer-coarse:size-11");
  });
  it("show one room's values at a time, each with its name, and take a change", () => {
    phone.value = true;
    wrap(<FeaturesTab />);
    const card = screen.getByTestId("values-card-A101");
    expect(card).toHaveTextContent("A 101Projeksiyon, 20");
    expect(screen.queryByRole("checkbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "A 101 özellikleri" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "A 101, Projeksiyon" }));
    expect(card).toHaveAttribute("data-dirty", "true");
    expect(screen.getByTestId("feature-values-save")).toBeEnabled();
  });
  it("stay tables on wider screens", () => {
    wrap(<FeaturesTab />);
    expect(screen.getByTestId("features-table")).toBeInTheDocument();
    expect(screen.queryByTestId("features-cards")).toBeNull();
  });
});

describe("words, not internal names (#290)", () => {
  it("every permission group of the server has a heading", () => {
    // app.services.bookings_perms: perm_group of PERMISSION_NAMES
    for (const g of ["ai", "approvals", "audit", "book_recur", "book_single", "bookings", "calendar", "planning", "room", "rooms", "setup", "system"]) expect(GROUP_KEYS[g], g).toBeTruthy();
  });
  it("every icon choice has a Turkish name", () => {
    const words = (tr as unknown as { crbs: { icons: { name: Record<string, string> } } }).crbs.icons.name;
    expect(Object.keys(words).sort()).toEqual(Object.keys(ICONS).sort());
    wrap(<IconPicker value={null} onChange={() => undefined} />);
    expect(screen.getByRole("radio", { name: "Projeksiyon" })).toHaveAttribute("title", "Projeksiyon");
    expect(screen.queryByRole("radio", { name: "projector" })).toBeNull();
  });
});

describe("breadcrumb on touch (#292, M-02)", () => {
  it("links are 44 px high and the page does not move down", () => {
    const s = ALL_SETUP_SECTIONS.find((x) => x.href === "/admin/rooms")!;
    wrap(<SectionRail current={s} pages={[s]} pathname="/admin/rooms" />);
    for (const nav of screen.getAllByTestId("admin-crumb")) {
      // glisse last pass: no further than the top bar above and the select below, which took 8 of the 44 px
      expect(nav).toHaveClass("pointer-coarse:-mt-3", "pointer-coarse:-mb-2");
      for (const a of nav.querySelectorAll("a")) expect(a).toHaveClass("pointer-coarse:min-h-11");
    }
  });
});

describe("set-up friction (#291)", () => {
  it("the starter catalogue names what it adds and asks first", async () => {
    vi.spyOn(wave1.features, "templateNames").mockResolvedValue(["Akıllı tahta", "Mikrofon"]);
    const add = vi.spyOn(wave1.features, "template").mockResolvedValue([]);
    wrap(<FeaturesTab />);
    fireEvent.click(screen.getByTestId("features-starter"));
    const ask = await screen.findByRole("alertdialog");
    expect(ask).toHaveTextContent("2 hazır özellik eklenir: Akıllı tahta, Mikrofon.");
    expect(add).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Ekle" }));
    await waitFor(() => expect(add).toHaveBeenCalledOnce());
  });
});
