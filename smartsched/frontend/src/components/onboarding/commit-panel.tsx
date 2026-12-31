"use client";
/**
 * Fark → Kaydet (phase19-intake I8, 2026-10-15 contract): "Farkı göster" runs POST commit {dry_run: true} — the
 * same writer in a rolled-back transaction — and lists create / update / unchanged / conflict per entity plus the
 * conflicting rows. A planner's correction that the file changed is kept or replaced by `on_conflict`
 * (keep | take), and the real commit sends the same choice. The term group and term fields stay editable.
 *
 * T-R1-24: "Yaz" never writes on the first press. It opens a confirm with the dry run's counts ("2026-BAHAR
 * dönemine 1.527 yeni talep yazılacak", per record type in Turkish) and says the commit cannot be undone; the
 * result is a Turkish summary (no raw keys) whose rule count is every constraint the commit wrote.
 */
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { BusyButton, BusyGlyph } from "@/components/ui/busy-label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { request } from "@/lib/api/client";
import { councilApi, type BaselineTarget, type CalendarResult, type CommitDryRun, type CommitIn, type CommitOut, type CouncilJob, type TermChange, WeeksOutsideTerm } from "@/lib/api/council";
import { problemText, refusalBody } from "@/lib/api/error-text";
import { seasonOf } from "@/components/import/term-hint";
import { useI18n } from "@/lib/i18n/provider";
import { formatDate } from "@/lib/time";
import { BaselinePreview, BaselineResult, BaselineTargetPicker, hasScheduleMap, targetReady } from "./baseline-summary";
import { useOnboardingCopy } from "./copy";
import { PlanTermFields, type TermFields } from "./review-panel";

/** `decided`: the review's decisions as one string (a diff shown for other decisions is taken away). `termHint`: the term
 * to offer when the files name none (the one an academic calendar's holidays belong to). */
export function CommitPanel({ job, blocking, busy, result, onCommit, decided = "", termHint = null }: { job: CouncilJob; blocking: number; busy: boolean; result: CommitOut | null; onCommit: (body: CommitIn) => void; decided?: string; termHint?: string | null }) {
  const { t, n, locale } = useI18n();
  const c = useOnboardingCopy();
  const groups = job.plan?.groups ?? [];
  const [group, setGroup] = useState(0);
  const g = groups[group];
  // R3-M-04: the planner's group names a season ("BAHAR"); the term the files belong to may exist already
  // ("2026-BAHAR", an empty term made for them): it is offered first, with its own length, and the commit writes
  // into it instead of creating a second Bahar term. A typed code wins. R20 ADM-008: several terms of that season
  // ("2026-BAHAR", "2027-BAHAR") are listed and none is taken before a person chose.
  const terms = useQuery({ queryKey: ["onboarding-terms"], queryFn: () => request("/terms", { schema: TermsBrief, silent: true }), staleTime: 60_000 });
  const wanted = g?.code ?? termHint ?? "";
  const matches = matchTerms(terms.data ?? [], wanted, g ? (g.year ?? job.year_hint ?? null) : null);
  const matched = matches.length === 1 ? matches[0]! : null;
  const [termEdit, setTermEdit] = useState<Partial<TermFields> | null>(null);
  const planned: TermFields = { code: g?.code ?? "", name: g?.name ?? "", weekCount: g?.week_count ?? 14 };
  const code = termEdit?.code ?? matched?.code ?? planned.code;
  // #439: the code says which term it is. An existing term is shown with its own name and length, which the commit
  // never takes from here; what the files propose or a person typed is for a new term
  const existing = code.trim() ? (terms.data ?? []).find((x) => sameCode(x.code, code)) : undefined;
  const term: TermFields = existing ? { code, name: existing.name, weekCount: existing.week_count } : { ...planned, ...termEdit, code };
  /** the term written into: an existing one under its own spelling ("2027-bahar" is the term 2027-BAHAR) */
  const target = existing?.code ?? code.trim();
  const undecided = matches.length > 1 && !termEdit;
  // the files' weeks lie outside the existing term: both ranges, and the person's yes to writing them all the same.
  // The yes belongs to one term and one group of files
  const [outside, setOutside] = useState<WeeksOutsideTerm | null>(null);
  const [outsideOk, setOutsideOk] = useState(false);
  const forgetOutside = () => {
    setOutside(null);
    setOutsideOk(false);
  };
  const setTerm = (v: Partial<TermFields>) => {
    if (v.code !== undefined && v.code !== term.code) {
      if (baseline.mode === "run") setBaseline({ mode: "auto" }); // a run of another term
      forgetOutside();
    }
    setTermEdit((old) => ({ ...old, ...v }));
    setDiff(null);
  };
  // the same code needs no question; anything else that fits is offered, with a new term as the other answer
  const asks = matches.length > 0 && !sameCode(matches[0]!.code, wanted);
  const [includeRules, setIncludeRules] = useState(true);
  const [onConflict, setOnConflict] = useState<"keep" | "take">("keep");
  const [baseline, setBaseline] = useState<BaselineTarget>({ mode: "auto" });
  const [diff, setDiff] = useState<CommitDryRun | null>(null);
  // ENH R4 #106: a diff was shown once for this job (a changed input clears `diff`; the button then reads "Farkı yenile")
  const [hadDiff, setHadDiff] = useState(false);
  const [diffBusy, setDiffBusy] = useState(false);
  const [diffError, setDiffError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [diffFor, setDiffFor] = useState(decided);
  if (decided !== diffFor) {
    // adjusted during render: a decision made after the diff changes what would be written
    setDiffFor(decided);
    setDiff(null);
  }
  const names = new Map(job.files.map((f) => [f.index, f.filename]));
  const globalFiles = job.plan?.global_files ?? [];

  const pick = (i: number) => {
    setGroup(i);
    setDiff(null);
    if (baseline.mode === "run") setBaseline({ mode: "auto" }); // a run of another term
    forgetOutside();
    setTermEdit(null); // the new group's own (or matched existing) term
  };
  const body = (): CommitIn => ({
    ...(groups.length ? { group } : { files: job.files.map((f) => f.index) }),
    term: { code: target, name: term.name.trim() || target, week_count: term.weekCount },
    include_rules: includeRules,
    on_conflict: onConflict,
    // auto (the term's baseline run) is the backend default: sent only for a schedule map
    ...(hasScheduleMap(job) ? { baseline } : {}),
    ...(outsideOk ? { confirm_outside_dates: true } : {}),
  });
  const runDiff = async (): Promise<CommitDryRun | null> => {
    setDiffBusy(true);
    setDiffError(null);
    try {
      const d = await councilApi.dryRun(job.id, body());
      setDiff(d);
      setHadDiff(true);
      return d;
    } catch (e) {
      const dates = WeeksOutsideTerm.safeParse(refusalBody(e));
      if (dates.success) {
        setOutside(dates.data);
        return null;
      }
      setDiffError(problemText(e, locale) ?? (e instanceof Error ? e.message : String(e)));
      return null;
    } finally {
      setDiffBusy(false);
    }
  };
  // Yaz: the dry run's counts first (run it now when Fark was not shown), then a confirm, then the commit
  const askWrite = async () => {
    if (diff || (await runDiff())) setConfirming(true);
  };
  // R3-M-07: an entity the copy does not name yet reads "Diğer kayıtlar", never its table name
  const label = (entity: string) => c.entity[entity] ?? c.entityOther;
  const changed = (counts: Record<string, { create: number; update: number }> | null | undefined) =>
    Object.entries(counts ?? {}).filter(([, v]) => v.create || v.update);
  const disabled = busy || blocking > 0 || terms.isLoading || undecided || !term.code.trim() || !targetReady(baseline) || (!!outside && !outsideOk);
  // ENH R4 #106 (F-08 order, Fark before Kaydet): "Farkı göster" is the primary action until a diff for the current
  // inputs exists; then "Yaz" leads. Yaz stays enabled either way (its gate is the blocking count); the phone capsule
  // carries the primary of the moment.
  const diffLeads = !diff;
  const diffLabel = !diff && hadDiff ? c.diffRefresh : c.diff;
  const resultRef = useRef<HTMLParagraphElement>(null);
  const hasResult = Boolean(result);
  useEffect(() => {
    if (hasResult) requestAnimationFrame(() => resultRef.current?.focus());
  }, [hasResult]);
  // FLT R4 #97: the result's lines as text, for the list and for one live-region sentence joined with " · "
  // (the on-page block read "…yazıldıKurallar: 39 yeni…" to a screen reader when it was the status itself)
  const resultLines = (r: CommitOut): { entity: string | null; text: string }[] => {
    const ch = changed(r.changes);
    if (ch.length) return ch.map(([entity, v]) => ({ entity, text: c.resultLine(label(entity), n(v.create), n(v.update)) }));
    // E2EB-F12: nothing new or changed, e.g. the same room list again: "87 derslik · değişiklik yok"
    const same = Object.entries(r.changes ?? {}).filter(([, v]) => v.unchanged);
    if (same.length) return same.map(([entity, v]) => ({ entity, text: c.resultSame(label(entity), n(v.unchanged)) }));
    // an answer without `changes` (older backends): the writer's own per-entity counts
    const general = Object.entries(r.general).filter(([k]) => k in c.entity);
    if (general.length) return general.map(([k, v]) => ({ entity: k, text: `${label(k)}: ${n(v)}` }));
    return [{ entity: null, text: t("onboarding.fastOnly") }];
  };
  const calendarLines = (cal: CalendarResult | null | undefined, done: boolean): string[] => {
    if (!cal) return [];
    const k = (key: string) => cal.counts[key] ?? 0;
    const reasons = [...new Set(cal.not_added.map((h) => h.reason ?? ""))];
    return [
      k("added") ? c.calAdded(n(k("added")), [...new Set(cal.added.map((h) => h.term ?? ""))].join(", "), done) : null,
      k("already") ? c.calAlready(n(k("already"))) : null,
      k("undecided") ? c.calUndecided(n(k("undecided")), done) : null,
      k("rejected") ? c.calRejected(n(k("rejected"))) : null,
      ...reasons.map((r) => c.calNotAdded(cal.not_added.filter((h) => (h.reason ?? "") === r).map((h) => h.name).join(", "), c.calReason[r] ?? "")),
      k("exam_rows") ? c.calExams(n(k("exam_rows"))) : null,
      k("other_rows") ? c.calOther(n(k("other_rows"))) : null,
    ].filter((x): x is string => !!x);
  };
  const resultNotes = (r: CommitOut): string[] =>
    [
      r.general.merges_applied ? c.merges(n(r.general.merges_applied)) : null,
      r.general.duplicates_skipped ? c.duplicatesSkipped(n(r.general.duplicates_skipped)) : null,
      r.general.rows_rejected ? c.rowsRejected(n(r.general.rows_rejected)) : null,
      r.general.rows_edited ? c.rowsEdited(n(r.general.rows_edited)) : null,
    ].filter((x): x is string => !!x);

  return (
    <Card data-testid="onboarding-commit">
      <CardHeader>
        <CardTitle>{t("onboarding.commit")}</CardTitle>
        <p className="type-callout text-label-2">{t("onboarding.commitHint")}</p>
      </CardHeader>
      <CardContent className="grid max-w-3xl gap-4 type-callout">
        {/* M-02 (T-R2-20): each group's <label> is the hit area, 44 px tall on a phone; the radio itself is 20 px */}
        {groups.length ? (
          <fieldset className="grid min-w-0 gap-1.5">
            <legend className="mb-1 type-footnote font-semibold text-label-2">{t("onboarding.group")}</legend>
            {groups.map((gr, i) => (
              <label key={gr.key} className="flex min-h-11 items-start gap-2 sm:min-h-0">
                <input type="radio" name="term-group" className="mt-1 size-5 shrink-0 accent-(--accent) sm:size-4" checked={group === i} onChange={() => pick(i)} />
                <span className="min-w-0">
                  <span className="font-medium text-label-1">{gr.code}</span> · {c.termKind[gr.kind] ?? gr.kind} · {t("onboarding.weeks", { count: gr.week_count })}
                  <span className="block truncate type-footnote text-label-2">{[...gr.files, ...globalFiles].map((f) => names.get(f)).join(", ")}</span>
                </span>
              </label>
            ))}
          </fieldset>
        ) : (
          <p className="type-footnote text-label-2">{t("onboarding.noGroups")}</p>
        )}
        {asks ? (
          <fieldset className="grid min-w-0 gap-1.5" data-testid="onboarding-term-choice">
            <legend className="mb-1 type-footnote font-semibold text-label-2">{c.termChoice(wanted)}</legend>
            <p className="type-footnote text-label-2">{matches.length > 1 ? c.termChoiceMany : c.termChoiceOne}</p>
            {matches.map((x) => (
              <TermRadio key={x.id} checked={!undecided && sameCode(term.code, x.code)} onChange={() => setTerm({ code: x.code })}>
                <span className="font-medium text-label-1">{x.code}</span> · {x.name} · {t("onboarding.weeks", { count: x.week_count })}
              </TermRadio>
            ))}
            <TermRadio checked={!undecided && !matches.some((x) => sameCode(term.code, x.code))} onChange={() => setTerm(planned)}>{c.termChoiceNew}</TermRadio>
          </fieldset>
        ) : null}
        {!undecided && term.code.trim() && terms.data ? (
          <p className="type-footnote text-label-2" data-testid="onboarding-term-match" data-existing={existing ? existing.id : undefined}>
            {existing ? c.existingTerm(existing.code, existing.week_count) : c.newTerm(term.code.trim())}
          </p>
        ) : null}
        {undecided ? null : <PlanTermFields value={term} existing={!!existing} onChange={setTerm} />}
        <label className="flex items-center gap-2 text-label-1">
          <Checkbox checked={includeRules} onCheckedChange={(v) => { setIncludeRules(Boolean(v)); setDiff(null); }} />
          {t("onboarding.includeRules")}
        </label>
        <div className="grid gap-1.5">
          <span className="type-footnote font-semibold text-label-2" id={`onc-${job.id}`}>{c.onConflict}</span>
          <SegmentedControl
            size="sm"
            semantics="radiogroup"
            aria-labelledby={`onc-${job.id}`}
            value={onConflict}
            onValueChange={(v) => { setOnConflict(v); setDiff(null); }}
            options={[{ value: "keep", label: c.keep }, { value: "take", label: c.take }]}
          />
        </div>
        {/* where the schedule map goes (P19-I5): the term's baseline run, another run of the term, or nowhere */}
        {!result && !undecided ? <BaselineTargetPicker job={job} termCode={target} value={baseline} onChange={(v) => { setBaseline(v); setDiff(null); }} /> : null}
        {blocking ? <p className="type-footnote text-status-infeasible-fg">{t("onboarding.blockingBeforeCommit", { count: blocking })}</p> : null}
        {/* Fark: the dry run says which run the map goes to and what it would write */}
        {!result && !undecided ? <BaselinePreview job={job} termCode={target} baseline={diff?.result.baseline_run} diffDone={!!diff} /> : null}

        {/* ④ Fark */}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant={diffLeads ? "default" : "outline"} className="pointer-coarse:min-h-11" disabled={disabled || diffBusy} onClick={() => void runDiff()} data-testid="onboarding-diff-button" data-primary={diffLeads ? "true" : undefined}>
            {diffBusy ? <BusyGlyph /> : null}
            {diffLabel}
          </Button>
          {/* ⑤ Kaydet */}
          <BusyButton variant={diffLeads ? "outline" : "default"} className="pointer-coarse:min-h-11" busy={busy || diffBusy} busyLabel={diffBusy ? c.commitPreparing : t("busy.writing")} data-testid="onboarding-commit-button" data-primary={diffLeads ? undefined : "true"} disabled={disabled || diffBusy} onClick={() => void askWrite()}>
            {t("onboarding.commitButton")}
          </BusyButton>
        </div>
        {outside && !result ? (
          <section role="alert" aria-labelledby={`outside-${job.id}`} className="grid gap-2 rounded-lg bg-fill-3 p-3 edge-hairline" data-testid="onboarding-outside-dates">
            <h3 id={`outside-${job.id}`} className="type-headline text-label-1">{c.outsideTitle(outside.term_code)}</h3>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 type-callout tnum">
              <dt className="text-label-2">{c.outsideFile}</dt>
              <dd className="text-label-1">{fullDate(outside.file_start, locale)} - {fullDate(outside.file_end, locale)}</dd>
              <dt className="text-label-2">{c.outsideTerm(outside.term_code)}</dt>
              <dd className="text-label-1">{fullDate(outside.term_start, locale)} - {fullDate(outside.term_end, locale)}</dd>
            </dl>
            <p className="type-footnote text-label-1">{c.outsideWhat(outside.weeks)}</p>
            {outside.assumed_year ? <p className="type-footnote text-label-1">{c.outsideYear(outside.assumed_year)}</p> : null}
            <label className="flex min-h-11 items-center gap-2 text-label-1 sm:min-h-0 pointer-coarse:min-h-11">
              <Checkbox checked={outsideOk} onCheckedChange={(v) => { setOutsideOk(Boolean(v)); setDiff(null); }} data-testid="onboarding-outside-confirm" />
              {c.outsideConfirm(outside.term_code)}
            </label>
          </section>
        ) : null}
        {diffError ? <p role="alert" className="type-callout text-status-infeasible-fg">{diffError}</p> : null}
        {diff ? (
          <section aria-labelledby={`diff-${job.id}`} className="grid gap-2 rounded-lg bg-fill-3 p-3 edge-hairline" data-testid="onboarding-diff">
            <h3 id={`diff-${job.id}`} className="type-headline text-label-1">{c.diffTitle}</h3>
            <p className="type-footnote text-label-2">{c.diffHint}</p>
            <div className="overflow-x-auto">
              <table className="w-full type-callout">
                <thead>
                  <tr className="text-left type-footnote text-label-2 edge-hairline-b">
                    <th scope="col" className="py-1.5 pr-2 font-semibold">{c.diffCols.entity}</th>
                    {(["create", "update", "unchanged", "conflict"] as const).map((k) => (
                      <th key={k} scope="col" className="px-2 py-1.5 text-right font-semibold">{c.diffCols[k]}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(diff.counts).map(([entity, v]) => (
                    <tr key={entity} className="edge-hairline-b">
                      <th scope="row" className="py-1.5 pr-2 text-left font-normal text-label-1" data-entity={entity}>{label(entity)}</th>
                      <td className="px-2 text-right">{n(v.create)}</td>
                      <td className="px-2 text-right">{n(v.update)}</td>
                      <td className="px-2 text-right">{n(v.unchanged)}</td>
                      <td className={v.conflict ? "px-2 text-right font-semibold text-status-warning-fg" : "px-2 text-right"}>{n(v.conflict)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TermChangeLines code={target} changes={diff.result.term_changes} />
            <CalendarLines title={c.calendarTitle} lines={calendarLines(diff.result.calendar, false)} />
            {diff.conflicts_total ? (
              <details>
                <summary className="cursor-pointer type-callout font-medium text-status-warning-fg">{c.conflictRows(diff.conflicts_total)}</summary>
                <ul className="mt-1 grid gap-1 type-footnote">
                  {diff.rows
                    .filter((r) => r.change === "conflict")
                    .slice(0, 50)
                    .map((r, i) => (
                      <li key={i} className="text-label-1">
                        <span className="font-medium">{String(r.key ?? r.id ?? "")}</span>{" "}
                        <span className="text-label-2">
                          {(Array.isArray(r.conflicts) ? (r.conflicts as Record<string, unknown>[]) : [])
                            .map((x) => `${String(x.field)}: ${String(x.planner)} ↔ ${String(x.file)}`)
                            .join("; ")}
                        </span>
                      </li>
                    ))}
                </ul>
              </details>
            ) : null}
          </section>
        ) : null}
        {result ? (
          <section className="rounded-lg p-3 edge-hairline" data-testid="onboarding-result" aria-labelledby={`result-${job.id}`}>
            {/* E2EB-F12: "Yaz" unmounts with the capsule; focus lands on the result, never on <body> */}
            <p ref={resultRef} id={`result-${job.id}`} tabIndex={-1} className="font-medium text-label-1 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus)" data-testid="onboarding-result-title">{t("onboarding.committed", { code: result.term_code })}</p>
            <ul className="type-footnote text-label-2">
              {resultLines(result).map((l) => (
                <li key={l.entity ?? l.text} data-entity={l.entity ?? undefined}>{l.text}</li>
              ))}
            </ul>
            {resultNotes(result).map((line) => (
              <p key={line} className="type-footnote text-label-2">{line}</p>
            ))}
            <CalendarLines title={c.calendarTitle} lines={calendarLines(result.calendar, true)} />
            <p className="type-footnote text-label-2" data-testid="onboarding-result-rules">{t("onboarding.rulesCreated", { count: result.constraints_total ?? result.constraints_created.length })}</p>
            {/* FLT R4 #97: what a screen reader hears, one sentence with separators */}
            <p className="sr-only" role="status" data-testid="onboarding-result-status">
              {commitSummary([t("onboarding.committed", { code: result.term_code }), ...resultLines(result).map((l) => l.text), ...resultNotes(result), ...calendarLines(result.calendar, true), t("onboarding.rulesCreated", { count: result.constraints_total ?? result.constraints_created.length })])}
            </p>
          </section>
        ) : null}
        {/* R3-M-03 / MOBILE M-05: on a phone the page is long (review, rows, diff); "Yaz" floats above the tab bar
            with the number of decisions still open, and opens the same confirm as the button in the card */}
        {!result ? (
          <div className="fixed inset-x-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-20 flex items-center justify-between gap-3 rounded-full p-1.5 pl-4 glass-chrome [--mat-chrome-filter:none] [--mat-chrome:var(--mat-chrome-solid)] lg:hidden" data-testid="onboarding-commit-capsule">
            <span className="min-w-0 truncate type-callout text-label-1" aria-live="polite">{blocking ? c.capsulePending(blocking) : undecided ? c.capsuleChooseTerm : c.capsuleReady}</span>
            <BusyButton busy={busy || diffBusy} busyLabel={diffBusy ? c.commitPreparing : t("busy.writing")} className="min-h-11" data-testid="onboarding-commit-capsule-button" data-action={diffLeads ? "diff" : "write"} disabled={disabled || diffBusy} onClick={() => void (diffLeads ? runDiff() : askWrite())}>
              {diffLeads ? diffLabel : t("onboarding.commitButton")}
            </BusyButton>
          </div>
        ) : null}
        <Dialog open={confirming} onOpenChange={(o) => !busy && setConfirming(o)}>
          <DialogContent className="sm:max-w-md" data-testid="onboarding-commit-confirm">
            <DialogHeader>
              <DialogTitle>{c.commitConfirmTitle(target)}</DialogTitle>
              <DialogDescription>{c.commitConfirmLead(target, n((diff?.counts.meeting_requests?.create ?? 0) + (diff?.counts.exam_requests?.create ?? 0)))}</DialogDescription>
            </DialogHeader>
            <ul className="grid gap-1 type-callout" data-testid="onboarding-commit-confirm-counts">
              {changed(diff?.counts).map(([entity, v]) => (
                <li key={entity} className="flex justify-between gap-3" data-entity={entity}>
                  <span className="text-label-1">{label(entity)}</span>
                  <span className="text-label-2 tnum">{c.commitConfirmCounts(n(v.create), n(v.update))}</span>
                </li>
              ))}
            </ul>
            <TermChangeLines code={target} changes={diff?.result.term_changes} />
            {outside && outsideOk ? <p className="type-footnote text-label-1">{c.outsideWhat(outside.weeks)}</p> : null}
            <p className="type-footnote font-medium text-status-warning-fg" data-testid="onboarding-commit-irreversible">{c.commitIrreversible}</p>
            <DialogFooter>
              <Button variant="outline" disabled={busy} onClick={() => setConfirming(false)}>{c.cancel}</Button>
              <BusyButton
                busy={busy}
                busyLabel={t("busy.writing")}
                data-testid="onboarding-commit-confirm-button"
                onClick={() => {
                  setConfirming(false);
                  onCommit(body());
                }}
              >
                {c.commitWrite}
              </BusyButton>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {result?.baseline_run ? <BaselineResult baseline={result.baseline_run} /> : null}
      </CardContent>
    </Card>
  );
}

/** With the year: the ranges of #439 differ in nothing else. */
const fullDate = (iso: string, locale: string) => formatDate(iso, locale, { year: "numeric" });

/** What the files change on the existing term itself, value by value: "Dönemler: 1 değişecek" did not say what (#439). */
function TermChangeLines({ code, changes }: { code: string; changes: TermChange[] | null | undefined }) {
  const { locale } = useI18n();
  const c = useOnboardingCopy();
  if (!changes?.length) return null;
  const show = (v: TermChange["from"]) => (v === null ? c.termChangeNone : typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? fullDate(v, locale) : String(v));
  return (
    <ul className="grid gap-0.5 type-footnote text-label-1" data-testid="onboarding-term-changes">
      {changes.map((x) => (
        <li key={x.field}>{c.termChange(code, c.termChangeField[x.field] ?? c.entityOther, show(x.from), show(x.to))}</li>
      ))}
    </ul>
  );
}

/** What came of the academic calendar, in plain sentences (the diff and the result). */
function CalendarLines({ title, lines }: { title: string; lines: string[] }) {
  if (!lines.length) return null;
  return (
    <div className="type-footnote text-label-2" data-testid="onboarding-calendar">
      <p className="font-semibold">{title}</p>
      <ul className="grid gap-0.5">
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </div>
  );
}

/** The commit result as one live-region sentence (FLT R4 #97): lines joined with " · ", empties dropped. */
export function commitSummary(parts: (string | null | undefined)[]): string {
  return parts.map((p) => (p ?? "").trim()).filter(Boolean).join(" · ");
}

/** One answer to "which term": the label is the 44 px target on touch, like the term groups above. */
function TermRadio({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <label className="flex min-h-11 items-start gap-2 sm:min-h-0 pointer-coarse:min-h-11">
      <input type="radio" name="term-choice" className="mt-1 size-5 shrink-0 accent-(--accent) sm:size-4" checked={checked} onChange={onChange} />
      <span className="min-w-0">{children}</span>
    </label>
  );
}

const TermsBrief = z.array(z.object({ id: z.number(), code: z.string(), name: z.string(), week_count: z.number() }).passthrough());
type TermBrief = z.infer<typeof TermsBrief>[number];

const upCode = (v: string) => v.trim().toLocaleUpperCase("tr");
const sameCode = (a: string, b: string) => upCode(a) === upCode(b);

/** The existing terms a planner group may mean (R3-M-04): the one with the same code, else every term whose code carries
 * the group's season ("BAHAR" in "2026-BAHAR"; any spelling the grid import reads, import/term-hint) and, when the files
 * name one, the year. */
export function matchTerms(terms: TermBrief[], code: string, year: number | null): TermBrief[] {
  const want = upCode(code);
  if (!want) return [];
  const same = terms.find((x) => upCode(x.code) === want);
  if (same) return [same];
  const word = want.replace(/\d{4}[-–/]?\d{0,4}/g, "").replace(/[-–_ ]+/g, " ").trim();
  if (!word) return [];
  const season = seasonOf(word);
  return terms.filter((x) => (upCode(x.code).split(/[-–_ ]+/).includes(word) || (season !== null && seasonOf(x.code) === season)) && (year == null || upCode(x.code).includes(String(year))));
}
