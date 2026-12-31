/** Glisse sprint, layout lane (2026-12-25): the measured layout defects stay fixed. */
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { pageActionsCapsule } from "@/components/admin/kit";
import { fieldSurface } from "@/components/ui/field-styles";

const SRC = resolve(__dirname, "..");
const read = (p: string) => readFileSync(resolve(SRC, p), "utf8");
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx") && !f.includes(".test."));

/** the class string that contains `mark` */
const classOf = (file: string, mark: string) => read(file).split(/["`]/).find((x) => x.includes(mark)) ?? "";

describe("phone: at most three blurred surfaces", () => {
  // top bar + tab bar blur; every bar that floats above the tab bar is solid, so a popover or a toast is the third
  it("every fixed or sticky action bar below lg drops its blur pass", () => {
    const bars = files.flatMap((f) => read(f).split("\n").map((line, i) => ({ at: `${f}:${i + 1}`, line }))).filter(({ line }) => /glass-chrome/.test(line) && /(fixed|sticky)[^"]*bottom-|bottom-[^"]*(fixed|sticky)/.test(line) && !/data-slot="tab-bar"/.test(line));
    expect(bars.length).toBeGreaterThan(5);
    const blurred = bars.filter(({ at, line }) => !/--mat-chrome-filter:none/.test(line) && !/ui\/(toolbar|sheet)\.tsx|admin\/kit\.tsx/.test(at)).map((x) => x.at);
    expect(blurred).toEqual([]);
    expect(pageActionsCapsule).toContain("max-lg:[--mat-chrome-filter:none]");
  });
  it("the page-actions capsule is as wide as its buttons", () => {
    expect(pageActionsCapsule.split(" ")).toEqual(expect.arrayContaining(["max-lg:w-fit", "max-lg:ml-auto", "max-lg:rounded-3xl"]));
  });
});

describe("phone: whole words and whole targets", () => {
  it("a tab column is at least as wide as its label at the default text size", () => {
    expect(classOf("components/shell/tab-bar.tsx", "grid-flow-col")).toContain("@min-[18rem]:auto-cols-[minmax(max-content,1fr)]");
    expect(classOf("components/shell/tab-bar.tsx", "line-clamp-2")).toContain("@min-[18rem]:[overflow-wrap:normal]");
  });
  it("calendar days are 44 px tall and seven columns fit 44 px each on touch", () => {
    const src = read("components/bookings/date-picker.tsx");
    expect(src).toContain("pointer-coarse:h-11");
    expect(src).toContain("pointer-coarse:w-[min(21.5rem,calc(100vw-1rem))]");
  });
  it("the wish sheet's two actions share one row on a phone", () => {
    expect(classOf("components/moderation/wish-sheet.tsx", "-bottom-5")).toMatch(/(^| )flex-row flex-wrap /);
  });
});

describe("/bookings: the sticky row", () => {
  // at top-2 it covered the search and the notifications; the sticky header cells of the grid stay below it
  it("rests under the top bar, above the grid's own sticky cells", () => {
    expect(classOf("components/bookings/bookings-view.tsx", "sticky top-")).toContain("top-[calc(var(--shell-top-h)+0.25rem)] z-30");
    expect(read("components/bookings/booking-grid.tsx")).toContain('ref={wrapRef} className="relative isolate"');
  });
});

describe("tokens", () => {
  it("no panel, row or field sets a literal pixel radius of the scale (4, 6, 8, 10, 12)", () => {
    // the sources of ui/{checkbox,dropdown-menu,select} and vendored prompts keep theirs (5, 7, 20 px)
    const literal = files.flatMap((f) => [...read(f).matchAll(/rounded-\[(4|6|8|10|12)px\]/g)].map((m) => `${f} ${m[0]}`));
    expect(literal).toEqual([]);
  });
  it("a field stands on the thick colour under the control edge, like the outline button", () => {
    expect(fieldSurface).toContain("bg-(--mat-thick)");
    expect(fieldSurface).toContain("shadow-(--edge-control)");
    expect(fieldSurface).not.toContain("bg-fill-3");
    expect(classOf("components/ui/input-group.tsx", "group/input-group relative")).toContain("bg-(--mat-thick)");
  });
  it("the palette's search field shows its focus", () => {
    expect(read("components/ui/command.tsx")).toContain("has-[[data-slot=command-input]:focus-visible]:outline-2");
  });
});

describe("sidebar rhythm", () => {
  it("child rows keep their 28 px (flex-1 in a column collapsed them to 19) and hubs stand 4 px apart", () => {
    const src = read("components/shell/sidebar.tsx");
    expect(src).toContain('cn(ROW, "h-7 flex-none pl-9 font-normal text-label-2")');
    expect(src).toContain('collapsed ? "items-center gap-1" : "gap-1"');
  });
});

describe("sidebar: the active label in dark", () => {
  it("the pill is lighter through its colour: motion overwrites an opacity class on a layoutId element", () => {
    const pill = read("components/shell/sidebar.tsx").split("\n").find((x) => x.includes('layoutId="sidebar-glass-active"')) ?? "";
    expect(pill).toContain("dark:bg-tint-soft/65");
    expect(pill).not.toMatch(/opacity-\d/);
  });
});

describe("press feedback", () => {
  // Tailwind 4 writes `active:scale-*` to the CSS property `scale`; a list with only `transform` makes the press snap.
  // button.tsx and chip.tsx carry their own fix (motion lane).
  it("a control that shrinks on press names `scale` in its transition", () => {
    const snaps = files
      .filter((f) => !/ui\/(button|chip)\.tsx$/.test(f))
      .flatMap((f) => read(f).split("\n").map((line, i) => ({ at: `${f}:${i + 1}`, line })))
      .filter(({ line }) => /active:scale-(\[0\.|9\d)/.test(line) && !/transition-(\[[^\]]*\bscale\b[^\]]*\]|transform|all)/.test(line))
      .map((x) => x.at);
    expect(snaps).toEqual([]);
  });
});

it("the studio's step list and summary stay below the floating search bar while the page scrolls", () => {
  const src = readFileSync(resolve(process.cwd(), "src/components/studio/studio-view.tsx"), "utf8");
  expect(src).not.toMatch(/sticky top-\d/);
  expect(src.match(/sticky top-\[calc\(var\(--shell-top-h\)/g)).toHaveLength(3);
});
