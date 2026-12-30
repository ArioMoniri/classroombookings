"use client";
/**
 * Cancel several bookings at once (CRBS `cancel_multi`): from /my-bookings and from the grid's multi-select. The
 * reason hint is worded by who cancels (T-R1-17: the owner is not told the reason "is shown to the owner").
 */
import { focusAfter } from "./focus-after";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { cancelToastText } from "./cancel-toast";
import { Textarea } from "@/components/ui/textarea";
import { BOOKING_KEYS, crbs, crbsError } from "@/lib/api/crbs";
import { errorText, wave1, wave1Error } from "@/lib/api/wave1";
import { useI18n } from "@/lib/i18n/provider";
import { Alert, ConfirmDialog, Field } from "@/components/admin/kit";
import { bookingErrorMessage } from "./booking-errors";

export function CancelManyDialog({ ids, open, onOpenChange, onDone, description, ownOnly = false, placeFocus = true }: { ids: number[]; open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void; description?: string; ownOnly?: boolean; /** R3-S-05: false when the caller places focus itself */ placeFocus?: boolean }) {
  const { t, locale } = useI18n();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const qc = useQueryClient();
  // FLT R2 #43 (FL-R6-NAI-002): the 200 is the answer. `useCrbsMutation` holds `isPending` and the callbacks until every
  // booking query has refetched, so one slow list kept the dialog on "İşleniyor…"; here the refetches are not awaited.
  const m = useMutation({
    mutationFn: () => crbs.bookings.cancelMany(ids, reason.trim() || null),
    onSuccess: () => {
      // cancel first, as useCrbsMutation does: a first load already in flight would answer without this write
      void Promise.all(BOOKING_KEYS.map((queryKey) => qc.cancelQueries({ queryKey }))).then(() => Promise.all(BOOKING_KEYS.map((queryKey) => qc.invalidateQueries({ queryKey }))));
    },
  });
  /** motion audit T10: the toast's "Geri al" (the audit undo; a slot taken meanwhile answers with its sentence) */
  const restore = async (eventId: number) => {
    try {
      const out = await wave1.audit.undo(eventId);
      toast.success(t("crbs.cancel.restored", { n: out.booking_ids.length }));
      await Promise.all(BOOKING_KEYS.map((queryKey) => qc.invalidateQueries({ queryKey })));
    } catch (e) {
      toast.error(errorText(wave1Error(e), locale));
    }
  };
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("crbs.mine.cancelManyTitle", { n: ids.length })}
      description={description ?? t("crbs.mine.cancelManyBody")}
      confirmLabel={t("crbs.cancel.confirm")}
      destructive
      busy={m.isPending}
      onConfirm={() =>
        m.mutate(undefined, {
          onSuccess: (res) => {
            const eventId = res.event_id;
            toast.success(cancelToastText(t, res.cancelled.length, { reason, skipped: res.skipped.length }), eventId ? { action: { label: t("common.undo"), onClick: () => void restore(eventId) } } : undefined);
            setReason("");
            onDone();
            if (placeFocus) focusAfter(['[data-testid="booking-list"] li button', '[data-testid="booking-grid"] button[data-tone="available"]']);
          },
          onError: (e) => setError(bookingErrorMessage(crbsError(e), t)),
        })
      }
    >
      <Field label={t("crbs.cancel.reason")} htmlFor="cancel-many-reason" hint={t(ownOnly ? "crbs.cancel.reasonHintOwn" : "crbs.cancel.reasonHint")}>
        <Textarea id="cancel-many-reason" rows={2} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      {error ? <Alert tone="error">{error}</Alert> : null}
    </ConfirmDialog>
  );
}
