"use client";
/**
 * Every class or exam the run could not place, by name (round-2 T-R2-26, R1-M-14: the report listed 19 of 28), with its
 * reason (FL-R14-ADM-003: five bare codes that did nothing when pressed). A row opens to the fixes the run offers, or
 * says that there is none and what to do instead. Rows with `content-visibility: auto`: a long list costs nothing off
 * screen; the count is the list's own length.
 */
import { ArrowRight, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { BareButton } from "@/components/shell/bare-button";
import { Button } from "@/components/ui/button";
import type { Diagnosis } from "@/lib/api/schemas";
import type { Locale } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { DiagnosisFixes, fixOptions } from "./diagnosis-card";
import { SUMMARY_CODES, plannerText, type CollapsedDiagnosis, type ReportSection } from "./diagnosis-format";
import type { RunTruth } from "./run-truth";

type Unplaced = RunTruth["unplaced_list"][number];
const RANK: Record<string, number> = { unplaced: 0, no_room: 1, no_time: 1, bad_time: 1, pigeonhole: 2 };

/** The run's own findings about this class: the one that says why it has no place first, before any other problem of it. */
function findingsOf(u: Unplaced, diagnosis: readonly Diagnosis[]): Diagnosis[] {
  const ids = new Set([u.id, ...u.request_ids]);
  const about = diagnosis.filter((d) => !SUMMARY_CODES.has(d.code ?? "") && d.severity !== "low" && d.event_ids.some((id) => ids.has(id)));
  const rank = (d: Diagnosis) => RANK[d.code ?? ""] ?? (d.code?.startsWith("board_") ? 1 : d.severity === "high" ? 3 : 4);
  return about.sort((a, b) => rank(a) - rank(b));
}
export const reasonOf = (u: Unplaced, diagnosis: readonly Diagnosis[]): Diagnosis | null => findingsOf(u, diagnosis)[0] ?? null;
/** The finding whose fix the run can apply: often not the reason itself ("no room" has none, "locked to a closed room" does). */
export const fixOf = (u: Unplaced, diagnosis: readonly Diagnosis[], locale: Locale): Diagnosis | null => findingsOf(u, diagnosis).find((d) => fixOptions(d, locale).length > 0) ?? null;

type Section = { section: ReportSection; codes: Map<string, CollapsedDiagnosis[]> };
/** The cards of a section without those a row of the list already shows. */
export function cardsBeyondList(cards: Section | undefined, list: readonly Unplaced[], diagnosis: readonly Diagnosis[], locale: Locale = "tr"): Section | undefined {
  const listed = new Set(list.flatMap((u) => [u.id, ...u.request_ids]));
  // a finding about several classes (the uploaded board's) goes only when the list names every one of them
  const own = new Set(list.flatMap((u) => [reasonOf(u, diagnosis), fixOf(u, diagnosis, locale)]).flatMap((d) => (d?.event_ids.every((id) => listed.has(id)) ? [d.id] : [])));
  if (!cards || !list.length) return cards;
  const codes = new Map([...cards.codes].map(([code, rows]) => [code, rows.filter((x) => !own.has(x.d.id))] as const).filter(([, rows]) => rows.length));
  return codes.size ? { ...cards, codes } : undefined;
}

interface ListProps {
  truth: RunTruth;
  diagnosis?: readonly Diagnosis[];
  exam?: boolean;
  termId?: number | null;
  applying?: boolean;
  onApply?: (d: Diagnosis, suggestionId: string) => void;
  className?: string;
}

export function UnplacedList({ truth, diagnosis = [], exam = false, termId = null, applying = false, onApply, className }: ListProps) {
  const { t, n, locale } = useI18n();
  return (
    <div className={className}>
      <p className="type-footnote text-label-2">
        {t(exam ? "glass.report.unplacedExams" : "glass.report.unplacedClasses")} <span className="tabular-nums" data-testid="unplaced-list-count">{n(truth.unplaced_count ?? truth.unplaced_list.length)}</span>
      </p>
      <ul className="mt-1 max-h-[28rem] overflow-y-auto rounded-lg bg-fill-3 px-3 py-1 type-footnote text-label-1 [scrollbar-width:thin]" data-testid="unplaced-list">
        {truth.unplaced_list.map((u) => (
          <Row key={u.id} u={u} why={reasonOf(u, diagnosis)} fix={onApply ? fixOf(u, diagnosis, locale) : null} exam={exam} termId={termId} applying={applying} onApply={onApply} />
        ))}
      </ul>
    </div>
  );
}

function Row({ u, why, fix, exam, termId, applying, onApply }: { u: Unplaced; why: Diagnosis | null; fix: Diagnosis | null } & Required<Pick<ListProps, "exam" | "applying">> & Pick<ListProps, "termId" | "onApply">) {
  const { t, locale } = useI18n();
  const tr = locale === "tr";
  const [open, setOpen] = useState(false);
  const id = useId();
  const weeksText = (weeks: number[]) => (tr ? (weeks.length === 1 ? `${weeks[0]}. hafta` : `${weeks.slice(0, -1).map((w) => `${w}.`).join(", ")} ve ${weeks[weeks.length - 1]}. haftalar`) : `week${weeks.length === 1 ? "" : "s"} ${weeks.join(", ")}`);
  const reason = why ? plannerText(why, locale) : t("glass.report.noReason");
  const request = u.request_ids[0] ?? u.id;
  return (
    <li className="py-0.5 [content-visibility:auto] [contain-intrinsic-size:auto_3rem] not-last:edge-hairline-b" data-event-id={u.id}>
      <BareButton className="flex w-full items-start gap-2 rounded-md py-1.5 text-left hover:bg-fill-3 pointer-coarse:min-h-11" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)} data-testid="unplaced-row">
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <span className="font-medium">{u.label}</span>
          {u.weeks ? <span className="ml-2 text-label-2">{tr ? `${weeksText(u.weeks)}da yerleşmedi` : `not placed in ${weeksText(u.weeks)}`}</span> : null}
          <span className="block text-label-2" data-testid="unplaced-reason">{reason}</span>
        </span>
        <ChevronDown aria-hidden className={cn("mt-0.5 size-4 shrink-0 text-label-3 transition-transform duration-(--dur-fast) motion-reduce:transition-none", open && "rotate-180")} />
      </BareButton>
      <div id={id} hidden={!open} className="pb-2" data-testid="unplaced-detail">
        {open ? (
          <>
            {fix ? (
              <DiagnosisFixes d={fix} onApply={(sid) => onApply?.(fix, sid)} applying={applying} />
            ) : (
              <p className="type-footnote text-label-1" data-testid="unplaced-no-fix">{t(exam ? "glass.report.noFixExam" : "glass.report.noFix")}</p>
            )}
            <Button size="sm" variant="ghost" className="mt-1 pointer-coarse:min-h-11" nativeButton={false} render={<Link href={`/requests?kind=${exam ? "exams" : "meetings"}&id=${request}${termId ? `&term=${termId}` : ""}`} />} data-testid="unplaced-open">
              {t("glass.report.openRequest")} <ArrowRight aria-hidden />
            </Button>
          </>
        ) : null}
      </div>
    </li>
  );
}
