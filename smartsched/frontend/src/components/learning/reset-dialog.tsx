"use client";
/**
 * The memory reset confirm (phase19-suggestions.md §6, motion.md §3.10 memory.reset-confirm): an alertdialog that
 * quotes the subject and states what is deleted and what is kept, a required reason, and for "Tümü" the typed
 * word SIFIRLA (or RESET; exact letters, Turkish casing). Sıfırla stays disabled until the word matches, and a
 * typed word that does not match says so under the field before any submit; Enter on it shakes the field once. A reset can be
 * undone for 30 days; the KVKK erasure variant deletes immediately and cannot be undone. planning.admin only.
 * FLT R5 #111: the typed word travels with the request (`confirm_word`), so the server is the real gate (#110); a
 * 422 `reset_word_mismatch` reads under the field, focus stays on the word, nothing is toasted.
 */
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ResponsiveDialog } from "@/components/moderation/responsive-dialog";
import { Input, useShake } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { HttpError } from "@/lib/api/client";
import { refusalCode } from "@/lib/api/error-text";
import { useMemoryActions, type ResetRow, type ResetScope } from "@/lib/api/learning";
import { useI18n } from "@/lib/i18n/provider";
import { reasonOk, typedConfirmOk } from "./learning-model";

/** the "Sıfırlandı · Geri al" toast of one reset: whoever undoes that reset elsewhere can take the spent offer away by it */
export const resetToastId = (resetId: number) => `memory-reset-${resetId}`;

export function ResetDialog({ open, onOpenChange, scope, subject, onDone }: { open: boolean; onOpenChange: (v: boolean) => void; scope: ResetScope | "erase"; subject?: { id: number; label: string }; onDone?: (r: ResetRow) => void }) {
  const { t } = useI18n();
  const { reset, erase, undo } = useMemoryActions();
  const [reason, setReason] = useState("");
  const [word, setWord] = useState("");
  const [error, setError] = useState<string | null>(null);
  // the error is about the word (local Enter on a wrong word, or the server's 422 reset_word_mismatch)
  const [wordError, setWordError] = useState(false);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const { ref: wordRef, shake } = useShake<HTMLInputElement>();
  const needsWord = scope === "all" || scope === "erase";
  const wordOk = !needsWord || typedConfirmOk(word);
  const ready = reasonOk(reason) && wordOk && (scope === "all" || subject !== undefined);
  // said while typing, not only after a submit (T-R1-41): a non-empty word that is not the word
  const mismatch = (needsWord && word.trim().length > 0 && !wordOk) || wordError;
  const busy = reset.isPending || erase.isPending;
  const label = subject?.label ?? "";

  const submit = async () => {
    if (needsWord && !typedConfirmOk(word)) {
      shake();
      setWordError(true);
      setError(t("learning.reset.wrongWord"));
      return;
    }
    if (!ready) return;
    setError(null);
    setWordError(false);
    try {
      const out =
        scope === "erase"
          ? await erase.mutateAsync({ instructorId: subject!.id, reason: reason.trim() })
          : await reset.mutateAsync({ scope, value: scope === "all" ? null : subject!.id, reason: reason.trim(), ...(scope === "all" ? { confirmWord: word.trim() } : {}) });
      onOpenChange(false);
      onDone?.(out);
      if (scope === "erase") toast.success(t("learning.erase.done", { label }));
      else
        // destructive: the undo stays 10 s (motion.md §3.10 memory.reset-done)
        toast.success(t("learning.reset.done"), { id: resetToastId(out.id), duration: 10_000, action: { label: t("common.undo"), onClick: () => void undo.mutateAsync(out.id).then(() => toast.success(t("learning.reset.undone"))) } });
    } catch (e) {
      if (refusalCode(e) === "reset_word_mismatch") {
        // the server refused the word: same text as the local check, under the field, focus back on the word
        setWordError(true);
        setError(t("learning.reset.wrongWord"));
        shake();
        wordRef.current?.focus();
        return;
      }
      setError(e instanceof HttpError ? e.message : String(e));
    }
  };

  const title = scope === "erase" ? t("learning.erase.title", { label }) : scope === "all" ? t("learning.reset.allTitle") : scope === "term" ? t("learning.reset.termTitle", { label }) : t("learning.reset.personTitle", { label });
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      alert
      initialFocus={reasonRef}
      title={title}
      description={scope === "erase" ? t("learning.erase.body") : t(scope === "term" ? "learning.reset.termBody" : "learning.reset.body")}
      testId="reset-dialog"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>{t("common.cancel")}</Button>
          <Button type="button" variant="destructive" onClick={() => void submit()} busy={busy} disabled={!ready} data-testid="reset-confirm">
            {busy ? t("busy.working") : scope === "erase" ? t("learning.erase.go") : t("learning.reset.go")}
          </Button>
        </>
      }
    >
      <p className="type-footnote text-label-2">{scope === "erase" ? t("learning.erase.kept") : t("learning.reset.kept")}</p>
      <p className="type-footnote text-label-2">{scope === "erase" ? t("learning.erase.noUndo") : t("learning.reset.undoWindow")}</p>
      <label className="flex flex-col gap-1">
        <span className="type-footnote font-semibold">{t("learning.reset.reason")}</span>
        <Textarea ref={reasonRef} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} required data-testid="reset-reason" />
      </label>
      {needsWord ? (
        <label className="flex flex-col gap-1">
          <span className="type-footnote font-semibold">{t("learning.reset.typeWord")}</span>
          <Input ref={wordRef} className="t-input" value={word} onChange={(e) => { setWord(e.target.value); setError(null); setWordError(false); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void submit(); } }} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-invalid={mismatch || undefined} aria-describedby={mismatch ? "reset-word-hint" : undefined} data-testid="reset-word" />
        </label>
      ) : null}
      {mismatch && !error ? (
        <p id="reset-word-hint" className="type-footnote text-status-infeasible-fg" data-testid="reset-word-mismatch">
          {t("learning.reset.wrongWord")}
        </p>
      ) : null}
      {error ? (
        <p id={wordError ? "reset-word-hint" : undefined} role="alert" className="type-footnote text-status-infeasible-fg" data-testid={wordError ? "reset-word-mismatch" : "reset-error"}>
          {error}
        </p>
      ) : null}
    </ResponsiveDialog>
  );
}
