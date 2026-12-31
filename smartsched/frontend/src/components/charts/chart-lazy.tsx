"use client";
// SmartSched charts (CH-02, docs/design/v3/charts.md §5.1, §10): the only doors to ECharts. Each form is its own
// `next/dynamic` chunk (`ssr: false`), so a route pays for the engine only when a ChartCard renders a plot, and a
// route without a chart pays 0 kB. Never import ./chart-form-* or ./evil/** directly from app code. Original work.
// The loading skeleton is 100 % tall: ChartCard renders the plot in a box of the plot height, so the chunk's arrival
// changes nothing in the layout (perf round 1, 2026-12-23: the 240 px default in a 180 px plot moved the dashboard
// twice by 60 px).
import dynamic from "next/dynamic";
import { ChartSkeleton } from "./chart-skeleton";
import type { AreaFormProps, BarFormProps, LineFormProps } from "./chart-form-types";

export const LazyBarChart = dynamic<BarFormProps>(() => import("./chart-form-bar").then((m) => m.BarForm), {
  ssr: false,
  loading: () => <ChartSkeleton height="100%" testId="chart-skeleton-lazy" />,
});

export const LazyLineChart = dynamic<LineFormProps>(() => import("./chart-form-line").then((m) => m.LineForm), {
  ssr: false,
  loading: () => <ChartSkeleton height="100%" testId="chart-skeleton-lazy" />,
});

export const LazyAreaChart = dynamic<AreaFormProps>(() => import("./chart-form-area").then((m) => m.AreaForm), {
  ssr: false,
  loading: () => <ChartSkeleton height="100%" testId="chart-skeleton-lazy" />,
});
