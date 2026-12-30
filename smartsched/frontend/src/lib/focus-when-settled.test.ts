/** Pod run 262: the last timer of focusWhenSettled ran after a test's page was gone ("document is not defined"). */
import { afterEach, describe, expect, it, vi } from "vitest";
import { focusWhenSettled } from "./focus-when-settled";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("focusWhenSettled", () => {
  it("focuses the target again when the closing popup dropped focus on <body>", () => {
    vi.useFakeTimers();
    document.body.innerHTML = "<button>x</button>";
    const b = document.querySelector("button")!;
    focusWhenSettled(() => b);
    vi.advanceTimersByTime(100);
    b.blur();
    vi.advanceTimersByTime(600);
    expect(document.activeElement).toBe(b);
  });
  it("does nothing when the page is gone before the last timer", () => {
    vi.useFakeTimers();
    const get = vi.fn(() => null);
    focusWhenSettled(get);
    vi.advanceTimersByTime(100);
    const before = get.mock.calls.length;
    vi.stubGlobal("document", undefined);
    expect(() => vi.advanceTimersByTime(700)).not.toThrow();
    expect(get).toHaveBeenCalledTimes(before);
  });
});
