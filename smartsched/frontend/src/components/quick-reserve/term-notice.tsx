"use client";
/**
 * #152: what step 1 of /reserve says at the edge of a term. `ending`: the term's last days are listed, later ones cannot
 * be booked. `over`: no day is left to choose; the term's last week can still be opened. Both offer the next term when
 * one is open for bookings. `away`: the days of a later term are shown, with the way back to the current one.
 * No motion: the note replaces a loading skeleton in place.
 */
import Link from "next/link";
import { Alert } from "@/components/admin/kit";
import { formatPattern } from "@/components/bookings/date-format";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/provider";
import type { BookingSession } from "./quick-reserve-model";

export function TermNotice({ state, term, next, home, lastDay, onTerm }: { state: "ending" | "over" | null; term: BookingSession; next: BookingSession | null; /** the current term while another one is shown */ home: BookingSession | null; lastDay: string | null; onTerm: (id: number) => void }) {
  const { t, locale } = useI18n();
  const day = (iso: string) => formatPattern(iso, "d MMMM", locale);
  if (!state && !home) return null;
  const actions = (
    <div className="mt-2 flex flex-wrap gap-2 empty:hidden">
      {state === "over" && lastDay ? (
        <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" render={<Link href={`/bookings?display=room&date=${lastDay}&term=${term.id}`} />} nativeButton={false} data-testid="qr-last-week">
          {t("quickReserve.term.lastWeek")}
        </Button>
      ) : null}
      {state && next ? (
        <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={() => onTerm(next.id)} data-testid="qr-next-term">
          {t("quickReserve.term.next", { term: next.name })}
        </Button>
      ) : null}
      {home ? (
        <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={() => onTerm(home.id)} data-testid="qr-home-term">
          {t("quickReserve.term.back", { term: home.name })}
        </Button>
      ) : null}
    </div>
  );
  if (state === "over")
    return (
      <Alert tone="neutral" title={t("quickReserve.term.over", { term: term.name })} testId="qr-term-over">
        {t("quickReserve.term.lastDay", { date: day(term.end) })}
        {actions}
      </Alert>
    );
  return (
    <Alert tone="neutral" testId={state ? "qr-term-ending" : "qr-term-away"}>
      {state ? t("quickReserve.term.ending", { term: term.name, date: day(term.end) }) : t("quickReserve.term.away", { term: term.name, from: day(term.start), to: day(term.end) })}
      {actions}
    </Alert>
  );
}
