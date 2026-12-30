"use client";
/**
 * ADM-001: before a holiday or a closed week is saved, the admin reads how many bookings it covers and can look at
 * them. Saving never cancels one: they stay, listed under Admin › Rezervasyon çakışmaları and marked for their owners.
 */
import { useState, type ReactNode } from "react";
import { crbs, type CoveredBookings } from "@/lib/api/crbs";
import { useBookingFormat } from "@/components/bookings/use-booking-format";
import { BareButton } from "@/components/shell/bare-button";
import { useI18n } from "@/lib/i18n/provider";
import { ConfirmDialog } from "./kit";

export interface ClosedRange {
  termId: number;
  start: string;
  end: string;
}

/** One line per covered booking; shared by the question before saving and the conflicts page. */
export function CoveredList({ bookings, count, withDate = true, onOpen }: { bookings: CoveredBookings["bookings"]; count?: number; withDate?: boolean; onOpen?: (id: number) => void }) {
  const { t } = useI18n();
  const fmt = useBookingFormat();
  const more = (count ?? bookings.length) - bookings.length;
  return (
    <ul className="max-h-[40dvh] overflow-y-auto rounded-xl edge-hairline scrollbar-thin" data-testid="covered-bookings">
      {bookings.map((b) => {
        const time = b.time_start && b.time_end ? `${fmt.time(b.time_start)}–${fmt.time(b.time_end)}` : null;
        const line = (
          <>
            <span className="block type-callout text-label-1">
              <span className="font-medium">{b.room}</span>
              {withDate ? ` · ${fmt.weekday(b.date)}` : ""}
              {time ? <span className="tabular-nums"> · {time}</span> : null}
            </span>
            {b.user_name || b.requested || b.series_id ? (
              <span className="block type-footnote text-label-2">{[b.user_name, b.series_id ? t("crbs.legend.recurring") : null, b.requested ? t("closedDays.request") : null].filter(Boolean).join(" · ")}</span>
            ) : null}
          </>
        );
        return (
          <li key={b.id} className="not-last:edge-hairline-b">
            {onOpen ? (
              <BareButton onClick={() => onOpen(b.id)} className="flex min-h-11 w-full flex-col justify-center px-3 py-2 text-left hover:bg-fill-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--focus)" data-testid={`covered-${b.id}`}>
                {line}
              </BareButton>
            ) : (
              <div className="px-3 py-2">{line}</div>
            )}
          </li>
        );
      })}
      {more > 0 ? <li className="px-3 py-2 type-footnote text-label-2">{t("closedDays.more", { n: more })}</li> : null}
    </ul>
  );
}

/**
 * `ask(range)` → may the day be closed? At once when no booking is covered, else after the question in `dialog`. It
 * throws when the bookings could not be read: nothing is saved without the number.
 */
export function useClosedDayQuestion(): { ask: (range: ClosedRange) => Promise<boolean>; dialog: ReactNode } {
  const { t } = useI18n();
  const [open, setOpen] = useState<{ found: CoveredBookings; answer: (ok: boolean) => void } | null>(null);
  const ask = async ({ termId, start, end }: ClosedRange) => {
    const found = await crbs.holidays.impact(termId, start, end);
    return found.count ? new Promise<boolean>((answer) => setOpen({ found, answer })) : true;
  };
  const close = (ok: boolean) => {
    open?.answer(ok);
    setOpen(null);
  };
  const dialog = (
    <ConfirmDialog
      open={!!open}
      onOpenChange={(o) => !o && close(false)}
      title={t("closedDays.askTitle", { n: open?.found.count ?? 0 })}
      description={t("closedDays.askBody")}
      confirmLabel={t("closedDays.askSave")}
      onConfirm={() => close(true)}
    >
      {open ? <CoveredList bookings={open.found.bookings} count={open.found.count} /> : null}
    </ConfirmDialog>
  );
  return { ask, dialog };
}
