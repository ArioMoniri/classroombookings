/** FLT R4 #102 (MOBILE.md M-02): the heat-map day cells are links; on a coarse pointer they grow to 44 × 44. */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { DashboardSummary } from "@/lib/api/schemas";
import { I18nProvider } from "@/lib/i18n/provider";
import { UtilisationHeatmap } from "./utilisation-heatmap";

const data = {
  term: { id: 1, code: "2026-BAHAR", name: "Bahar 2026" },
  current_week: 3,
  rooms_total: 10,
  rooms_bookable: 10,
  sections_total: 0,
  requests_total: 0,
  requests_needs_review: 0,
  utilisation: 0.3,
  utilisation_by_building: [{ building: "A", utilisation: 0.3, rooms: 10 }],
  peak_hours: [],
  utilisation_building_day: [{ building: "A", day: 1, utilisation: 0.3 }],
  utilisation_building_period: [],
  conflicts: 0,
  last_runs: [],
} as unknown as DashboardSummary;

describe("utilisation heat map cells (FLT R4 #102)", () => {
  it("day-mode cells are 44 px on touch and keep their 40 × 32 desktop size", () => {
    render(
      <I18nProvider initialLocale="tr">
        <UtilisationHeatmap data={data} week={3} />
      </I18nProvider>,
    );
    const cell = screen.getByRole("link", { name: "A · Pazartesi · 30%" });
    expect(cell).toHaveAttribute("href", "/timetable?day=1&building=A");
    expect(cell.className).toContain("h-8");
    expect(cell.className).toContain("w-10");
    expect(cell.className).toContain("pointer-coarse:h-11");
    expect(cell.className).toContain("pointer-coarse:w-11");
    // the table scrolls sideways inside its card when seven 44 px cells do not fit (M-07), the page never does
    expect(cell.closest("table")?.parentElement?.className).toContain("overflow-x-auto");
  });
});
