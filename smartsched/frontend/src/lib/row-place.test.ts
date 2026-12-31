import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rememberRow, restoreRow } from "./row-place";

/** a row whose place on the screen follows the page's scroll, as in a browser */
function row(at: number) {
  const el = document.createElement("a");
  document.body.append(el);
  const page = { y: 0 };
  el.getBoundingClientRect = () => ({ top: at - page.y }) as DOMRect;
  window.scrollBy = ((o: ScrollToOptions) => void (page.y += o.top ?? 0)) as typeof window.scrollBy;
  return { el, page };
}

describe("row-place", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.sessionStorage.clear();
    window.history.replaceState(null, "", "/find-room?date=2027-02-09");
  });
  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it("brings the opened row back to the place it had, also when the heights above it changed", () => {
    const before = row(4000);
    before.page.y = 3700;
    rememberRow("A108", before.el); // 300 px from the top
    const after = row(5200);
    after.page.y = 3700; // the browser's own offset: the row is far below the screen
    restoreRow("A108", after.el);
    vi.advanceTimersByTime(100);
    expect(after.el.getBoundingClientRect().top).toBe(300);
  });

  it("moves nothing for another row, another search, or a second time", () => {
    const { el, page } = row(4000);
    rememberRow("A108", el);
    restoreRow("A109", el);
    window.history.replaceState(null, "", "/find-room?date=2027-02-10");
    restoreRow("A108", el);
    page.y = 50;
    vi.advanceTimersByTime(600);
    expect(page.y).toBe(50);
    window.history.replaceState(null, "", "/find-room?date=2027-02-09");
    restoreRow("A108", el);
    vi.advanceTimersByTime(600);
    page.y = 70;
    restoreRow("A108", el);
    vi.advanceTimersByTime(600);
    expect(page.y).toBe(70);
  });

  it("leaves the page to the person as soon as they scroll", () => {
    const { el, page } = row(4000);
    rememberRow("A108", el);
    restoreRow("A108", el);
    vi.advanceTimersByTime(40);
    window.dispatchEvent(new Event("wheel"));
    page.y = 900;
    vi.advanceTimersByTime(600);
    expect(page.y).toBe(900);
  });
});
