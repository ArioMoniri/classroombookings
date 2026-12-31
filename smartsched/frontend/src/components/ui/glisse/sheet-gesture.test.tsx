// Glisse sprint 2026-12, transitions lane: the bottom sheet's drag (thresholds, velocity, band, interruption, refusal).
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { releaseEasing, rubberBand, shouldDismissSheet, speedOf } from "@/components/ui/glisse/sheet-gesture";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { I18nProvider } from "@/lib/i18n/provider";
import { cssSpring } from "@/lib/motion";

const stops = (easing: string) => easing.slice(7, -1).split(",").map(Number);
const frames = () => act(async () => void (await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));

let clock = 0;
beforeEach(() => {
  clock = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => clock);
});
afterEach(() => {
  vi.restoreAllMocks();
  delete document.documentElement.dataset.motion;
});

function open(onOpenChange: (open: boolean) => void = () => undefined) {
  render(
    <I18nProvider initialLocale="tr">
      <Sheet open onOpenChange={onOpenChange}>
        <SheetContent side="bottom">
          <SheetTitle>Filtreler</SheetTitle>
          <div data-testid="body" style={{ overflowY: "auto" }}>
            <p>Satır</p>
            <input aria-label="Not" />
          </div>
        </SheetContent>
      </Sheet>
    </I18nProvider>,
  );
  const sheet = screen.getByRole("dialog");
  vi.spyOn(sheet, "getBoundingClientRect").mockReturnValue({ top: 44, bottom: 844, height: 800, left: 0, right: 390, width: 390, x: 0, y: 44, toJSON: () => ({}) });
  const body = screen.getByTestId("body");
  Object.defineProperties(body, { scrollHeight: { value: 2000 }, clientHeight: { value: 600 } });
  return { sheet, body, grabber: sheet.querySelector<HTMLElement>("[data-slot=sheet-grabber]")!, row: screen.getByText("Satır") };
}
/** A press on `on` that visits `ys`, `gap` ms apart, and lets go at the last. */
function drag(on: Element, ys: number[], { gap = 16, up = true, xs = ys.map(() => 100) } = {}) {
  const at = (i: number) => ({ pointerId: 1, pointerType: "touch", clientX: xs[i], clientY: ys[i] });
  fireEvent.pointerDown(on, at(0));
  for (let i = 1; i < ys.length; i++) {
    clock += gap;
    fireEvent.pointerMove(on, at(i));
  }
  if (up) fireEvent.pointerUp(on, at(ys.length - 1));
}

describe("the maths", () => {
  it("a flick back up keeps the sheet, however far down it is", () => {
    expect(shouldDismissSheet(400, 800, 0)).toBe(true);
    expect(shouldDismissSheet(400, 800, -0.9)).toBe(false);
  });
  it("the speed is that of the last moves, also when a busy phone delivers them far apart", () => {
    expect(speedOf([[0, 0], [900, 90], [950, 140]], 960)).toBe(1);
    expect(speedOf([[0, 0], [150, 120]], 200)).toBe(0.8);
    expect(speedOf([[0, 0], [50, 90]], 400)).toBe(0); // it stopped first
    expect(speedOf([[0, 90]], 10)).toBe(0);
  });
  it("the band follows less and less, and never past its room", () => {
    expect(rubberBand(0, 24)).toBe(0);
    expect(rubberBand(10, 24)).toBeLessThan(10);
    expect(rubberBand(40, 24) - rubberBand(30, 24)).toBeLessThan(rubberBand(20, 24) - rubberBand(10, 24));
    expect(rubberBand(10_000, 24)).toBeLessThan(24);
  });
  it("let go of at rest, the release is the sheet's own spring", () => {
    const [mine, token] = [stops(releaseEasing(-100, 0)), stops(cssSpring.sheet.easing)];
    mine.forEach((v, i) => expect(Math.abs(v - token[i]!)).toBeLessThan(0.005));
  });
  it("carries the finger's speed: ahead when thrown the same way, first further away when thrown against it", () => {
    const rest = stops(releaseEasing(-100, 0));
    expect(stops(releaseEasing(-100, -1))[1]!).toBeGreaterThan(rest[1]!);
    expect(stops(releaseEasing(-100, 0.4))[1]!).toBeLessThan(0);
  });
  it("never passes the end, whatever the speed: no gap under the sheet", () => {
    for (const v of [-0.1, -1, -5, -50]) for (const s of stops(releaseEasing(-40, v))) expect(s).toBeLessThanOrEqual(1);
    expect(stops(releaseEasing(0, 3)).every(Number.isFinite)).toBe(true);
  });
});

describe("the drag", () => {
  it("a slow pull of 25 % comes home; 35 % closes", async () => {
    const change = vi.fn();
    const { sheet, grabber } = open(change);
    drag(grabber, [50, 150, 250], { gap: 400 });
    expect(change).not.toHaveBeenCalled();
    expect(sheet.style.translate).toBe("");
    await frames(); // the click guard of the first drag lasts one task
    drag(grabber, [50, 200, 330], { gap: 400 });
    expect(change).toHaveBeenCalledWith(false, expect.anything());
  });

  it("a short flick closes, and it leaves in less time than it takes to arrive", () => {
    const change = vi.fn();
    const { sheet, grabber } = open(change);
    drag(grabber, [50, 70, 90]); // 40 px in 32 ms
    expect(change).toHaveBeenCalledWith(false, expect.anything());
    expect(sheet.style.translate).toBe("0 800px");
    expect(parseFloat(sheet.style.transitionDuration)).toBeLessThan(cssSpring.sheet.ms);
  });

  it("a finger that stops before it lets go is not a flick", () => {
    const change = vi.fn();
    const { grabber } = open(change);
    drag(grabber, [50, 70, 90], { up: false });
    clock += 300;
    fireEvent.pointerUp(grabber, { pointerId: 1, pointerType: "touch", clientX: 100, clientY: 90 });
    expect(change).not.toHaveBeenCalled();
  });

  it("past its top it stretches from the bottom edge and does not leave it; not under reduced motion", () => {
    const { sheet, grabber } = open();
    drag(grabber, [60, 20], { up: false });
    expect(sheet.style.translate).toBe("0 0px");
    expect(Number(sheet.style.scale.split(" ")[1])).toBeGreaterThan(1);
    expect(Number(sheet.style.scale.split(" ")[1])).toBeLessThan(1 + 24 / 800);
    fireEvent.pointerUp(grabber, { pointerId: 1, clientY: 20 });
    expect(sheet.style.scale).toBe("");
    document.documentElement.dataset.motion = "reduced";
    drag(grabber, [60, 20], { up: false });
    expect(sheet.style.scale).toBe("");
  });

  it("caught on its way home it goes on from where it is", () => {
    const { sheet, grabber } = open();
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((el, p) => (el === sheet ? new Proxy(real(el, p), { get: (t, k) => (k === "translate" ? "0px 60px" : Reflect.get(t, k)) }) : real(el, p)));
    drag(grabber, [50, 60], { up: false });
    expect(sheet.style.translate).toBe("0 70px");
    expect(sheet.style.transition).toBe("none");
  });

  it("an owner that keeps it open gets it back", async () => {
    const { sheet, grabber } = open(() => undefined); // `open` stays true
    drag(grabber, [50, 200, 400], { gap: 400 });
    expect(sheet.style.translate).toBe("0 800px");
    await frames();
    expect(sheet.style.translate).toBe("");
    expect(document.querySelector<HTMLElement>("[data-slot=sheet-overlay]")!.style.opacity).toBe("");
  });

  it("a cancelled pointer (the browser took the finger) never closes it", () => {
    const change = vi.fn();
    const { sheet, grabber } = open(change);
    drag(grabber, [50, 250, 450], { up: false });
    fireEvent.pointerCancel(grabber, { pointerId: 1, clientY: 450 });
    expect(change).not.toHaveBeenCalled();
    expect(sheet.style.translate).toBe("");
  });
});

describe("pulling the sheet by its content", () => {
  it("a finger drags it down from the very top of what it scrolls", () => {
    const { sheet, row } = open();
    drag(row, [300, 340], { up: false });
    expect(sheet.style.translate).toBe("0 40px");
  });

  it("scrolled content, a push up, a sideways swipe, a field and a mouse are left alone", () => {
    const { sheet, body, row } = open();
    const still = () => expect(sheet.style.translate).toBe("");
    drag(row, [300, 260]);
    still();
    drag(row, [300, 320], { xs: [100, 180] });
    still();
    drag(screen.getByRole("textbox"), [300, 360]);
    still();
    fireEvent.pointerDown(row, { pointerId: 2, pointerType: "mouse", clientY: 300 });
    fireEvent.pointerMove(row, { pointerId: 2, pointerType: "mouse", clientY: 360 });
    still();
    body.scrollTop = 120;
    drag(row, [300, 360]);
    still();
  });

  it("the finger that dragged the sheet does not scroll the page or press what it started on", () => {
    const { sheet, row } = open();
    const pressed = vi.fn();
    row.addEventListener("click", pressed);
    drag(row, [300, 340], { up: false });
    const move = new Event("touchmove", { bubbles: true, cancelable: true });
    Object.defineProperty(move, "changedTouches", { value: [{ clientX: 100, clientY: 345 }] });
    row.dispatchEvent(move);
    expect(move.defaultPrevented).toBe(true);
    fireEvent.pointerUp(row, { pointerId: 1, clientY: 340 });
    fireEvent.click(row);
    expect(pressed).not.toHaveBeenCalled();
    expect(sheet).toBeInTheDocument();
  });
});
