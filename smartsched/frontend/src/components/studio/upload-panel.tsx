"use client";

import { AlertTriangle, CheckCircle2, ChevronDown, FileUp, RotateCcw, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useRef, useState, type DragEvent } from "react";
import { AiNotice } from "@/components/admin/ai/ai-kit";
import { AiUsageBanner } from "@/components/admin/ai/my-ai-usage";
import { Button } from "@/components/ui/button";
import { BusyGlyph, BusyLabel, busyProps } from "@/components/ui/busy-label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { MicButton } from "@/components/voice";
import { api } from "@/lib/api/endpoints";
import { HttpError } from "@/lib/api/client";
import type { Extraction, MappingColumns, MappingProposals, MappingSpec, SourceRows, StudioRule, UploadStage } from "@/lib/api/studio-schemas";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { MappingStep } from "./mapping-step";
import { rowsAround } from "./source-rows";
import { useStudio } from "./studio-context";
import type { TrayItem } from "./studio-store";
import { pairLang } from "@/lib/i18n";
import { refusedAsDecisions, splitRefused } from "./refused";
import { aiRefusalText } from "./write-it";

export const ACCEPT = [".xlsx", ".xlsm", ".csv", ".docx", ".pdf", ".txt", ".md"];
export const MAX_FILES = 10;
/** the server's own limit (`MAX_FILE_BYTES` in app/ai/ingest.py): a larger file is refused before it is sent */
const MAX_MB = 5;
export const MAX_BYTES = MAX_MB * 1024 * 1024;
const TABULAR = /\.(xlsx|xlsm|csv)$/i;

type Stage = "uploading" | "reading" | "ready" | "mapping" | "error" | "rejected";
interface FileRow {
  id: string;
  file: File;
  stage: Stage;
  percent: number;
  message?: string;
  counts?: { ready: number; look: number; unread: number };
  planningList?: boolean;
  /** what the server is doing while `stage` is "reading" (absent: it did not say) */
  server?: UploadStage;
}

export function extOf(name: string): string {
  const m = /\.[^.]+$/.exec(name);
  return m ? m[0].toLowerCase() : "";
}

/** Client-side check before uploading (type and size), with a plain reason. */
export function rejectReason(file: File, t: (k: "studio.upload.badType" | "studio.upload.tooBig", v?: Record<string, string | number>) => string): string | null {
  const ext = extOf(file.name);
  if (!ACCEPT.includes(ext)) return t("studio.upload.badType", { ext: ext || "?" });
  if (file.size > MAX_BYTES) return t("studio.upload.tooBig", { mb: MAX_MB });
  return null;
}

/** Turn an extraction (AI reader or column mapping) into review-tray items. */
export function toTrayItems(res: Pick<Extraction, "proposals" | "section_edits" | "unparsed"> & { source_rows?: SourceRows[] }, file: string, prefix: string): TrayItem[] {
  const items: TrayItem[] = [
    ...splitRefused(res.proposals).usable.map((proposal, i): TrayItem => ({ key: `${prefix}-r${i}`, origin: "upload", file, state: "pending", type: "rule", proposal })),
    // refused by the AI source policy: listed for a planner decision with the reason
    ...refusedAsDecisions(splitRefused(res.proposals).refused).map((unparsed, i): TrayItem => ({ key: `${prefix}-d${i}`, origin: "upload", file, state: "pending", type: "unparsed", unparsed })),
    ...res.section_edits.map((edit, i): TrayItem => ({ key: `${prefix}-e${i}`, origin: "upload", file, state: "pending", type: "edit", edit })),
    ...res.unparsed.map((unparsed, i): TrayItem => ({ key: `${prefix}-u${i}`, origin: "upload", file, state: "pending", type: "unparsed", unparsed })),
  ];
  return items.map((it) => {
    const around = rowsAround(res.source_rows, it.type === "rule" ? it.proposal.source_ref : it.type === "edit" ? it.edit.source_ref : it.unparsed.source_ref);
    return around ? { ...it, around } : it;
  });
}

/** Asks the server every 1.5 s what it does with a running upload. The first answer that is missing ends it: the upload
 *  is done, or another worker has it and the general "reading" line stays. */
export function followStage(read: () => Promise<UploadStage>, on: (s: UploadStage) => void): () => void {
  let live = true;
  let timer = 0;
  const ask = () => {
    timer = window.setTimeout(async () => {
      try {
        const s = await read();
        if (!live) return;
        on(s);
        ask();
      } catch {
        live = false;
      }
    }, 1500);
  };
  ask();
  return () => {
    live = false;
    window.clearTimeout(timer);
  };
}

/** The files this term's rules came from, the most used first. */
export function filesUsed(rules: readonly Pick<StudioRule, "source" | "source_ref">[]): { file: string; n: number }[] {
  const n = new Map<string, number>();
  for (const r of rules) if (r.source === "UPLOAD" && typeof r.source_ref?.file === "string") n.set(r.source_ref.file, (n.get(r.source_ref.file) ?? 0) + 1);
  return [...n].map(([file, count]) => ({ file, n: count })).sort((a, b) => b.n - a.n || a.file.localeCompare(b.file, "tr"));
}

/** (c) Upload preference files: dropzone + per-file stage line (real upload %, then server reading). */
export function UploadPanel({ onClose }: { onClose: () => void }) {
  const { t, locale } = useI18n();
  const { termId, store, rules } = useStudio();
  const used = useMemo(() => filesUsed(rules?.rules ?? []), [rules]);
  const [rows, setRows] = useState<FileRow[]>([]);
  const [tab, setTab] = useState<"files" | "paste">("files");
  const [paste, setPaste] = useState("");
  const [pasting, setPasting] = useState(false);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const patch = (id: string, p: Partial<FileRow>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));

  const ingest = useCallback(
    (id: string, file: File, res: Pick<Extraction, "proposals" | "section_edits" | "unparsed"> & { warnings?: string[]; source_rows?: SourceRows[] }) => {
      const items = toTrayItems(res, file.name, `up-${id}`);
      store.getState().addTray(items);
      const ready = items.filter((i) => (i.type === "rule" ? i.proposal.status === "ok" : i.type === "edit" ? i.edit.status === "ok" : false)).length;
      const unread = items.filter((i) => i.type === "unparsed").length;
      const planningList = (res.warnings ?? []).some((w) => /planning list|planlama listesi|shape a/i.test(w));
      patch(id, { stage: "ready", percent: 100, counts: { ready, look: items.length - ready - unread, unread }, planningList, message: (res.warnings ?? []).join(" ") || undefined });
    },
    [store],
  );

  const upload = useCallback(
    async (id: string, file: File) => {
      patch(id, { stage: "uploading", percent: 0, message: undefined, server: undefined });
      const uploadId = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
      let stop: (() => void) | null = null;
      try {
        const res = await api.studio.uploadPreferences(
          termId,
          file,
          pairLang(locale),
          (p) => {
            patch(id, { stage: p.stage, percent: p.percent });
            if (p.stage === "reading") stop ??= followStage(() => api.studio.uploadStage(termId, uploadId), (server) => patch(id, { server }));
          },
          undefined,
          uploadId,
        );
        // AI intake off (the default since P19-A1): the backend answers 200 with every row unparsed instead of
        // 409. A spreadsheet with nothing read goes to the column mapping, like the old 409 path.
        if (TABULAR.test(file.name) && res.proposals.length === 0 && res.section_edits.length === 0 && res.unparsed.length > 0) {
          patch(id, { stage: "mapping", percent: 100 });
          return;
        }
        ingest(id, file, res);
      } catch (e) {
        const refusal = aiRefusalText(e, pairLang(locale)); // guardrail 422 / limit 429 / transfer basis 409
        if (refusal) {
          patch(id, { stage: "error", message: refusal });
          return;
        }
        if (e instanceof HttpError && e.status === 409) {
          if (TABULAR.test(file.name)) patch(id, { stage: "mapping", percent: 100 });
          else patch(id, { stage: "error", message: t("studio.upload.needsAi") });
          return;
        }
        const scan = e instanceof HttpError && /no text|scan/i.test(e.raw);
        patch(id, { stage: "error", message: scan ? t("studio.upload.scanned") : e instanceof Error ? e.message : String(e) });
      } finally {
        (stop as (() => void) | null)?.();
      }
    },
    [termId, locale, ingest, t],
  );

  const addFiles = (list: FileList | File[]) => {
    const files = Array.from(list).slice(0, Math.max(0, MAX_FILES - rows.length));
    const next = files.map((file, i): FileRow => {
      const reason = rejectReason(file, t);
      return { id: `${Date.now()}-${i}`, file, stage: reason ? "rejected" : "uploading", percent: 0, message: reason ?? undefined };
    });
    setRows((rs) => [...rs, ...next]);
    for (const r of next) if (r.stage !== "rejected") void upload(r.id, r.file);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
  };

  const readPaste = async () => {
    if (!paste.trim()) return;
    setPasting(true);
    const id = `paste-${Date.now()}`;
    const file = new File([paste], t("studio.upload.pasted"), { type: "text/plain" });
    setRows((rs) => [...rs, { id, file, stage: "reading", percent: 100 }]);
    try {
      const res = await api.studio.elicit(termId, paste, pairLang(locale));
      ingest(id, file, res);
      setPaste("");
    } catch (e) {
      patch(id, { stage: "error", message: aiRefusalText(e, pairLang(locale)) ?? (e instanceof HttpError && e.status === 409 ? t("studio.write.noKey") : e instanceof Error ? e.message : String(e)) });
    } finally {
      setPasting(false);
    }
  };

  const stageLabel = (r: FileRow) => {
    switch (r.stage) {
      case "uploading":
        return t("studio.upload.stage.uploading", { pct: r.percent });
      case "reading":
        if (r.server?.stage === "file") return t("studio.upload.stage.file");
        if (r.server?.stage === "rules") return r.server.parts > 1 ? t("studio.upload.stage.rulesPart", { part: r.server.part, parts: r.server.parts }) : t("studio.upload.stage.rules");
        return t("studio.upload.stage.reading");
      case "ready":
        return t("studio.upload.stage.ready", { ready: r.counts?.ready ?? 0, look: r.counts?.look ?? 0, unread: r.counts?.unread ?? 0 });
      case "mapping":
        return t("studio.upload.stage.mapping");
      default:
        return r.message ?? t("common.error");
    }
  };

  return (
    <section aria-labelledby="upload-title" className="space-y-3 rounded-xl border bg-card p-3 sm:p-4" data-testid="upload-panel">
      <div className="flex items-center gap-2">
        <h3 id="upload-title" className="flex-1 text-sm font-semibold">
          {t("studio.add.upload")}
        </h3>
        <Button size="icon-sm" variant="ghost" onClick={onClose} aria-label={t("common.close")}>
          <X aria-hidden />
        </Button>
      </div>
      <Tabs value={tab} onValueChange={(v) => setTab(v as "files" | "paste")}>
        <TabsList>
          <TabsTrigger value="files">{t("studio.upload.tabFiles")}</TabsTrigger>
          <TabsTrigger value="paste">{t("studio.upload.tabPaste")}</TabsTrigger>
        </TabsList>
      </Tabs>
      <AiUsageBanner />
      {tab === "files" ? (
        <div
          onDragEnter={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragOver={(e) => e.preventDefault()}
          onDragLeave={() => setDrag(false)}
          onDrop={onDrop}
          className={cn("flex flex-col items-center gap-2 rounded-lg border-2 border-dashed p-5 text-center", drag ? "border-primary bg-tint-soft" : "border-border")}
        >
          <FileUp className="size-6 text-label-2" aria-hidden />
          <p className="text-sm">{drag ? t("studio.upload.release") : t("studio.upload.drop")}</p>
          <p className="text-xs text-label-2">{t("studio.upload.limits", { files: MAX_FILES, mb: MAX_MB })}</p>
          <Button size="sm" variant="outline" onClick={() => input.current?.click()} data-testid="upload-choose">
            {t("studio.upload.choose")}
          </Button>
          <input
            ref={input}
            type="file"
            multiple
            accept={ACCEPT.join(",")}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            data-testid="upload-input"
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <p className="text-xs text-label-2">{t("studio.upload.examples")}</p>
        </div>
      ) : (
        <div className="space-y-2" data-voice-scope>
          <Textarea rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={t("studio.upload.pastePlaceholder")} aria-label={t("studio.upload.tabPaste")} lang={locale} />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => void readPaste()} {...busyProps(pasting, !paste.trim())}>
              <BusyLabel busy={pasting} label={t("studio.upload.stage.reading")}>{t("studio.upload.readPaste")}</BusyLabel>
            </Button>
            <MicButton target="rules" disabled={pasting} />
          </div>
        </div>
      )}
      {rows.length ? (
        <ul className="space-y-2" aria-label={t("studio.upload.files")}>
          {rows.map((r) => (
            <li key={r.id} className="rounded-md border p-2" data-testid="upload-row" data-stage={r.stage}>
              <div className="flex items-center gap-2 text-sm">
                {r.stage === "ready" ? <CheckCircle2 className="size-4 text-status-feasible-fg" aria-hidden /> : r.stage === "error" || r.stage === "rejected" ? <AlertTriangle className="size-4 text-status-infeasible-fg" aria-hidden /> : r.stage === "mapping" ? <AlertTriangle className="size-4 text-status-warning-fg" aria-hidden /> : <BusyGlyph className="size-4 text-label-2" />}
                <span className="min-w-0 flex-1 truncate font-medium" title={r.file.name}>
                  {r.file.name}
                </span>
                {r.stage === "error" ? (
                  <Button size="xs" variant="outline" onClick={() => void upload(r.id, r.file)}>
                    <RotateCcw aria-hidden /> {t("common.retry")}
                  </Button>
                ) : null}
                <Button size="icon-xs" variant="ghost" aria-label={t("studio.upload.remove", { file: r.file.name })} onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>
                  <X aria-hidden />
                </Button>
              </div>
              <p role="status" className={cn("mt-1 text-xs", r.stage === "error" || r.stage === "rejected" ? "text-status-infeasible-fg" : "text-label-2")}>
                {stageLabel(r)}
              </p>
              {r.stage === "uploading" || r.stage === "reading" ? (
                <div role="progressbar" aria-label={r.file.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={r.stage === "reading" ? undefined : r.percent} className="mt-1 h-1 overflow-hidden rounded-full bg-fill-2">
                  <div className={cn("h-full bg-primary transition-[width] duration-[var(--dur-fast)]", r.stage === "reading" && "studio-pulse")} style={{ width: `${r.stage === "reading" ? 100 : r.percent}%` }} />
                </div>
              ) : null}
              {r.planningList ? (
                <p className="mt-1 text-xs text-status-warning-fg">
                  {t("studio.upload.looksLikePlanningList")}{" "}
                  <Link className="underline" href="/import?source=planning">
                    {t("nav.import")}
                  </Link>
                </p>
              ) : null}
              {r.stage === "mapping" ? (
                <div className="mt-2">
                  <MappingStep
                    filename={r.file.name}
                    load={() => api.studio.mapping(termId, r.file, pairLang(locale)) as Promise<MappingColumns>}
                    submit={(spec: MappingSpec) => api.studio.mapping(termId, r.file, pairLang(locale), spec) as Promise<MappingProposals>}
                    onDone={(res) => ingest(r.id, r.file, res)}
                    onCancel={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}
                  />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {used.length ? (
        <details className="group text-xs" data-testid="files-used">
          <summary className="flex cursor-pointer list-none items-center gap-1 rounded-md py-1 text-label-2 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus) pointer-coarse:min-h-11">
            <ChevronDown className="size-3.5 transition-transform duration-(--dur-fast) group-open:rotate-180" aria-hidden />
            {t("studio.upload.used", { n: used.length })}
          </summary>
          <ul className="space-y-1 pt-1 pl-5">
            {used.map((f) => (
              <li key={f.file} className="flex gap-2">
                <span className="min-w-0 flex-1 truncate" title={f.file}>{f.file}</span>
                <span className="shrink-0 text-label-2 tnum">{t("studio.upload.usedRules", { n: f.n })}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <AiNotice feature="intake" />
    </section>
  );
}
