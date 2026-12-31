/**
 * FLT R3 #60: the Bölüm select listed 147 catalogue rows (with spelling duplicates) to a user who has no department.
 * The picker is offered when it means something: shown at once for users with a department, otherwise behind a
 * "Bölüm görünümü" chip; the list has one row per distinct folded name with the programme count.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { DepartmentBar, foldDepartmentName, foldDepartments } from "./department-lens";

const CATALOGUE = [
  { id: 1, name: "Beslenme ve Diyetetik" },
  { id: 2, name: "Beslenme  ve Diyetetik" },
  { id: 3, name: "BESLENME VE DİYETETİK" },
  { id: 4, name: "Beslenme ve Diyetetik (İÖ)" },
  { id: 5, name: "Ameliyathane Hizmetleri" },
  { id: 6, name: "Ameliyathane Hizmetleri " },
  { id: 7, name: "Psikoloji" },
];

describe("#60 folded department names", () => {
  it("folds case (İ/ı), repeated spaces and edges; keeps the (İÖ) suffix apart", () => {
    expect(foldDepartmentName("BESLENME VE DİYETETİK")).toBe(foldDepartmentName("Beslenme  ve Diyetetik "));
    expect(foldDepartmentName("Beslenme ve Diyetetik (İÖ)")).not.toBe(foldDepartmentName("Beslenme ve Diyetetik"));
    expect(foldDepartmentName("Işık Mühendisliği")).toBe(foldDepartmentName("IŞIK MÜHENDİSLİĞİ"));
  });
  it("one row per folded name with the programme count; the own department first, then by name", () => {
    const rows = foldDepartments(CATALOGUE, 7);
    expect(rows.map((r) => [r.name, r.count])).toEqual([
      ["Psikoloji", 1],
      ["Ameliyathane Hizmetleri", 2],
      ["Beslenme ve Diyetetik", 3],
      ["Beslenme ve Diyetetik (İÖ)", 1],
    ]);
    // the row's id is the own department when it is in the group, else the lowest id of the group
    expect(rows.find((r) => r.name === "Beslenme ve Diyetetik")?.ids).toEqual([1, 2, 3]);
    expect(foldDepartments(CATALOGUE, 3).find((r) => r.count === 3)?.id).toBe(3);
  });
});

function stubFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const path = new URL(url, "http://localhost").pathname;
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
      if (path === "/api/v1/departments") return json(CATALOGUE);
      return json({ detail: "not in this test" }, 404);
    }),
  );
}
const mount = (props: { mine: number | null; part?: "all" | "picker" }) => {
  const onChange = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <DepartmentBar grid={undefined} value="all" onChange={onChange} mine={props.mine} onRoomInfo={vi.fn()} part={props.part ?? "all"} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return onChange;
};

describe("#60 the picker is offered when it means something", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("no department: no select and no empty legend until the Bölüm görünümü chip is pressed; then one option per folded name", async () => {
    stubFetch();
    mount({ mine: null });
    expect(screen.queryByTestId("department-select")).toBeNull();
    expect(screen.queryByTestId("department-legend")).toBeNull();
    const chip = screen.getByTestId("department-open");
    expect(chip).toHaveTextContent("Bölüm görünümü");
    expect(chip).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(chip);
    const select = await screen.findByTestId("department-select");
    await waitFor(() => expect(select.querySelectorAll("option")).toHaveLength(1 + 4));
    expect([...select.querySelectorAll("option")].map((o) => o.textContent)).toContain("Beslenme ve Diyetetik · 3 program");
    expect(screen.queryByTestId("department-open")).toBeNull();
  });
  it("own department: the select is there at once, the own department first and marked", async () => {
    stubFetch();
    mount({ mine: 7 });
    const select = screen.getByTestId("department-select");
    await waitFor(() => expect(select.querySelectorAll("option").length).toBeGreaterThan(1));
    expect(select.querySelectorAll("option")[1]).toHaveTextContent("Psikoloji (bölümünüz)");
    expect(screen.queryByTestId("department-open")).toBeNull();
  });
  it("phone filters sheet: the collapsed row is a 44 px button", () => {
    stubFetch();
    mount({ mine: null, part: "picker" });
    expect(screen.getByTestId("department-open")).toHaveClass("min-h-11");
  });
});
