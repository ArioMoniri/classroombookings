"use client";
/**
 * W3E-23, Rezervasyonlarım: the full slots the person waits for, only when there are any. A running offer has one
 * button that books or requests the room through the normal path; every row leaves the list with one tap. The room is
 * not held during an offer, and the row says so ("ilk alan kazanır").
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { SectionTitle } from "@/components/admin/kit";
import type { DateFormatter } from "@/components/bookings/date-format";
import { focusAfter } from "@/components/bookings/focus-after";
import { Button } from "@/components/ui/button";
import { BusyButton } from "@/components/ui/busy-label";
import { Card } from "@/components/ui/card";
import { BOOKING_KEYS } from "@/lib/api/crbs";
import { errorText, useMyWaits, w1Keys, wave1, wave1Error, type Wait } from "@/lib/api/wave1";
import { useI18n } from "@/lib/i18n/provider";

export function MyWaits({ fmt, today }: { fmt: DateFormatter; today?: string }) {
  const { t } = useI18n();
  const waits = useMyWaits();
  if (!waits.data?.length) return null;
  return (
    <section aria-labelledby="mine-waits" data-testid="my-waits">
      <SectionTitle id="mine-waits">{t("waits.title")}</SectionTitle>
      <Card className="gap-0 overflow-hidden py-0">
        <ul>
          {waits.data.map((w) => (
            <WaitRow key={w.id} wait={w} fmt={fmt} today={today} />
          ))}
        </ul>
      </Card>
    </section>
  );
}

function WaitRow({ wait: w, fmt, today }: { wait: Wait; fmt: DateFormatter; today?: string }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  // A-24: the timetable of that week is not published yet: the same button, pressed again, books anyway
  const [unpublished, setUnpublished] = useState<string | null>(null);
  const refresh = () => Promise.all([...BOOKING_KEYS, w1Keys.waits].map((queryKey) => qc.invalidateQueries({ queryKey })));
  // the row leaves with its buttons
  const moveFocus = () => focusAfter(["[data-testid=my-waits] button", "#mine-list"], 0, 3000);
  const failed = (e: unknown) => void toast.error(errorText(wave1Error(e), locale));
  const take = useMutation({
    mutationFn: () => wave1.waits.take(w.id, unpublished !== null),
    onSuccess: async (r) => {
      toast.success(t(r.status === "PENDING" ? "waits.requested" : "waits.booked", { room: w.offer?.room_name ?? "" }));
      await refresh();
      moveFocus();
    },
    onError: (e) => {
      const err = wave1Error(e);
      if (err.code === "timetable_unpublished") return setUnpublished(errorText(err, locale));
      failed(e);
      void refresh();
    },
  });
  const leave = useMutation({ mutationFn: () => wave1.waits.leave(w.id), onSuccess: () => refresh().then(moveFocus), onError: failed });
  const offer = w.offer;
  const room = offer?.room_name ?? w.room_name ?? (w.headcount ? t("waits.anyFor", { n: w.headcount }) : t("waits.any"));
  const when = `${fmt.weekday(w.date)} · ${fmt.time(w.time_start)}–${fmt.time(w.time_end)}`;
  const ready = offer?.action === "book" || offer?.action === "request";
  // an offer raised in the evening runs until the next morning: then the day is named too
  const until = offer ? (offer.until.slice(0, 10) === today ? fmt.time(offer.until.slice(11)) : `${fmt.weekday(offer.until.slice(0, 10))} ${fmt.time(offer.until.slice(11))}`) : "";
  return (
    <li className="flex flex-col gap-2 px-4 py-3 not-last:edge-hairline-b sm:flex-row sm:items-center sm:gap-4" data-testid={`wait-row-${w.id}`} data-offer={offer ? "true" : undefined}>
      <div className="min-w-0 flex-1">
        <p className="type-headline text-label-1">{room}</p>
        <p className="type-footnote text-label-2 tabular-nums">{when}</p>
        <p className="type-callout text-label-1">{!offer ? <span className="text-label-2">{t("waits.waiting")}</span> : ready ? t("waits.offer", { until }) : t("waits.taken")}</p>
        {unpublished ? <p className="type-footnote text-status-warning-fg" role="alert">{unpublished}</p> : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {ready ? (
          <BusyButton size="sm" className="pointer-coarse:min-h-11" busy={take.isPending} busyLabel={t("waits.taking")} onClick={() => take.mutate()} aria-label={`${t(offer.action === "request" ? "waits.request" : "waits.book")}: ${room}, ${when}`} data-testid={`wait-take-${w.id}`}>
            {t(unpublished ? "waits.bookAnyway" : offer.action === "request" ? "waits.request" : "waits.book")}
          </BusyButton>
        ) : null}
        <Button size="sm" variant="outline" className="pointer-coarse:min-h-11" disabled={leave.isPending || take.isPending} onClick={() => leave.mutate()} aria-label={`${t("waits.leave")}: ${room}, ${when}`} data-testid={`wait-row-leave-${w.id}`}>
          {t("waits.leave")}
        </Button>
      </div>
    </li>
  );
}
