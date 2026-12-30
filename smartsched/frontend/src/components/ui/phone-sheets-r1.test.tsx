// Flow-loop round 1, lane A (T-R1-02 / T-R1-03 / T-R1-07): phone sheets and dialogs. jsdom has no layout, so these
// pin the class contract and the DOM semantics; e2e/loop-r1-laneA.spec.ts measures the boxes on a stack.sh build.
import { act, render, screen } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ResponsiveDialog } from "@/components/moderation/responsive-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { footerLift } from "@/components/ui/footer-lift";
import { KbdHint, modKeyLabel } from "@/components/ui/kbd-hint";
import { KeyboardClearance, overlapWith } from "@/components/ui/keyboard-clearance";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SHEET_REVEAL_MS } from "@/components/ui/sheet";
import { TOASTER_MOBILE_OFFSET, TOASTER_OFFSET } from "@/components/ui/sonner";
import { I18nProvider } from "@/lib/i18n/provider";

afterEach(() => vi.restoreAllMocks());

const tr = (ui: React.ReactNode) => render(<I18nProvider initialLocale="tr">{ui}</I18nProvider>);

describe("Dialog on phones is a column: sticky header and footer, a scrolling body, an opaque surface (T-R1-03)", () => {
  it("puts the children in a scrolling body with the keyboard scroll padding and keeps the popup from scrolling", () => {
    tr(
      <Dialog open>
        <DialogContent data-testid="dlg">
          <DialogHeader>
            <DialogTitle>Yerel hesap oluştur</DialogTitle>
            <DialogDescription>Açıklama</DialogDescription>
          </DialogHeader>
          <form>
            <input aria-label="Ad" />
            <DialogFooter>
              <button type="submit">Oluştur</button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>,
    );
    const popup = screen.getByTestId("dlg");
    expect(popup).toHaveClass("flex", "flex-col", "max-sm:overflow-hidden", "max-sm:max-h-[calc(100dvh-3rem-var(--kb-inset,0px))]", "max-sm:bg-(--mat-thick-solid)");
    expect(popup).not.toHaveClass("max-sm:overflow-y-auto");
    const body = popup.querySelector("[data-slot=dialog-body]")!;
    expect(body).toHaveClass("overflow-y-auto", "min-h-0", "flex-1", "scroll-pb-24", "[&>*]:scroll-pb-24");
    expect(body.contains(screen.getByRole("button", { name: "Oluştur" }))).toBe(true);
    // the keyboard-clearance element rides inside the body, after the children
    expect(body.querySelector("[data-slot=keyboard-clearance]")).not.toBeNull();
  });

  it("the header sticks to the top and the footer to the bottom of the body on phones, both on the solid material", () => {
    tr(
      <Dialog open>
        <DialogContent>
          <DialogHeader data-testid="hdr">
            <DialogTitle>Başlık</DialogTitle>
          </DialogHeader>
          <DialogFooter data-testid="ftr">
            <button type="button">Kaydet</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>,
    );
    expect(screen.getByTestId("hdr")).toHaveClass("max-sm:sticky", "max-sm:top-0", "max-sm:z-10", "max-sm:bg-(--mat-thick-solid)");
    expect(screen.getByTestId("ftr")).toHaveClass("max-sm:sticky", "max-sm:bottom-0", "max-sm:z-10", "max-sm:bg-(--mat-thick-solid)", "-mx-5", "-mb-5");
  });

  it("the close buttons are named in the user's language (T-R1-07: 'Close' leaked into the Turkish UI)", () => {
    tr(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Başlık</DialogTitle>
          <DialogFooter showCloseButton />
        </DialogContent>
      </Dialog>,
    );
    const names = screen.getAllByRole("button").map((b) => b.textContent?.trim());
    expect(names).toEqual(["Kapat", "Kapat"]);
    // the icon close button sits on the popup (not in the scroller), above the sticky header
    const icon = document.querySelector("[data-slot=dialog-close]")!;
    expect(icon.closest("[data-slot=dialog-body]")).toBeNull();
    expect(icon).toHaveClass("absolute", "z-20");
  });
});

describe("Sheet keyboard clearance (T-R1-02)", () => {
  it("the popup and its direct children carry scroll-padding-bottom for the sticky footer, and the clearance element", () => {
    tr(
      <Sheet open>
        <SheetContent side="bottom" data-testid="sheet">
          <SheetHeader>
            <SheetTitle>Talep</SheetTitle>
            <SheetDescription>Açıklama</SheetDescription>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto">
            <textarea aria-label="Not" />
          </div>
          <SheetFooter>
            <button type="button">Talep et</button>
          </SheetFooter>
        </SheetContent>
      </Sheet>,
    );
    const popup = screen.getByTestId("sheet");
    expect(popup).toHaveClass("scroll-pb-24", "[&>*]:scroll-pb-24");
    expect(popup.querySelector("[data-slot=keyboard-clearance]")).not.toBeNull();
  });

  it("scrolls a focused field into its nearest scroller after the focus and again when the viewport resizes (the keyboard)", () => {
    vi.useFakeTimers();
    const scrolled: string[] = [];
    render(
      <div data-testid="popup">
        <input aria-label="Not" onFocus={() => undefined} />
        <input type="checkbox" aria-label="Onay" />
        <KeyboardClearance />
      </div>,
    );
    const note = screen.getByRole("textbox", { name: "Not" });
    const box = screen.getByRole("checkbox", { name: "Onay" });
    for (const el of [note, box]) (el as HTMLElement).scrollIntoView = vi.fn((o: unknown) => scrolled.push(`${el.getAttribute("aria-label")}:${JSON.stringify(o)}`));
    act(() => note.focus());
    act(() => void vi.advanceTimersByTime(100));
    expect(scrolled).toEqual(['Not:{"block":"nearest","inline":"nearest"}']);
    act(() => void window.dispatchEvent(new Event("resize")));
    act(() => void vi.advanceTimersByTime(100));
    expect(scrolled).toHaveLength(2);
    // a checkbox is not typed into: no keyboard, no scroll
    act(() => box.focus());
    act(() => void vi.advanceTimersByTime(100));
    expect(scrolled).toHaveLength(2);
    vi.useRealTimers();
  });
});

describe("KeyboardClearance under jsdom (lane F2's ask: no uncaught TypeError when scrollIntoView is missing)", () => {
  it("focusing a field whose element has no scrollIntoView is a no-op", () => {
    vi.useFakeTimers();
    render(
      <div>
        <input aria-label="Ad" />
        <KeyboardClearance />
      </div>,
    );
    const field = screen.getByRole("textbox", { name: "Ad" });
    Object.defineProperty(field, "scrollIntoView", { value: undefined, configurable: true });
    expect(typeof (field as { scrollIntoView?: unknown }).scrollIntoView).toBe("undefined");
    act(() => field.focus());
    expect(() => act(() => void vi.advanceTimersByTime(200))).not.toThrow();
    vi.useRealTimers();
  });
});

describe("overlapWith: the scroll that clears a sticky footer or header (the wish sheet's two-button footer is 164 px)", () => {
  const box = (top: number, bottom: number) => ({ top, bottom });
  it("a field under the footer scrolls down by the overlap plus the gap; under the header, up; clear, not at all", () => {
    // measured on the lane stack at 390 × 508: search 368–412, sticky footer from 344
    expect(overlapWith(box(368, 412), null, box(344, 508))).toBe(412 + 8 - 344);
    expect(overlapWith(box(40, 84), box(0, 60), null)).toBe(40 - 8 - 60);
    expect(overlapWith(box(200, 244), box(0, 60), box(344, 508))).toBe(0);
    // a footer that is not sticky lies below the scroller: nothing to do (the book sheet)
    expect(overlapWith(box(286, 350), box(60, 133), box(388, 508))).toBe(0);
  });
});

describe("KbdHint names (T-R1-07)", () => {
  it("the modifier reads as a key word, never 'Command or Control' (the EN_WORDS scan)", () => {
    render(<KbdHint keys={["mod", "K"]} data-testid="kbd" />);
    const kbd = screen.getByTestId("kbd");
    expect(kbd.getAttribute("aria-label")).toBe("Ctrl + K");
    expect(kbd.getAttribute("aria-label")).not.toMatch(/Command or Control/);
    expect(modKeyLabel(false)).toBe("Ctrl");
    expect(modKeyLabel(true)).toBe("Cmd");
  });
  it("a sequence uses the localised 'then' word", () => {
    render(<KbdHint keys={["G", "T"]} sequence thenLabel="sonra" data-testid="kbd" />);
    expect(screen.getByTestId("kbd").getAttribute("aria-label")).toBe("G sonra T");
  });
});

describe("Toaster (T-R1-06 / T-R1-07)", () => {
  it("stacks above the tab bar on phones", () => {
    expect(TOASTER_MOBILE_OFFSET.bottom).toContain("var(--shell-bottom-h");
  });
  it("#219: and on tablets, whose tab bar stays up to 1024 px, past Sonner's own 600 px", () => {
    expect(TOASTER_OFFSET.bottom).toContain("var(--shell-bottom-h");
    expect(TOASTER_OFFSET.bottom).toMatch(/^max\(1\.5rem,/); // the desktop inset is unchanged: the variable is 0 there
    expect(fs.readFileSync(path.join(import.meta.dirname, "sonner.tsx"), "utf8")).toContain("offset={TOASTER_OFFSET}");
  });
});

describe("R15 NAI-005: toasts keep clear of the buttons of an open sheet", () => {
  it("a footer at the bottom edge gives its room, one in the middle of the screen gives none", () => {
    expect(footerLift({ top: 740, bottom: 844 }, 844)).toBe(104);
    expect(footerLift({ top: 836, bottom: 884 }, 900)).toBe(64);
    expect(footerLift({ top: 500, bottom: 560 }, 900)).toBe(0);
    expect(footerLift({ top: 0, bottom: 0 }, 844)).toBe(0);
  });
  it("the stack starts above it while the sheet is open", () => {
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return (this.dataset.slot === "sheet-footer" ? { top: window.innerHeight - 90, bottom: window.innerHeight } : { top: 0, bottom: 0 }) as DOMRect;
    });
    const { unmount } = tr(
      <Sheet open>
        <SheetContent side="bottom">
          <SheetTitle>Rezervasyon</SheetTitle>
          <SheetFooter>
            <button type="button">Talep et</button>
          </SheetFooter>
        </SheetContent>
      </Sheet>,
    );
    const lift = () => document.documentElement.style.getPropertyValue("--modal-footer-h");
    expect(lift()).toBe("90px");
    for (const o of [TOASTER_MOBILE_OFFSET, TOASTER_OFFSET]) expect(o.bottom).toContain("var(--modal-footer-h");
    unmount();
    expect(lift()).toBe("");
    rect.mockRestore();
  });
});

describe("Phone sheets end at the viewport bottom at every frame (flow-loop R1 #14, MOBILE.md M-04)", () => {
  // The 40 px tail the testers measured (box bottom 884 on an 844 px viewport, 38 px a frame later, 0 at rest) was the
  // entry transition: the bottom sheet started from `translate-y-[2.5rem]`, so for the first 270 ms its box and its
  // footer button sat below the edge. The sheet now grows from the bottom edge (origin bottom, scale 0.96 → 1), which
  // keeps the box bottom pinned to the viewport bottom on every frame; the phone Dialog mapping does the same.
  const read = (rel: string) => fs.readFileSync(path.join(import.meta.dirname, rel), "utf8");

  it("the bottom sheet's entry and exit never move the box: no translate offset, a bottom-anchored scale instead", () => {
    tr(
      <Sheet open>
        <SheetContent side="bottom" data-testid="sheet">
          <SheetTitle>Rezervasyon</SheetTitle>
        </SheetContent>
      </Sheet>,
    );
    const popup = screen.getByTestId("sheet");
    expect(popup.className).not.toMatch(/data-\[side=bottom\]:data-(starting|ending)-style:translate-y/);
    expect(popup).toHaveClass("data-[side=bottom]:origin-bottom", "data-[side=bottom]:data-starting-style:scale-y-[0.96]", "data-[side=bottom]:data-ending-style:scale-y-[0.96]");
    // flow-loop R3 #65: the scale is vertical only, so the sheet width (and its 16 px gutters) holds on every frame
    expect(popup.className).not.toMatch(/data-\[side=bottom\]:data-(starting|ending)-style:scale-\[/);
    expect(popup.className).toContain("transition-[translate,scale,opacity]");
    // the side sheets keep their horizontal slide (they do not touch the viewport bottom)
    expect(popup).toHaveClass("data-[side=right]:data-starting-style:translate-x-[2.5rem]");
  });

  it("the phone Dialog (withdraw confirm) grows from the bottom edge too, and reduced motion clears the scale", () => {
    const css = read("transitions/transitions-dev.css");
    const phone = css.slice(css.indexOf("@media (width < 40rem)"));
    const block = phone.slice(0, phone.indexOf("}\n}") + 3);
    expect(block).toContain("transform-origin: bottom center");
    expect(block).not.toContain("translateY(");
    expect(block).toMatch(/transform: scale\(0\.9\d\)/);
    const globals = read("../../app/globals.css");
    const reduced = globals.match(/\[data-slot="sheet-content"\]:is\(\[data-starting-style\], \[data-ending-style\]\) \{[^}]*\}/g) ?? [];
    expect(reduced.length).toBeGreaterThanOrEqual(2);
    for (const rule of reduced) expect(rule).toContain("scale: none !important");
  });
});

describe("Bottom sheets keep the focused field above the keyboard line (flow-loop R5 #124, MOBILE.md M-12)", () => {
  // The priority note (y 704–748 of 844) and the reset word (y 672–716) sat under a 40 % keyboard: the clearance's
  // `block: "nearest"` only clears the sticky footer, so a field in the lower half of a tall sheet stays at the
  // bottom edge of the scroller, which the keyboard covers. A bottom sheet now also centres the focused field in its
  // scroller after the keyboard's first frame, and again whenever the (visual) viewport resizes.
  const scrolledOf = (els: HTMLElement[]) => {
    const scrolled: string[] = [];
    for (const el of els) el.scrollIntoView = vi.fn((o: unknown) => scrolled.push(`${el.getAttribute("aria-label")}:${JSON.stringify(o)}`));
    return scrolled;
  };

  it("centres a focused text field on focus and again on a viewport resize; a checkbox is left alone", () => {
    vi.useFakeTimers();
    tr(
      <Sheet open>
        <SheetContent side="bottom" data-testid="sheet">
          <SheetTitle>Öncelik</SheetTitle>
          <div className="overflow-y-auto">
            <textarea aria-label="Not" />
            <input type="checkbox" aria-label="Onay" />
          </div>
          <SheetFooter>
            <button type="button">Kaydet</button>
          </SheetFooter>
        </SheetContent>
      </Sheet>,
    );
    const note = screen.getByRole("textbox", { name: "Not" });
    const box = screen.getByRole("checkbox", { name: "Onay" });
    const scrolled = scrolledOf([note, box]);
    act(() => note.focus());
    act(() => void vi.advanceTimersByTime(SHEET_REVEAL_MS + 20));
    // the clearance's "nearest" runs first (footer overlap), the sheet's "center" is the final position
    expect(scrolled.at(-1)).toBe('Not:{"block":"center","inline":"nearest"}');
    const before = scrolled.length;
    act(() => void window.dispatchEvent(new Event("resize")));
    act(() => void vi.advanceTimersByTime(SHEET_REVEAL_MS + 20));
    expect(scrolled.slice(before).at(-1)).toBe('Not:{"block":"center","inline":"nearest"}');
    act(() => box.focus());
    act(() => void vi.advanceTimersByTime(SHEET_REVEAL_MS + 20));
    expect(scrolled.filter((s) => s.startsWith("Onay"))).toEqual([]);
    vi.useRealTimers();
  });

  it("a side sheet (desktop inspector) does not centre: no keyboard covers it", () => {
    vi.useFakeTimers();
    tr(
      <Sheet open>
        <SheetContent side="right">
          <SheetTitle>Filtre</SheetTitle>
          <input aria-label="Ara" />
        </SheetContent>
      </Sheet>,
    );
    const field = screen.getByRole("textbox", { name: "Ara" });
    const scrolled = scrolledOf([field]);
    act(() => field.focus());
    act(() => void vi.advanceTimersByTime(SHEET_REVEAL_MS + 20));
    expect(scrolled.some((s) => s.includes('"center"'))).toBe(false);
    vi.useRealTimers();
  });

  it("a field without scrollIntoView (jsdom) is a no-op", () => {
    vi.useFakeTimers();
    tr(
      <Sheet open>
        <SheetContent side="bottom">
          <SheetTitle>Sıfırla</SheetTitle>
          <input aria-label="Kelime" />
        </SheetContent>
      </Sheet>,
    );
    const field = screen.getByRole("textbox", { name: "Kelime" });
    Object.defineProperty(field, "scrollIntoView", { value: undefined, configurable: true });
    act(() => field.focus());
    expect(() => act(() => void vi.advanceTimersByTime(SHEET_REVEAL_MS + 20))).not.toThrow();
    vi.useRealTimers();
  });

  it("the phone ResponsiveDialog is that bottom sheet: the popup is the scroller, capped by the keyboard-aware height, with a sticky footer", () => {
    const mm = window.matchMedia;
    window.matchMedia = (query: string) => ({ ...mm(query), matches: query === "(max-width: 767px)" }) as MediaQueryList;
    try {
      tr(
        <ResponsiveDialog open onOpenChange={() => undefined} title="Öncelik" footer={<button type="button">Kaydet</button>} testId="rd">
          <textarea aria-label="Not" />
        </ResponsiveDialog>,
      );
      const popup = screen.getByTestId("rd");
      expect(popup).toHaveAttribute("data-side", "bottom");
      expect(popup).toHaveClass("overflow-y-auto", "data-[side=bottom]:max-h-[calc(100dvh-3rem-var(--kb-inset,0px))]");
      expect(popup.className).not.toContain("max-h-[92dvh]");
      expect(popup.querySelector("[data-slot=sheet-footer]")).toHaveClass("sticky", "bottom-0");
      expect(popup.querySelector("[data-slot=keyboard-clearance]")).not.toBeNull();
    } finally {
      window.matchMedia = mm;
    }
  });
});
