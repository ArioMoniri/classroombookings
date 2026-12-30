"use client";
/**
 * W3E-23 "Boşalırsa haber ver": puts the person in line for a full slot (a room, or any room that fits the search).
 * Nothing is booked: an offer arrives as a notice and is taken in Rezervasyonlarım (`my-waits.tsx`). Once in line the
 * button is one sentence with "Vazgeç". Shown only where a wanted slot is full.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BellPlus, BellRing } from "lucide-react";
import { toast } from "sonner";
import { focusAfter } from "@/components/bookings/focus-after";
import { Button } from "@/components/ui/button";
import { BusyButton } from "@/components/ui/busy-label";
import { errorText, useMyWaits, w1Keys, wave1, wave1Error, type WaitIn } from "@/lib/api/wave1";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

export function WaitButton({ slot, roomName, className }: { slot: WaitIn; /** names the room for a screen reader where several rows have the button */ roomName?: string; className?: string }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const waits = useMyWaits();
  const id = `wait-${slot.date}-${slot.start_period}-${slot.end_period}-${slot.room_id ?? "any"}`;
  const row = waits.data?.find((w) => w.date === slot.date && w.start_period === slot.start_period && w.end_period === slot.end_period && (w.room_id ?? null) === (slot.room_id ?? null));
  const settled = () => qc.invalidateQueries({ queryKey: w1Keys.waits });
  const failed = (e: unknown) => void toast.error(errorText(wave1Error(e), locale));
  // the pressed button leaves with the change: the sentence (or the button) that replaces it takes the focus
  const moveFocus = () => focusAfter([`#${id} [data-wait-focus]`], 0, 3000);
  const join = useMutation({ mutationFn: () => wave1.waits.join(slot), onSuccess: () => settled().then(moveFocus), onError: failed });
  const leave = useMutation({ mutationFn: (wid: number) => wave1.waits.leave(wid), onSuccess: () => settled().then(moveFocus), onError: failed });
  if (row)
    return (
      <div id={id} className={cn("flex flex-wrap items-center gap-x-2 gap-y-1", className)} data-testid="wait-joined">
        <p className="flex min-w-0 items-start gap-1.5 text-left type-callout text-label-1 outline-hidden" role="status" tabIndex={-1} data-wait-focus>
          <BellRing className="mt-0.5 size-4 shrink-0 text-tint-text" aria-hidden />
          {t("waits.joined")}
        </p>
        <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" disabled={leave.isPending} onClick={() => leave.mutate(row.id)} data-testid="wait-leave">
          {t("waits.leave")}
        </Button>
      </div>
    );
  return (
    <div id={id} className={className}>
      <BusyButton
        variant="outline"
        size="sm"
        className="pointer-coarse:min-h-11"
        busy={join.isPending}
        busyLabel={t("waits.joining")}
        onClick={() => join.mutate()}
        aria-label={roomName ? t("waits.joinRoom", { room: roomName }) : undefined}
        icon={<BellPlus aria-hidden />}
        data-wait-focus
        data-testid="wait-join"
      >
        {t("waits.join")}
      </BusyButton>
    </div>
  );
}
