"use client";
/**
 * L320: a pre-check fix lands in the open draft only. When it changed classes, its toast offers the same change for
 * the term's data; that touches every draft, so this asks first. The write is an ordinary class or exam edit (undo included).
 */
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/admin/kit";
import type { ClassRow } from "@/lib/api/studio-schemas";
import { useI18n } from "@/lib/i18n/provider";
import { runOps, type ExamPatch, type Op } from "./studio-history";
import { useStudio, useStudioStore } from "./studio-context";
import { useClassEdit } from "./use-class-edit";

export function FixForEveryone() {
  const { t } = useI18n();
  const { store, refresh, record } = useStudio();
  const offer = useStudioStore((s) => s.fixOffer);
  const { edit } = useClassEdit();
  const [busy, setBusy] = useState(false);
  const close = () => store.setState({ fixOffer: null });
  const writeExams = async (rows: ClassRow[], patch: ExamPatch, label: string) => {
    const redo: Op[] = [{ type: "exams", items: rows.map((r) => ({ id: r.id, patch })) }];
    await runOps(store, redo);
    record(label, [{ type: "exams", items: rows.map((r) => ({ id: r.id, patch: { requested_room_count: r.requested_room_count ?? null } })) }], redo);
  };
  const write = async () => {
    if (!offer) return;
    setBusy(true);
    try {
      if (offer.exam) await writeExams(offer.rows, offer.exam, offer.label);
      else if (!(await edit(offer.rows, offer.patch, offer.label))) return; // the reason is in its toast
      close();
      await refresh(["classes", "summary"]);
      toast.success(t("studio.check.scopeTerm"), { action: { label: t("common.undo"), onClick: () => void store.getState().undo() }, duration: 8000 });
    } catch (e) {
      toast.error(t("studio.classes.saveFailed", { reason: e instanceof Error ? e.message : String(e) }));
    } finally {
      setBusy(false);
    }
  };
  return (
    <ConfirmDialog
      open={offer !== null}
      onOpenChange={(o) => !o && !busy && close()}
      title={offer?.label ?? ""}
      description={t(offer?.exam ? "studio.check.everyoneAskExam" : "studio.check.everyoneAsk", { n: offer?.rows.length ?? 0 })}
      confirmLabel={t("studio.check.everyoneDo")}
      busy={busy}
      onConfirm={() => void write()}
    />
  );
}
