"use client";
/**
 * The job's rows before the commit (FLT R4 #95; P19-A2 contract kept): every row the files produced, a state filter
 * (Tümü / Bekleyen / Hazır / Onaylanan / Düzeltilen / Reddedilen with the API's counts), a 50-row page, a search
 * over the row's values and "Reddet" per row, so a planner looks at the rows (course, section, provenance) and
 * drops the wrong ones before 1 512 requests are written. AI-read rows keep the 2026-10-15 rule: pending until a
 * person decides, bulk approval of at most `bulk_max` (50) visible rows and only with an explicit confirmation;
 * low-confidence rows are decided one at a time. Provenance (file · sheet/page · row) and the Doğrudan / YZ badge
 * sit on every row (phase19-intake I1/I4).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, RotateCcw, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, IconButton } from "@/components/ui/button";
import { BusyButton } from "@/components/ui/busy-label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { councilApi, ROW_STATES, type CouncilRow, type RowDecisionIn, type RowState } from "@/lib/api/council";
import { problemText } from "@/lib/api/error-text";
import { useI18n } from "@/lib/i18n/provider";
import { formatDate } from "@/lib/time";
import { useOnboardingCopy } from "./copy";
import { MethodBadge } from "./method-badge";

export const rowsKey = (jobId: number) => ["council-rows", jobId] as const;
/** rows per page (the API caps a page at 500) */
export const ROWS_PAGE = 50;
export type RowFilter = "all" | RowState;

function provenance(r: CouncilRow): string {
  const p = r.provenance;
  return [p.file, p.sheet ?? (p.page != null ? `s.${p.page}` : null), p.row != null ? `R${p.row}` : p.line != null ? `L${p.line}` : null].filter((x) => x != null && x !== "").join(" · ");
}
/** What the row says, in the fields a planner knows it by; a kind without such a field is named in words. */
function summary(r: CouncilRow, locale: string, kinds: Record<string, string>): string {
  const v = r.values;
  if (r.entity === "calendar") {
    const day = (x: unknown) => (typeof x === "string" ? formatDate(x, locale, { year: "numeric" }) : null);
    const days = [...new Set([day(v.start_date), day(v.end_date)])].filter(Boolean).join(" - ");
    return [typeof v.label === "string" ? v.label : null, days].filter(Boolean).join(" · ") || kinds.calendar!;
  }
  const pick = ["course", "course_code", "code", "section", "day", "start", "room", "name", "program"].map((k) => v[k]).filter((x) => typeof x === "string" || typeof x === "number");
  return pick.slice(0, 4).join(" · ") || kinds[r.entity ?? ""] || String(r.entity ?? "");
}

/** The filter a job opens on: its pending AI rows when there are any, else every row. */
export function defaultRowFilter(counts: { state: Record<string, number> } | undefined): RowFilter {
  return (counts?.state.pending ?? 0) > 0 ? "pending" : "all";
}

export function RowsPanel({ jobId, file = null, onAllFiles, onChanged }: { jobId: number; /** only this file's rows (its counts were pressed in the progress table); mount again per file */ file?: { index: number; filename: string } | null; onAllFiles?: () => void; onChanged: () => void }) {
  const { n, locale } = useI18n();
  const c = useOnboardingCopy();
  const qc = useQueryClient();
  // the counts come with every page; this one-row read answers them before the first page is asked for, so the
  // panel opens on the right filter and knows whether the job has rows at all
  const counts = useQuery({ queryKey: [...rowsKey(jobId), "counts"], queryFn: () => councilApi.rows(jobId, { limit: 1 }) });
  const [picked, setPicked] = useState<RowFilter | null>(file ? "all" : null);
  const filter: RowFilter | null = picked ?? (counts.data ? defaultRowFilter(counts.data.counts) : null);
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [offset, setOffset] = useState(0);
  const rows = useQuery({
    queryKey: [...rowsKey(jobId), "page", file?.index ?? null, filter, q, offset],
    queryFn: () => councilApi.rows(jobId, { ...(filter && filter !== "all" ? { state: filter } : {}), ...(q ? { q } : {}), ...(file ? { file: file.index } : {}), offset, limit: ROWS_PAGE }),
    enabled: filter !== null,
    placeholderData: (prev) => prev,
  });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const items = useMemo(() => rows.data?.items ?? [], [rows.data]);
  const max = rows.data?.bulk_max ?? 50;
  // bulk approval: pending AI rows of this page that are not low-confidence
  const bulkable = items.filter((r) => r.method === "ai" && r.state === "pending" && !r.low_confidence).slice(0, max);

  const decide = async (decisions: RowDecisionIn[], confirm = false) => {
    setBusy(true);
    try {
      await councilApi.decideRows(jobId, decisions, confirm);
      setSelected(new Set());
      await qc.invalidateQueries({ queryKey: rowsKey(jobId) });
      onChanged();
    } catch (e) {
      toast.error(problemText(e, locale) ?? (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };
  const pickFilter = (f: RowFilter) => {
    setPicked(f);
    setOffset(0);
    setSelected(new Set());
  };

  if (counts.isLoading || (filter !== null && !rows.data && rows.isLoading)) return <Skeleton className="h-24 rounded-xl" />;
  if (!counts.data || counts.data.counts.total === 0 || filter === null) return null;
  const byState = counts.data.counts.state;
  const total = rows.data?.total ?? 0;
  const pending = byState.pending ?? 0;
  const allOn = bulkable.length > 0 && bulkable.every((r) => selected.has(r.id));
  const from = total ? offset + 1 : 0;
  const to = Math.min(offset + ROWS_PAGE, total);
  return (
    <Card data-testid="onboarding-rows" tabIndex={-1} className="outline-hidden">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {c.rowsAllTitle}
          <span className="type-callout font-normal text-label-2 tnum" data-testid="rows-total">{c.rowsCount(n(file ? total : counts.data.counts.total))}</span>
          {pending ? <span className="type-callout font-normal text-status-warning-fg tnum" data-testid="rows-pending">{c.rowsPending(pending)}</span> : null}
        </CardTitle>
        {file ? (
          <p className="flex min-w-0 items-center gap-2 type-callout text-label-1" data-testid="rows-file">
            <span className="min-w-0 truncate">{file.filename}</span>
            <Button size="sm" variant="outline" className="shrink-0 pointer-coarse:min-h-11" onClick={onAllFiles}>
              {c.rowsAllFiles}
            </Button>
          </p>
        ) : (
          <p className="type-callout text-label-2">{c.rowsAllHint}</p>
        )}
      </CardHeader>
      <CardContent className="grid gap-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={c.rowFilter} data-testid="rows-filter">
          {(["all", ...ROW_STATES] as const)
            .filter((s) => s === "all" || s === "pending" || s === "ready" || s === "rejected" || (byState[s] ?? 0) > 0)
            .map((s) => (
              <Button key={s} size="sm" variant={filter === s ? "secondary" : "ghost"} className="pointer-coarse:min-h-11" aria-pressed={filter === s} onClick={() => pickFilter(s)} data-testid={`rows-filter-${s}`}>
                {c.rowState[s]} {/* the counts are the whole job's */ file ? null : <span className="text-label-2 tnum">{n(s === "all" ? counts.data.counts.total : (byState[s] ?? 0))}</span>}
              </Button>
            ))}
        </div>
        <form
          className="flex flex-wrap items-center gap-2"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            setQ(qInput.trim());
            setOffset(0);
          }}
        >
          <Input type="search" className="max-w-xs pointer-coarse:h-11" value={qInput} onChange={(e) => setQInput(e.target.value)} aria-label={c.rowSearch} placeholder={c.rowSearch} data-testid="rows-search" />
          <Button type="submit" size="sm" variant="outline" className="pointer-coarse:min-h-11">
            {c.search}
          </Button>
        </form>
        {bulkable.length ? (
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex min-h-11 items-center gap-2 type-callout text-label-1 sm:min-h-0">
              <Checkbox checked={allOn} onCheckedChange={(v) => setSelected(v ? new Set(bulkable.map((r) => r.id)) : new Set())} />
              {n(bulkable.length)} / {n(items.length)}
            </label>
            <Button size="sm" className="ml-auto pointer-coarse:min-h-11" disabled={busy || selected.size === 0} onClick={() => (selected.size > 1 ? setConfirming(true) : void decide([...selected].map((id) => ({ row_id: id, action: "accept" }))))} data-testid="rows-accept-selected">
              <Check aria-hidden /> {c.acceptSelected(selected.size)}
            </Button>
          </div>
        ) : null}
        {!items.length ? <p className="type-callout text-label-2" data-testid="rows-empty">{c.rowsNoneFiltered}</p> : null}
        <ul className="grid" aria-busy={rows.isFetching || undefined}>
          {items.map((r) => {
            const selectable = r.method === "ai" && r.state === "pending" && !r.low_confidence;
            return (
              <li key={r.id} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-1.5 edge-hairline-b" data-testid="council-row" data-state={r.state} data-low={r.low_confidence || undefined}>
                {r.method === "ai" && r.state === "pending" ? (
                  <Checkbox aria-label={c.select(r.id)} disabled={!selectable} checked={selected.has(r.id)} onCheckedChange={(v) => setSelected((s) => { const next = new Set(s); if (v) next.add(r.id); else next.delete(r.id); return next; })} />
                ) : null}
                <MethodBadge method={r.method} confidence={r.confidence} />
                {r.low_confidence ? <span className="type-caption text-status-warning-fg">{c.lowConfidence}</span> : null}
                <span className="min-w-0 flex-1 truncate type-callout text-label-1">{summary(r, locale, c.record)}</span>
                <span className="max-w-[40%] truncate type-footnote text-label-2" title={`${c.provenance}: ${provenance(r)}`} data-testid="row-provenance">{provenance(r)}</span>
                {r.state !== "pending" && r.state !== "ready" ? <Badge variant={r.state === "rejected" ? "destructive" : "secondary"}>{c.rowState[r.state] ?? r.state}</Badge> : null}
                <span className="flex items-center gap-1">
                  {r.state === "pending" ? (
                    <IconButton size="sm" variant="ghost" className="pointer-coarse:size-11" label={`${c.accept} ${r.id}`} disabled={busy} onClick={() => void decide([{ row_id: r.id, action: "accept" }])}><Check aria-hidden /></IconButton>
                  ) : null}
                  {r.state === "rejected" ? (
                    <IconButton size="sm" variant="ghost" className="pointer-coarse:size-11" label={`${c.restore} ${r.id}`} disabled={busy} onClick={() => void decide([{ row_id: r.id, action: "accept" }])} data-testid="row-restore"><RotateCcw aria-hidden /></IconButton>
                  ) : (
                    <IconButton size="sm" variant="ghost" className="pointer-coarse:size-11" label={`${c.reject} ${r.id}`} disabled={busy} onClick={() => void decide([{ row_id: r.id, action: "reject" }])} data-testid="row-reject"><X aria-hidden /></IconButton>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
        {total > ROWS_PAGE ? (
          <nav className="flex flex-wrap items-center gap-2" aria-label={c.rowsAllTitle} data-testid="rows-pager">
            <span className="type-footnote text-label-2 tnum">{c.rowsPage(n(from), n(to), n(total))}</span>
            <Button size="sm" variant="outline" className="ml-auto pointer-coarse:min-h-11" disabled={offset === 0 || rows.isFetching} onClick={() => setOffset(Math.max(0, offset - ROWS_PAGE))} data-testid="rows-prev">
              {c.prev}
            </Button>
            <Button size="sm" variant="outline" className="pointer-coarse:min-h-11" disabled={to >= total || rows.isFetching} onClick={() => setOffset(offset + ROWS_PAGE)} data-testid="rows-next">
              {c.next}
            </Button>
          </nav>
        ) : null}
      </CardContent>
      <Dialog open={confirming} onOpenChange={(o) => !busy && setConfirming(o)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{c.acceptSelected(selected.size)}</DialogTitle>
            <DialogDescription>{c.bulkConfirm(selected.size)}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setConfirming(false)}>{c.cancel}</Button>
            <BusyButton busy={busy} busyLabel={c.confirm} onClick={() => void decide([...selected].map((id) => ({ row_id: id, action: "accept" })), true)} data-testid="rows-bulk-confirm">
              {c.confirm}
            </BusyButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
