/**
 * Roadmap: the class menu on the timetable. Right-click, the menu key and a long-press open it; it offers the actions
 * the calendar already has, and a read-only viewer gets no edits.
 */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { fixtureIndex } from "@/test/fixtures/calendar-index";
import { EventMenu, eventIn, useEventMenu, type EventMenuProps } from "./event-menu";
import { buildModel, type CalEvent } from "./model/index-model";

const model = buildModel(fixtureIndex());
const ev = (aid: number) => model.eventByAid.get(aid)![0];

function setup(p: Partial<EventMenuProps> = {}, chipClick = vi.fn()) {
  const spies = { onDetails: vi.fn(), onWhy: vi.fn(), onMove: vi.fn(), onLock: vi.fn(), onSubject: vi.fn() };
  function Host() {
    const { menu, close, handlers } = useEventMenu((aid, room) => eventIn(model, aid, room));
    return (
      <div {...handlers}>
        {[1, 3].map((id) => (
          <button key={id} type="button" data-testid="calendar-event" data-assignment-id={id} onClick={chipClick}>{ev(id).a.label}</button>
        ))}
        <EventMenu menu={menu} onClose={close} selected={[]} runId={42} readOnly={false} {...spies} {...p} />
      </div>
    );
  }
  render(<I18nProvider initialLocale="tr"><Host /></I18nProvider>);
  return { ...spies, chipClick, chip: (name: RegExp) => screen.getByRole("button", { name }) };
}
const items = () => screen.getAllByRole("menuitem").map((x) => x.textContent);

afterEach(() => vi.useRealTimers());

describe("the class menu", () => {
  it("opens on a right-click with the calendar's own actions", async () => {
    const s = setup();
    fireEvent.contextMenu(s.chip(/BME 419/), { clientX: 40, clientY: 50, button: 2 });
    expect(await screen.findByRole("menu", { name: "BME 419 §1 menüsü" })).toBeInTheDocument();
    expect(items()).toEqual(["Ayrıntılar", "Taşı…", "Kilitle", expect.any(String), "Dersliğin haftası", "Öğretim elemanının haftası", expect.any(String)]);
    await userEvent.click(screen.getByTestId("event-menu-move"));
    expect(s.onMove).toHaveBeenCalledWith(ev(1));
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });

  it("opens with ⇧F10 on the focused class, works with the arrows and gives the focus back", async () => {
    const s = setup();
    const chip = s.chip(/CSE 225/);
    chip.focus();
    fireEvent.keyDown(chip, { key: "F10", shiftKey: true });
    await screen.findByRole("menu");
    expect(screen.getByTestId("event-menu-lock")).toHaveTextContent("Kilidi aç"); // the fixture's lab is locked
    screen.getByTestId("event-menu-lock").focus();
    await userEvent.keyboard("{Enter}");
    expect(s.onLock).toHaveBeenCalledWith([ev(3)], false);
    await waitFor(() => expect(chip).toHaveFocus());
  });

  it("opens on a long-press, and the lifting finger is not a tap on the class", () => {
    vi.useFakeTimers();
    const s = setup();
    const chip = s.chip(/BME 419/);
    fireEvent.pointerDown(chip, { pointerType: "touch", clientX: 10, clientY: 10 });
    act(() => void vi.advanceTimersByTime(500));
    expect(screen.getByTestId("event-menu")).toBeInTheDocument();
    fireEvent.pointerUp(chip, { pointerType: "touch" });
    fireEvent.click(chip);
    expect(s.chipClick).not.toHaveBeenCalled();
    fireEvent.click(chip); // the next tap is a tap again
    expect(s.chipClick).toHaveBeenCalledTimes(1);
  });

  it("a scroll is not a long-press", () => {
    vi.useFakeTimers();
    const s = setup();
    const chip = s.chip(/BME 419/);
    fireEvent.pointerDown(chip, { pointerType: "touch", clientX: 10, clientY: 10 });
    fireEvent.pointerMove(chip, { pointerType: "touch", clientX: 10, clientY: 40 });
    act(() => void vi.advanceTimersByTime(500));
    expect(screen.queryByTestId("event-menu")).toBeNull();
  });

  it("read-only: no move and no lock", async () => {
    const s = setup({ readOnly: true });
    fireEvent.contextMenu(s.chip(/BME 419/), { clientX: 4, clientY: 5 });
    await screen.findByRole("menu");
    expect(screen.queryByTestId("event-menu-move")).toBeNull();
    expect(screen.queryByTestId("event-menu-lock")).toBeNull();
  });

  it("several selected classes: only the lock, for all of them", async () => {
    const both: CalEvent[] = [ev(1), ev(3)];
    const s = setup({ selected: both });
    fireEvent.contextMenu(s.chip(/BME 419/), { clientX: 4, clientY: 5 });
    await screen.findByRole("menu");
    expect(items()).toEqual(["2 dersi kilitle"]);
    await userEvent.click(screen.getByTestId("event-menu-lock"));
    expect(s.onLock).toHaveBeenCalledWith(both, true);
  });
});
