/**
 * Perf round 1 (2026-12-23, docs/testing/perf/2026-12-23-perf-round-1.md): the unit-level half of the fixes measured on the
 * running stack. Each block names the measured number it removes.
 */
import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChartCard, type ChartCardProps } from "./charts/chart-card";
import type { ChartColumn } from "./charts/chart-csv";
import { SegmentedControl, rem, rootFontPx } from "./ui/segmented-control";

const SRC = join(__dirname, "..");
const read = (rel: string) => readFileSync(join(SRC, rel), "utf8");

afterEach(() => vi.restoreAllMocks());

/* ------------------------------------------------------------------- F-MA-1 / F-MB-3: root 32 px reflow */

/** jsdom has no layout: the measured track is `trackPx` wide, rendered (offsetParent set), at a `rootPx` root font. */
function mockLayout(trackPx: number, rootPx: number) {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    return { width: this.dataset.part === "track" && this.style.display === "inline-grid" ? trackPx : 0, height: 0, x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, toJSON: () => ({}) } as DOMRect;
  });
  vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockReturnValue(document.body);
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((el: Element, pseudo?: string | null) => {
    const cs = real(el, pseudo);
    return el === document.documentElement ? ({ ...cs, fontSize: `${rootPx}px`, getPropertyValue: cs.getPropertyValue.bind(cs) } as CSSStyleDeclaration) : cs;
  });
}

describe("F-MA-1 / F-MB-3 · SegmentedControl keeps its natural width in rem, so a 32 px root folds it into the select", () => {
  const options = [{ value: "WEEK", label: "Sınav haftaları" }, { value: "TERM", label: "Dönemin tamamı" }];
  const parts = (container: HTMLElement) => {
    const wrapper = container.querySelector<HTMLElement>("[data-slot=segmented-control]")!;
    const style = container.querySelector("style")!.textContent ?? "";
    return { segW: wrapper.style.getPropertyValue("--seg-w"), intrinsic: wrapper.style.containIntrinsicInlineSize, query: /\(max-width: ([^)]+)\)/.exec(style)?.[1] };
  };
  it("16 px root, 270 px track: 16.875rem everywhere, the query one px below", () => {
    mockLayout(270, 16);
    const { container } = render(<SegmentedControl aria-label="Kapsam" options={options} />);
    expect(parts(container)).toEqual({ segW: "16.875rem", intrinsic: "16.875rem", query: "16.8125rem" });
  });
  it("32 px root, the same labels measure 540 px: the SAME rem values (the threshold doubled in px with the font)", () => {
    mockLayout(540, 32);
    const { container } = render(<SegmentedControl aria-label="Kapsam" options={options} />);
    expect(parts(container)).toEqual({ segW: "16.875rem", intrinsic: "16.875rem", query: "16.8125rem" });
  });
  it("the first-paint estimate is in rem too (a 16 px root), never a px value", () => {
    mockLayout(0, 16); // not rendered: the estimate stays
    const { container } = render(<SegmentedControl aria-label="Kapsam" options={options} />);
    const p = parts(container);
    expect(p.segW.endsWith("rem")).toBe(true);
    expect(p.query?.endsWith("rem")).toBe(true);
    expect(read("components/ui/segmented-control.tsx")).not.toMatch(/`\$\{natural[^`]*px`/);
  });
  it("helpers: rootFontPx falls back to 16 without a readable root font; rem() prints 4 decimals at most", () => {
    expect(rootFontPx()).toBe(16);
    expect(rem(16.875)).toBe("16.875");
    expect(rem(17)).toBe("17");
    expect(rem(1 / 3)).toBe("0.3333");
  });
  it("the heatmap's source note may break inside a workbook file name", () => {
    expect(read("components/analytics/rooms-heat.tsx")).toMatch(/\[overflow-wrap:anywhere\]" data-testid="heat-source-note"/);
  });
});

/* ------------------------------------------------------------------- F-MB-1: /exams/invigilation CLS 0.157 at 390 */

describe("F-MB-1 · /exams/invigilation: the board-run notice is the plans panel's first row and the panel is its own node", () => {
  const src = read("components/invigilation/invigilation-view.tsx");
  it("the notice renders inside #invig-panel-plans, spanning both columns on lg", () => {
    const panel = src.indexOf('id="invig-panel-plans"');
    const notice = src.indexOf("<BoardRunNotice");
    const aside = src.indexOf("<aside", panel);
    expect(panel).toBeGreaterThan(0);
    expect(notice).toBeGreaterThan(panel);
    expect(notice).toBeLessThan(aside);
    expect(src.slice(panel, notice)).toContain('className="min-w-0 lg:col-span-2"');
    // nothing of it above the placeholder any more
    expect(src.slice(0, panel).match(/<BoardRunNotice/g)).toBeNull();
  });
  it("the loading placeholder and the three panels carry keys, so React never morphs the placeholder into the panel", () => {
    expect(src).toMatch(/<div key="loading" className="grid min-h-\[60dvh\][^>]*data-testid="invig-loading"/);
    expect(src).toMatch(/<div key="no-runs" [^>]*data-testid="invig-no-runs"/);
    expect(src).toMatch(/<div key="pool" id="invig-panel-pool"/);
    expect(src).toMatch(/<div key="plans" id="invig-panel-plans"/);
  });
});

/* ------------------------------------------------------------------- F-MB-1: /dashboard hero 7–21 px shifts */

describe("F-MB-1 · /dashboard: the hero skeletons are the height of what replaces them", () => {
  const src = read("components/dashboard/dashboard-view.tsx");
  it("the room-use number skeleton has a text baseline (an invisible digit), not an empty 1lh box on the baseline", () => {
    const i = src.indexOf('data-testid="hero-number-loading"');
    const tag = src.slice(src.lastIndexOf("<Skeleton", i), src.indexOf("</Skeleton>", i));
    expect(tag).not.toContain("h-[1lh]");
    expect(tag).not.toContain("align-baseline");
    expect(tag).toContain('<span className="invisible">0</span>');
  });
  it("the plan status skeleton is one title-3 line at every width (measured 22 px at 390)", () => {
    const i = src.indexOf('data-testid="dashboard-plan-loading"');
    const tag = src.slice(src.lastIndexOf("<Skeleton", i), i);
    expect(tag).toContain("h-[1lh]");
    expect(tag).not.toContain("h-[2lh]");
  });
});

/* ------------------------------------------------------------------- F-MB-1 / F-CH: ChartCard loading room */

type Row = { day: string; v: number };
const rows: Row[] = [{ day: "2026-10-12", v: 3 }, { day: "2026-10-13", v: 8 }, { day: "2026-10-14", v: 1 }];
const columns: ChartColumn<Row>[] = [{ key: "day", label: "Gün", kind: "date" }, { key: "v", label: "Doluluk", kind: "number" }];
const card = (over: Partial<ChartCardProps<Row>> = {}) => (
  <ChartCard<Row> id="perf" title="Saat dilimine göre" summary="Öğle en yoğun." state="ready" columns={columns} rows={rows} series={1} height={180} {...over}>
    {() => <div data-testid="plot" />}
  </ChartCard>
);

describe("ChartCard · the menu and the footer keep their room while loading; the plot box is the plot height", () => {
  it("loading: an invisible, inert menu button and footer pair stand where the real ones will", () => {
    const { container } = render(card({ state: "loading" }));
    const menu = container.querySelector<HTMLElement>("[data-chart-menu-reserved]")!;
    const footer = container.querySelector<HTMLElement>("[data-chart-footer-reserved]")!;
    expect(menu).toHaveAttribute("aria-hidden");
    expect(menu.className).toContain("invisible");
    expect(footer).toHaveAttribute("aria-hidden");
    expect(footer.className).toContain("invisible");
    const buttons = footer.querySelectorAll("button");
    expect(buttons.length).toBe(2);
    for (const b of [...buttons, ...menu.querySelectorAll("button")]) {
      expect(b).toBeDisabled();
      expect(b).toHaveAttribute("tabindex", "-1");
    }
    expect(container.querySelector("[data-chart-footer]")).toBeNull();
    expect(container.querySelector("[data-chart-menu]")).toBeNull();
    expect(screen.queryByTestId("chart-csv-perf")).toBeNull();
  });
  it("ready: the real menu and footer, no reserved copies", () => {
    const { container } = render(card());
    expect(container.querySelector("[data-chart-menu-reserved]")).toBeNull();
    expect(container.querySelector("[data-chart-footer-reserved]")).toBeNull();
    expect(container.querySelector("[data-chart-footer]")).not.toBeNull();
    expect(container.querySelector("[data-chart-menu]")).not.toBeNull();
    expect(screen.getByTestId("chart-csv-perf")).toBeInTheDocument();
  });
  it("empty and error states reserve nothing (their boxes are not followed by a footer)", () => {
    const a = render(card({ state: "empty", rows: [] }));
    expect(a.container.querySelector("[data-chart-footer-reserved]")).toBeNull();
    a.unmount();
    const b = render(card({ state: "error" }));
    expect(b.container.querySelector("[data-chart-footer-reserved]")).toBeNull();
  });
  it("the plot's box is exactly the plot height, so the lazy chunk's 100 % skeleton changes nothing", () => {
    render(card());
    const box = screen.getByTestId("chart-plot-perf").firstElementChild as HTMLElement;
    expect(box.getAttribute("aria-hidden")).toBe("true");
    expect(box.style.height).toBe("180px");
    const lazy = read("components/charts/chart-lazy.tsx");
    expect(lazy.match(/<ChartSkeleton height="100%" testId="chart-skeleton-lazy" \/>/g)?.length).toBe(3);
  });
});
