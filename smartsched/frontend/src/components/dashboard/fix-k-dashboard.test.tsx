// E2EB-F08 (FIX-K): with no schedule yet, "Çizelge oluştur" is a button-sized link, 44 px tall on touch.
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import type { DashboardSummary } from "@/lib/api/schemas";
import { HeroStatus, QuietNumbers } from "./dashboard-view";

describe("dashboard hero without a plan", () => {
  it("offers 'Çizelge oluştur' as a button-sized link with a 44 px touch height", () => {
    render(
      <I18nProvider initialLocale="tr">
        <HeroStatus plan={undefined} />
      </I18nProvider>,
    );
    const link = screen.getByTestId("dashboard-make-plan");
    expect(link).toHaveAttribute("href", "/generate");
    expect(link.className).toContain("pointer-coarse:min-h-11");
    expect(link.className).toContain("h-(--control-h-md)");
  });
});

describe("the numbers against the previously published run", () => {
  const d = { requests_needs_review: 0, requests_total: 9, sections_total: 4, rooms_bookable: 3, rooms_total: 5, conflicts: 2 };
  const show = (since_previous: DashboardSummary["since_previous"]) =>
    render(
      <I18nProvider initialLocale="tr">
        <QuietNumbers d={{ ...d, since_previous } as DashboardSummary} />
      </I18nProvider>,
    );

  it("says how many conflicts fewer, and with which run it compares", () => {
    show({ run_id: 12, conflicts: -3, utilisation: 0.02 });
    expect(screen.getByTestId("since-previous")).toHaveTextContent("▼ 3 az · önceki yayına (#12) göre");
  });

  it("shows nothing when no run was published before", () => {
    show(null);
    expect(screen.queryByTestId("since-previous")).toBeNull();
  });
});
