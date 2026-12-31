import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { assignment } from "@/test/fixtures/calendar-index";
import { I18nProvider } from "@/lib/i18n/provider";
import { ClassRow } from "@/lib/api/classes";
import { ClassInspector, type InspectorProps } from "./class-inspector";

function wrap(ui: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nProvider initialLocale="en">{ui}</I18nProvider>
    </QueryClientProvider>,
  );
}

const a = assignment({ id: 9, label: "MAT 101 §2", day: 3, sp: 7, ep: 9, rooms: [4], instr: ["Dr. Kaya"], instr_ids: [77], size: 102, locked: false, origin: "MANUAL" });

const base = (over: Partial<InspectorProps> = {}): InspectorProps => ({
  // termId null: the detail query stays idle (no network in unit tests)
  termId: null,
  runId: 5,
  kind: "meetings",
  assignment: a,
  roomName: () => "A 204",
  roomCap: () => 156,
  allWeeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
  surface: "calendar",
  onClose: vi.fn(),
  appear: false,
  ...over,
});

describe("ClassInspector", () => {
  it("shows when/where with fit, who it placed, and the instructor link honours the shell URL contract", () => {
    wrap(<ClassInspector {...base()} />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("MAT 101 §1");
    expect(screen.getByTestId("inspector-room")).toHaveTextContent("A 204 · 102 students · 156 seats (65%)");
    expect(screen.getByTestId("inspector-fit")).toBeInTheDocument();
    expect(screen.getByText("Placed by: By hand")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dr. Kaya" })).toHaveAttribute("href", "/timetable?lens=week&subject=instructor:77&run=5");
  });

  // owner report 2026-11-02 (Çizelge item 3): the room's own capacity and its exam capacity, side by side
  it("shows the room's capacity and exam capacity when the calendar passes them", () => {
    const roomSeats = vi.fn(() => ({ capacity: 156, exam: 74 }));
    wrap(<ClassInspector {...base({ roomSeats })} />);
    expect(roomSeats).toHaveBeenCalledWith([4]);
    expect(screen.getByTestId("inspector-room-seats")).toHaveTextContent("Capacity 156 · Exam capacity 74");
  });

  // #329: an imported exam board has one row per room; the click is on one of them
  it("an exam in several rooms shows all of its rooms and their seats", () => {
    const cell = { ...a, size: 58, origin: "IMPORT" };
    wrap(<ClassInspector {...base({ kind: "exams", assignment: cell, rooms: [4, 5], roomName: (id) => `A 10${id + 2}`, roomCap: (ids) => ids.length * 30 })} />);
    expect(screen.getByTestId("inspector-room")).toHaveTextContent("A 106 + A 107 · 58 students · 60 seats (97%)");
  });

  it("without room seats (the classes page) there is no capacity line", () => {
    wrap(<ClassInspector {...base()} />);
    expect(screen.queryByTestId("inspector-room-seats")).toBeNull();
  });

  it("lock shows Saving… then Saved; a failed save says Not saved", async () => {
    const user = userEvent.setup();
    let resolve: (v: boolean) => void = () => undefined;
    const onLock = vi.fn(() => new Promise<boolean>((r) => (resolve = r)));
    const { unmount } = wrap(<ClassInspector {...base({ onLock })} />);
    await user.click(screen.getByTestId("inspector-lock"));
    expect(onLock).toHaveBeenCalledWith(true);
    expect(screen.getByTestId("inspector-save")).toHaveTextContent("Saving…");
    resolve(true);
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    unmount();

    wrap(<ClassInspector {...base({ onLock: () => Promise.resolve(false) })} />);
    await user.click(screen.getByTestId("inspector-lock"));
    expect(await screen.findByText("Not saved")).toBeInTheDocument();
  });

  it("read-only hides the edit actions but keeps the explanation sections", () => {
    wrap(<ClassInspector {...base({ readOnly: true, onLock: vi.fn(), onMove: vi.fn() })} />);
    expect(screen.queryByTestId("inspector-lock")).toBeNull();
    expect(screen.queryByTestId("inspector-move")).toBeNull();
    expect(screen.getByText("Why here")).toBeInTheDocument();
    expect(screen.getByTestId("explain-placement")).toBeInTheDocument();
  });
});

describe("ClassInspector phone footer (round-2 T-R2-28, R2-M-15)", () => {
  it("actionsPlacement=footer moves Taşı… and Kilitle into a sticky footer with 44 px buttons", () => {
    wrap(<ClassInspector {...base({ onMove: vi.fn(), onLock: vi.fn(), actionsPlacement: "footer" })} />);
    const footer = screen.getByTestId("inspector-footer");
    const move = screen.getByTestId("inspector-move");
    const lock = screen.getByTestId("inspector-lock");
    expect(footer).toContainElement(move);
    expect(footer).toContainElement(lock);
    expect(move).toHaveClass("min-h-11");
    expect(lock).toHaveClass("min-h-11");
    expect(lock).toHaveTextContent("Lock");
    // the footer comes after the scrolling body in DOM order
    const aside = screen.getByTestId("class-inspector");
    expect(aside.lastElementChild).toBe(footer);
  });

  it("the default placement keeps the actions under the header (no footer)", () => {
    wrap(<ClassInspector {...base({ onMove: vi.fn(), onLock: vi.fn() })} />);
    expect(screen.queryByTestId("inspector-footer")).toBeNull();
    expect(screen.getByTestId("inspector-move")).toBeInTheDocument();
  });
});

describe("a class that clashes in one week only (FL-R19-ACA-002)", () => {
  const text = { tr: "3. haftada A 102 dolu", en: "A 102 is taken in week 3" };
  const row = ClassRow.parse({ id: 42, kind: "meeting", course_code: "MAT 101", req: {}, definitive: {}, placement: null, placement_status: "conflict", provenance: { kind: "planning_list" }, issues: [{ code: "room_overlap", severity: "hard", text }] });
  it("the row of the other weeks does not carry that week's conflict; the clashing row and the class list do", () => {
    const { unmount } = wrap(<ClassInspector {...base({ row })} />);
    expect(screen.getByTestId("inspector-status")).toHaveTextContent("Placed");
    unmount();
    const clash = wrap(<ClassInspector {...base({ row, assignment: { ...a, reasons: ["room overlap: A102 with X"] } })} />);
    expect(screen.getByTestId("inspector-status")).toHaveTextContent(text.en);
    clash.unmount();
    wrap(<ClassInspector {...base({ row, assignment: undefined, runId: null, surface: "classes" })} />);
    expect(screen.getByTestId("inspector-status")).toHaveTextContent(text.en);
  });
});

describe("ClassInspector notes (A-04)", () => {
  const row = ClassRow.parse({
    id: 42,
    kind: "meeting",
    course_code: "PSK 201",
    req: { notes: "JASP kürsü bilgisayarında kurulu olsun" },
    definitive: {},
    placement: null,
    placement_status: "unplaced",
    provenance: { kind: "planning_list" },
  });

  it("shows the request's own words and flags a note that produced no rule as not read", async () => {
    wrap(<ClassInspector {...base({ assignment: undefined, row, runId: null, surface: "classes" })} />);
    const notes = screen.getByTestId("inspector-notes");
    expect(notes).toHaveTextContent("JASP kürsü bilgisayarında kurulu olsun");
    expect(await screen.findByTestId("notes-unread")).toHaveTextContent("not read");
    expect(notes).toHaveTextContent("No rule was read from this note");
  });

  it("persona A-19: an import warning is said once, in the reader's language", () => {
    const text = { tr: "Hafta değeri anlaşılamadı; bütün haftalar alındı", en: "Weeks value not understood; all weeks assumed" };
    const warned = { ...row, req: { ...row.req, warnings: ["row 11: weeks value 0; assuming all"], warning_texts: [text] }, issues: [{ code: "parse", severity: "soft" as const, text, weeks: [] }] };
    wrap(<ClassInspector {...base({ assignment: undefined, row: warned, runId: null, surface: "classes" })} />);
    expect(screen.getAllByText(text.en)).toHaveLength(1);
    expect(screen.queryByText(/assuming all/)).toBeNull();
  });

  it("no notes → no notes section", () => {
    wrap(<ClassInspector {...base({ assignment: undefined, row: { ...row, req: { ...row.req, notes: null } }, runId: null, surface: "classes" })} />);
    expect(screen.queryByTestId("inspector-notes")).toBeNull();
  });
});
