/** FL-R13-ADM-002: the report names every class an imported board has no place for, not only the reason. */
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import * as adapt from "@/lib/api/adapters";
import { Diagnosis } from "@/lib/api/schemas";
import { I18nProvider } from "@/lib/i18n/provider";
import { DiagnosisCard } from "./diagnosis-card";
import { groupDiagnoses } from "./diagnosis-format";

it("lists the classes of a board reason, all of them on request", () => {
  const labels = Array.from({ length: 14 }, (_, i) => `BME ${101 + i}`);
  const raw = { code: "board_no_cell", severity: "error", message: "x", event_ids: labels.map((_, i) => i + 1), event_labels: labels, constraint_kinds: [], suggestions: [], text: { tr: "Ders kodu içe aktarılan panoda hiç geçmiyor.", en: "x" } };
  const d = Diagnosis.parse(adapt.diagnosis(raw, 0));
  expect(groupDiagnoses([d], "tr").map((g) => g.section)).toEqual(["unplaced"]);
  render(
    <I18nProvider initialLocale="tr">
      <DiagnosisCard d={d} section="unplaced" onApply={vi.fn()} applying={false} />
    </I18nProvider>,
  );
  expect(screen.getByTestId("diagnosis-classes")).toHaveTextContent("BME 101");
  expect(screen.getByTestId("diagnosis-classes")).not.toHaveTextContent("BME 114");
  fireEvent.click(screen.getByRole("button", { name: /Tümünü göster.*14|14/ }));
  expect(screen.getByTestId("diagnosis-classes")).toHaveTextContent("BME 114");
});
