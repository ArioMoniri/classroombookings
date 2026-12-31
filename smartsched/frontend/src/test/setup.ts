import "@testing-library/jest-dom/vitest";
import { cleanup, configure, waitFor } from "@testing-library/react";
import { afterAll, afterEach, vi } from "vitest";

// waitFor / findBy give up after 1 s by default, which a busy machine exceeds while the page is still working.
// A passing assertion still returns at once; only a real failure waits longer.
configure({ asyncUtilTimeout: 3_000 });

afterEach(() => {
  cleanup();
});

// A menu or a dialog is in the page a few milliseconds before it takes clicks (Radix gives it `pointer-events` one
// render later). On a busy machine a test clicked in between and failed (pod run #288). A click waits for that moment,
// as a person's does; on something that never takes clicks it still throws user-event's own error.
vi.mock("@testing-library/user-event", async (original) => {
  const real = await original<typeof import("@testing-library/user-event")>();
  const takesClicks = (el: Element) => {
    for (let at: Element | null = el; at; at = at.parentElement) {
      const v = getComputedStyle(at).pointerEvents;
      if (v && v !== "inherit" && v !== "unset") return v !== "none";
    }
    return true;
  };
  const setup: typeof real.userEvent.setup = (...options) => {
    const user = real.userEvent.setup(...options);
    const click: typeof user.click = async (el) => {
      if (!takesClicks(el) && options[0]?.pointerEventsCheck !== 0) {
        await waitFor(() => {
          if (!takesClicks(el)) throw new Error("not clickable yet");
        }).catch(() => undefined);
      }
      return user.click(el);
    };
    return { ...user, click };
  };
  const userEvent = { ...real.userEvent, setup };
  return { ...real, userEvent, default: userEvent };
});

// A timer that outlives its test file fires after jsdom is gone ("window is not defined") and fails the whole run,
// although every test passed; whether it does depends on how fast the machine is. What is left is cleared at the end
// (registered first, so it runs after the file's own afterAll hooks).
const left = new Set<ReturnType<typeof setTimeout>>();
function track(name: "setTimeout" | "setInterval") {
  const real = globalThis[name] as (...args: unknown[]) => ReturnType<typeof setTimeout>;
  const tracked = (...args: unknown[]) => {
    const id = real(...args);
    left.add(id);
    return id;
  };
  Object.assign(globalThis, { [name]: Object.defineProperties(tracked, Object.getOwnPropertyDescriptors(real)) });
}
track("setTimeout");
track("setInterval");
afterAll(() => {
  for (const id of left) clearTimeout(id);
  left.clear();
});

// jsdom lacks these browser APIs used by Radix/base-ui and the grid.
if (typeof window !== "undefined") {
  if (!window.matchMedia) {
    window.matchMedia = (query: string): MediaQueryList => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    });
  }
  if (!window.ResizeObserver) {
    class ResizeObserverStub {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    window.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  }
}

// F-CH-1: the message dictionaries are one chunk per language in the app; component tests read both at once
import { loadMessages } from "@/lib/i18n";
import { PRESS_ONCE } from "@/components/ui/press-once";
await Promise.all([loadMessages("tr"), loadMessages("en")]);

// a test presses "Kaydet" again a few milliseconds after the answer; people do not (ui/press-once.ts)
PRESS_ONCE.ms = 0;
