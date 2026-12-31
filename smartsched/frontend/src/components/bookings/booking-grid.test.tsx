/** Reservation panel grid: visible free state, reason glyphs, department colours, Shift-click spans. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Grid, GridSlot } from "@/lib/api/crbs";
import { I18nProvider } from "@/lib/i18n/provider";
import { BookingGrid, pickKind } from "./booking-grid";
import { dateFormatter } from "./date-format";

const D = "2026-02-17";
const periods = [1, 2, 3].map((n) => ({ id: n, name: `P${n}`, time_start: `0${7 + n}:30`, time_end: `0${8 + n}:20`, start_period: n, end_period: n, days: [1, 2, 3, 4, 5] }));
const free = (p: number): GridSlot => ({ date: D, period_id: p, room_id: 1, status: "available", allow_single: true, allow_recur: false });
const booking = (p: number, dept: number, canCancel = false): GridSlot => ({
  date: D,
  period_id: p,
  room_id: 2,
  status: "booked",
  reason: "single",
  booking: { id: 50 + p, type: "single", status: "BOOKED", date: D, weekday: 2, period_id: p, start_period: p, end_period: p, room_id: 2, room_name: "A 102", user_name: "Ayşe Yılmaz", department_id: dept, department_name: dept === 5 ? "Psikoloji" : "Hukuk", notes: "Tez savunması, jüri toplantısı", user_hidden: false, notes_hidden: false, is_owner: false, can_cancel: canCancel },
});
const grid: Grid = {
  display: "day",
  term: { id: 1, code: "2026-BAHAR", name: "Bahar 2026", start: "2026-02-02", end: "2026-06-12" },
  date: D,
  dates: [{ date: D, weekday: 2, open: true }],
  periods,
  rooms: [
    { id: 1, name: "A 101", code: "A101", capacity: 58, owner: "Selin Aydın" },
    { id: 2, name: "A 102", code: "A102", capacity: 96 },
  ],
  slots: [free(1), free(2), free(3), booking(1, 5, true), booking(2, 7), { date: D, period_id: 3, room_id: 2, status: "unavailable", reason: "limit" }],
  nav: {},
  limits: {},
  problems: [],
};

function renderGrid(props: Partial<Parameters<typeof BookingGrid>[0]> = {}) {
  const onActivate = vi.fn();
  const onSpan = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale="en">
        <BookingGrid grid={grid} columns="periods" fmt={dateFormatter(undefined, "en")} multi={false} selected={new Set()} onActivate={onActivate} onSpan={onSpan} onRoomInfo={() => undefined} {...props} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return { onActivate, onSpan };
}
const cellOf = (p: number, room: number) => document.querySelector<HTMLButtonElement>(`button[data-slot-key="${D}|${p}|${room}"]`)!;

describe("BookingGrid reservation affordances", () => {
  it("T-R1-10: under approval-first a free cell says Request · needs approval, never Reserve", () => {
    renderGrid({ approvalFirst: true });
    const c = cellOf(1, 1);
    expect(c.getAttribute("aria-label")).toMatch(/free, Request · needs approval/);
    expect(c.getAttribute("aria-label")).not.toMatch(/Reserve/);
    expect(c.textContent).toContain("Request");
    expect(c.textContent).not.toContain("Reserve");
  });

  it("free cells are blank at rest, show Reserve on hover/focus and say free in their accessible name", () => {
    renderGrid();
    const c = cellOf(1, 1);
    expect(c.textContent).not.toContain("Free");
    expect(c.textContent).toContain("Reserve"); // the hover / focus label (CSS-shown)
    expect(c.getAttribute("aria-label")).toMatch(/free, Reserve/);
  });

  it("one click activates; Shift-click from it selects a span of consecutive free periods", () => {
    const { onActivate, onSpan } = renderGrid();
    fireEvent.click(cellOf(1, 1));
    expect(onActivate).toHaveBeenCalledTimes(1);
    fireEvent.click(cellOf(3, 1), { shiftKey: true });
    expect(onSpan).toHaveBeenCalledTimes(1);
    expect((onSpan.mock.calls[0]![0] as GridSlot[]).map((s) => s.period_id)).toEqual([1, 2, 3]);
  });

  it("unavailable reasons get their own glyph and say why", () => {
    renderGrid();
    const c = cellOf(3, 2);
    expect(c.querySelector('[data-reason-icon="limit"]')).not.toBeNull();
    expect(c.getAttribute("aria-label")).toMatch(/booking limit/i);
  });

  it("the room owner is under the room name", () => {
    renderGrid();
    expect(screen.getByTestId("room-info-A101").textContent).toContain("Selin Aydın");
  });

  it("a chosen department mutes the others and keeps its own colour", () => {
    renderGrid({ department: 5 });
    expect(cellOf(1, 2).dataset.muted).toBeUndefined();
    expect(cellOf(1, 2).style.boxShadow).toContain("var(--cat-5)");
    expect(cellOf(2, 2).dataset.muted).toBe("true");
    expect(cellOf(2, 2).getAttribute("aria-label")).toContain("Hukuk");
  });

  it("multi-select picks free cells to book and cancellable bookings to cancel", () => {
    expect(pickKind(free(1))).toBe("book");
    expect(pickKind(booking(1, 5, true))).toBe("cancel");
    expect(pickKind(booking(2, 7))).toBeNull();
  });
});

describe("keyboard and screen readers (persona U-18, U-24)", () => {
  it("one tab stop that follows focus without re-rendering, and arrow keys move it", () => {
    renderGrid();
    const stops = () => [...document.querySelectorAll('[data-cell][tabindex="0"]')].map((e) => e.getAttribute("data-cell"));
    expect(stops()).toEqual(["0-0"]);
    fireEvent.focus(cellOf(2, 1));
    expect(stops()).toEqual([cellOf(2, 1).getAttribute("data-cell")]);
    cellOf(2, 1).focus();
    fireEvent.keyDown(cellOf(2, 1), { key: "ArrowRight" });
    expect(stops()).toEqual([cellOf(3, 1).getAttribute("data-cell")]);
    expect(document.activeElement).toBe(cellOf(3, 1));
  });

  it("announces the span in a polite live region while it is drawn", () => {
    renderGrid();
    const status = screen.getByTestId("grid-span-status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status.textContent).toBe("");
    fireEvent.click(cellOf(1, 1));
    fireEvent.click(cellOf(3, 1), { shiftKey: true });
    // the fixture's P3 ends at "011:20" (zero-padded hour built from 8 + 3)
    expect(status.textContent).toBe("3 periods selected, 08:30–011:20, A 101.");
    fireEvent.keyDown(cellOf(3, 1), { key: "Escape" });
    expect(status.textContent).toBe("");
  });
});

describe("timetable cells without a course label (solver rows)", () => {
  it("fall back to a localised word, not a hard-coded Turkish one", async () => {
    const { slotText } = await import("./grid-model");
    const s: GridSlot = { date: D, period_id: 1, room_id: 1, status: "timetable", reason: "timetable", label: "" };
    expect(slotText(s, { booked: "Booked", mine: "You", class: "Class" }).primary).toBe("Class");
    expect(slotText({ ...s, label: "MAT 112-2" }, { booked: "Booked", mine: "You", class: "Class" }).primary).toBe("MAT 112-2");
  });
});

describe("BookingGrid · flow-loop round 1", () => {
  it("#11: another faculty's room says whose it is", () => {
    const g: Grid = { ...grid, rooms: [...grid.rooms, { id: 3, name: "A 202", code: "A202", owner_faculty: "Tıp Fakültesi" }], slots: [...grid.slots, ...[1, 2, 3].map((p): GridSlot => ({ date: D, period_id: p, room_id: 3, status: "unavailable", reason: "permissions" }))] };
    renderGrid({ grid: g });
    // #279: one short line in the header; the sentence is its hint and part of the button's name
    const note = screen.getByTestId("room-restricted");
    expect(note.textContent).toBe("Tıp Fakültesi");
    expect(note).toHaveAttribute("title", "Only Tıp Fakültesi may book this room");
    expect(screen.getByTestId("room-info-A202").getAttribute("aria-label")).toMatch(/Only Tıp Fakültesi may book this room/);
    expect(note.className).not.toContain("whitespace-normal");
    expect(note.lastElementChild!.className).toContain("truncate");
  });

  it("#11: a room the viewer may not book names the restriction in its header, visibly and in the button's name", () => {
    const g: Grid = { ...grid, rooms: [...grid.rooms, { id: 3, name: "A 202", code: "A202" }], slots: [...grid.slots, ...[1, 2, 3].map((p): GridSlot => ({ date: D, period_id: p, room_id: 3, status: "unavailable", reason: "permissions" }))] };
    renderGrid({ grid: g });
    const note = screen.getByTestId("room-restricted");
    expect(note).toHaveTextContent("Closed to you");
    expect(screen.getByTestId("room-info-A202").getAttribute("aria-label")).toMatch(/You may not book this room/);
    expect(screen.queryAllByTestId("room-restricted")).toHaveLength(1);
  });

  it("#279: a cell fills its row, however tall the row's header is", () => {
    renderGrid();
    expect(cellOf(1, 1).className).toContain("h-full");
    expect(cellOf(1, 1).className).toContain("min-h-(--cell-h)");
    expect(cellOf(1, 1).closest("td")!.className).toContain("h-px");
  });

  it("#17: a past slot on an earlier day reads Past day; today's started period keeps 'already started'", () => {
    const g: Grid = { ...grid, slots: [{ date: D, period_id: 1, room_id: 1, status: "unavailable", reason: "past" }, { date: D, period_id: 2, room_id: 1, status: "unavailable", reason: "past" }] };
    const { unmount } = (() => {
      renderGrid({ grid: g, today: "2026-02-20" });
      return { unmount: () => undefined };
    })();
    expect(cellOf(1, 1).getAttribute("aria-label")).toMatch(/Past day/);
    expect(cellOf(1, 1).getAttribute("aria-label")).not.toMatch(/started/);
    unmount();
  });

  it("#17: with today equal to the slot's day the reason stays 'already started'", () => {
    const g: Grid = { ...grid, slots: [{ date: D, period_id: 1, room_id: 1, status: "unavailable", reason: "past" }] };
    renderGrid({ grid: g, today: D });
    expect(cellOf(1, 1).getAttribute("aria-label")).toMatch(/already started/);
  });

  it("#18: a started period still offered to the viewer says so in its accessible name", () => {
    const g: Grid = { ...grid, slots: [{ ...free(1), past: true }, free(2)] };
    renderGrid({ grid: g, today: D });
    expect(cellOf(1, 1).getAttribute("aria-label")).toMatch(/free, Reserve, started · as an administrator you can still record it/);
    expect(cellOf(2, 1).getAttribute("aria-label")).not.toMatch(/started/);
  });
});
