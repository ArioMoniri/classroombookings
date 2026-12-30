/**
 * axe `aria-required-children` on the desktop timetable and classes grids: a grid owns rows, and a row owns cells and
 * headers, nothing else. Help text, class chips, blocks and group headings used to sit directly in the grid or the row,
 * where a screen reader does not find them.
 */
import axe from "axe-core";
import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ClassRow } from "@/lib/api/classes";
import { I18nProvider } from "@/lib/i18n/provider";
import { assignment, fixtureIndex } from "@/test/fixtures/calendar-index";
import { ClassTable, type ClassTableProps } from "./classes/class-table";
import { BoardStrip } from "./timetable/board-strip";
import { DayTimeline } from "./timetable/day-timeline";
import { MonthHeat, TermHeat, type HeatLensProps } from "./timetable/heat-lenses";
import { blocksOf, bookingsOf, buildModel, eventsOf } from "./timetable/model/index-model";
import { TimeGrid, type GridColumn } from "./timetable/time-grid";

vi.mock("@/lib/api/hooks", async (orig) => ({ ...(await orig<typeof import("@/lib/api/hooks")>()), useMe: () => ({ data: undefined }) }));

const clash = (id: number) => assignment({ id, label: `MAT 10${id} §1`, day: 3, sp: 7, ep: 9, rooms: [1] });
const model = buildModel({
  ...fixtureIndex([clash(21), clash(22), clash(23)]),
  bookings: [{ id: 5, room: 2, day: 3, sp: 1, ep: 2, week: 7, date: "2026-03-18", title: "Toplantı", owner: null }] as never,
});
const WEEK = 7;
const DAY = 3;
const columns: GridColumn[] = model.rooms.map((r) => ({ key: `r${r.id}`, room: r.id, day: DAY, label: r.name, ariaLabel: r.name }));
const colOf = (x: { room: number }) => columns.findIndex((c) => c.room === x.room);
const events = eventsOf(model, WEEK, DAY);
const blocks = blocksOf(model, WEEK, DAY);
const bookings = bookingsOf(model, WEEK, DAY);

const show = (ui: React.ReactNode) => render(<I18nProvider initialLocale="tr">{ui}</I18nProvider>).container;

async function broken(root: Element): Promise<string[]> {
  const out = await axe.run(root, { runOnly: ["aria-required-children", "aria-required-parent"] });
  expect(out.passes.length + out.violations.length).toBeGreaterThan(0);
  return out.violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html.slice(0, 90)} · ${n.any.concat(n.all, n.none).map((c) => c.message).join("; ")}`));
}

beforeAll(() => {
  Element.prototype.scrollTo ??= () => {};
  // the lists are virtual: jsdom has no layout, so the scroller needs a size for the rows to be drawn
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(1200);
});

describe("the timetable's grids own rows and cells only", () => {
  const shared = { model, mask: model.allMask, selection: new Set<number>(), readOnly: false, ariaFor: (e: { a: { label: string } }) => e.a.label, onSelect: vi.fn(), onOpen: vi.fn(), onMove: vi.fn(), onCreate: vi.fn(), onAnnounce: vi.fn() };

  it("room and week columns", async () => {
    const root = show(<TimeGrid {...shared} columns={columns} colW={160} rowH={32} events={events} colOf={colOf} blocks={blocks} blockCol={colOf} bookings={bookings} bookingCol={colOf} onSelectMany={vi.fn()} onResize={vi.fn()} gridLabel="Çarşamba" headerH={40} line2={() => ""} />);
    expect(screen.getByRole("button", { name: "BME 419 §1" })).toBeInTheDocument();
    expect(screen.getByTestId("conflict-stack")).toBeInTheDocument();
    expect(screen.getAllByRole("note")).toHaveLength(2);
    expect(await broken(root)).toEqual([]);
  });

  it("an empty week: the hint is in a cell", async () => {
    const root = show(<TimeGrid {...shared} columns={columns} colW={160} rowH={32} events={[]} colOf={colOf} blocks={[]} blockCol={colOf} bookings={[]} bookingCol={colOf} onSelectMany={vi.fn()} onResize={vi.fn()} gridLabel="Çarşamba" headerH={40} line2={() => ""} emptyHint={<button type="button">Süzgeçleri temizle</button>} />);
    expect(screen.getByRole("button", { name: "Süzgeçleri temizle" })).toBeInTheDocument();
    expect(await broken(root)).toEqual([]);
  });

  it("the day timeline", async () => {
    const root = show(<DayTimeline {...shared} rooms={model.rooms} day={DAY} pxPerMin={2} events={events} blocks={blocks} bookings={bookings} nowMin={600} isToday label="Çarşamba" />);
    expect(screen.getByRole("button", { name: "BME 419 §1" })).toBeInTheDocument();
    expect(await broken(root)).toEqual([]);
  });

  it("the board strip", async () => {
    const root = show(<BoardStrip {...shared} rooms={model.rooms} events={events} blocks={blocks} slotW={16} rowH={28} heat={new Map()} week={WEEK} dates={[]} todayDay={null} onPickDay={vi.fn()} onPickRoom={vi.fn()} />);
    expect(screen.getByRole("button", { name: "BME 419 §1" })).toBeInTheDocument();
    expect(await broken(root)).toEqual([]);
  });

  it("the term and the month heat map", async () => {
    const heat: HeatLensProps = { model, heat: new Map(), metric: "occupancy", onMetric: vi.fn(), unplacedByDay: new Map(), todayIso: "2026-03-18", onPick: vi.fn(), compareOn: false };
    expect(await broken(show(<TermHeat {...heat} currentWeek={WEEK} brush={null} onBrush={vi.fn()} />))).toEqual([]);
    expect(await broken(show(<MonthHeat {...heat} month="2026-03" onMonth={vi.fn()} />))).toEqual([]);
  });
});

describe("the class list's grid owns rows and cells only", () => {
  const row = (id: number) =>
    ClassRow.parse({
      id, kind: "meeting", course_code: `MAT 10${id}`, course_name: "Matematik", section: "1", faculty_id: 1, faculty_name: "Mühendislik", faculty_slot: 1, program_id: 1, program_name: "Bilgisayar", is_evening: false, class_years: [1], instructors: [], enrolment: 40, mode: "THEORY", needs_room: true, joint: false, merge_key: null, week_pattern: null,
      req: { day: 1, date: null, start_period: 1, end_period: 2, weeks: [1, 2], room_text: null, room_ids: [], room_codes: [], building: null, tags: [], capacity: null, flexible_day: false, status: "PARSED", warnings: [], notes: null },
      definitive: { text: null, room_ids: [], room_codes: [] }, placement: null, placement_status: "unplaced", issues: [], changed: [], provenance: { kind: "planning-list", file_name: null, sheet: null, row: 4, source_key: "k" }, updated_at: null,
    });
  const props: ClassTableProps = { rows: [row(1), row(2)], columns: ["select", "course", "students", "lock"], sort: [], onSort: vi.fn(), group: null, subgroup: null, collapsed: new Set(), onCollapsed: vi.fn(), density: "standard", selection: new Set(), onSelection: vi.fn(), activeId: null, onOpen: vi.fn(), onCommit: async () => true, onToggleLock: vi.fn(), onQuickFilter: vi.fn(), onKeyAction: () => false, readOnly: false, savingIds: new Set(), label: "Dersler" };

  it("plain rows", async () => {
    const root = show(<ClassTable {...props} />);
    expect(screen.getAllByTestId("classes-row")).toHaveLength(2);
    expect(await broken(root)).toEqual([]);
  });

  it("grouped rows", async () => {
    const root = show(<ClassTable {...props} group="faculty" />);
    expect(screen.getByTestId("classes-group")).toBeInTheDocument();
    expect(await broken(root)).toEqual([]);
  });

  it("nothing found: the way out is a cell of the grid, too", async () => {
    const root = show(<ClassTable {...props} rows={[]} emptySlot={<button type="button">Süzgeçleri temizle</button>} />);
    expect(screen.getByRole("button", { name: "Süzgeçleri temizle" })).toBeInTheDocument();
    expect(await broken(root)).toEqual([]);
  });
});
