// glisse design sprint 2026-12 (docs/design/v3/glisse-sprint-2026-12.md): the three planes, the refraction switch and the bend.
import { act, render, renderHook, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { appearanceHeadScript } from "@/components/shell/appearance-init";
import { useAppearancePreferences } from "@/components/ui/appearance-preferences";
import { Card, CardFooter } from "@/components/ui/card";
import { SidebarGlass } from "@/components/ui/sidebar-glass";
import { TOAST_CLASSNAMES } from "@/components/ui/sonner";
import { bezel, createBend, depthOf, pullAt } from "./refraction";
import { refractionAllowed, useRefractionAllowed } from "./refraction-switch";
import { useGlassRefraction } from "./use-glass-refraction";

const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
const utility = (name: string) => css.match(new RegExp(`@utility ${name} \\{([^}]*)\\}`))?.[1] ?? "";
const root = document.documentElement;

function browser({ ua = "Mozilla/5.0 Chrome/141.0", fine = true, plain = false } = {}) {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(ua);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("pointer: fine") ? fine : query.includes("prefers-contrast") ? plain : false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete root.dataset.glisseRefraction;
  delete root.dataset.transparency;
  localStorage.clear();
});

describe("three planes", () => {
  it("only what floats over content blurs", () => {
    for (const name of ["glass-thick", "glass-chrome"]) expect(utility(name)).toMatch(/backdrop-filter/);
    for (const name of ["glass-ultra-thin", "glass-thin", "glass-sidebar", "glass-regular"]) {
      expect(utility(name)).toMatch(/background/);
      expect(utility(name)).not.toMatch(/backdrop-filter/);
    }
    expect(utility("glass-regular")).toContain("--mat-regular-solid");
  });
  it("both card names are one solid look; the sidebar is a tint", () => {
    render(
      <>
        <Card data-testid="plain" />
        <Card data-testid="glass" variant="glass">
          <CardFooter data-testid="footer" />
        </Card>
        <SidebarGlass aria-label="nav" />
      </>,
    );
    for (const id of ["plain", "glass"]) {
      expect(screen.getByTestId(id)).toHaveClass("bg-(--card-fill)", "edge-card");
      expect(screen.getByTestId(id).className).not.toMatch(/glass-/);
    }
    expect(screen.getByTestId("footer").className).not.toMatch(/hairline/);
    expect(screen.getByRole("navigation", { name: "nav" })).toHaveClass("glass-sidebar");
  });
});

describe("refraction switch", () => {
  it("only Chromium with a fine pointer refracts", () => {
    browser();
    expect(refractionAllowed()).toBe(true);
    browser({ ua: "Mozilla/5.0 Version/27.0 Safari/605.1" });
    expect(refractionAllowed()).toBe(false);
    browser({ fine: false });
    expect(refractionAllowed()).toBe(false);
    browser({ plain: true });
    expect(refractionAllowed()).toBe(false);
  });
  it("<html data-glisse-refraction=off> turns it off live", async () => {
    browser();
    const { result } = renderHook(() => useRefractionAllowed());
    expect(result.current).toBe(true);
    await act(async () => {
      root.dataset.glisseRefraction = "off";
      await Promise.resolve();
    });
    expect(result.current).toBe(false);
  });
  it("the in-app reduce transparency preference sets it, before paint too", () => {
    const { result } = renderHook(() => useAppearancePreferences("7"));
    act(() => result.current.update({ transparency: "reduced" }));
    expect(root.dataset.glisseRefraction).toBe("off");
    act(() => result.current.update({ transparency: "system" }));
    expect(root.dataset.glisseRefraction).toBeUndefined();

    localStorage.setItem("smartsched.appearance.lastUser", "7");
    localStorage.setItem("smartsched.appearance.7", JSON.stringify({ transparency: "reduced" }));
    new Function(appearanceHeadScript)();
    expect(root.dataset.glisseRefraction).toBe("off");
  });
});

describe("the bend", () => {
  const box = { width: 200, height: 40, radius: 20 };
  it("is strongest at the rim, follows its normal, and leaves the middle alone", () => {
    expect(bezel(0)).toBeCloseTo(1);
    expect(bezel(1)).toBeCloseTo(0);
    expect(bezel(0.2)).toBeGreaterThan(bezel(0.6));
    expect(depthOf(box)).toBe(12);
    expect(pullAt(0, 0, box)).toEqual([0, 0]);
    expect(pullAt(0, -19.5, box)[1]).toBeLessThan(-0.5);
    expect(pullAt(99.5, 0, box)[0]).toBeGreaterThan(0.5);
    expect(pullAt(99, 19, box)).toEqual([0, 0]); // outside the round end
  });

  const canvas = () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: () => undefined,
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,");
  };
  it("adds one hidden filter and takes it away", () => {
    canvas();
    expect(createBend({ width: 0, height: 0, radius: 0 })).toBeNull();
    const bend = createBend(box)!;
    expect(bend.filter).toMatch(/^url\("#glass-bend-\d+"\)$/);
    expect(document.getElementsByTagName("feDisplacementMap")).toHaveLength(2);
    bend.remove();
    expect(document.getElementsByTagName("feDisplacementMap")).toHaveLength(0);
  });

  describe("on an element", () => {
    beforeEach(() => {
      canvas();
      vi.stubGlobal(
        "ResizeObserver",
        class {
          constructor(private readonly run: () => void) {}
          observe() {
            this.run();
          }
          disconnect() {}
        },
      );
      vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(200);
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(40);
    });
    function Glass({ on = true }: { on?: boolean }) {
      const ref = useRef<HTMLSpanElement>(null);
      useGlassRefraction(ref, on);
      return <span ref={ref} data-testid="g" />;
    }
    it("bends when allowed and cleans up when switched off", async () => {
      browser();
      const { rerender } = render(<Glass />);
      await vi.waitFor(() => expect(screen.getByTestId("g")).toHaveAttribute("data-bent"), 3000);
      expect(document.getElementsByTagName("feDisplacementMap")).toHaveLength(2);
      rerender(<Glass on={false} />);
      expect(screen.getByTestId("g")).not.toHaveAttribute("data-bent");
      expect(document.getElementsByTagName("feDisplacementMap")).toHaveLength(0);
    });
    it("stays plain in other browsers", async () => {
      browser({ ua: "Mozilla/5.0 Firefox/146.0" });
      render(<Glass />);
      await new Promise((r) => setTimeout(r, 260));
      expect(screen.getByTestId("g")).not.toHaveAttribute("data-bent");
    });
  });
});

describe("#200 toasts", () => {
  it("blur through the thick material's token, which reduced transparency sets to none", () => {
    expect(TOAST_CLASSNAMES.toast).toContain("[backdrop-filter:var(--mat-thick-filter)]");
    expect(TOAST_CLASSNAMES.toast).not.toMatch(/backdrop-(blur|saturate)/);
    const reduced = [css.slice(css.indexOf(':root[data-transparency="reduced"]')), css.slice(css.indexOf("@media (prefers-reduced-transparency: reduce)"))];
    for (const block of reduced) expect(block.slice(0, block.indexOf("--scene-mesh"))).toContain("--mat-thick-filter: none");
  });
});
