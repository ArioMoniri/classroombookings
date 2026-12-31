/**
 * Round 20, admin persona (docs/testing/flows/rounds/r20-admin.md): 44 px targets on touch, value ticks that fit a low
 * chart, English counts of one, the onboarding file table and the choice between existing terms.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { CouncilJob } from "@/lib/api/council";
import { translate } from "@/lib/i18n";
import { I18nProvider } from "@/lib/i18n/provider";
import { assignment, fixtureIndex } from "@/test/fixtures/calendar-index";
import { findInstance } from "./charts/chart-api";
import { AreaForm } from "./charts/chart-form-area";
import { BarForm } from "./charts/chart-form-bar";
import { LineForm } from "./charts/chart-form-line";
import type { ChartFormProps } from "./charts/chart-form-types";
import { makeChartFormat } from "./charts/chart-format";
import { categoricalConfig, engineOptions, valueTicks } from "./charts/chart-tokens";
import { CommitPanel } from "./onboarding/commit-panel";
import { CouncilProgress } from "./onboarding/council-progress";
import { WeekGrid } from "./rooms/room-detail";
import { roomWeek } from "./rooms/room-occupancy";
import { buildModel, eventsOf } from "./timetable/model/index-model";
import { TimeGrid, type GridColumn } from "./timetable/time-grid";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useParams: () => ({}) }));
vi.mock("@/lib/api/hooks", async (orig) => ({ ...(await orig<typeof import("@/lib/api/hooks")>()), useMe: () => ({ data: undefined }) }));

beforeAll(() => {
  Element.prototype.scrollTo ??= () => {};
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(1200);
});
afterEach(() => vi.unstubAllGlobals());

describe("ADM-004: touch targets", () => {
  it("a free cell of the room's week is 44 x 44 px on touch, 28 px high with a mouse", () => {
    const model = buildModel(fixtureIndex([]));
    render(<I18nProvider initialLocale="en"><WeekGrid grid={roomWeek(model, 1, 7)} days={[1, 2]} picked={null} onPick={vi.fn()} now={null} /></I18nProvider>);
    const cell = screen.getAllByRole("gridcell", { name: /P1: free/ })[0]!;
    expect(cell).toHaveClass("h-7", "pointer-coarse:h-11");
    const grid = screen.getByRole("grid");
    expect(grid).toHaveClass("pointer-coarse:[--cell-min:44px]");
    expect(grid.style.gridTemplateColumns).toContain("var(--cell-min,30px)");
  });

  it("'+1 conflict' takes the tap up to 24 px above the chip, never over the class below it", () => {
    const clash = (id: number) => assignment({ id, label: `MAT 10${id} §1`, day: 3, sp: 7, ep: 9, rooms: [1] });
    const model = buildModel(fixtureIndex([clash(21), clash(22), clash(23)]));
    const columns: GridColumn[] = model.rooms.map((r) => ({ key: `r${r.id}`, room: r.id, day: 3, label: r.name, ariaLabel: r.name }));
    const colOf = (x: { room: number }) => columns.findIndex((c) => c.room === x.room);
    render(
      <I18nProvider initialLocale="en">
        <TimeGrid model={model} mask={model.allMask} selection={new Set()} readOnly={false} ariaFor={(e) => e.a.label} onSelect={vi.fn()} onOpen={vi.fn()} onMove={vi.fn()} onCreate={vi.fn()} onAnnounce={vi.fn()} columns={columns} colW={128} rowH={40} events={eventsOf(model, 7, 3)} colOf={colOf} blocks={[]} blockCol={colOf} bookings={[]} bookingCol={colOf} onSelectMany={vi.fn()} onResize={vi.fn()} gridLabel="Wednesday" headerH={40} line2={() => ""} />
      </I18nProvider>,
    );
    const chip = screen.getByTestId("conflict-stack");
    expect(chip).toHaveClass("pointer-coarse:!overflow-visible", "pointer-coarse:after:top-(--hit-up)", "pointer-coarse:after:bottom-0");
    expect(chip.style.height).toBe("20px");
    expect(chip.style.getPropertyValue("--hit-up")).toBe("-24px");
  });
});

describe("ADM-006: value ticks fit the chart's height", () => {
  const f = makeChartFormat("en");
  const props: ChartFormProps = {
    data: [{ time: "10:00", v: 12 }, { time: "10:01", v: 1213 }, { time: "10:02", v: 700 }],
    config: categoricalConfig([{ key: "v", label: "V" }]),
    xKey: "time",
    series: ["v"],
    renderer: "svg",
    engineOptions: engineOptions({ reduce: false, patterns: false }),
    valueFormatter: f.num,
    labelFormatter: String,
    tickFormatter: f.compact,
    xTickFormatter: String,
    tooltipClassName: "ch-tt",
    partialLast: false,
    height: 86,
    onReady: () => undefined,
  };

  it("asks for fewer ticks on a low chart and keeps five on a normal one", () => {
    expect(valueTicks(86)).toBe(2);
    expect(valueTicks(180)).toBe(5);
    expect(valueTicks(320)).toBe(5);
    expect(valueTicks(20)).toBe(1);
  });

  for (const [name, Form] of [["bar", BarForm], ["line", LineForm], ["area", AreaForm]] as const) {
    it(`${name}: the value axis gets the ticks of its height`, () => {
      const split = (height: number) => {
        const { container, unmount } = render(<Form {...props} height={height} />);
        const opt = findInstance(container)!.getOption() as { yAxis: { type: string; splitNumber?: number }[] };
        unmount();
        return opt.yAxis.find((a) => a.type === "value")!.splitNumber;
      };
      expect(split(86)).toBe(2);
      expect(split(200)).toBe(5);
    }, 30_000);
  }
});

describe("ADM-005: a count of one", () => {
  it("reads as one on the operations page", () => {
    const en = (key: Parameters<typeof translate>[1], n: number) => translate("en", key, { n });
    expect(en("ops.card.api.workers", 1)).toBe("1 process");
    expect(en("ops.card.api.workers", 4)).toBe("4 processes");
    expect(en("ops.card.errors.open", 1)).toBe("1 new error group");
    expect(en("ops.card.errors.day", 1)).toBe("1 group seen in 24 h");
    expect(en("ops.card.queues.stalled", 1)).toBe("1 job not responding");
    expect(en("ops.errors.count", 1)).toBe("1 time");
    expect(en("ops.errors.count", 12)).toBe("12 times");
    expect(en("ops.errors.reopened", 1)).toBe("reopened 1 time");
    expect(translate("tr", "ops.errors.count", { n: 1 })).toBe("1 kez");
  });
  it("reads as one on the onboarding page", () => {
    const en = (key: Parameters<typeof translate>[1], count: number) => translate("en", key, { count });
    expect(en("onboarding.weeks", 1)).toBe("1 week");
    expect(en("onboarding.filesSelected", 1)).toBe("1 file selected");
    expect(en("onboarding.start", 2)).toBe("Analyse 2 files");
    expect(en("onboarding.blockingBeforeCommit", 1)).toBe("1 blocking review item is still open.");
    expect(en("onboarding.blockingBeforeCommit", 3)).toBe("3 blocking review items are still open.");
    expect(en("onboarding.rulesCreated", 1)).toBe("1 constraint created");
  });
});

const NAME = "bahar_derslik_planlama_listesi_v5.xlsx";
const JOB = {
  id: 1, status: "READY", mode: "auto", ai_mode: "heuristic", lang: "en", year_hint: null, progress: 1, phase: null,
  files: [{ index: 0, filename: NAME, size: 10, status: "DONE", route_kind: "structured", route: "fast:planning-list", language: "tr", kinds: [], counts: { meeting: 1525 }, rule_texts: 0, message: null, steps: [] }],
  cross_steps: [],
  plan: { groups: [{ key: "g0", code: "BAHAR", name: "Bahar", kind: "REGULAR", year: null, files: [0], week_count: 14, start_date: null, end_date: null, confidence: 0.9, evidence: [] }], global_files: [], unassigned_files: [], period_grid: { source: "default", periods: [], coverage: null } },
  summary: {}, usage: {}, commits: [], error: null, created_at: "2026-12-31T00:00:00Z", finished_at: null,
} as unknown as CouncilJob;
const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><I18nProvider initialLocale="en">{ui}</I18nProvider></QueryClientProvider>);

describe("ADM-007: the onboarding file table", () => {
  it("gives the name most of the width, shows it whole and counts one file as one", () => {
    wrap(<CouncilProgress job={JOB} onRows={vi.fn()} />);
    expect(screen.getByRole("columnheader", { name: "Name" })).toHaveClass("w-[55%]");
    const name = screen.getByText(NAME);
    expect(name).toHaveClass("[overflow-wrap:anywhere]");
    expect(name).not.toHaveClass("truncate");
    expect(screen.getByTestId("file-rows")).not.toHaveClass("truncate");
    expect(screen.getByTestId("onboarding-progress")).toHaveTextContent("1 file read · 0 failed");
  });
});

describe("ADM-008: a season that several terms carry", () => {
  const T = (id: number, code: string, week_count = 14) => ({ id, code, name: code, kind: "REGULAR", start_date: null, end_date: null, week_count, is_active: true });
  const bodies: Record<string, unknown>[] = [];
  const serve = (terms: unknown[]) => {
    bodies.length = 0;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "Content-Type": "application/json" } });
      if (/\/commit$/.test(url)) {
        const body = JSON.parse(String(init?.body)) as { term: { code: string } };
        bodies.push(body);
        return json({ on_conflict: "keep", counts: {}, rows: [], rows_total: 0, conflicts_total: 0, result: { term_code: body.term.code } });
      }
      return json(/\/terms/.test(url) ? terms : []);
    }));
    return wrap(<CommitPanel job={JOB} blocking={0} busy={false} result={null} onCommit={vi.fn()} />);
  };

  it("asks which one, picks none by itself and writes nothing before the choice", async () => {
    serve([T(1, "2026-BAHAR", 19), T(2, "2027-BAHAR", 15), T(3, "2026-GUZ")]);
    const choice = await screen.findByTestId("onboarding-term-choice");
    const radios = within(choice).getAllByRole("radio");
    expect(radios).toHaveLength(3); // the two Bahar terms and a new one
    for (const r of radios) expect(r).not.toBeChecked();
    expect(screen.queryByTestId("onboarding-term-match")).toBeNull();
    expect(screen.queryByTestId("term-code")).toBeNull();
    for (const id of ["onboarding-diff-button", "onboarding-commit-button", "onboarding-commit-capsule-button"]) expect(screen.getByTestId(id)).toBeDisabled();
    expect(screen.getByTestId("onboarding-commit-capsule")).toHaveTextContent("Choose a term");

    fireEvent.click(within(choice).getByRole("radio", { name: /2027-BAHAR/ }));
    expect(screen.getByTestId("onboarding-term-match")).toHaveTextContent("Existing term: 2027-BAHAR (15 weeks)");
    fireEvent.click(screen.getByTestId("onboarding-diff-button"));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({ dry_run: true, term: { code: "2027-BAHAR", week_count: 15 } });
    // another term: the diff of the first one goes away
    expect(await screen.findByTestId("onboarding-diff")).toBeInTheDocument();
    fireEvent.click(within(choice).getByRole("radio", { name: /2026-BAHAR/ }));
    expect(screen.queryByTestId("onboarding-diff")).toBeNull();
  });

  it("still makes a new term when that is chosen", async () => {
    serve([T(1, "2026-BAHAR"), T(2, "2027-BAHAR")]);
    fireEvent.click(within(await screen.findByTestId("onboarding-term-choice")).getByRole("radio", { name: /new term/i }));
    expect(screen.getByTestId("term-code")).toHaveValue("BAHAR");
    expect(screen.getByTestId("onboarding-term-match")).toHaveTextContent("There is no term called BAHAR");
    fireEvent.change(screen.getByTestId("term-code"), { target: { value: "2028-BAHAR" } });
    expect(within(screen.getByTestId("onboarding-term-choice")).getByRole("radio", { name: /new term/i })).toBeChecked();
    expect(screen.getByTestId("onboarding-diff-button")).toBeEnabled();
  });

  it("proposes the only match and leaves it changeable", async () => {
    serve([T(1, "2026-BAHAR", 19), T(3, "2026-GUZ")]);
    const choice = await screen.findByTestId("onboarding-term-choice");
    expect(within(choice).getByRole("radio", { name: /2026-BAHAR/ })).toBeChecked();
    expect(screen.getByTestId("onboarding-diff-button")).toBeEnabled();
    fireEvent.click(within(choice).getByRole("radio", { name: /new term/i }));
    expect(screen.getByTestId("term-code")).toHaveValue("BAHAR");
  });

  it("has nothing to ask when no term carries the season", async () => {
    serve([T(3, "2026-GUZ")]);
    expect(await screen.findByTestId("onboarding-term-match")).toHaveTextContent("There is no term called BAHAR");
    expect(screen.queryByTestId("onboarding-term-choice")).toBeNull();
  });
});

const src = (file: string) => readFileSync(path.resolve(import.meta.dirname, file), "utf8");
const line = (file: string, needle: string) => src(file).split("\n").find((l) => l.includes(needle)) ?? "";

describe("ADM-002: nothing of the timetable sits under the tab bar", () => {
  it("the calendar ends above the tab bar wherever that is drawn, with its week scrubber, filters and inspector in it", () => {
    // the shell's own offset (tab bar + safe area; 0 from lg up, where there is no tab bar)
    expect(line("timetable/calendar-view.tsx", "window.innerHeight - el.getBoundingClientRect().top")).toContain("- var(--shell-bottom-h))");
    expect(line("classes/classes-page.tsx", "!wide && \"fixed top-20")).toContain("bottom-[calc(var(--shell-bottom-h)+0.75rem)]");
  });
});

describe("ADM-004: controls without a page test of their own", () => {
  it("are 44 px tall on touch", () => {
    expect(line("program-wizard/program-wizard.tsx", "<summary")).toContain("pointer-coarse:min-h-11");
    expect(line("settings/calendar-connections.tsx", 'href="/profile#privacy"')).toContain("pointer-coarse:min-h-11");
    expect(src("identity/invites-panel.tsx")).toMatch(/data-testid="inv-bulk-file"[^>]*pointer-coarse:min-h-11/);
  });
});
