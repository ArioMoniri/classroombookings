/** Term report: one row per building, its rooms on demand, the same figures as a CSV download. */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import type { TermReportData } from "@/lib/api/utilisation-report";

const hours = { open: 1000, classes: 300, booked: 50, used: 340, empty: 660, empty_day: 250, pct: 34 };
const data: TermReportData = {
  term_id: 7,
  term_code: "T-1",
  term_name: "Term 1",
  weeks: [1, 2],
  days: 10,
  total: { rooms: 1, ...hours },
  buildings: [{ building: "A", label: { tr: "A blok", en: "Building A" }, ...hours, rooms: [{ room_id: 1, code: "A101", name: "A 101", seats: 60, ...hours }] }],
  notes: [],
  definitions: { attendance: { tr: "Yoklama tutulmuyor.", en: "Attendance is not recorded." } },
  empty: false,
};
const q = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/lib/api/utilisation-report", async (orig) => ({ ...(await orig<typeof import("@/lib/api/utilisation-report")>()), useTermReport: () => q.value }));

import { TermReport } from "./term-report";

const show = (locale: "tr" | "en" = "en") =>
  render(
    <I18nProvider initialLocale={locale}>
      <TermReport termId={7} />
    </I18nProvider>,
  );

beforeEach(() => {
  q.value = { data, isLoading: false };
});

describe("TermReport", () => {
  it("says how much is used and empty, and opens a building's rooms", async () => {
    show();
    expect(screen.getByTestId("term-report-summary")).toHaveTextContent("34% of the open room hours are used; 660 hours are empty.");
    expect(screen.getByTestId("term-report-csv")).toHaveAttribute("href", expect.stringContaining("/analytics/utilisation?term_id=7&format=csv"));
    expect(screen.queryByTestId("report-room")).toBeNull();
    const b = screen.getByRole("button", { name: "Show the rooms of Building A" });
    await userEvent.click(b);
    expect(screen.getByTestId("report-room")).toHaveTextContent("A 101");
    expect(screen.getByRole("button", { name: "Hide the rooms of Building A" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Attendance is not recorded.")).toBeInTheDocument();
  });

  it("offers no table and no download for a term without placements", () => {
    q.value = { data: { ...data, empty: true }, isLoading: false };
    show("tr");
    expect(screen.getByTestId("term-report-summary")).toHaveTextContent("Bu dönemde henüz ders, sınav veya rezervasyon yok.");
    expect(screen.queryByTestId("term-report-csv")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
  });
});
