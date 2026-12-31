/** #265 (ACA-001): a link to a section lands on it: focus on its heading, held in view while the page still grows,
 *  released at the person's first move; an open dialog is waited for; a missing section is reported. */
import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { landOnHref, landOnSection, sectionOf, stopLanding } from "./hash-landing";

let top = 0;
const scrolled = vi.fn();
function section(id = "calendar") {
  const s = document.createElement("section");
  s.id = id;
  s.setAttribute("aria-labelledby", `pf-${id}`);
  s.innerHTML = `<h2 id="pf-${id}">Takvim</h2>`;
  s.getBoundingClientRect = () => ({ top }) as DOMRect;
  s.scrollIntoView = () => {
    scrolled();
    top = 80;
  };
  document.body.appendChild(s);
  return s;
}
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  document.body.innerHTML = "<button id='opener'>x</button>";
  top = 900;
  scrolled.mockClear();
});
afterEach(() => {
  stopLanding();
  vi.useRealTimers();
});

describe("landOnSection", () => {
  it("waits for the section, focuses its heading and follows it while the page grows", async () => {
    landOnSection("calendar");
    await wait(500);
    section();
    await wait(150);
    expect(document.activeElement?.id).toBe("pf-calendar");
    expect(scrolled).toHaveBeenCalledTimes(1);
    top = 1400; // the sections above it loaded
    await wait(150);
    expect(scrolled).toHaveBeenCalledTimes(2);
    expect(top).toBe(80);
  });

  it("a section a SettleStack still holds back is not landed on; it is once it shows", async () => {
    const s = section();
    let shown = false;
    s.checkVisibility = () => shown;
    landOnSection("calendar");
    await wait(1700); // longer than the time the focus is taken again
    expect(scrolled).not.toHaveBeenCalled();
    document.getElementById("opener")?.focus();
    shown = true;
    await wait(150);
    expect(scrolled).toHaveBeenCalledTimes(1);
    expect(document.activeElement?.id).toBe("pf-calendar");
  });

  it("the person's first scroll ends it", async () => {
    section();
    landOnSection("calendar");
    await wait(150);
    window.dispatchEvent(new Event("wheel"));
    top = 700;
    await wait(1000);
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it("waits for an open dialog, and takes the focus again when the dialog gives it back to its opener", async () => {
    section();
    const dialog = document.createElement("div");
    dialog.setAttribute("aria-modal", "true");
    document.body.appendChild(dialog);
    landOnSection("calendar");
    await wait(300);
    expect(document.activeElement).toBe(document.body);
    dialog.remove();
    await wait(150);
    expect(document.activeElement?.id).toBe("pf-calendar");
    document.getElementById("opener")!.focus();
    await wait(150);
    expect(document.activeElement?.id).toBe("pf-calendar");
  });

  it("reports a section the page does not have; an address without one does nothing", async () => {
    const missing = vi.fn();
    expect(landOnHref("/profile#nope", { onMissing: missing })).toBe(true);
    await wait(3300);
    expect(missing).toHaveBeenCalledTimes(1);
    expect(landOnHref("/profile")).toBe(false);
    expect(sectionOf("/profile#calendar")).toBe("calendar");
  });
});
