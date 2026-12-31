"use client";

import { AlertTriangle, ChevronRight, Info, MessageSquare, XOctagon } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { BusyLabel, busyProps } from "@/components/ui/busy-label";
import type { Diagnosis } from "@/lib/api/schemas";
import type { Locale } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { BOARD_UNPLACED, formatSuggestion, plannerText, type ReportSection } from "./diagnosis-format";

const ICON = { unplaced: XOctagon, rules: XOctagon, input: AlertTriangle, info: Info } as const;
/** the classes of one reason before "Tümünü göster" */
const CLASSES_SHOWN = 12;
const TONE = { unplaced: "text-status-infeasible-fg", rules: "text-status-infeasible-fg", input: "text-status-warning-fg", info: "text-label-2" } as const;

/** The fixes of a finding that can really be applied, in the planner's words. */
export function fixOptions(d: Diagnosis, locale: Locale): { s: Diagnosis["suggestions"][number]; text: string }[] {
  return d.suggestions.map((s) => ({ s, text: formatSuggestion(s, locale) })).filter((o): o is { s: (typeof d.suggestions)[number]; text: string } => o.text !== null && o.s.applicable);
}

/** "Ne yapabilirsiniz": the fixes of one finding and the button that solves again with the chosen one. */
export function DiagnosisFixes({ d, onApply, applying }: { d: Diagnosis; onApply: (suggestionId: string) => void; applying: boolean }) {
  const { t, locale } = useI18n();
  const id = useId();
  const options = fixOptions(d, locale);
  const [choice, setChoice] = useState(options[0]?.s.id ?? "");
  const [more, setMore] = useState(false);
  const visible = more ? options : options.slice(0, 2);
  const chosen = options.find((o) => o.s.id === choice);
  return (
    <fieldset className="mt-2.5">
      <legend className="mb-1 type-footnote text-label-3">{t("glass.report.fixes")}</legend>
      <div role="radiogroup" aria-label={t("glass.report.fixes")} className="flex flex-col gap-1">
        {visible.map((o) => (
          <label key={o.s.id} data-testid="diagnosis-fix-option" className={cn("flex cursor-pointer items-start gap-2 rounded-md px-2.5 py-1.5 type-callout text-label-1 transition-colors duration-(--dur-fast)", choice === o.s.id ? "bg-tint-soft" : "hover:bg-fill-3")}>
            <input type="radio" name={`${id}-fix`} value={o.s.id} checked={choice === o.s.id} onChange={() => setChoice(o.s.id)} className="mt-[3px] accent-(--accent)" />
            {/* phones: a long room list wraps inside the 390 px card instead of widening it (MOBILE M-01, T-R2-26 pass) */}
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{o.text}</span>
          </label>
        ))}
      </div>
      {options.length > visible.length ? (
        <Button variant="link" size="sm" onClick={() => setMore(true)} className="mt-1 ml-2.5 pointer-coarse:min-h-11">
          {t("glass.report.moreFixes", { n: options.length - visible.length })}
        </Button>
      ) : null}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {/* secondary: many cards share the region, so none of them is the page's single tint action (A6) */}
        <Button size="sm" variant="secondary" className="pointer-coarse:min-h-11" onClick={() => onApply(choice)} {...busyProps(applying, !chosen)} aria-label={applying ? t("studio.check.applying") : `${t("glass.report.applyFix")}: ${chosen?.text ?? ""}`} data-testid="diagnosis-apply">
          <BusyLabel busy={applying} label={t("studio.check.applying")}>{t("glass.report.applyFix")}</BusyLabel>
        </Button>
        <span className="type-footnote text-label-3">{t("glass.report.applyHint")}</span>
      </div>
    </fieldset>
  );
}

/**
 * One problem in the planner's words (backend template), with the fixes that can actually be applied,
 * written from their params. No solver codes, ids or "manual" tags (usability B2). Duplicates arrive
 * collapsed (`count`).
 */
export function DiagnosisCard({ d, section, count = 1, onApply, applying, onChat }: { d: Diagnosis; section: ReportSection; count?: number; onApply: (suggestionId: string) => void; applying: boolean; onChat?: () => void }) {
  const { t, locale } = useI18n();
  const id = useId();
  const options = fixOptions(d, locale);
  const Icon = ICON[section];
  const [all, setAll] = useState(false);
  const classes = BOARD_UNPLACED.has(d.code ?? "") ? [...new Set(d.event_labels)] : [];
  return (
    <article className="py-3.5 [&:not(:last-child)]:hairline-b" aria-labelledby={`${id}-t`} data-testid="diagnosis-card" data-code={d.code ?? ""}>
      <div className="flex items-start gap-2.5">
        <Icon className={cn("mt-0.5 size-4 shrink-0 stroke-[2]", TONE[section])} aria-hidden />
        <div className="min-w-0 flex-1">
          <p id={`${id}-t`} className="type-callout leading-5 text-label-1">
            {plannerText(d, locale)}
            {count > 1 ? <span className="ml-1.5 type-footnote whitespace-nowrap text-label-3 tabular-nums">{t("glass.report.times", { n: count })}</span> : null}
          </p>
          {classes.length ? (
            <p className="mt-1 type-footnote text-label-2 [overflow-wrap:anywhere]" data-testid="diagnosis-classes">
              {(all ? classes : classes.slice(0, CLASSES_SHOWN)).join(", ")}
              {classes.length > CLASSES_SHOWN && !all ? (
                <Button variant="link" size="sm" onClick={() => setAll(true)} className="ml-1 pointer-coarse:min-h-11">
                  {t("glass.report.showAll", { n: classes.length })}
                </Button>
              ) : null}
            </p>
          ) : null}
          {options.length ? (
            <DiagnosisFixes d={d} onApply={onApply} applying={applying} />
          ) : onChat && section === "unplaced" ? (
            <Button variant="link" size="sm" onClick={onChat} className="mt-1.5 gap-1 pointer-coarse:min-h-11">
              <MessageSquare className="size-3.5" aria-hidden /> {t("glass.report.askChat")}
              <ChevronRight className="size-3.5" aria-hidden />
            </Button>
          ) : null}
        </div>
      </div>
    </article>
  );
}
