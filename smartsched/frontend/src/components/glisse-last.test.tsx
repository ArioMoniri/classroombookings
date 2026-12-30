// Glisse last pass (2026-12): what the closing design look changed, pinned where jsdom can see it.
import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import { PageTitle } from "@/components/admin/kit";
import { BuildingBars } from "@/components/dashboard/dashboard-charts";
import { QuietNumbers } from "@/components/dashboard/dashboard-view";
import { currentHref } from "@/components/shell/sidebar";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import type { DashboardSummary } from "@/lib/api/schemas";
import { I18nProvider } from "@/lib/i18n/provider";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

const src = (file: string) => readFileSync(join(process.cwd(), "src", file), "utf8");
const css = src("components/ui/glisse/transitions.css");

describe("dialogs and side sheets are solid while they move", () => {
  const settle = css.slice(css.indexOf("solid while they move"), css.indexOf("Command palette: grows down"));

  it("on their first and last frames the material's own variables are the solid ones, without a filter", () => {
    const at = settle.slice(settle.indexOf(':is([data-slot="dialog-content"], [data-slot="sheet-content"]):is([data-starting-style], [data-ending-style])'));
    expect(at).toContain("--mat-thick: var(--mat-thick-solid)");
    expect(at).toContain("--mat-chrome: var(--mat-chrome-solid)");
    expect(at).toContain("--mat-thick-filter: none");
    expect(at).toContain("--mat-chrome-filter: none");
  });

  it("the glass arrives when the spring has ended, and no filter is ever interpolated", () => {
    const rules = settle.slice(settle.indexOf("@media"));
    for (const spring of ["glass-morph", "sheet"]) expect(rules).toContain(`-filter 0s allow-discrete var(--spring-${spring}-ms)`);
    expect(rules).not.toMatch(/backdrop-filter/); // it would wait as blur(0px), which costs as much as a blur
    // only transform (or translate / scale) and opacity take time
    const timed = [...rules.matchAll(/^\s*([\w-]+) var\(--(?:spring|dur)/gm)].map((m) => m[1]);
    expect(new Set(timed)).toEqual(new Set(["transform", "opacity", "translate", "scale"]));
  });
});

describe("one place, one number format, one surface", () => {
  it("Talepler is the current row on All classes, the page it opens", () => {
    const rows = ["/dashboard", "/requests", "/moderation", "/timetable"];
    expect(currentHref("/classes", "view=review", rows)).toBe("/requests");
    expect(currentHref("/requests", "", rows)).toBe("/requests");
    expect(currentHref("/moderation/12", "", rows)).toBe("/moderation");
  });

  it("the building bars write a percentage as Turkish does", () => {
    const d = { utilisation_by_building: [{ building: "A", utilisation: 0.28, rooms: 21 }] } as unknown as DashboardSummary;
    render(<I18nProvider initialLocale="tr"><BuildingBars data={d} /></I18nProvider>);
    expect(screen.getByText("%28")).toBeInTheDocument();
  });

  it("the four numbers sit two and two or in one row, never three and one", () => {
    const { container } = render(<I18nProvider initialLocale="tr"><QuietNumbers /></I18nProvider>);
    const dl = container.querySelector("dl")!;
    expect(dl.children).toHaveLength(4);
    expect(dl).toHaveClass("@min-[16rem]/kpi:grid-cols-2", "@min-[34rem]/kpi:grid-cols-4");
    expect(dl.parentElement).toHaveClass("@container/kpi");
  });

  it("the dark calendar and class rows are the card's grey", () => {
    const cal = src("components/timetable/calendar.css");
    expect(cal.slice(cal.indexOf(".dark {"))).toMatch(/--cal-canvas: var\(--mat-regular-solid\)/);
  });
});

describe("200 % text on a phone (glisse last pass 2)", () => {
  it("the bell's count is capped, so it never covers the bell", () => {
    const bell = src("components/notifications/notification-bell.tsx");
    expect(bell).toContain("min-w-[min(1rem,20px)]");
    expect(bell).toContain("leading-[min(1rem,20px)]");
  });

  it("a tab's badge stays in its own column in a narrow bar", () => {
    expect(src("components/shell/tab-bar.tsx")).toMatch(/BADGE_NARROW = "@max-\[18rem\]:right-0 .*@max-\[18rem\]:translate-x-0/);
  });

  it("the date chip gives its glyph's room to the date", () => {
    expect(src("components/bookings/date-picker.tsx")).toContain("max-[18rem]:hidden @max-[16rem]/controls:hidden");
    expect(src("components/bookings/bookings-view.tsx")).toContain('compact && "@container/controls"');
  });

  it("the floating actions fit one row: a 44 px target and the tab's short word", () => {
    expect(src("components/admin/kit.tsx")).toContain("max-[18rem]:[&_[data-slot=button]]:min-h-[44px]");
    expect(src("components/bookings/bookings-view.tsx")).toContain('<span className="hidden max-[18rem]:inline">{t("nav.tab.reserve")}</span>');
  });

  it("descriptions keep a line height that grows with the text", () => {
    for (const f of ["dialog", "sheet", "empty-state"]) expect(src(`components/ui/${f}.tsx`)).not.toMatch(/leading-\[\d+px\]/);
  });
});

describe("no page wider than the phone at 200 % text", () => {
  it("a button and a chip put a long label on a second line instead of widening the page", () => {
    render(<><Button>Düzenlemelerden ağırlık öner</Button><Chip>Birkaç dönemdir karşılanmayan</Chip></>);
    const wraps = ["max-[18rem]:h-auto", "max-[18rem]:whitespace-normal"];
    expect(screen.getByRole("button", { name: "Düzenlemelerden ağırlık öner" })).toHaveClass("max-[18rem]:max-w-full", ...wraps);
    expect(screen.getByRole("button", { name: "Birkaç dönemdir karşılanmayan" })).toHaveClass(...wraps);
  });

  it("an address under a page's title breaks where it must", () => {
    render(<PageTitle title="Profil" subtitle="a.t@example.edu" />);
    expect(screen.getByText("a.t@example.edu")).toHaveClass("[overflow-wrap:anywhere]");
  });
});
