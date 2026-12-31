"use client";
/**
 * PER-F09 (fix-h-2026-10-18): "Derslerim", an academician's own classes in one week (read-only), from
 * `GET /me/classes/week` (backend app/api/v1/my_classes.py, the same snapshot the "Derslerim" calendar feed serves).
 * One plain list per day, three quiet week buttons, a sentence when the account is not linked or a class has no room
 * yet (from Taleplerim's own counts, `GET /moderation/me/matchings`). No numbers without words.
 * ia-simplify §4.4 (lane D): `useMyClassesWeek` feeds the "Bugün" strip on /reserve; the page links back to /reserve
 * ("Boş derslik ayırt", the day preselected) from the header and from an empty week.
 */
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { z } from "zod";
import { PageHeader } from "@/components/common/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { request } from "@/lib/api/client";
import { useExportOptions } from "@/lib/api/calendar-export";
import { useMyMatchings } from "@/lib/api/moderation";
import { useI18n } from "@/lib/i18n/provider";
import { holidayLine } from "@/lib/holiday";
import { cn } from "@/lib/utils";
import { BusyGlyph } from "@/components/ui/busy-label";
import { addDays } from "@/components/bookings/date-format";
import { useIsPhone } from "@/components/bookings/use-is-phone";
import { CalendarExportButton } from "@/components/calendar-export/calendar-export-section";

export const MyClassesWeek = z.object({
  week_start: z.string(),
  week_end: z.string(),
  prev: z.string(),
  next: z.string(),
  today: z.string(),
  linked: z.boolean(),
  term_id: z.number().nullable(),
  classes: z.array(
    z.object({
      uid: z.string(),
      date: z.string(),
      start: z.string(),
      end: z.string(),
      codes: z.array(z.string()).default([]),
      section: z.string().nullable().default(null),
      title: z.string().nullable().default(null),
      rooms: z.array(z.string()).default([]),
      week: z.number().nullable().default(null),
    }),
  ),
  /** ACA-001: closed days of this week; `name` is empty when nobody named the holiday week */
  holidays: z.array(z.object({ date: z.string(), name: z.string() })).default([]),
  /** ACA-002: the first and the last Monday to page to (one week past either end of the published terms) */
  min_week: z.string().nullable().default(null),
  max_week: z.string().nullable().default(null),
  /** the week lies outside every published term: the term of that week without a timetable yet, the one that ended
   * last, or the one still to come */
  outside: z.object({ state: z.enum(["ended", "not_started", "unpublished"]), term: z.string(), date: z.string() }).nullable().default(null),
});
export type MyClassesWeek = z.infer<typeof MyClassesWeek>;

export const myClassesKey = (date: string | null) => ["me", "classes", "week", date ?? "today"] as const;

export function useMyClassesWeek(date: string | null, enabled = true) {
  // #13 (R01-ACA-1): the week buttons render only with data; the previous week stays as placeholder while the next one
  // loads, so "Önceki hafta" is not unmounted under the keyboard user (focus fell to <body> after each press)
  return useQuery({ queryKey: myClassesKey(date), queryFn: () => request("/me/classes/week", { query: { date: date ?? undefined }, schema: MyClassesWeek, silent: true }), staleTime: 60_000, placeholderData: keepPreviousData, enabled });
}

/** the week's classes by day, Monday first; days without a class are left out, except `today` when it is given
 * (#64 re-test, FL-R5-ACA-002: a current week whose today has no class still shows its "Bugün" section) and the
 * holidays (ACA-001: the day says why it is empty) */
export function byDay(classes: MyClassesWeek["classes"], today: string | null = null, holidays: readonly string[] = []): [string, MyClassesWeek["classes"]][] {
  const out = new Map<string, MyClassesWeek["classes"]>(holidays.map((d) => [d, []]));
  for (const c of classes) out.set(c.date, [...(out.get(c.date) ?? []), c]);
  if (today && !out.has(today)) out.set(today, []);
  return [...out.entries()].sort(([a], [b]) => a.localeCompare(b));
}

/** The week `weeks` away from the asked one. While that week loads the answer on screen is the one before it, so its own
 * prev / next would name the same week again (round 16: three quick presses moved one week). */
export function stepFrom(asked: string | null, shown: MyClassesWeek, stale: boolean, weeks: 1 | -1): string {
  return stale ? addDays(asked ?? shown.today, 7 * weeks) : weeks < 0 ? shown.prev : shown.next;
}

const OUTSIDE = { ended: "closedDays.termEnded", not_started: "closedDays.termNotStarted", unpublished: "closedDays.termUnpublished" } as const;
const asDate = (iso: string) => new Date(`${iso}T12:00:00`);
const mondayOf = (iso: string) => addDays(iso, -((asDate(iso).getDay() + 6) % 7));

export function MyClassesView() {
  const { t, locale } = useI18n();
  const params = useSearchParams();
  const router = useRouter();
  // the week asked for last: the address follows a moment later (router.replace), step by step after quick presses
  // (`mine`: a step on the way changes nothing), and a link to another week wins
  const linked = params.get("date");
  const [asked, setAsked] = useState<{ linked: string | null; date: string | null; mine: (string | null)[] }>({ linked, date: linked, mine: [] });
  if (asked.linked !== linked) setAsked(linked !== asked.date && asked.mine.includes(linked) ? { ...asked, linked } : { linked, date: linked, mine: [] });
  const date = asked.date;
  const q = useMyClassesWeek(date);
  const w = q.data;
  const matchings = useMyMatchings(w?.linked ? w.term_id : null);
  // #205: asked for with the week, not after it: the answer is there when the row is drawn
  const calendar = useExportOptions();
  const unplaced = matchings.data?.counts?.unplaced ?? 0;
  const tag = locale === "tr" ? "tr-TR" : "en-GB";
  const dayFmt = new Intl.DateTimeFormat(tag, { weekday: "long", day: "numeric", month: "long" });
  const shortFmt = new Intl.DateTimeFormat(tag, { day: "numeric", month: "long" });
  const longFmt = new Intl.DateTimeFormat(tag, { day: "numeric", month: "long", year: "numeric" });
  const go = (d: string | null) => {
    setAsked({ linked, date: d, mine: [...asked.mine, d] });
    router.replace(d ? `/my-classes?date=${d}` : "/my-classes");
  };
  const loadingWeek = q.isPlaceholderData;
  // the title names the asked week at once; the classes under it stay dimmed until that week's are there
  const from = w ? (loadingWeek ? mondayOf(date ?? w.today) : w.week_start) : null;
  // ACA-002: one week past the term's end says that it is over; there is nothing beyond it (the same before its start)
  const atStart = !!w?.min_week && !!from && from <= w.min_week;
  const atEnd = !!w?.max_week && !!from && from >= w.max_week;
  const step = (weeks: 1 | -1) => w && !(weeks < 0 ? atStart : atEnd) && go(stepFrom(date, w, loadingWeek, weeks));
  const isThisWeek = !!w && w.today >= w.week_start && w.today <= w.week_end;
  // #64 (FL-R3-ACA-005, re-test FL-R5-ACA-002): on phones the header row is the week title with prev / next as 44 px
  // icon buttons, nothing else; "Boş derslik ayırt" and "Takvime ekle" (#66) are outlined buttons in the "Bugün" strip
  // this week and under the list in another week (M-05: in the bottom 40 %), never a second header row
  const phone = useIsPhone();
  const reserveHref = w ? (isThisWeek ? "/reserve" : `/reserve?date=${w.week_start}`) : "/reserve";
  // #205: export switched off for the organisation: the reason replaces the button (a sheet that stopped at step 1);
  // beside "Boş derslik ayırt" on a phone, a line of its own on desktop, where the header row has no width for it
  const exportOff = w?.linked && calendar.data?.enabled === false ? <p className="self-center type-footnote text-label-2 sm:mb-3" data-testid="my-classes-ics-off">{t("calendarExport.reason.sync_disabled")}</p> : null;
  const tools = w ? (
    <>
      <Button variant="outline" className="pointer-coarse:min-h-11" render={<Link href={reserveHref} />} nativeButton={false} data-testid="my-classes-reserve">{t("myClasses.openReserve")}</Button>
      {/* #66: the existing calendar sheet (subscribe link + one-off .ics) scoped to Derslerim in its first step */}
      {w.linked && !exportOff ? <span className={cn("contents", calendar.isPending && "invisible")} data-testid="my-classes-ics"><CalendarExportButton /></span> : null}
      {phone ? exportOff : null}
    </>
  ) : null;
  const phoneTools = phone && tools ? <div className="flex flex-wrap gap-2" data-testid="my-classes-tools">{tools}</div> : null;
  // the sections: every day with a class, plus today (empty) when the week is the current one
  const holidays = new Map((w?.holidays ?? []).map((h) => [h.date, h.name]));
  // the weekend of a holiday week is no news
  const days = w ? byDay(w.classes, isThisWeek ? w.today : null, [...holidays.keys()].filter((d) => (asDate(d).getDay() + 6) % 7 < 5)) : [];
  const emptyText = w?.outside ? t(OUTSIDE[w.outside.state], { term: w.outside.term, date: longFmt.format(asDate(w.outside.date)) }) : t("myClasses.empty");
  const todayNoClasses = t("myClasses.todayNoClasses");
  const weekNav = w ? (
    <>
      <Button variant="outline" aria-label={t("myClasses.prev")} className={cn("pointer-coarse:min-h-11", phone && "size-11 px-0")} onClick={() => step(-1)} disabled={atStart} focusableWhenDisabled data-testid="my-classes-prev">
        <ChevronLeft aria-hidden />
        {phone ? null : t("myClasses.prev")}
      </Button>
      {!isThisWeek ? <Button variant="outline" className="pointer-coarse:min-h-11" onClick={() => go(null)} data-testid="my-classes-today">{t("myClasses.thisWeek")}</Button> : null}
      <Button variant="outline" aria-label={t("myClasses.next")} className={cn("pointer-coarse:min-h-11", phone && "size-11 px-0")} onClick={() => step(1)} disabled={atEnd} focusableWhenDisabled data-testid="my-classes-next">
        {phone ? null : t("myClasses.next")}
        <ChevronRight aria-hidden />
      </Button>
    </>
  ) : null;

  return (
    <div className="max-w-3xl" data-testid="my-classes">
      {/* round 16: below lg the five buttons have no room beside the title; the row goes under it */}
      <PageHeader
        className="sm:max-lg:flex-col sm:max-lg:items-start"
        title={t("myClasses.title")}
        subtitle={
          from ? (
            <span className="inline-flex items-center gap-2" data-testid="my-classes-week">
              {t("myClasses.week", { from: shortFmt.format(asDate(from)), to: shortFmt.format(asDate(addDays(from, 6))) })}
              {loadingWeek ? <BusyGlyph className="size-4" /> : null}
              <span role="status" className="sr-only">{loadingWeek ? t("common.loading") : ""}</span>
            </span>
          ) : (
            t("myClasses.lead")
          )
        }
        actions={
          w ? (
            <div className="flex flex-nowrap items-center gap-2 sm:flex-wrap" role="group" aria-label={t("myClasses.title")}>
              {phone ? null : tools}
              {weekNav}
            </div>
          ) : null
        }
      />
      {phone ? null : exportOff}
      {q.isPending ? <Skeleton className="h-48 rounded-2xl" /> : null}
      {q.isError ? <p role="alert" className="type-callout text-status-infeasible-fg">{t("myClasses.loadFailed")}</p> : null}
      {w && !w.linked ? (
        <Card>
          <CardContent className="type-callout text-label-2" data-testid="my-classes-not-linked">{t("myClasses.notLinked")}</CardContent>
        </Card>
      ) : null}
      {w?.linked && unplaced > 0 ? (
        <p className="mb-3 rounded-xl bg-status-warning px-3 py-2 type-callout text-status-warning-fg" data-testid="my-classes-unplaced">
          {t("myClasses.unplaced", { n: unplaced })}{" "}
          <Link href="/moderation/me" className="font-medium underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">{t("myClasses.unplacedLink")}</Link>
        </p>
      ) : null}
      {w?.linked && !days.length ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-3 type-callout text-label-2" data-testid="my-classes-empty">
            <span>{emptyText}</span>
            {phoneTools ?? (w.outside ? null : <Button variant="outline" className="pointer-coarse:min-h-11" render={<Link href={reserveHref} />} nativeButton={false} data-testid="my-classes-empty-reserve">{t("myClasses.openReserve")}</Button>)}
          </CardContent>
        </Card>
      ) : null}
      {w?.linked && days.length ? (
        <div className="flex flex-col gap-4 transition-opacity duration-(--dur-fast) data-[stale=true]:opacity-60" aria-busy={loadingWeek} data-stale={loadingWeek ? "true" : undefined} data-testid="my-classes-days">
          {days.map(([day, rows]) => {
            // #64 (FL-R3-ACA-002): today is marked (aria-current, "Bugün", the accent), finished days read muted (U-04)
            const today = day === w.today;
            const past = day < w.today;
            return (
            <section key={day} aria-labelledby={`mc-${day}`} data-testid={`my-classes-day-${day}`} data-today={today || undefined} data-past={past || undefined}>
              <h2 id={`mc-${day}`} aria-current={today ? "date" : undefined} className={cn("mb-2 flex flex-wrap items-center gap-2 type-headline", today ? "text-tint-text" : past ? "text-label-2" : "text-label-1")}>
                {dayFmt.format(asDate(day))}
                {holidays.has(day) ? <span className="rounded-full bg-fill-2 px-2 py-0.5 type-caption font-semibold text-label-1" data-testid="my-classes-holiday">{holidayLine(holidays.get(day), t)}</span> : null}
                {today ? <span className="rounded-full bg-tint-soft px-2 py-0.5 type-caption font-semibold text-tint-text" data-testid="my-classes-today-chip">{t("common.today")}</span> : null}
              </h2>
              {rows.length ? (
                <Card className="gap-0 py-0">
                  <ul>
                    {rows.map((c) => (
                      <li key={c.uid} className="flex min-h-11 flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3 [&:not(:last-child)]:hairline-b" data-testid="my-class">
                        <span className="w-28 shrink-0 type-callout font-medium text-label-1 tabular-nums">{c.start}–{c.end}</span>
                        <span className="min-w-0 flex-1 type-callout text-label-1">
                          {c.codes.join(" / ")}
                          {c.section ? <span className="text-label-2"> · {t("myClasses.section", { s: c.section })}</span> : null}
                          {c.title ? <span className="block type-footnote text-label-2">{c.title}</span> : null}
                        </span>
                        <span className="type-callout text-label-1">{c.rooms.length ? c.rooms.join(", ") : <span className="text-label-3">{t("myClasses.noRoom")}</span>}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              ) : holidays.has(day) ? (
                // ACA-001: the holiday took this day's classes off; the chip beside the date names it
                <Card>
                  <CardContent className="type-callout text-label-2" data-testid="my-classes-holiday-empty">{t("closedDays.dayOff")}</CardContent>
                </Card>
              ) : w.classes.length || holidays.size ? (
                // today without a class (#64 re-test): the "Bugün" line says so instead of leaving the day out
                <Card>
                  <CardContent className="type-callout text-label-2" data-testid="my-classes-today-empty">{todayNoClasses}</CardContent>
                </Card>
              ) : (
                // the whole current week is empty: the week sentence is the body of the today section
                <Card>
                  <CardContent className="flex flex-col items-start gap-3 type-callout text-label-2" data-testid="my-classes-empty">
                    <span>{emptyText}</span>
                    {phoneTools ?? <Button variant="outline" className="pointer-coarse:min-h-11" render={<Link href={reserveHref} />} nativeButton={false} data-testid="my-classes-empty-reserve">{t("myClasses.openReserve")}</Button>}
                  </CardContent>
                </Card>
              )}
              {today && (w.classes.length || holidays.size) && phoneTools ? <div className="mt-3">{phoneTools}</div> : null}
            </section>
            );
          })}
          {!isThisWeek && phoneTools ? <div className="mt-1">{phoneTools}</div> : null}
        </div>
      ) : null}
    </div>
  );
}
