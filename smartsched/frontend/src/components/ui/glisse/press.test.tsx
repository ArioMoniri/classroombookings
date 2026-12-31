// Glisse sprint, motion lane (2026-12-25): press light and stretch, lens lift, drag-to-select, and what must not change:
// busy, keyboard, declined changes, reduced motion, dense places.
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Button, IconButton } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const SLOT = 100;
const P = { pointerId: 1, isPrimary: true, button: 0, buttons: 1, pointerType: "mouse" };
const down = (el: Element, clientX = 0, clientY = 0, more = {}) => fireEvent.pointerDown(el, { ...P, clientX, clientY, ...more });
const move = (clientX: number, clientY = 0) => fireEvent.pointerMove(window, { ...P, clientX, clientY });
const up = (el: Element | Window = window, clientX = 0) => fireEvent.pointerUp(el, { ...P, buttons: 0, clientX });

beforeEach(() => {
  HTMLElement.prototype.setPointerCapture ??= () => {};
  // jsdom has no layout: segments sit side by side, 100 px each
  vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (this: HTMLElement) {
    return /tab|radio/.test(this.getAttribute("role") ?? "") ? [...this.parentElement!.querySelectorAll("[role=tab],[role=radio]")].indexOf(this) * SLOT : 0;
  });
});
afterEach(() => {
  up();
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete document.documentElement.dataset.motion;
});

describe("press", () => {
  it("lights up under the pointer, follows it, grows and stretches, and springs back on release", () => {
    vi.useFakeTimers();
    render(<Button>Kaydet</Button>);
    const b = screen.getByRole("button");
    vi.spyOn(b, "getBoundingClientRect").mockReturnValue({ left: 10, top: 10, width: 100, height: 32 } as DOMRect);
    down(b, 40, 20);
    expect(b.dataset.lit).toBe("on");
    expect(b.style.getPropertyValue("--press-x")).toBe("30px");
    expect(b.style.getPropertyValue("--press-y")).toBe("10px");
    expect(b.style.scale).toBe("1.04");
    move(140, 20);
    expect(b.style.getPropertyValue("--press-x")).toBe("130px");
    const [x, y] = b.style.scale.split(" ").map(Number);
    expect(x).toBeGreaterThan(1.04);
    expect(y).toBeLessThan(1.04);
    expect(x).toBeLessThan(1.09);
    expect(parseFloat(b.style.translate)).toBeGreaterThan(0);
    expect(parseFloat(b.style.translate)).toBeLessThanOrEqual(3);
    up();
    expect(b.dataset.lit).toBe("out");
    expect(b.style.scale).toBe("");
    expect(b.style.translate).toBe("");
    act(() => void vi.advanceTimersByTime(300));
    expect(b).not.toHaveAttribute("data-lit");
  });

  it("a finger grows it more than a mouse; another pointer does not end the press", () => {
    render(<Button>Kaydet</Button>);
    const b = screen.getByRole("button");
    down(b, 0, 0, { pointerType: "touch" });
    expect(b.style.scale).toBe("1.25");
    fireEvent.pointerUp(window, { ...P, pointerId: 2 });
    expect(b.dataset.lit).toBe("on");
    fireEvent.pointerCancel(window, P);
    expect(b.dataset.lit).toBe("out");
  });

  it("icon, ghost and destructive buttons, menu triggers and table cells get the light only", () => {
    render(
      <>
        <IconButton label="Sil">x</IconButton>
        <Button variant="ghost">Hayalet</Button>
        <Button variant="destructive">Kaldır</Button>
        <Button aria-haspopup="menu">Menü</Button>
        <table><tbody><tr><td><Button variant="outline">Satır</Button></td></tr></tbody></table>
      </>,
    );
    for (const b of screen.getAllByRole("button")) {
      down(b);
      move(50, 50);
      expect(b.dataset.lit, b.textContent!).toBe("on");
      expect(b.style.scale, b.textContent!).toBe("");
      expect(b.style.translate, b.textContent!).toBe("");
      up();
    }
  });

  it("bare and link buttons, right clicks and disabled or busy buttons do not react", () => {
    render(
      <>
        <Button variant="bare">Hücre</Button>
        <Button variant="link">Bağlantı</Button>
        <Button disabled>Kapalı</Button>
        <Button busy>Kaydediliyor</Button>
      </>,
    );
    for (const b of screen.getAllByRole("button")) {
      down(b);
      fireEvent.keyDown(b, { key: "Enter" });
      expect(b, b.textContent!).not.toHaveAttribute("data-lit");
      up();
    }
    render(<Button>Sağ</Button>);
    down(screen.getByRole("button", { name: "Sağ" }), 0, 0, { button: 2 });
    expect(screen.getByRole("button", { name: "Sağ" })).not.toHaveAttribute("data-lit");
  });

  it("Enter shows for at least 120 ms from the middle and still clicks once; the caller's handlers run", async () => {
    const onClick = vi.fn();
    const onKeyDown = vi.fn();
    const onPointerDown = vi.fn();
    render(<Button {...{ onClick, onKeyDown, onPointerDown }}>Kaydet</Button>);
    const b = screen.getByRole("button");
    b.focus();
    await userEvent.keyboard("{Enter}");
    expect(b.dataset.lit).toBe("on");
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(b.dataset.lit).toBe("out"));
    await userEvent.click(b);
    expect(onPointerDown).toHaveBeenCalledTimes(1);
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("reduced motion (in-app switch): the light only", () => {
    document.documentElement.dataset.motion = "reduced";
    render(<Button>Kaydet</Button>);
    const b = screen.getByRole("button");
    down(b);
    move(50);
    expect(b.dataset.lit).toBe("on");
    expect(b.style.scale + b.style.translate).toBe("");
  });

  it("a chip stretches; a chip with a remove button is lit only, and both still toggle", async () => {
    const toggle = vi.fn();
    render(<><Chip selected={false} onSelectedChange={toggle}>A</Chip><Chip onRemove={() => {}} removeLabel="Kaldır">B</Chip></>);
    const [a, b] = [screen.getByRole("button", { name: "A" }), screen.getByRole("button", { name: "B" })];
    down(a);
    expect(a.style.scale).not.toBe("");
    up();
    down(b);
    expect(b.style.scale).toBe("");
    expect(b.dataset.lit).toBe("on");
    up();
    await userEvent.click(a);
    expect(toggle).toHaveBeenCalledExactlyOnceWith(true);
  });
});

const OPTIONS = [{ value: "a", label: "Gün" }, { value: "b", label: "Hafta" }, { value: "c", label: "Ay", disabled: true }, { value: "d", label: "Yıl" }];

describe("SegmentedControl: lift and drag-to-select", () => {
  const seg = (props: Partial<React.ComponentProps<typeof SegmentedControl>> = {}) => {
    const { container } = render(<SegmentedControl options={OPTIONS} defaultValue="a" collapse={false} {...props} />);
    return { tabs: screen.getAllByRole("tab"), thumb: container.querySelector<HTMLElement>("[data-lens=segment]")! };
  };

  it("held, the thumb lifts and goes to the pressed segment; the click selects it", async () => {
    const onValueChange = vi.fn();
    const { tabs, thumb } = seg({ onValueChange });
    down(tabs[1]);
    expect(thumb).toHaveAttribute("data-held", "");
    expect(thumb.style.translate).toBe("100px");
    expect(onValueChange).not.toHaveBeenCalled();
    up(tabs[1]);
    expect(thumb).not.toHaveAttribute("data-held");
    fireEvent.click(tabs[1]);
    expect(onValueChange).toHaveBeenCalledExactlyOnceWith("b");
    await vi.waitFor(() => expect(thumb.style.translate).toBe(""));
    expect(thumb.style.transform).toBe("translateX(100%)");
  });

  it("a drag carries the thumb, stays on the track, skips disabled segments and selects where it is let go", async () => {
    const onValueChange = vi.fn();
    const { tabs, thumb } = seg({ onValueChange });
    tabs[0].focus();
    down(tabs[0], 50);
    move(100);
    expect(thumb).toHaveAttribute("data-held", "drag");
    expect(thumb.style.translate).toBe("50px");
    move(255);
    expect(tabs[2]).not.toHaveAttribute("data-over");
    move(900);
    expect(thumb.style.translate).toBe("300px");
    expect(tabs[3]).toHaveAttribute("data-over");
    expect(onValueChange).not.toHaveBeenCalled();
    up(tabs[3], 900);
    // the browser's own click after the drag is swallowed
    fireEvent.click(tabs[0]);
    expect(onValueChange).toHaveBeenCalledExactlyOnceWith("d");
    expect(document.activeElement).toBe(tabs[3]);
    expect(tabs[3]).not.toHaveAttribute("data-over");
    await vi.waitFor(() => expect(thumb.style.translate).toBe(""));
    expect(thumb.style.transform).toBe("translateX(300%)");
  });

  it("a declined change, a cancelled drag and a release off the control go home", () => {
    vi.useFakeTimers();
    const { tabs, thumb } = seg({ value: "a", defaultValue: undefined, onValueChange: () => {} });
    down(tabs[0], 50);
    move(150);
    up(tabs[1], 150);
    expect(thumb.style.translate).toBe("100px");
    act(() => void vi.advanceTimersByTime(300));
    expect(thumb.style.translate).toBe("");
    down(tabs[0], 50);
    move(150);
    fireEvent.pointerCancel(window, P);
    expect(thumb.style.translate).toBe("");
    down(tabs[1]);
    up(document.body);
    expect(thumb.style.translate).toBe("");
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
  });

  it("reduced motion: no travel, dragging still selects", () => {
    document.documentElement.dataset.motion = "reduced";
    const onValueChange = vi.fn();
    const { tabs, thumb } = seg({ onValueChange });
    down(tabs[0], 50);
    move(150);
    expect(thumb.style.translate).toBe("");
    expect(tabs[1]).toHaveAttribute("data-over");
    up(tabs[1], 150);
    expect(onValueChange).toHaveBeenCalledExactlyOnceWith("b");
  });

  it("arrow keys still select, without a lift", async () => {
    const { tabs, thumb } = seg();
    tabs[0].focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(tabs[1]).toHaveAttribute("aria-selected", "true");
    expect(document.activeElement).toBe(tabs[1]);
    expect(thumb).not.toHaveAttribute("data-held");
  });
});

describe("Tabs: the same indicator", () => {
  const tabs = (variant?: "line") =>
    render(
      <Tabs defaultValue="a">
        <TabsList variant={variant}><TabsTrigger value="a">Bir</TabsTrigger><TabsTrigger value="b">İki</TabsTrigger></TabsList>
        <TabsContent value="a">Panel 1</TabsContent><TabsContent value="b">Panel 2</TabsContent>
      </Tabs>,
    ).container;

  it("drag-to-select switches the panel", () => {
    const c = tabs();
    const [a, b] = screen.getAllByRole("tab");
    const thumb = c.querySelector<HTMLElement>("[data-slot=tabs-indicator]")!;
    down(a, 50);
    expect(thumb).toHaveAttribute("data-held");
    move(160);
    expect(thumb.style.translate).toBe("100px");
    up(b, 160);
    expect(b).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Panel 2")).toBeVisible();
  });

  it("the line variant keeps its plain indicator", () => {
    const c = tabs("line");
    expect(c.querySelector("[data-lens]")).toBeNull();
    down(screen.getAllByRole("tab")[0], 50);
    move(160);
    up();
    expect(screen.getAllByRole("tab")[0]).toHaveAttribute("aria-selected", "true");
  });
});

describe("Switch and Slider", () => {
  it("the switch thumb lifts, follows a drag and lands on the side it is let go on", async () => {
    const change = vi.fn();
    render(<Switch aria-label="Bildirim" onCheckedChange={(v) => change(v)} />);
    const s = screen.getByRole("switch");
    const thumb = s.querySelector<HTMLElement>("[data-lens]")!;
    down(s);
    expect(thumb).toHaveAttribute("data-held", "");
    move(6);
    expect(thumb.style.transform).toBe("translateX(6px)");
    move(60);
    expect(thumb.style.transform).toBe("translateX(16px)");
    up(s);
    fireEvent.click(s);
    expect(change).toHaveBeenCalledExactlyOnceWith(true);
    expect(s).toHaveAttribute("aria-checked", "true");
    await vi.waitFor(() => expect(thumb.style.transform).toBe(""));
    // back towards off, but let go on the same side: nothing changes
    down(s, 100);
    move(95);
    expect(thumb.style.transform).toBe("translateX(-5px)");
    up(s);
    expect(thumb.style.transform).toBe("");
    expect(change).toHaveBeenCalledTimes(1);
  });

  it("a tap, Space and a label click toggle the switch once each; a disabled one does not lift", async () => {
    const change = vi.fn();
    render(<><label>Bildirim <Switch onCheckedChange={(v) => change(v)} /></label><Switch disabled aria-label="Kapalı" /></>);
    const s = screen.getAllByRole("switch")[0];
    await userEvent.click(s);
    s.focus();
    await userEvent.keyboard(" ");
    await userEvent.click(screen.getByText("Bildirim"));
    expect(change.mock.calls.map(([v]) => v)).toEqual([true, false, true]);
    const off = screen.getByRole("switch", { name: "Kapalı" });
    down(off);
    expect(off.querySelector("[data-held]")).toBeNull();
  });

  it("the slider knob lifts while held; the box Base UI measures and the keyboard are unchanged", async () => {
    render(<Slider min={0} max={10} step={1} defaultValue={[4]} aria-label="Kapasite" />);
    const thumb = document.querySelector<HTMLElement>("[data-slot=slider-thumb]")!;
    const knob = thumb.querySelector<HTMLElement>("[data-lens=knob]")!;
    down(thumb);
    expect(knob).toHaveAttribute("data-held");
    expect(thumb).not.toHaveAttribute("data-held");
    up();
    expect(knob).not.toHaveAttribute("data-held");
    const input = thumb.querySelector("input")!;
    act(() => input.focus());
    await userEvent.keyboard("{ArrowRight}");
    expect(input).toHaveValue("5");
  });
});

describe("controls.css", () => {
  const css = readFileSync(join(process.cwd(), "src/components/ui/glisse/controls.css"), "utf8");

  it("no backdrop-filter or displacement, transitions only on transform and opacity, and durations from tokens", () => {
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(rules).not.toMatch(/backdrop-filter|filter:|url\(/);
    for (const [, list] of rules.matchAll(/transition:([^;]+);/g)) {
      for (const part of list.split(/,(?![^(]*\))/)) expect(part.trim()).toMatch(/^(scale|opacity) var\(--(dur|spring)-/);
    }
  });

  it("the press light is under the label, never over it", () => {
    expect(css).toMatch(/\[data-lit\] \{\s+isolation: isolate;/);
    expect(css).toMatch(/\[data-lit\]::before \{[^}]*z-index: -1;/);
  });

  it("the lift is off under reduced motion and opaque under reduced transparency and more contrast", () => {
    expect(css).toMatch(/prefers-reduced-motion: no-preference\) \{\s+:root:not\(\[data-motion="reduced"\]\) \[data-lens\]\[data-held\]/);
    expect(css.match(/--lens-clear: 1/g)).toHaveLength(3);
  });
});
