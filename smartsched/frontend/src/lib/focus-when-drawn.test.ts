import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { focusWhenDrawn } from "./focus-when-drawn";

const add = (id: string) => {
  const b = document.createElement("button");
  b.id = id;
  document.body.append(b);
  return b;
};
const target = () => document.getElementById("target");

describe("focusWhenDrawn", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it("focuses a target that is there on the next frame", () => {
    add("pressed").focus();
    add("target");
    focusWhenDrawn(target);
    vi.advanceTimersByTime(20);
    expect(document.activeElement?.id).toBe("target");
  });

  it("waits for a target that is drawn some frames later", () => {
    add("pressed").focus();
    focusWhenDrawn(target);
    vi.advanceTimersByTime(300);
    expect(document.activeElement?.id).toBe("pressed");
    add("target");
    vi.advanceTimersByTime(20);
    expect(document.activeElement?.id).toBe("target");
  });

  it.each(["keydown", "pointerdown"])("leaves the focus alone once the person acts (%s)", (type) => {
    const pressed = add("pressed");
    pressed.focus();
    focusWhenDrawn(target);
    vi.advanceTimersByTime(50);
    pressed.dispatchEvent(new Event(type, { bubbles: true }));
    add("target");
    vi.advanceTimersByTime(300);
    expect(document.activeElement?.id).toBe("pressed");
  });

  it("does not take the focus from another control", () => {
    add("pressed").focus();
    focusWhenDrawn(target);
    vi.advanceTimersByTime(50);
    add("other").focus();
    vi.advanceTimersByTime(50);
    add("target");
    vi.advanceTimersByTime(300);
    expect(document.activeElement?.id).toBe("other");
  });

  it("gives up after two seconds", () => {
    add("pressed").focus();
    focusWhenDrawn(target);
    vi.advanceTimersByTime(2100);
    add("target");
    vi.advanceTimersByTime(300);
    expect(document.activeElement?.id).toBe("pressed");
  });
});
