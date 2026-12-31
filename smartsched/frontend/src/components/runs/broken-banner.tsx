"use client";
/**
 * Round-1 R1-M-05: a run (published or not) whose stored timetable breaks a hard rule says so wherever it is shown
 * - the run report's verdict, the Studio card and this banner on the timetable - with the broken rules and the
 * forced move's reason that explains it. Never silent: the numbers come from the backend's `stats.truth`.
 * Round-3 #69: the solver reports one entry per room × week (200 bullets for one rule on a board import), so the
 * banner groups them by rule - at most 3 lines, each with its count and the first class - and reads the headline
 * once as an alert; the list is polite. On phones (`compact`) it is one line with a 44 px link to the report.
 */
import { XOctagon } from "lucide-react";
import Link from "next/link";
import { useRun } from "@/lib/api/hooks";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { BROKEN_RULE_TR, brokenGroups, truthOf } from "./run-truth";

export function BrokenRulesBanner({ runId, className, compact = false }: { runId: number | null; className?: string; /** phones: the headline and the link only */ compact?: boolean }) {
  const { t, n, locale } = useI18n();
  const run = useRun(runId);
  // `stats_detail`: the run adapter keeps only the flat numbers in `stats`
  const truth = truthOf((run.data?.stats_detail ?? run.data?.stats)?.truth);
  if (!run.data || !truth || truth.verdict !== "broken") return null;
  const tr = locale === "tr";
  const exam = run.data.kind === "EXAM";
  const published = run.data.is_active;
  const groups = brokenGroups(truth.broken, tr).slice(0, 3);
  const ruleName = (rule: string) => (tr ? BROKEN_RULE_TR[rule] : null) ?? rule.replace(/_/g, " ");
  const headline = compact
    ? t("runs.broken.compactHeadline", { n: n(truth.broken_count) })
    : tr
      ? `${published ? "Yayımdaki program" : `Çalıştırma #${run.data.id}`} ${n(truth.broken_count)} kesin kuralı bozuyor (katı puan ${truth.hard_score ?? "—"})`
      : `${published ? "The published timetable" : `Run #${run.data.id}`} breaks ${n(truth.broken_count)} hard ${truth.broken_count === 1 ? "rule" : "rules"} (hard score ${truth.hard_score ?? "—"})`;
  const link = (
    <Link href={`/runs/${run.data.id}`} className="inline-flex shrink-0 items-center type-footnote font-medium underline underline-offset-2 pointer-coarse:min-h-11" data-testid="run-broken-report">
      {t(compact ? "runs.broken.seeReport" : "runs.broken.seeAllReport")}
    </Link>
  );
  if (compact)
    return (
      <div className={cn("mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-status-infeasible px-3 py-1.5 type-callout text-status-infeasible-fg", className)} data-testid="run-broken-banner" data-compact="1">
        <p role="alert" className="flex min-w-0 flex-1 items-center gap-1.5 font-medium">
          <XOctagon aria-hidden className="size-4 shrink-0" />
          <span className="truncate">{headline}</span>
        </p>
        {link}
      </div>
    );
  return (
    <div className={cn("mb-2 grid gap-1 rounded-xl bg-status-infeasible px-3 py-2 type-callout text-status-infeasible-fg", className)} data-testid="run-broken-banner">
      <p role="alert" className="flex items-center gap-1.5 font-medium">
        <XOctagon aria-hidden className="size-4 shrink-0" />
        {headline}
      </p>
      <ul role="status" className="list-disc pl-5 type-footnote text-label-1" data-testid="run-broken-groups">
        {groups.map((g) => {
          const first = truth.broken.find((b) => b.rule === g.rule);
          return (
            <li key={g.rule} data-rule={g.rule}>
              {ruleName(g.rule)} · {n(g.classes)} {tr ? (exam ? "sınav" : "ders") : `${exam ? "exam" : "class"}${g.classes === 1 ? "" : exam ? "s" : "es"}`}
              {g.example ? `, ${tr ? "ör." : "e.g."} ${g.example}` : ""}
              {first?.explained && first.reason ? ` · ${tr ? "gerekçe" : "reason"}: “${first.reason}”${first.by_name ? ` (${first.by_name})` : ""}` : ""}
            </li>
          );
        })}
      </ul>
      {link}
    </div>
  );
}
