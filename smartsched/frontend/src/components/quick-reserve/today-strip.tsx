"use client";
/**
 * The "Bugün" strip at the top of /reserve, the academician's home (docs/design/v3/ia-simplify-2026-12.md §4.4):
 * today's own classes (`GET /me/classes/week`, the Derslerim snapshot) and live bookings (`GET /bookings/mine`, already
 * fetched by the view), one row each, then the next slot that is free for this person with one tap that prefills
 * step 1. No new endpoint. More than three rows collapse to one line with a link to Derslerim. Neutral chrome: the
 * time chip carries the only tint, there are no icons and no entrance motion (reduced motion needs no branch).
 * Hidden for an account that is not linked to an instructor and has nothing booked today; a linked account with an
 * empty day reads one calm line.
 */
import Link from "next/link";
import { useMyClassesWeek } from "@/components/my-classes/my-classes-view";
import { BareButton } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { nextFreeSlot, todayRows, type SlotOption, type TodayBooking, type TodayRow } from "./quick-reserve-model";

/** rows shown in full; above this the strip is one sentence */
export const TODAY_MAX_ROWS = 3;

export function TodayStrip({
  today,
  bookings,
  options,
  slotName,
  formatTime,
  onPick,
  className,
}: {
  /** the server's today (ISO) */
  today: string;
  /** own bookings from `useMyBookings` (any range; the strip keeps today's live ones) */
  bookings: readonly TodayBooking[] | undefined;
  /** today's slot choices (`slotOptions` for today's grid); empty while the grid loads */
  options: readonly SlotOption[];
  /** the slot's visible name ("3. ders · 10:10") in the administrator's unit */
  slotName: (o: SlotOption) => string;
  formatTime: (hhmm: string) => string;
  /** prefill step 1 with this slot (today) and move on to the rooms */
  onPick: (o: SlotOption) => void;
  className?: string;
}) {
  const { t, locale } = useI18n();
  const week = useMyClassesWeek(today);
  const classes = week.data?.linked ? week.data.classes : [];
  const rows = todayRows(today, classes, bookings);
  const linked = week.data?.linked ?? false;
  const nextFree = nextFreeSlot(options, rows);

  if (week.isPending && !rows.length) return <Skeleton data-settling className={cn("h-11 w-full rounded-xl", className)} data-testid="today-strip-loading" />;
  // a staff account (never linked) with nothing booked today: nothing to say, the steps start at the top
  if (!linked && !rows.length) return null;

  const dateText = new Intl.DateTimeFormat(locale === "tr" ? "tr-TR" : "en-GB", { weekday: "short", day: "numeric", month: "short" }).format(new Date(`${today}T12:00:00`));
  const classRows = rows.filter((r) => r.kind === "class");
  const collapsed = rows.length > TODAY_MAX_ROWS;

  return (
    <section aria-labelledby="qr-today" className={cn("flex min-w-0 flex-col gap-3", className)} data-testid="today-strip">
      <h2 id="qr-today" className="type-headline text-label-1">
        {t("quickReserve.today.title", { date: dateText })}
      </h2>
      {!rows.length ? (
        <p className="type-callout text-label-2" data-testid="today-strip-none">
          {t("quickReserve.today.none")}
        </p>
      ) : collapsed ? (
        <p className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 type-callout text-label-1" data-testid="today-strip-more">
          <span>{t("quickReserve.today.more", { n: classRows.length || rows.length, first: formatTime(rows[0]!.start) })}</span>
          <Link href="/my-classes" className="inline-flex min-h-11 items-center font-medium text-tint-text underline-offset-2 hover:underline" data-testid="today-strip-classes">
            {t("myClasses.title")}
          </Link>
        </p>
      ) : (
        <ul className="flex flex-col gap-3" aria-label={t("quickReserve.today.rows")}>
          {rows.map((r) => (
            <TodayRowItem key={r.key} row={r} formatTime={formatTime} />
          ))}
        </ul>
      )}
      {options.length ? (
        nextFree ? (
          <BareButton
            onClick={() => onPick(nextFree)}
            aria-label={t("quickReserve.today.reserveAt", { slot: slotName(nextFree) })}
            className="flex min-h-11 w-full items-center gap-3 rounded-xl bg-fill-2 px-3 py-2 text-left font-normal inset-ring inset-ring-(--hairline) hover:bg-fill-1"
            data-testid="today-strip-next"
          >
            <TimeChip>{formatTime(nextFree.time)}</TimeChip>
            <span className="min-w-0 flex-1 truncate type-callout text-label-1">{t("quickReserve.today.next")}</span>
            <span className="shrink-0 type-callout font-medium text-tint-text">{t("quickReserve.today.reserve")}</span>
          </BareButton>
        ) : (
          <p className="type-footnote text-label-2" data-testid="today-strip-full">
            {t("quickReserve.today.empty")}
          </p>
        )
      ) : null}
    </section>
  );
}

function TodayRowItem({ row, formatTime }: { row: TodayRow; formatTime: (hhmm: string) => string }) {
  const { t } = useI18n();
  const time = row.end ? `${formatTime(row.start)}–${formatTime(row.end)}` : row.start;
  const what = row.kind === "class" ? row.title : t(row.pending ? "quickReserve.today.request" : "quickReserve.today.booking");
  return (
    <li className="flex min-h-11 items-center gap-3 px-1" data-testid="today-row" data-kind={row.kind}>
      <TimeChip>{time}</TimeChip>
      <span className="min-w-0 flex-1 truncate type-callout text-label-1">{what}</span>
      <span className={cn("shrink-0 type-callout tabular-nums", row.room ? "text-label-1" : "text-label-3")}>{row.room ?? t("quickReserve.today.noRoom")}</span>
    </li>
  );
}

/** the period chip (slot-display.md): the one tinted detail of the strip */
function TimeChip({ children }: { children: React.ReactNode }) {
  return <span className="shrink-0 rounded-md bg-tint-soft px-2 py-1 type-footnote font-medium text-tint-text tabular-nums">{children}</span>;
}
