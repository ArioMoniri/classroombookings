/**
 * FL-R20-RTB-003: the entries of the board's "+N conflicts" list. The list is a portal, and React hands its events to the
 * grid too: the grid took the press for its own (the click never came) and Enter opened the class under its cursor.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { assignment, fixtureIndex } from "@/test/fixtures/calendar-index";
import { blocksOf, buildModel, eventsOf } from "./model/index-model";
import { TimeGrid, type GridColumn } from "./time-grid";

const clash = (id: number) => assignment({ id, label: `MAT 10${id} §1`, day: 3, sp: 7, ep: 9, rooms: [1] });
const model = buildModel(fixtureIndex([clash(21), clash(22), clash(23), clash(24)]));
const columns: GridColumn[] = model.rooms.map((r) => ({ key: `r${r.id}`, room: r.id, day: 3, label: r.name, ariaLabel: r.name }));
const colOf = (x: { room: number }) => columns.findIndex((c) => c.room === x.room);

beforeAll(() => {
  Element.prototype.scrollTo ??= () => {};
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(1200);
});

it("the list's presses and keys stay in the list", async () => {
  const capture = vi.fn();
  Element.prototype.setPointerCapture = capture;
  const onOpen = vi.fn();
  const onSelectMany = vi.fn();
  render(
    <I18nProvider initialLocale="tr">
      <TimeGrid model={model} mask={model.allMask} selection={new Set<number>()} readOnly={false} ariaFor={(e) => e.a.label} onSelect={vi.fn()} onOpen={onOpen} onMove={vi.fn()} onCreate={vi.fn()} onAnnounce={vi.fn()} columns={columns} colW={160} rowH={32} events={eventsOf(model, 7, 3)} colOf={colOf} blocks={blocksOf(model, 7, 3)} blockCol={colOf} bookings={[]} bookingCol={colOf} onSelectMany={onSelectMany} onResize={vi.fn()} gridLabel="Çarşamba" headerH={40} line2={() => ""} />
    </I18nProvider>,
  );
  const user = userEvent.setup();
  await user.click(screen.getByTestId("conflict-stack"));
  const entry = (await screen.findAllByRole("button", { name: /^MAT 10\d/ })).at(-1)!;
  expect(screen.getByRole("dialog")).toContainElement(entry);
  capture.mockClear();
  onOpen.mockClear();
  fireEvent.pointerDown(entry, { button: 0, pointerId: 1, clientX: 400, clientY: 300 });
  expect(capture).not.toHaveBeenCalled(); // a captured pointer takes the click away from the entry
  fireEvent.keyDown(entry, { key: "Enter" });
  expect(onOpen).not.toHaveBeenCalled(); // the grid did not answer the key
  await user.click(entry);
  expect(onSelectMany).toHaveBeenCalledTimes(1); // the view opens the panel of this one class
  expect(onSelectMany.mock.calls[0]![0]).toHaveLength(1);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
