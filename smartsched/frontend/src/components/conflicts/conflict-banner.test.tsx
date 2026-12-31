/** #443: the banner speaks of the published timetable, so a plan born as a forced-edit draft is not called a draft. */
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { runName } from "@/lib/run-name";

const api = vi.hoisted(() => ({ label: "" }));
vi.mock("@/lib/use-hydrated", () => ({ useHydrated: () => true }));
vi.mock("@/lib/api/shell-extra", () => ({ usePermissions: () => ({ can: () => true }) }));
vi.mock("@/lib/api/booking-conflicts", () => ({
  useConflictSummary: () => ({ data: { runs: [{ run_id: 40, open: 1, label: api.label, message_tr: "Yayınlanan programla çakışan 1 rezervasyon (0 seri) · Çöz", message_en: "1 booking (0 series) overlaps the published timetable · Resolve" }] } }),
}));
import { ConflictBanner } from "./conflict-banner";

const show = (locale: "tr" | "en") =>
  render(
    <I18nProvider initialLocale={locale}>
      <ConflictBanner />
    </I18nProvider>,
  );

describe.each(["Taslak: yayındaki plan #12 için zorunlu düzenleme", "#12 planında zorunlu düzenleme"])("the banner for %s", (label) => {
  beforeEach(() => void (api.label = label));
  it("names the forced edit in Turkish", () => {
    show("tr");
    expect(screen.getByTestId("conflict-banner")).toHaveTextContent("#12 planında zorunlu düzenleme");
    expect(screen.getByTestId("conflict-banner")).not.toHaveTextContent("Taslak");
  });
  it("and in English", () => {
    show("en");
    expect(screen.getByTestId("conflict-banner")).toHaveTextContent("Forced edit of plan #12");
  });
});

it("a name somebody typed stays as it is", () => {
  expect(runName("Taslak: güz denemesi", ((k: string) => k) as never)).toBe("Taslak: güz denemesi");
});
