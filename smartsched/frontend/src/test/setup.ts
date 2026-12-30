import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterAll, afterEach } from "vitest";

// waitFor / findBy give up after 1 s by default, which a busy machine exceeds while the page is still working.
// A passing assertion still returns at once; only a real failure waits longer.
configure({ asyncUtilTimeout: 3_000 });

afterEach(() => {
  cleanup();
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
