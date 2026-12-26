"use client";
/**
 * Term report (`/analytics/heatmap?tab=report`, roadmap W3E-13): booked, used and empty room hours, seat fill and the
 * busiest hour of a term per building, with the rooms of a building on demand, and the CSV of the same figures. The hours are planned use
 * (attendance is not recorded); the backend's definitions say so under the table.
 */
import { ChevronRight } from "lucide-react";
import { Fragment, useState } from "react";
import { BareButton } from "@/components/shell/bare-button";
import { Skeleton } from "@/components/ui/skeleton";
import { termReportCsvUrl, useTermReport, type HourCounts } from "@/lib/api/utilisation-report";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { CsvButton } from "./csv-button";

/** column, message key, whether a phone leaves it out (the CSV has every column) */
const COLUMNS = [
  ["open", "open", true],
  ["classes", "classes", true],
  ["booked", "booked", false],
  ["used", "used", false],
  ["pct", "share", true],
  ["empty", "unused", false],
  ["empty_day", "unusedDay", true],
  ["seat_fill", "seatFill", true],
  ["peak", "peak", true],
] as const;

export function TermReport({ termId }: { termId: number }) {
  const { t, n, locale } = useI18n();
  const lang = locale === "tr" ? "tr" : "en";
  const q = useTermReport(termId);
  const [open, setOpen] = useState<readonly string[]>([]);
  const d = q.data;
  const pct = (v: number) => (lang === "tr" ? `%${n(Math.round(v))}` : `${n(Math.round(v))}%`);
  if (q.isLoading) return <Skeleton className="h-40 w-full" aria-label={t("analytics.report.loading")} />;
  if (!d) return <p role="alert" className="type-callout text-label-2">{t("analytics.report.error")}</p>;

  const value = (row: HourCounts, key: (typeof COLUMNS)[number][0]) => {
    if (key === "pct") return pct(row.pct);
    if (key === "seat_fill") return row.seat_fill === null ? "–" : pct(row.seat_fill);
    if (key === "peak") return row.peak ? `${row.peak.label[lang]} · ${pct(row.peak.pct)}` : "–";
    return n(row[key]);
  };
  const cells = (row: HourCounts) =>
    COLUMNS.map(([key, , wide]) => (
      <td key={key} className={cn("px-3 py-2 text-right whitespace-nowrap tabular-nums", wide && "max-sm:hidden", key === "used" && "font-semibold")}>
        {value(row, key)}
      </td>
    ));
  return (
    <section className="flex min-w-0 flex-col gap-4" data-testid="term-report">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="type-title-3 text-label-1" data-testid="term-report-summary">
            {d.empty ? t("analytics.report.empty") : t("analytics.report.summary", { pct: pct(d.total.pct), empty: n(d.total.empty) })}
          </p>
          {d.empty ? null : <p className="type-callout text-label-2">{t("analytics.report.detail", { rooms: n(d.total.rooms), days: n(d.days), day: n(d.total.empty_day) })}</p>}
          {d.empty || !d.total.peak ? null : (
            <p className="type-callout text-label-2" data-testid="term-report-peak">
              {t("analytics.report.busiest", { when: d.total.peak.label[lang], pct: pct(d.total.peak.pct) })}
              {d.total.seat_fill === null ? null : ` ${t("analytics.report.fill", { pct: pct(d.total.seat_fill) })}`}
            </p>
          )}
        </div>
        {d.empty ? null : <CsvButton href={termReportCsvUrl(termId)} label={t("analytics.csv")} testId="term-report-csv" />}
      </div>
      {d.notes.map((x) => (
        <p key={x.code} className="type-footnote text-label-2">{x.text[lang]}</p>
      ))}
      {d.empty ? null : (
        <div className="overflow-x-auto rounded-xl bg-card edge-hairline">
          <table className="w-full type-callout">
            <caption className="sr-only">{t("analytics.report.caption")}</caption>
            <thead>
              <tr className="text-left type-footnote text-label-2">
                <th scope="col" className="px-3 py-2 font-medium">{t("analytics.report.place")}</th>
                {COLUMNS.map(([key, label, wide]) => (
                  <th key={key} scope="col" className={cn("px-3 py-2 text-right font-medium", wide && "max-sm:hidden")}>{t(`analytics.report.${label}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.buildings.map((b) => {
                const shown = open.includes(b.building);
                return (
                  <Fragment key={b.building}>
                    <tr className="edge-hairline-b">
                      <th scope="row" className="px-1 py-1 text-left font-medium">
                        <BareButton
                          aria-expanded={shown}
                          aria-label={t(shown ? "analytics.report.hideRooms" : "analytics.report.showRooms", { name: b.label[lang] })}
                          onClick={() => setOpen(shown ? open.filter((x) => x !== b.building) : [...open, b.building])}
                          className="flex min-h-8 items-center gap-1.5 rounded-lg px-2 hover:bg-fill-2 pointer-coarse:min-h-11"
                          data-testid={`report-building-${b.building}`}
                        >
                          <ChevronRight className={cn("size-4 shrink-0 text-label-2", shown && "rotate-90")} aria-hidden />
                          {b.label[lang]}
                        </BareButton>
                      </th>
                      {cells(b)}
                    </tr>
                    {shown
                      ? b.rooms.map((r) => (
                          <tr key={r.room_id} className="bg-fill-3 edge-hairline-b" data-testid="report-room">
                            <th scope="row" className="py-2 pr-3 pl-9 text-left font-normal whitespace-nowrap">{r.name}</th>
                            {cells(r)}
                          </tr>
                        ))
                      : null}
                  </Fragment>
                );
              })}
              <tr data-testid="report-total">
                <th scope="row" className="px-3 py-2 text-left font-semibold">{t("analytics.report.total")}</th>
                {cells(d.total)}
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <ul className="grid gap-0.5 type-footnote text-label-2">
        {Object.entries(d.definitions).map(([k, v]) => (
          <li key={k}>{v[lang]}</li>
        ))}
      </ul>
    </section>
  );
}
