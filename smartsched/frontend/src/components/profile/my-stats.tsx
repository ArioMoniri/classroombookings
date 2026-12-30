"use client";
/**
 * "Özetim" (CH-11, docs/design/v3/charts.md §4 row 17, wireframe charts-user-390.svg) on /my-bookings and /profile:
 * three plain numbers (etkin / bu dönem / açık talep) and the quota sentence "3 / 5 aktif rezervasyon hakkı
 * kullanıldı". No chart library on these routes. Data: `GET /bookings/dashboard` (totals, limits) and
 * `GET /approvals/mine` (open requests): the same numbers the page used before, as tiles. #147: the term tile names
 * its term in words (`GET /bookings/context`) and, under it, the terms the other upcoming bookings are in. Original work.
 */
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useBookingContext, useBookingDashboard, useBookingDates, useMyBookings } from "@/lib/api/crbs";
import { useMyRequests } from "@/lib/api/wave1";
import { useI18n } from "@/lib/i18n/provider";
import { openRequestCount } from "@/components/bookings/my-bookings-model";
import { myTiles, otherTermCounts, quotaSentence, termWords, type SessionLike, type Tile } from "./my-stats-model";

/** the skeleton tiles before the dashboard answers */
const PENDING: Tile[] = [
  // the label the loaded tile has (FL-R14-NAI-002: "Etkin" became "Yaklaşan" when the number came)
  { key: "active", value: 0, label: "charts.mine.upcoming" },
  { key: "term", value: 0, label: "charts.mine.term" },
  { key: "open", value: 0, label: "charts.mine.open" },
];

/** "Bahar 2027 · 3" under the "this term" number: the same `/bookings/mine` query as the Yaklaşan list, so /my-bookings
 *  asks nothing more. Mounted only when there are upcoming bookings and the server's today is settled. */
function OtherTerms({ today, currentTermId, sessions }: { today: string | undefined; currentTermId: number | null; sessions: readonly SessionLike[] }) {
  const { t, n, locale } = useI18n();
  const rows = useMyBookings({ from: today, status: "BOOKED" });
  const terms = otherTermCounts(rows.data ?? [], today ?? "", currentTermId, sessions, locale, t);
  return terms.map((x) => (
    <dd key={x.id} className="type-caption text-label-2 tabular-nums [overflow-wrap:anywhere]" data-testid="my-stat-other-term">
      {`${x.name} · ${n(x.count)}`}
    </dd>
  ));
}

/** `showTitle`: a visible "Özetim" heading (/profile); /my-bookings has its own page title, so it stays for screen readers */
export function MyStats({ headingLevel = 2, showTitle = false }: { headingLevel?: 2 | 3; showTitle?: boolean }) {
  const { t, n, locale } = useI18n();
  const dash = useBookingDashboard();
  const requests = useMyRequests();
  const ctx = useBookingContext();
  const dates = useBookingDates({});
  const Heading = `h${headingLevel}` as "h2";
  if (dash.isError) return null;
  const sessions = ctx.data?.sessions ?? [];
  // null: today is outside every term; undefined: an older server that does not say which term it counts
  const term = dash.data?.totals.session_term;
  const termName = term ? termWords(sessions.find((s) => s.id === term.id) ?? term, locale, t) : null;
  const tiles = dash.data ? myTiles(dash.data, openRequestCount(requests.data), termName) : null;
  const quota = dash.data ? quotaSentence(dash.data, t) : null;
  const limit = dash.data?.limits.max_active_bookings;
  const left = dash.data && limit != null ? Math.max(0, limit - (dash.data.totals.active_periods ?? dash.data.totals.active)) : null;
  return (
    <section aria-labelledby="my-stats-title" data-testid="my-stats">
      <Heading id="my-stats-title" className={showTitle ? "mb-3 type-title-3 text-label-1" : "sr-only"}>
        {t("charts.mine.title")}
      </Heading>
      {/* F-MA-1: three tiles at 390, fewer columns when the text is large (200 % root: one column), never a sideways page */}
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,6.5rem),1fr))] gap-2 sm:gap-3" aria-busy={dash.isLoading || undefined}>
        {/* FLT R2 #39: "Yaklaşan" counts what the list below shows (any creator); "Bu dönem" names the term it counts */}
        {(tiles ?? PENDING).map((tile) => (
          <Card key={tile.key} className="gap-1 px-3 py-3 sm:px-4" data-testid={`my-stat-${tile.key}`}>
            <dt className="type-footnote text-label-2 [overflow-wrap:anywhere] hyphens-auto">{tile.key === "term" && tile.term ? t("charts.mine.termNamed", { code: tile.term }) : t(tile.label)}{tiles == null && tile.key === "term" ? <span aria-hidden> · <Skeleton className="inline-block h-3 w-14 align-middle" /></span> : null}</dt>
            <dd className="type-title-2 font-semibold text-label-1 tabular-nums">{tiles == null ? <Skeleton className="h-[1lh] w-10" /> : n(tile.value)}</dd>
            {tile.key === "term" && term !== undefined && (dash.data?.totals.upcoming ?? 0) > 0 && !dates.isLoading ? (
              <OtherTerms today={dates.data?.today} currentTermId={term?.id ?? null} sessions={sessions} />
            ) : null}
            {/* #53: "2 tanesi adınıza yapıldı" when an admin booked in the person's name */}
            {tile.onBehalf ? (
              <dd className="type-caption text-label-3" data-testid="my-stat-on-behalf">
                {t("charts.mine.upcomingOnBehalf", { n: tile.onBehalf })}
              </dd>
            ) : null}
          </Card>
        ))}
      </dl>
      {quota ? (
        <p className="mt-2 type-callout text-label-2" data-testid="my-stats-quota">
          {quota}
          {left != null ? <span data-testid="mine-can-create">{` · ${t("reserve.mine.canCreate", { n: left })}`}</span> : null}
        </p>
      ) : null}
    </section>
  );
}
