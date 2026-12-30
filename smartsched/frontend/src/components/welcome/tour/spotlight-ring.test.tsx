/** WG-05 / HX-05: the ring stays on its target when the page around it grows (a list that loads above it). */
import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SpotlightRing } from "./spotlight-ring";

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

it("follows a target that is moved by something else's new size", async () => {
  const watched = new Map<Element, () => void>();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private cb: () => void) {}
      observe(el: Element) {
        watched.set(el, this.cb);
      }
      unobserve() {}
      disconnect() {}
    },
  );
  const form = document.createElement("section");
  const target = document.createElement("div");
  form.appendChild(target);
  document.body.appendChild(form);
  let top = 100;
  target.getBoundingClientRect = () => ({ x: 10, y: top, top, left: 10, right: 110, bottom: top + 40, width: 100, height: 40, toJSON: () => ({}) }) as DOMRect;
  render(<SpotlightRing target={target} reduceMotion />);
  expect((await screen.findByTestId("tour-ring")).style.top).toBe("96px");
  top = 140;
  act(() => watched.get(form)?.());
  await waitFor(() => expect(screen.getByTestId("tour-ring").style.top).toBe("136px"));
});
