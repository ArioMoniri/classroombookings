"use client";
/**
 * W3E-20: the published timetable took the room of a booking; its owner accepts a suggested free room with one tap.
 * The same button is on Rezervasyonlarım ({@link DisplacedBookings}) and under the notification ({@link DisplacedActions}).
 * Nothing moves without that tap; in a room that needs approval the tap asks for it ("… iste").
 */
import { DoorOpen } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { SectionTitle } from "@/components/admin/kit";
import { focusAfter } from "@/components/bookings/focus-after";
import { useBookingFormat } from "@/components/bookings/use-booking-format";
import { BusyLabel } from "@/components/ui/busy-label";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAcceptRoom, useDisplaced, type Displaced } from "@/lib/api/booking-conflicts";
import { errorText, pickLang, wave1Error } from "@/lib/api/wave1";
import { useI18n } from "@/lib/i18n/provider";

function AcceptButton({ item, when, className }: { item: Displaced; when: string; className?: string }) {
  const { t, locale } = useI18n();
  const accept = useAcceptRoom();
  const s = item.suggestion;
  if (!s) return null;
  const label = t(s.mode === "request" ? "crbs.displaced.request" : "crbs.displaced.accept", { room: s.room });
  return (
    <Button
      size="sm"
      variant="outline"
      className={className}
      busy={accept.isPending}
      aria-label={`${label}, ${when}`}
      onClick={() =>
        accept.mutate(
          { conflict_id: item.conflict_id, room_id: s.room_id },
          {
            onSuccess: (out) => {
              toast.success(t(out.status === "PENDING" ? "crbs.displaced.requested" : "crbs.displaced.done", { room: out.room }));
              // the button leaves with its row
              focusAfter(["[data-testid^=displaced-accept-]", "[data-testid=notification-panel] [data-testid^=notification-]", "#mine-list"], 50);
            },
            onError: (e) => toast.error(errorText(wave1Error(e), locale)),
          },
        )
      }
      data-testid={`displaced-accept-${item.conflict_id}`}
      data-mode={s.mode}
    >
      <BusyLabel busy={accept.isPending} label={t("busy.saving")} icon={<DoorOpen aria-hidden />}>
        {label}
      </BusyLabel>
    </Button>
  );
}

function useWhen() {
  const fmt = useBookingFormat();
  const { t } = useI18n();
  return (d: Displaced) => {
    const periods = d.start_period === d.end_period ? `P${d.start_period}` : `P${d.start_period}–P${d.end_period}`;
    const first = d.dates[0] ? fmt.short(d.dates[0]) : "";
    return `${d.dates.length > 1 ? t("crbs.displaced.dates", { first, n: d.dates.length }) : first} ${periods}`.trim();
  };
}

/** Rezervasyonlarım: only there while a booking is displaced. */
export function DisplacedBookings() {
  const { t, locale } = useI18n();
  const when = useWhen();
  const q = useDisplaced();
  const items = q.data?.items ?? [];
  if (!items.length) return null;
  return (
    <section aria-labelledby="displaced-title" data-testid="displaced-bookings">
      <SectionTitle id="displaced-title">{t("crbs.displaced.title")}</SectionTitle>
      <Card className="gap-0 py-0">
        <p className="px-4 pt-3 pb-1 type-callout text-label-2">{t("crbs.displaced.lead")}</p>
        <ul>
          {items.map((d) => (
            <li key={d.conflict_id} className="flex flex-col gap-2 px-4 py-3 not-last:edge-hairline-b sm:flex-row sm:items-center sm:justify-between sm:gap-4" data-testid={`displaced-${d.conflict_id}`}>
              <div className="min-w-0">
                <p className="type-headline text-label-1">
                  {d.room} · {when(d)}
                </p>
                {d.held ? <p className="type-footnote text-label-2">{t("crbs.displaced.held", { label: d.held })}</p> : null}
                <p className="type-footnote text-label-2">{d.suggestion ? pickLang(d.suggestion.reason, locale) : t("crbs.displaced.none")}</p>
              </div>
              {d.suggestion ? <AcceptButton item={d} when={when(d)} className="min-h-11 self-start sm:pointer-fine:min-h-0" /> : null}
            </li>
          ))}
        </ul>
        {q.data?.more ? <p className="px-4 pb-3 type-footnote text-label-2">{t("crbs.displaced.more", { n: q.data.more })}</p> : null}
      </Card>
    </section>
  );
}

/** Under a `booking.displaced` notification: the first bookings of that notice that still have a suggestion. */
export function DisplacedActions({ conflictIds, enabled, onNavigate }: { conflictIds: readonly number[]; enabled: boolean; onNavigate: () => void }) {
  const { t } = useI18n();
  const when = useWhen();
  const q = useDisplaced(enabled);
  const open = (q.data?.items ?? []).filter((d) => d.suggestion && d.conflict_ids.some((id) => conflictIds.includes(id)));
  if (!open.length) return null;
  return (
    <div className="flex flex-col items-start gap-1.5 pr-2.5 pb-2 pl-7" data-testid="displaced-actions">
      {open.slice(0, 2).map((d) => (
        <div key={d.conflict_id} className="flex w-full flex-wrap items-center gap-x-2 gap-y-1">
          <span className="type-footnote text-label-2 tabular-nums">{when(d)}</span>
          <AcceptButton item={d} when={when(d)} className="pointer-coarse:min-h-11" />
        </div>
      ))}
      {open.length > 2 ? (
        <Link href="/my-bookings" onClick={onNavigate} className="inline-flex items-center type-footnote text-tint-text underline-offset-2 hover:underline pointer-coarse:min-h-11">
          {t("crbs.displaced.others", { n: open.length - 2 })}
        </Link>
      ) : null}
    </div>
  );
}

/** The conflict ids a `booking.displaced` notice carries (nothing for any other notice). */
export function displacedIds(n: { kind: string; data?: Record<string, unknown> | null }): number[] {
  const ids = n.kind === "booking.displaced" ? n.data?.conflict_ids : null;
  return Array.isArray(ids) ? ids.filter((x): x is number => typeof x === "number") : [];
}
