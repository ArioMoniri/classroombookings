"use client";
/**
 * Council progress: one progress row for the whole job (state, the step running now, the bar), then one table row
 * per file with its route (Doğrudan / YZ) and state. E-mail attachments (`parent`) sit indented under their e-mail.
 * One live region says each file as it finishes and then the job (L491).
 */
import { useState } from "react";
import { BareButton } from "@/components/shell/bare-button";
import { Card } from "@/components/ui/card";
import { Progress, ProgressIndicator, ProgressTrack } from "@/components/ui/progress";
import { ACTIVE_JOB, type CouncilFile, type CouncilJob, type CouncilStep } from "@/lib/api/council";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { useOnboardingCopy } from "./copy";
import { MethodBadge, type ReadMethod } from "./method-badge";

/** How the file was read (T-R1-23): with the AI off nothing is labelled AI; a file nothing could be read from says so. */
function readMethod(job: CouncilJob, f: CouncilFile): ReadMethod | null {
  if (!f.route_kind) return null;
  if (f.route === "vision" || f.route === "ai-off") return job.ai_mode === "llm" ? "ai" : "unread";
  if (f.route_kind !== "ai" || job.ai_mode !== "llm") return "direct";
  return "ai";
}

/** The intake step's read notes (encoding and delimiter of a CSV, hidden sheets, no text layer) for the file row. */
function readNotes(f: CouncilFile): string[] {
  const intake = [...f.steps].reverse().find((s) => s.agent === "intake");
  return (intake?.message ?? "").split("\n").filter((l) => l && l !== f.message);
}

/** The step a file (or the whole job) is at, or the one it failed at; null once it is through. */
function stepNow(steps: CouncilStep[]): string | null {
  return [...steps].reverse().find((x) => x.status === "RUNNING" || x.status === "FAILED")?.agent ?? null;
}

const FILE_DONE = new Set(["DONE", "READY", "REVIEW", "SKIPPED", "COMMITTED"]);
const settled = (f: CouncilFile) => FILE_DONE.has(f.status) || f.status === "FAILED";

/** What to say aloud when `job` follows `prev`: each file as it finishes, then the whole job, in one sentence. */
export function progressNews(prev: CouncilJob, job: CouncilJob, say: { file: (name: string, ok: boolean) => string; all: (ok: number, failed: number) => string }): string {
  if (prev.id !== job.id) return "";
  const failed = job.files.filter((f) => f.status === "FAILED").length;
  if (ACTIVE_JOB.has(prev.status) && !ACTIVE_JOB.has(job.status)) return say.all(job.files.length - failed, failed);
  const before = new Map(prev.files.map((f) => [f.index, f]));
  return job.files
    .filter((f) => {
      const was = before.get(f.index);
      return settled(f) && was && !settled(was);
    })
    .map((f) => say.file(f.filename, f.status !== "FAILED"))
    .join(" ");
}

/** Files in table order: each e-mail followed by its attachments. */
function ordered(files: CouncilFile[]): { f: CouncilFile; depth: number }[] {
  const children = new Map<number, CouncilFile[]>();
  for (const f of files) if (f.parent != null) children.set(f.parent, [...(children.get(f.parent) ?? []), f]);
  const out: { f: CouncilFile; depth: number }[] = [];
  const walk = (f: CouncilFile, depth: number) => {
    out.push({ f, depth });
    for (const c of children.get(f.index) ?? []) walk(c, depth + 1);
  };
  for (const f of files) if (f.parent == null || !files.some((x) => x.index === f.parent)) walk(f, 0);
  return out;
}

export function CouncilProgress({ job, onRows }: { job: CouncilJob; /** show one file's rows; absent while they cannot be read */ onRows?: (file: CouncilFile) => void }) {
  const { t, n } = useI18n();
  const c = useOnboardingCopy();
  const failed = job.files.filter((f) => f.status === "FAILED").length;
  const done = job.files.filter((f) => FILE_DONE.has(f.status)).length;
  // state adjusted during render: the live region keeps the last news until the next file is through
  const [heard, setHeard] = useState({ job, news: "" });
  if (heard.job !== job) setHeard({ job, news: progressNews(heard.job, job, { file: c.fileNews, all: c.jobNews }) || heard.news });
  return (
    <Card tabIndex={-1} aria-label={t("onboarding.progress")} role="region" className="gap-3 p-4 outline-hidden" data-testid="onboarding-progress">
      <p role="status" className="sr-only" data-testid="onboarding-news">{heard.news}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 type-callout">
        <span className="font-semibold text-label-1" data-status={job.status}>{c.status[job.status] ?? job.status}</span>
        <span className="text-label-2">{job.ai_mode === "llm" ? t("onboarding.aiLlm") : t("onboarding.aiHeuristic")}</span>
        {job.phase ? <span className="text-label-2">· {job.phase}</span> : null}
        <span className="ml-auto text-label-2 tnum">{c.summary(done, failed)}</span>
      </div>
      <Progress value={job.progress} aria-label={t("onboarding.progress")}>
        <ProgressTrack>
          <ProgressIndicator />
        </ProgressTrack>
      </Progress>
      <div className="overflow-x-auto">
        <table className="w-full type-callout">
          <thead>
            <tr className="text-left type-footnote text-label-2 edge-hairline-b">
              {/* R20 ADM-007: the cells are max-w-0, so without a width the column shrank to its heading */}
              <th scope="col" className="w-[55%] py-2 pr-2 font-semibold">{c.colName}</th>
              <th scope="col" className="px-2 py-2 font-semibold">{c.colRoute}</th>
              <th scope="col" className="px-2 py-2 font-semibold">{c.colStatus}</th>
            </tr>
          </thead>
          <tbody>
            {ordered(job.files).map(({ f, depth }) => {
              const notes = readNotes(f);
              const counts = Object.entries(f.counts)
                .map(([k, v]) => `${n(v)} ${c.record[k] ?? k}`)
                .join(" · ");
              const at = settled(f) && f.status !== "FAILED" ? null : stepNow(f.steps);
              return (
              <tr key={f.index} className="align-top edge-hairline-b" data-testid={`file-${f.index}`} data-parent={f.parent ?? undefined}>
                <td className="max-w-0 py-2 pr-2" style={{ paddingLeft: depth * 20 }}>
                  <span className="flex min-w-0 items-baseline gap-1.5">
                    {depth ? <span aria-hidden className="text-label-3">↳</span> : null}
                    <span className="min-w-0 [overflow-wrap:anywhere] text-label-1">{f.filename}</span>
                    {depth ? <span className="shrink-0 type-caption text-label-2">{c.attachment}</span> : null}
                  </span>
                  {counts && onRows ? (
                    <BareButton onClick={() => onRows(f)} aria-label={c.rowsOf(f.filename, counts)} className="block max-w-full text-left type-footnote text-tint-text tnum underline-offset-2 hover:underline pointer-coarse:min-h-11" data-testid="file-rows">
                      {counts}
                    </BareButton>
                  ) : counts ? (
                    <span className="block type-footnote text-label-2 tnum">{counts}</span>
                  ) : null}
                  {f.message ? <span className={cn("block type-footnote", counts ? "text-label-2" : "text-label-1")} data-testid="file-message">{f.message}</span> : null}
                  {notes.map((line) => (
                    <span key={line} className="block type-footnote text-label-2" data-testid="file-read-note">{line}</span>
                  ))}
                </td>
                <td className="px-2 py-2">
                  <span className="flex flex-wrap items-center gap-1.5">
                    {readMethod(job, f) ? <MethodBadge method={readMethod(job, f) ?? "direct"} whenOff={f.route === "vision" || f.route === "ai-off" ? "unread" : "direct"} /> : null}
                    {f.route && f.route !== "ai-off" ? <span className="type-footnote text-label-2" data-route={f.route}>{c.route(f.route)}</span> : null}
                    {f.language && f.language !== "und" ? <span className="type-footnote text-label-2">· {f.language}</span> : null}
                  </span>
                </td>
                <td className={cn("px-2 py-2 type-footnote", f.status === "FAILED" ? "text-status-infeasible-fg" : "text-label-1")} data-status={f.status}>{[c.status[f.status] ?? f.status, at ? (c.agent[at] ?? at) : null].filter(Boolean).join(" · ")}</td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
