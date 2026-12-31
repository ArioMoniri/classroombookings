// Glisse sprint 2026-12, transitions lane: popups grow from their trigger and leave faster, scroll edges, the route veil.
// jsdom has no layout and no transitions: these pin the DOM and the CSS contract; the tester lane measures frames.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Command, CommandDialog, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RouteFade } from "@/components/ui/transitions/route-fade";
import { I18nProvider } from "@/lib/i18n/provider";
import { cssSpring } from "@/lib/motion";

let pathname = "/reserve";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

const css = readFileSync(join(process.cwd(), "src/components/ui/glisse/transitions.css"), "utf8");
/** The declarations of the first rule with exactly this selector. */
const rule = (selector: string) => {
  const at = css.indexOf(`${selector} {`);
  expect(at, selector).toBeGreaterThan(-1);
  return css.slice(at, css.indexOf("}", at));
};
afterEach(() => vi.restoreAllMocks());

describe("popups grow out of their trigger", () => {
  it("popover, menu and select share .gl-pop and the trigger's transform origin", async () => {
    render(
      <>
        <Popover open>
          <PopoverTrigger>P</PopoverTrigger>
          <PopoverContent data-testid="pop">x</PopoverContent>
        </Popover>
        <Select open items={{ a: "A" }} defaultValue="a">
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent data-testid="sel">
            <SelectItem value="a">A</SelectItem>
          </SelectContent>
        </Select>
      </>,
    );
    for (const id of ["pop", "sel"]) expect(await screen.findByTestId(id)).toHaveClass("gl-pop", "origin-(--transform-origin)");
    // the select's list is the scroller, so Base UI's arrows know when there is more
    expect(screen.getByRole("listbox", { hidden: true })).toHaveClass("overflow-y-auto", "min-h-0");
    expect(rule(".gl-pop")).toContain("transform-origin: var(--transform-origin");
  });

  it("a menu's items scroll inside the glass, and a caller's max height still reaches them", async () => {
    render(
      <DropdownMenu open>
        <DropdownMenuTrigger>M</DropdownMenuTrigger>
        <DropdownMenuContent className="max-h-80 overflow-y-auto">
          <DropdownMenuItem>Bir</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    const menu = await screen.findByRole("menu");
    expect(menu).toHaveClass("gl-pop", "flex", "flex-col", "max-h-80");
    expect(menu).not.toHaveClass("gl-edges");
    const scroller = menu.querySelector("[data-slot=dropdown-menu-scroll]")!;
    expect(scroller).toHaveClass("gl-edges", "min-h-0", "overflow-y-auto");
    expect(scroller.contains(screen.getByRole("menuitem", { name: "Bir" }))).toBe(true);
  });

  it("leaves faster than it enters, and only transform and opacity move", () => {
    const enter = rule(".gl-pop");
    const exit = rule(".gl-pop[data-ending-style]");
    expect(enter).toContain("transform var(--spring-glass-morph-ms)");
    expect(exit).toContain("transform var(--dur-fast) var(--ease-in)");
    expect(exit).toContain("pointer-events: none");
    expect(cssSpring.glassMorph.ms).toBeGreaterThan(120);
    // transitions, so an interrupted popup turns back from where it is; a keyframe would jump to its first frame
    for (const r of [enter, exit]) expect(r).not.toMatch(/animation|filter|width|height/);
  });

  it("nothing outranks the start state, or a popup opens with a jump", () => {
    // the rule this replaces, `.t-panel-slide[data-open]:not(…)`, was stronger than its own [data-starting-style]
    expect(css).not.toMatch(/\.gl-pop[^{},]*\[data-open\]/);
    expect(css.indexOf(".gl-pop[data-starting-style] {")).toBeGreaterThan(css.indexOf(".gl-pop {"));
    const dev = readFileSync(join(process.cwd(), "src/components/ui/transitions/transitions-dev.css"), "utf8");
    expect(dev).not.toContain("t-panel-slide");
  });

  it("a popup re-opened on its way out is the same element, without a second starting style", async () => {
    const ui = (open: boolean) => (
      <Popover open={open}>
        <PopoverTrigger>P</PopoverTrigger>
        <PopoverContent data-testid="pop">x</PopoverContent>
      </Popover>
    );
    // an exit that never ends by itself: the interruption happens in the middle of it
    Element.prototype.getAnimations = () => [{ finished: new Promise(() => undefined), pending: false, playState: "running" }] as unknown as Animation[];
    try {
      const { rerender } = render(ui(true));
      const popup = await screen.findByTestId("pop");
      rerender(ui(false));
      expect(popup).toHaveAttribute("data-ending-style");
      rerender(ui(true));
      await act(async () => void (await new Promise((r) => requestAnimationFrame(r))));
      expect(screen.getByTestId("pop")).toBe(popup);
      expect(popup).not.toHaveAttribute("data-starting-style");
      expect(popup).not.toHaveAttribute("data-ending-style");
    } finally {
      Reflect.deleteProperty(Element.prototype, "getAnimations");
    }
  });

  it("reduced motion (OS or in-app): no growth", () => {
    expect(css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"))).toContain(".gl-pop[data-slot] { transform: none; }");
    expect(css).toContain(':root[data-motion="reduced"] .gl-pop[data-slot] { transform: none; }');
  });
});

describe("scroll edges", () => {
  it("lines go only where the browser draws the fade instead", () => {
    const supports = css.slice(css.indexOf("@supports (animation-timeline: scroll())"));
    expect(css.slice(0, css.indexOf("@supports (animation-timeline"))).not.toContain("box-shadow: none");
    expect(supports).toContain('[data-slot="command-input-wrapper"]');
    expect(supports).toContain("box-shadow: none");
  });

  it("the command list fades and grows from its search field", () => {
    Element.prototype.scrollIntoView ??= () => undefined; // cmdk calls it; jsdom has none
    render(
      <I18nProvider initialLocale="tr">
        <CommandDialog open>
          <Command>
            <CommandInput />
            <CommandList>
              <CommandItem>Bir</CommandItem>
            </CommandList>
          </Command>
        </CommandDialog>
      </I18nProvider>,
    );
    expect(document.querySelector("[data-slot=dialog-content]")).toHaveClass("gl-palette", "t-modal");
    expect(document.querySelector("[data-slot=command-list]")).toHaveClass("gl-edges");
    expect(rule(".t-modal.gl-palette[data-slot]")).toContain("transform-origin: top center");
  });
});

describe("phone dialog bars", () => {
  it("rest on the scroller's edges, over a popup of the same flat colour", () => {
    render(
      <I18nProvider initialLocale="tr">
        <Dialog open>
          <DialogContent>
            <DialogTitle>Yeni derslik</DialogTitle>
          </DialogContent>
        </Dialog>
      </I18nProvider>,
    );
    expect(screen.getByRole("dialog")).toHaveClass("max-sm:bg-none", "max-sm:bg-(--mat-thick-solid)");
    expect(css).toContain('[data-slot="dialog-header"] { top: calc(-1 * var(--dialog-pad)); }');
    expect(css).toContain('[data-slot="dialog-footer"] { bottom: calc(-1 * var(--dialog-pad)); }');
  });
});

describe("RouteFade", () => {
  const veil = () => document.querySelector("[data-slot=route-veil]");
  const page = (except?: string) => (
    <RouteFade except={except}>
      <input aria-label="Ad" />
    </RouteFade>
  );

  it("no veil on the first load; one per navigation, and the page itself never remounts", () => {
    pathname = "/reserve";
    const { rerender } = render(page());
    expect(veil()).toBeNull();
    const field = screen.getByRole("textbox");
    fireEvent.change(field, { target: { value: "yarım" } });
    pathname = "/rooms";
    rerender(page());
    const first = veil();
    expect(first).toHaveAttribute("aria-hidden");
    expect(screen.getByRole("textbox")).toBe(field);
    expect(field).toHaveValue("yarım");
    rerender(page());
    expect(veil()).toBe(first);
    pathname = "/bookings";
    rerender(page());
    expect(veil()).not.toBe(first);
  });

  it("stays out of a section that has its own", () => {
    pathname = "/admin/rooms";
    const { rerender } = render(page("/admin"));
    pathname = "/admin/users";
    rerender(page("/admin"));
    expect(veil()).toBeNull();
    pathname = "/admin";
    rerender(page("/admin"));
    expect(veil()).not.toBeNull();
  });

  it("the veil never takes a click, and reduced motion has none", () => {
    expect(rule(".gl-route-veil")).toContain("pointer-events: none");
    expect(css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"))).toContain(".gl-route-veil { display: none; }");
    expect(css).toContain(':root[data-motion="reduced"] .gl-route-veil { display: none; }');
  });
});
