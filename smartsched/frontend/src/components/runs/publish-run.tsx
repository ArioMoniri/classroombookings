"use client";

/**
 * Publish a finished run as the term's timetable (admin persona M-03: `POST /runs/{id}/activate` had no button).
 * The confirmation names what changes — the scope (weeks or the whole term), the run it replaces, a partial
 * run's missing classes and the report's exceptions — and the backend's publish guard decides: a 409 lists its
 * reasons, shown verbatim, and the dialog stays open.
 * 2026-10-15 contract: a 409 `scope_reduction` (the run covers fewer weeks than the published one) shows the
 * weeks that would leave the published timetable and needs an explicit confirm that resends
 * `confirm_scope_reduction: true`; a partial run needs a ticked confirmation that names the unplaced classes.
 * Round-1 R1-M-02 / R1-S-01: a week run that replaces a published run shows the scope tick before the first try
 * (and after a 409 `scope_reduction`); a run whose only hard-rule breaks are forced moves lists them with their
 * reasons and needs its own tick (`confirm_forced_breaks`); the request is silent, so a 409 is never the global
 * "someone else changed it" toast.
 * Round-3 #71: a week run on a term with no published run also says the published timetable will cover those weeks
 * only, with the same tick; the scope block sits above the unplaced list so the tick is reached first on phones.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Upload } from "lucide-react";
import { motion } from "motion/react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { BusyButton } from "@/components/ui/busy-label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { HttpError, pageIsTurkish } from "@/lib/api/client";
import { api } from "@/lib/api/endpoints";
import { qk } from "@/lib/api/hooks";
import type { ScheduleRun } from "@/lib/api/schemas";
import { useI18n } from "@/lib/i18n/provider";
import { pick, springs, useReduce } from "@/lib/motion";
import { weekList } from "@/lib/i18n/turkish";
import { partialCounts } from "./runs-list";
import { sectionOf } from "./diagnosis-format";
import { isStaleConflict, refusalBody, serverMessage } from "@/lib/api/error-text";
import { BROKEN_RULE_TR, brokenText, type RunTruth, type VerdictException } from "./run-truth";
import { focusAfter } from "@/components/bookings/focus-after";

const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** The guard's reasons: `{detail: {message, issues: [...]}}` (FastAPI wraps the dict), or a plain detail string. */
export function publishRefusals(e: unknown): string[] {
  if (!(e instanceof HttpError)) return [e instanceof Error ? e.message : String(e)];
  const d = rec(e.detail);
  const inner = rec(d?.detail) ?? d;
  const own = pageIsTurkish() ? inner?.issues_tr : inner?.issues;
  const issues = Array.isArray(own) ? own.map(String).filter(Boolean) : [];
  if (issues.length) return issues;
  if (pageIsTurkish()) return [e.message];
  if (typeof inner?.message === "string") return [inner.message];
  if (typeof d?.detail === "string") return [d.detail];
  if (typeof e.detail === "string") return [e.detail];
  return [e.message];
}

/** 409 `scope_reduction` payload (FastAPI wraps the dict in `detail`). */
export function scopeReductionOf(e: unknown): { weeksLost: number[]; activeId: number | null; runId: number | null; newWeeks: number[]; message: string } | null {
  if (!(e instanceof HttpError)) return null;
  const d = rec(e.detail);
  const inner = rec(d?.detail) ?? d;
  if (inner?.code !== "scope_reduction") return null;
  const lost = Array.isArray(inner.weeks_lost) ? inner.weeks_lost.map(Number).filter(Number.isFinite) : [];
  const active = rec(inner.active);
  const next = rec(inner.new);
  // video lane (fix-h-2026-10-18): the dialog words the weeks itself in the UI's language; `message` stays a fallback
  const newWeeks = Array.isArray(next?.weeks) ? next.weeks.map(Number).filter(Number.isFinite) : [];
  return { weeksLost: lost, activeId: typeof active?.run_id === "number" ? active.run_id : null, runId: typeof next?.run_id === "number" ? next.run_id : null, newWeeks, message: String((pageIsTurkish() ? inner.message_tr : inner.message_en) ?? inner.message ?? "") };
}

/** 409 `forced_breaks`: the hard rules the run breaks through forced moves with a reason (round-1 R1-S-01). */
export function forcedBreaksOf(e: unknown): { breaks: { rule: string; message: string; reason: string | null }[]; message: string } | null {
  const b = refusalBody(e);
  if (b?.code !== "forced_breaks") return null;
  const list = Array.isArray(b.breaks) ? b.breaks.filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : [];
  return {
    breaks: list.map((x) => ({ rule: String(x.rule ?? ""), message: brokenText({ message: String(x.message ?? ""), message_tr: typeof x.message_tr === "string" ? x.message_tr : null, message_en: typeof x.message_en === "string" ? x.message_en : null }, pageIsTurkish()), reason: typeof x.reason === "string" ? x.reason : null })),
    message: String((pageIsTurkish() ? b.message_tr : b.message_en) ?? b.message ?? ""),
  };
}

export function PublishRunButton({ run, published, exceptions = [], truth = null, autoOpen = false }: { run: ScheduleRun; /** the term's published run of this kind, if another one */ published: number | null; exceptions?: VerdictException[]; truth?: RunTruth | null; /** HX-06 `?publish=`: open the dialog on mount (the confirm still publishes) */ autoOpen?: boolean }) {
  const { t, n, locale } = useI18n();
  const qc = useQueryClient();
  const [open, setOpen] = useState(autoOpen);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // the hero moment (mobile-b phase 2): the check plays only after a publish in this session, never on load
  const [justPublished, setJustPublished] = useState(false);
  const reduce = useReduce();
  const [refusals, setRefusals] = useState<string[]>([]);
  const [reduction, setReduction] = useState<ReturnType<typeof scopeReductionOf>>(null);
  const [forcedRefusal, setForcedRefusal] = useState<ReturnType<typeof forcedBreaksOf>>(null);
  const [partialOk, setPartialOk] = useState(false);
  const [scopeOk, setScopeOk] = useState(false);
  const [forcedOk, setForcedOk] = useState(false);
  const tr = locale === "tr";
  const exam = run.kind === "EXAM"; // FL-R18-ADM-006: a run of exams speaks of exams
  const publish = useMutation({
    mutationFn: (o: { scope: boolean; forced: boolean }) => api.runs.activate(run.id, { confirmScopeReduction: o.scope, confirmForcedBreaks: o.forced }),
    onSuccess: () => {
      setJustPublished(true);
      setOpen(false);
      setReduction(null);
      setForcedRefusal(null);
      toast.success(t("runs.publish.done", { id: run.id }));
      // round-2 T-R2-30 (R2-M-26): the dialog closes and the button is gone; focus lands on the 'Yayında' badge
      focusAfter(['[data-testid="run-published"]']);
    },
    onError: (e) => {
      // round-1 R1-M-02: each 409 in its own words; the scope and the forced breaks get their own confirm
      const r = scopeReductionOf(e);
      const f = forcedBreaksOf(e);
      if (r) {
        setReduction(r);
        setScopeOk(false);
        setRefusals([]);
      } else if (f) {
        setForcedRefusal(f);
        setForcedOk(false);
        setRefusals([]);
      } else {
        const said = serverMessage(e, locale);
        setRefusals(isStaleConflict(e) ? [t("glass.errors.conflict")] : publishRefusals(e).length ? publishRefusals(e) : said ? [said] : []);
      }
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["runs"] });
      void qc.invalidateQueries({ queryKey: qk.run(run.id) });
    },
  });
  if (run.is_active) {
    return (
      <span tabIndex={-1} className="inline-flex items-center gap-1 rounded-full bg-status-feasible px-2.5 py-1 type-footnote font-medium text-status-feasible-fg focus-visible:outline-2 focus-visible:outline-(--focus)" data-testid="run-published">
        {/* transitions.dev free "success-check", re-tuned to motion.md: fade + rotate + bob on springs.bouncySubtle
            (≈ 285 ms instead of 500 ms, no blur), off under reduced motion */}
        <motion.span
          className="inline-flex"
          data-testid="run-published-check"
          data-state={justPublished ? "in" : "still"}
          initial={justPublished && !reduce ? { opacity: 0, rotate: -80, y: 6 } : false}
          animate={{ opacity: 1, rotate: 0, y: 0 }}
          transition={pick(reduce, springs.bouncySubtle)}
        >
          <BadgeCheck className="size-3.5" aria-hidden />
        </motion.span>{" "}
        {t("runs.publish.published")}
      </span>
    );
  }
  const partial = partialCounts(run);
  const weeks = run.horizon === "WEEK" && run.horizon_params.weeks.length ? run.horizon_params.weeks : [];
  // round-2 T-R2-26 (R1-M-14): every unplaced class from the truth's list; the diagnoses' labels only for a truth
  // stored before the list existed
  const unplaced = partial ? (truth?.unplaced_list.length ? truth.unplaced_list.map((u) => u.label) : [...new Set(run.diagnosis.filter((d) => sectionOf(d) === "unplaced").flatMap((d) => d.event_labels))]) : [];
  // a week run: the weeks outside it leave the published timetable (or never get one, #71) - an explicit tick
  const needsScope = weeks.length > 0 || reduction !== null;
  const weeksText = weekList(weeks, tr ? "tr" : "en");
  // "3. haftayı" / "3. ve 4. haftaları": the accusative of the week list
  const weeksAcc = weeksText.replace(/haftalar$/, "haftaları").replace(/hafta$/, "haftayı");
  const forcedList = forcedRefusal?.breaks ?? (truth?.broken ?? []).filter((b) => b.explained).map((b) => ({ rule: b.rule, message: brokenText(b, tr), reason: b.reason }));
  const needsForced = forcedList.length > 0;
  const blocked = (Boolean(partial) && !partialOk) || (needsScope && !scopeOk) || (needsForced && !forcedOk);
  return (
    <>
      <Button
        ref={triggerRef}
        size="sm"
        onClick={() => {
          setRefusals([]);
          setReduction(null);
          setForcedRefusal(null);
          setPartialOk(false);
          setScopeOk(false);
          setForcedOk(false);
          setOpen(true);
        }}
        data-testid="run-publish"
        data-tour="runs-publish"
      >
        <Upload aria-hidden /> {t("runs.publish.button")}
      </Button>
      <Dialog open={open} onOpenChange={(o) => !publish.isPending && setOpen(o)}>
        {/* opened by the trigger or by the `?publish=` hand-over: either way focus goes back to "Yayınla" */}
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg" finalFocus={() => triggerRef.current ?? true}>
          <DialogHeader>
            <DialogTitle>{t("runs.publish.title", { id: run.id })}</DialogTitle>
            <DialogDescription>{weeks.length ? t("runs.publish.scopeWeeks", { weeks: weekList(weeks, tr ? "tr" : "en"), term: run.term_code }) : t("runs.publish.scopeTerm", { term: run.term_code })}</DialogDescription>
          </DialogHeader>
          <ul className="list-disc space-y-1 pl-5 type-callout text-label-1">
            <li>{published !== null ? t("runs.publish.replaces", { id: published }) : t("runs.publish.first")}</li>
            {partial ? <li className="text-status-warning-fg">{t(exam ? "runs.publish.partialExam" : "runs.publish.partial", { placed: n(partial.placed), total: n(partial.total), missing: n(partial.total - partial.placed) })}</li> : null}
            {truth?.verdict === "exceptions"
              ? truth.exceptions.map((e) => (
                  <li key={e.cause} className="text-status-warning-fg">
                    {tr ? e.label.tr : e.label.en} · {n(e.classes)} {tr ? (exam ? "sınav" : "ders") : exam ? "exams" : "classes"}
                  </li>
                ))
              : null}
            {exceptions.map((e) => (
              <li key={e.key} className="text-status-warning-fg">{t(`glass.report.exc.${e.key}`, { n: n(e.n), rules: (e.rules ?? []).join(", ") })}</li>
            ))}
          </ul>
          {needsScope ? (
            <div role={reduction ? "alert" : undefined} className="grid gap-1.5 rounded-xl bg-status-warning px-3 py-2 type-callout text-status-warning-fg" data-testid="publish-scope-reduction">
              <p className="font-medium">
                {reduction
                  ? t(reduction.activeId ? "runs.publish.scopeLessActive" : "runs.publish.scopeLess", { weeks: weekList(reduction.weeksLost, tr ? "tr" : "en"), active: reduction.activeId ?? "" })
                  : published !== null
                    ? t("runs.publish.weeksOnly")
                    : t("runs.publish.weeksCoverOnly", { weeks: tr ? weeksAcc : weeksText })}
              </p>
              {reduction && reduction.newWeeks.length && reduction.activeId ? (
                <p className="type-footnote text-label-1">{t("runs.publish.scopeDetail", { id: reduction.runId ?? run.id, weeks: weekList(reduction.newWeeks, tr ? "tr" : "en"), active: reduction.activeId, n: reduction.weeksLost.length })}</p>
              ) : reduction?.message && tr ? (
                <p className="type-footnote text-label-1">{reduction.message}</p>
              ) : null}
              <label className="flex min-h-11 items-center gap-2 text-label-1 pointer-fine:min-h-0">
                <Checkbox checked={scopeOk} onCheckedChange={(v) => setScopeOk(Boolean(v))} data-testid="publish-scope-ack" />
                {weeks.length && published === null && !reduction
                  ? t("runs.publish.scopeAckOnlyWeeks")
                  : t(weeks.length ? (published !== null ? "runs.publish.scopeAckWeeksActive" : "runs.publish.scopeAckWeeks") : published !== null ? "runs.publish.scopeAckActive" : "runs.publish.scopeAck", { weeks: weeks.length ? weeksText : "", active: published ?? "" })}
              </label>
            </div>
          ) : null}
          {partial ? (
            <div className="grid gap-2 rounded-xl bg-status-warning px-3 py-2" data-testid="publish-partial">
              <p className="type-callout font-medium text-status-warning-fg">
                {tr ? `Yerleşmeyen ${n(partial.total - partial.placed)} ${exam ? "sınav" : "ders"} yayımlanan programda olmayacak:` : `${n(partial.total - partial.placed)} unplaced ${exam ? "exams" : "classes"} will not be in the published timetable:`}
              </p>
              {unplaced.length ? (
                <ul className="max-h-32 overflow-y-auto pl-4 type-footnote text-label-1 [list-style:disc]" data-testid="publish-partial-list">
                  {unplaced.map((u, i) => <li key={`${u}-${i}`} className="[content-visibility:auto]">{u}</li>)}
                </ul>
              ) : null}
              <label className="flex min-h-11 items-center gap-2 type-callout text-label-1 pointer-fine:min-h-0">
                <Checkbox checked={partialOk} onCheckedChange={(v) => setPartialOk(Boolean(v))} data-testid="publish-partial-ack" />
                {tr ? `Eksik ${exam ? "sınavlarla" : "derslerle"} yayımlamayı onaylıyorum` : `I confirm publishing without these ${exam ? "exams" : "classes"}`}
              </label>
            </div>
          ) : null}
          {needsForced ? (
            <div role={forcedRefusal ? "alert" : undefined} className="grid gap-1.5 rounded-xl bg-status-infeasible px-3 py-2 type-callout text-status-infeasible-fg" data-testid="publish-forced-breaks">
              <p className="font-medium">{tr ? `Bu program ${n(forcedList.length)} kesin kuralı gerekçeli zorunlu taşımalarla bozuyor:` : `This timetable breaks ${n(forcedList.length)} hard ${forcedList.length === 1 ? "rule" : "rules"} through forced moves with a reason:`}</p>
              <ul className="list-disc pl-5 type-footnote text-label-1">
                {forcedList.slice(0, 10).map((b, i) => (
                  <li key={`${b.rule}-${i}`}>
                    {(tr ? BROKEN_RULE_TR[b.rule] : null) ?? b.rule.replace(/_/g, " ")}: {b.message}
                    {b.reason ? ` · “${b.reason}”` : ""}
                  </li>
                ))}
              </ul>
              <label className="flex min-h-11 items-center gap-2 text-label-1 pointer-fine:min-h-0">
                <Checkbox checked={forcedOk} onCheckedChange={(v) => setForcedOk(Boolean(v))} data-testid="publish-forced-ack" />
                {tr ? "Bu kural ihlallerini gördüm; gerekçeleriyle yayımla" : "I have seen these breaks; publish with their reasons"}
              </label>
            </div>
          ) : null}
          {refusals.length ? (
            <div role="alert" className="rounded-xl bg-status-infeasible px-3 py-2 type-callout text-status-infeasible-fg" data-testid="publish-refused">
              <p className="font-medium">{t("runs.publish.refused")}</p>
              <ul className="mt-1 list-disc pl-5">
                {refusals.map((x) => <li key={x}>{x}</li>)}
              </ul>
            </div>
          ) : null}
          {/* phones: the footer sticks to the sheet's bottom (ui/dialog, T-R1-03), so "Yayınla" stays in reach (M-05);
              mobile-b phase 2: also in the centred dialog (landscape 844×390 put "Yayınla" at y 668 of 390) */}
          <DialogFooter className="sticky bottom-0 z-10 bg-(--mat-thick-solid)">
            <Button variant="outline" onClick={() => setOpen(false)} disabled={publish.isPending}>{t("common.cancel")}</Button>
            <BusyButton
              busy={publish.isPending}
              busyLabel={t("runs.publish.publishing")}
              disabled={blocked}
              onClick={() => publish.mutate({ scope: needsScope && scopeOk, forced: needsForced && forcedOk })}
              data-testid={reduction ? "publish-confirm-reduction" : "publish-confirm"}
            >
              {reduction ? (tr ? "Haftaları kaldırarak yayımla" : "Publish and remove those weeks") : t("runs.publish.confirm")}
            </BusyButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
