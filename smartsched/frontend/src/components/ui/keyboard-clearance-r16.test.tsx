/**
 * #333 (FL-R16-NAI-002): at 200 % zoom "Tarih seç…" (a button) took the keyboard focus behind the page's fixed action bar.
 * The page-level clearance moved text fields only.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeyboardClearance } from "./keyboard-clearance";

const rect = (top: number, bottom: number, left = 0, right = 720) => ({ top, bottom, left, right, width: right - left, height: bottom - top, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
const at = (id: string, r: DOMRect) => vi.spyOn(screen.getByTestId(id), "getBoundingClientRect").mockReturnValue(r);
let scrollBy: ReturnType<typeof vi.spyOn>;

function page(keyboard = true) {
  render(
    <div>
      <aside data-testid="side" className="fixed" style={{ position: "fixed" }} />
      <button type="button" data-testid="date">Tarih seç…</button>
      <div data-testid="bar" className="fixed" style={{ position: "fixed" }}>
        <button type="button" data-testid="book">Rezerve et</button>
      </div>
      <KeyboardClearance scope="document" />
    </div>,
  );
  at("side", rect(0, 450, 0, 72));
  at("bar", rect(330, 390, 200, 700));
  at("date", rect(340, 384, 300, 460));
  at("book", rect(340, 384, 600, 690));
  for (const id of ["date", "book"]) {
    const el = screen.getByTestId(id);
    const matches = el.matches.bind(el);
    el.matches = (q: string) => (q === ":focus-visible" ? keyboard : matches(q));
  }
}
const focus = (id: string) => {
  screen.getByTestId(id).focus();
  fireEvent.focusIn(screen.getByTestId(id));
  act(() => void vi.advanceTimersByTime(100));
};

beforeEach(() => {
  vi.useFakeTimers();
  scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => undefined);
  Object.defineProperty(document.documentElement, "clientHeight", { configurable: true, value: 450 });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("#333 a control focused with the keyboard ends clear of the page's bars", () => {
  it("scrolls a button out from behind the fixed bar; a side bar beside it does not count", () => {
    page();
    focus("date");
    expect(scrollBy).toHaveBeenCalledWith({ top: 384 + 8 - 330, behavior: "instant" });
  });
  it("leaves the bar's own buttons and a mouse press alone", () => {
    page();
    focus("book");
    expect(scrollBy).not.toHaveBeenCalled();
  });
  it("a pointer focus never moves the page", () => {
    page(false);
    focus("date");
    expect(scrollBy).not.toHaveBeenCalled();
  });
});
