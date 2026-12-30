"use client";

import { HelperFileLink } from "@/components/helper/file-link";
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, FileUp, PlayCircle, XOctagon } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { PageHeader } from "@/components/common/page-header";
import { trPercent } from "@/components/common/tr-suffix";
import { isImportBoard, partialCounts, runDotTone } from "@/components/runs/runs-list";
import { useActiveTerm, useTermKindLabel } from "@/components/shell/term-switcher";
import { useRememberedTermWeek, weekOfTerm } from "@/components/shell/workspace";
import { Button, IconButton, buttonVariants } from "@/components/ui/button";
import { StatusDot } from "@/components/ui/data-table";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { GlassPanel } from "@/components/ui/glass-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { coarseHitArea } from "@/components/ui/hit-area";
import { cn } from "@/lib/utils";
import { useMeetings, useRuns, useWeeks } from "@/lib/api/hooks";
import type { DashboardSummary, ScheduleRun } from "@/lib/api/schemas";
import { useDashboardWeek } from "@/lib/api/shell-extra";
import { useI18n } from "@/lib/i18n/provider";
import { dayName, formatDate, periodRangeLabel } from "@/lib/time";
import { BuildingBars, PeriodArea } from "./dashboard-charts";
import { latestPlan, shownWeek } from "./dashboard-model";
import { UtilisationHeatmap } from "./utilisation-heatmap";
import { serverDate } from "@/lib/server-time";

function relative(iso: string, locale: string): string {
  const diff = Date.now() - serverDate(iso).getTime();
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const mins = Math.round(diff / 60_000);
  if (Math.abs(mins) < 60) return rtf.format(-mins, "minute");
  const hours = Math.round(mins / 60);
  if (Math.abs(hours) < 48) return rtf.format(-hours, "hour");
  return rtf.format(-Math.round(hours / 24), "day");
}

export function HeroStatus({ plan }: { plan: ScheduleRun | undefined }) {
  const { t, n } = useI18n();
  if (!plan) {
    return (
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 type-title-3 text-label-2" data-testid="dashboard-plan">
        {t("glass.dashboard.noPlan")}
        {/* E2EB-F08: a real 44 px control on touch (the hit area was clipped in the wrapping line) */}
        <Link href="/generate" className={cn(buttonVariants({ variant: "outline", size: "md" }), "pointer-coarse:min-h-11")} data-testid="dashboard-make-plan">
          {t("glass.dashboard.makePlan")}
        </Link>
      </p>
    );
  }
  if (isImportBoard(plan)) {
    return (
      <p className="flex items-start gap-2 type-title-3" data-testid="dashboard-plan">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 stroke-[2] text-status-feasible-fg" aria-hidden />
        <span className="min-w-0 text-label-1">
          {t("glass.dashboard.publishedBoard", { id: plan.id })}{" "}
          <Link href={`/runs/${plan.id}`} className={cn("relative type-body font-medium whitespace-nowrap text-tint-text hover:underline", coarseHitArea)}>
            {t("glass.dashboard.openRun")}
          </Link>
        </span>
      </p>
    );
  }
  const partial = partialCounts(plan);
  const unplaced = partial ? partial.total - partial.placed : 0;
  const complete = !partial && (plan.status === "FEASIBLE" || plan.status === "OPTIMAL");
  const Icon = complete ? CheckCircle2 : partial ? AlertTriangle : XOctagon;
  const tone = complete ? "text-status-feasible-fg" : partial ? "text-status-warning-fg" : "text-status-infeasible-fg";
  const text = complete ? t("glass.dashboard.allPlaced", { id: plan.id }) : partial ? t("glass.dashboard.needRoom", { n: n(unplaced), id: plan.id }) : t("glass.dashboard.noTimetable", { id: plan.id });
  return (
    <p className="flex items-start gap-2 type-title-3" data-testid="dashboard-plan">
      <Icon className={`mt-0.5 size-5 shrink-0 stroke-[2] ${tone}`} aria-hidden />
      <span className="min-w-0 text-label-1">
        {text}{" "}
        <Link href={`/runs/${plan.id}`} className={cn("relative type-body font-medium whitespace-nowrap text-tint-text hover:underline", coarseHitArea)}>
          {partial || !complete ? t("glass.dashboard.openReport") : t("glass.dashboard.openRun")}
        </Link>
      </span>
    </p>
  );
}

/** "▲ 3 · önceki yayına (#12) göre": the change against the run that was published before this one. */
export function SincePrevious({ delta, format, runId, better }: { delta: number; format: (abs: number) => string; runId: number; better?: "less" }) {
  const { t } = useI18n();
  const text = delta === 0 ? t("glass.dashboard.sameAsPrevious", { id: runId }) : t(delta > 0 ? "glass.dashboard.moreThanPrevious" : "glass.dashboard.lessThanPrevious", { d: format(Math.abs(delta)), id: runId });
  return (
    <span className={cn("block type-footnote tabular-nums", better && delta !== 0 ? (delta < 0 ? "text-status-feasible-fg" : "text-status-infeasible-fg") : "text-label-2")} data-testid="since-previous">
      {delta !== 0 ? <span aria-hidden>{delta > 0 ? "▲ " : "▼ "}</span> : null}
      {text}
    </span>
  );
}

/**
 * The four quiet numbers under the hero. Without data (F-MB-1, fix-b-2026-10-18) the same rows render with the labels
 * and a line-high placeholder per number and hint, so the hero does not grow by 110 px at 390 when the summary lands.
 */
export function QuietNumbers({ d }: { d?: DashboardSummary }) {
  const { t, locale, n } = useI18n();
  const fmt = (v: number) => new Intl.NumberFormat(locale).format(v);
  const items = [
    { label: t("glass.dashboard.toReview"), value: d?.requests_needs_review, href: "/requests?status=NEEDS_REVIEW", hint: d ? t("glass.dashboard.ofRequests", { n: n(d.requests_total) }) : true },
    { label: t("dashboard.sections"), value: d?.sections_total, href: "/requests" },
    { label: t("glass.dashboard.bookable"), value: d?.rooms_bookable, href: "/rooms", hint: d ? t("glass.dashboard.ofRooms", { n: n(d.rooms_total) }) : true },
    { label: t("glass.dashboard.conflicts"), value: d?.conflicts, href: "/timetable", since: d?.since_previous ? { delta: d.since_previous.conflicts, runId: d.since_previous.run_id } : null },
  ];
  return (
    // container-relative: the KPI labels collided at 1024 with viewport breakpoints (review §3 Dashboard 1024)
    // four numbers: one row, or two and two, never three and one (auto-fit left the fourth alone on its row)
    <div className="@container/kpi mt-6 pt-5 hairline-t">
      <dl className="grid gap-x-6 gap-y-4 @min-[16rem]/kpi:grid-cols-2 @min-[34rem]/kpi:grid-cols-4" aria-busy={d ? undefined : true}>
        {items.map((i) => (
          <div key={i.label} className="min-w-0">
            <dt className="type-footnote text-label-2">{i.label}</dt>
            <dd>
              {i.value === undefined ? (
                <div className="type-kpi">
                  <Skeleton className="h-[1lh] w-14 rounded-md" data-testid="quiet-number-loading" />
                </div>
              ) : (
                <Link href={i.href} className={cn("relative rounded-md type-kpi text-label-1 hover:text-tint-text focus-visible:outline-2 focus-visible:outline-(--focus)", coarseHitArea)}>
                  {/* round-2 T-R2-26 (R2-S-14): a plain number - the odometer's digit strips reached main.innerText
                      ('0 1 2 3 4 5 6 7 8 9'), like the run report's before T-R1-48 */}
                  <span className="tabular-nums">{fmt(i.value)}</span>
                </Link>
              )}
              {i.hint === true ? (
                <div className="type-footnote">
                  <Skeleton className="h-[1lh] w-20" data-testid="quiet-hint-loading" />
                </div>
              ) : i.hint ? (
                <span className="block type-footnote text-label-2">{i.hint}</span>
              ) : null}
              {i.since ? <SincePrevious delta={i.since.delta} runId={i.since.runId} format={fmt} better="less" /> : null}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function DashboardView() {
  const { t, locale, n } = useI18n();
  const { term, isLoading: termsLoading } = useActiveTerm();
  const kindLabel = useTermKindLabel();
  const weeks = useWeeks(term?.id);
  const [remembered, rememberWeek] = useRememberedTermWeek(term?.id);
  const lastWeek = term?.week_count ?? 1;
  // a week the person picked is asked for as is; otherwise the server measures today's week, or the closest week
  // the published plan covers (an imported board of two sheets covers weeks 1-2: T-R1-39)
  const dash = useDashboardWeek(term?.id, term && remembered !== undefined ? remembered : undefined);
  const week = shownWeek(remembered, dash.data?.utilisation_week, term ? (weekOfTerm(term) ?? 1) : 1, lastWeek);
  const runs = useRuns(term ? { term_id: term.id } : undefined);
  const pending = useMeetings(term ? { status: "NEEDS_REVIEW", term_id: term.id, page_size: 6 } : { status: "NEEDS_REVIEW", page_size: 6 });
  const d = dash.data;
  const plan = latestPlan(runs.data);
  const weekRow = weeks.data?.find((w) => w.index === week);
  const weekDates = weekRow ? `${formatDate(weekRow.start_date, locale, { day: "numeric", month: "short" })}` : "";
  const pct = d ? Math.round(d.utilisation * 100) : 0;
  // Turkish writes the sign first (%44), English after (44%): read it from Intl, not from a guess
  const pctParts = useMemo(() => (trPercent(0.5, locale).startsWith("%") ? { prefix: "%", suffix: undefined } : { prefix: undefined, suffix: "%" }), [locale]);
  const recent = (runs.data ?? []).slice(0, 6);

  if (!termsLoading && !term) {
    return (
      <div data-testid="dashboard">
        <PageHeader title={t("dashboard.title")} />
        <EmptyState title={t("glass.dashboard.emptyTitle")} description={t("glass.dashboard.emptyBody")} animation="file-to-rules" animationLabel={t("glass.dashboard.emptyTitle")} actions={
            <>
              <Button nativeButton={false} render={<Link href="/import" />}>{t("dashboard.import")}</Button>
              {/* HB-23c (helper-file-router.md §8.4): a fresh install; the helper says what a file is */}
              <HelperFileLink />
            </>
          }
        />
      </div>
    );
  }

  return (
    <div data-testid="dashboard" className="@container/dash">
      <PageHeader
        title={t("dashboard.title")}
        subtitle={term ? `${term.name} · ${kindLabel(term.kind)}` : undefined}
        actions={
          <>
            <Button variant="outline" nativeButton={false} render={<Link href="/import" />}>
              <FileUp /> {t("dashboard.import")}
            </Button>
            <Button nativeButton={false} render={<Link href="/generate" />}>
              <PlayCircle /> {t("dashboard.generate")}
            </Button>
          </>
        }
      />

      {/* One hero insight (A2): this week's room use and what still needs a room. */}
      <GlassPanel material="regular" radius="lg" className="p-5 sm:p-6" render={<section aria-labelledby="hero-title" data-testid="dashboard-hero" />}>
        <div className="@container/hero grid gap-6 @min-[52rem]/dash:grid-cols-[minmax(0,1fr)_minmax(300px,440px)]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="type-callout text-label-2">
                {t("glass.dashboard.thisWeek", { week })}
                {weekDates ? <span className="text-label-3"> · {t("glass.dashboard.weekFrom", { date: weekDates })}</span> : null}
              </p>
              <div className="ml-auto flex items-center gap-0.5 sm:ml-0" role="group" aria-label={t("glass.dashboard.weekPicker")}>
                <IconButton size="sm" className="pointer-coarse:size-11" label={t("glass.dashboard.prevWeek")} disabled={week <= 1} onClick={() => rememberWeek(week - 1)}>
                  <ChevronLeft aria-hidden />
                </IconButton>
                <IconButton size="sm" className="pointer-coarse:size-11" label={t("glass.dashboard.nextWeek")} disabled={week >= lastWeek} onClick={() => rememberWeek(week + 1)}>
                  <ChevronRight aria-hidden />
                </IconButton>
              </div>
            </div>
            {/* baseline-aligned: label and number share one baseline (review §3 "26% ticker sits 10 px high") */}
            <h2 id="hero-title" className="mt-2 flex flex-wrap items-baseline gap-x-2 type-large-title text-label-1">
              {/* F-MB-1: the words stay while the number loads, so the title wraps the same way on a phone */}
              <span>{t("glass.dashboard.roomUse")}</span>
              {d ? (
                <span className="tnum tabular-nums">{`${pctParts.prefix ?? ""}${new Intl.NumberFormat(locale).format(pct)}${pctParts.suffix ?? ""}`}</span>
              ) : (
                // perf round 1 (2026-12-23): an empty flex item sits on the baseline with its whole height above it and
                // made the title line 7–8 px taller than the digits; an invisible digit gives the skeleton a text baseline
                <Skeleton className="inline-block w-[3.5ch] rounded-md" data-testid="hero-number-loading">
                  <span className="invisible">0</span>
                </Skeleton>
              )}
            </h2>
            {d?.since_previous ? <SincePrevious delta={Math.round(d.since_previous.utilisation * 100)} runId={d.since_previous.run_id} format={(v) => t("glass.dashboard.points", { n: n(v) })} /> : null}
            {/* mobile-b phase 2 (CLS 0.11) reserved two title-3 lines on a phone; perf round 1 (2026-12-23) measured the
                settled sentence at one line (22 px) at 390, so the two-line skeleton itself shifted the hero by 21 px */}
            <div className="mt-2">{runs.data ? <HeroStatus plan={plan} /> : <Skeleton className="h-[1lh] w-80 max-w-full type-title-3" data-testid="dashboard-plan-loading" />}</div>
            <QuietNumbers d={d} />
          </div>
          <div className="min-w-0">
            {/* CH-04: title, hint, peak sentence, table twin and CSV come from the shared ChartCard */}
            <PeriodArea data={d} />
          </div>
        </div>
      </GlassPanel>

      <div className="mt-6 grid gap-4 @min-[60rem]/dash:grid-cols-3 @min-[60rem]/dash:gap-5">
        <Card className="@min-[60rem]/dash:col-span-2">
          <CardHeader>
            <CardTitle>{t("dashboard.byBuilding")}</CardTitle>
            <CardDescription>{t("glass.dashboard.heatHint", { week })}</CardDescription>
          </CardHeader>
          <CardContent>{d ? <UtilisationHeatmap data={d} week={week} /> : <Skeleton className="h-40" />}</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("glass.dashboard.buildings")}</CardTitle>
            <CardDescription>{t("glass.dashboard.buildingsHint")}</CardDescription>
          </CardHeader>
          <CardContent>{d ? <BuildingBars data={d} className="h-[200px]" /> : <Skeleton className="h-[200px]" />}</CardContent>
        </Card>

        <Card className="@min-[60rem]/dash:col-span-2">
          <CardHeader>
            <CardTitle>{t("dashboard.lastRuns")}</CardTitle>
            <CardAction>
              <Link href="/runs" className={cn("relative inline-flex items-center type-callout font-medium text-tint-text hover:underline pointer-coarse:min-h-11", coarseHitArea)}>
                {t("dashboard.viewAll")}
              </Link>
            </CardAction>
          </CardHeader>
          <CardContent>
            {runs.data && recent.length === 0 ? <p className="type-callout text-label-2">{t("glass.shell.noRuns")}</p> : null}
            <ul>
              {recent.map((r) => (
                <li key={r.id} className="[&:not(:last-child)]:hairline-b">
                  <Link href={`/runs/${r.id}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-fill-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--focus)">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate type-callout font-medium text-label-1">{isImportBoard(r) ? t("glass.dashboard.importedBoard", { id: r.id }) : t("glass.shell.runTitle", { id: r.id, term: r.term_code })}</span>
                      <span className="block truncate type-footnote text-label-3">
                        {t(r.kind === "COURSE" ? "glass.dashboard.kindCourse" : "glass.dashboard.kindExam")} · {r.horizon_params.weeks.length ? t("glass.dashboard.weeksN", { list: r.horizon_params.weeks.join(", ") }) : t("glass.dashboard.wholeTerm")} · {relative(r.created_at, locale)}
                      </span>
                    </span>
                    <StatusDot tone={runDotTone(r)}>{partialCounts(r) ? t("runs.status.FEASIBLE_PARTIAL") : t(`runs.status.${r.status}`)}</StatusDot>
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>
              {t("glass.dashboard.toReview")} <span className="font-normal text-label-3 tabular-nums">{pending.data ? n(pending.data.total) : ""}</span>
            </CardTitle>
            <CardAction>
              <Link href="/requests?status=NEEDS_REVIEW" className={cn("relative inline-flex items-center type-callout font-medium text-tint-text hover:underline pointer-coarse:min-h-11", coarseHitArea)}>
                {t("dashboard.viewAll")}
              </Link>
            </CardAction>
          </CardHeader>
          <CardContent>
            {pending.data?.items.length === 0 ? <p className="type-callout text-label-2">{t("glass.dashboard.nothingToReview")}</p> : null}
            <ul>
              {pending.data?.items.map((m) => (
                <li key={m.id} className="[&:not(:last-child)]:hairline-b">
                  <Link href={`/requests?kind=meetings&id=${m.id}`} className="-mx-2 flex min-w-0 flex-col rounded-lg px-2 py-2 hover:bg-fill-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--focus)">
                    <span className="type-callout font-medium text-label-1">
                      {m.course_code}
                      {m.day && m.start_period && m.end_period ? <span className="font-normal text-label-2"> · {dayName(m.day, locale, "short")} {periodRangeLabel(m.start_period, m.end_period)}</span> : null}
                    </span>
                    <span className="truncate type-footnote text-label-3">{m.program_name}</span>
                  </Link>
                </li>
              )) ?? Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="my-1 h-9" />)}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
