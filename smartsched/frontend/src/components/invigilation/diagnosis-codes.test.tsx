/** #246 (FL-R8-ADM-007): every diagnosis the backend writes has a title in both languages; a code is never printed. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import en from "../../../messages/en.json";
import tr from "../../../messages/tr.json";
import type { Diagnosis } from "@/lib/api/invigilation";
import { I18nProvider } from "@/lib/i18n/provider";
import { DiagnosisList, KNOWN_CODES } from "./diagnosis-list";

const py = (f: string) => readFileSync(join(process.cwd(), "../backend/app", f), "utf8");
/** `"code": "x", "severity": …` (services) and `Diagnosis("x", "error" …)` (solver) */
const written = [
  ...[...py("services/invigilation.py").matchAll(/"code": "([a-z_]+)",\s*"severity"/g)].map((m) => m[1]!),
  ...[...py("services/invigilation.py").matchAll(/d\.code == "([a-z_]+)"/g)].map((m) => m[1]!),
  ...[...py("solver/invigilation.py").matchAll(/Diagnosis\(\s*"([a-z_]+)"/g)].map((m) => m[1]!),
];
const show = (code: string) =>
  render(
    <I18nProvider initialLocale="tr">
      <DiagnosisList items={[{ code, severity: "info", text: { tr: "Bir cümle.", en: "A sentence." } } as unknown as Diagnosis]} onPost={() => undefined} />
    </I18nProvider>,
  );

describe("diagnosis titles", () => {
  it("knows every code the backend writes, with a title in both languages", () => {
    expect(new Set(written).size).toBeGreaterThan(10);
    expect([...new Set(written)].filter((c) => !KNOWN_CODES.has(c))).toEqual([]);
    for (const m of [tr, en]) expect(Object.keys(m.invigilation.diag.code).sort()).toEqual([...KNOWN_CODES, "other"].sort());
  });

  it("pool_match has a sentence; a code from a newer backend gets the general title", () => {
    show("pool_match");
    expect(screen.getByTestId("invig-diag-group")).toHaveTextContent("Eğitmen listesinde bulunamayan kişiler");
    show("something_new");
    expect(screen.getAllByTestId("invig-diag-group")[1]).toHaveTextContent("Diğer bulgu");
    expect(document.body).not.toHaveTextContent(/pool_match|something_new/);
  });
});
