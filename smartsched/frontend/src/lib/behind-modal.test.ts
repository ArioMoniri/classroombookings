// #299: nothing takes the focus out of an open dialog by itself.
import { afterEach, expect, it, vi } from "vitest";
import { focusAfter } from "@/components/bookings/focus-after";
import { behindModal } from "./behind-modal";
import { focusWhenSettled } from "./focus-when-settled";

afterEach(() => vi.useRealTimers());

const page = (popup: string) => {
  document.body.innerHTML = `<main id="main" tabindex="-1"><button id="row">x</button></main><div ${popup}><button id="in">y</button></div>`;
  return document.getElementById("row")!;
};

it("knows an open modal from a closing one and from an anchored panel", () => {
  expect(behindModal(page('aria-modal="true"'))).toBe(true);
  expect(behindModal(document.getElementById("in")!)).toBe(false);
  for (const p of ['aria-modal="true" data-closed=""', 'aria-modal="true" data-ending-style=""', 'aria-modal="false"', ""]) expect(behindModal(page(p))).toBe(false);
});

it("focusAfter and focusWhenSettled wait for the dialog to go", () => {
  vi.useFakeTimers();
  const row = page('aria-modal="true"');
  document.getElementById("in")!.focus();
  focusAfter(["#row"], 0);
  focusWhenSettled(() => row);
  vi.advanceTimersByTime(700);
  expect(document.getElementById("in")).toHaveFocus();
  document.querySelector("[aria-modal]")!.remove();
  vi.advanceTimersByTime(200);
  expect(row).toHaveFocus();
});
