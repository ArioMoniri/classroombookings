"use client";
/**
 * L320: a pre-check fix lands in the open draft only. When it changed classes, its toast offers the same change for
 * the term's data; that touches every draft, so this asks first. The write is an ordinary class edit (undo included).
 */
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/admin/kit";
import { useI18n } from "@/lib/i18n/provider";
import { useStudio, useStudioStore } from "./studio-context";
import { useClassEdit } from "./use-class-edit";

export function FixForEveryone() {
  const { t } = useI18n();
  const { store, refresh } = useStudio();
  const offer = useStudioStore((s) => s.fixOffer);
  const { edit } = useClassEdit();
  const [busy, setBusy] = useState(false);
  const close = () => store.setState({ fixOffer: null });
  const write = async () => {
    if (!offer) return;
    setBusy(true);
    try {
      if (!(await edit(offer.rows, offer.patch, offer.label))) return; // the reason is in its toast
      close();
      await refresh(["classes", "summary"]);
      toast.success(t("studio.check.scopeTerm"), { action: { label: t("common.undo"), onClick: () => void store.getState().undo() }, duration: 8000 });
    } finally {
      setBusy(false);
    }
  };
  return (
    <ConfirmDialog
      open={offer !== null}
      onOpenChange={(o) => !o && !busy && close()}
      title={offer?.label ?? ""}
      description={t("studio.check.everyoneAsk", { n: offer?.rows.length ?? 0 })}
      confirmLabel={t("studio.check.everyoneDo")}
      busy={busy}
      onConfirm={() => void write()}
    />
  );
}
