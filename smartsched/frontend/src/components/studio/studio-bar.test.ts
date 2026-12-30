import { describe, expect, it } from "vitest";
import { hasOwnBottomBar } from "@/components/shell/tab-bar";
import { BOTTOM_BAR_CLASS } from "./studio-view";
import { runTitleId } from "./run-cards";

describe("studio bottom bar (#75)", () => {
  it("is sticky inside <main> at every width, never fixed over the sidebar, and keeps the keyboard inset", () => {
    const classes = BOTTOM_BAR_CLASS.split(/\s+/);
    expect(classes).toContain("sticky");
    expect(classes.some((c) => /(^|:)fixed$/.test(c))).toBe(false);
    expect(BOTTOM_BAR_CLASS).toContain("--kb-inset");
    expect(BOTTOM_BAR_CLASS).toContain("safe-area-inset-bottom");
  });

  it("rests at the bottom edge: no room for a tab bar that is not drawn there (it hid the controls behind it at 390 px)", () => {
    expect(hasOwnBottomBar("/generate")).toBe(true);
    expect(BOTTOM_BAR_CLASS).toContain("bottom-[calc(0.75rem+");
  });
});

describe("run card heading id (#73 drift)", () => {
  it("the step card and the compact summary card never share one id", () => {
    expect(runTitleId(false)).toBe("run-status-title");
    expect(runTitleId(true)).not.toBe(runTitleId(false));
  });
});
