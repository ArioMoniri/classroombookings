"use client";
/**
 * "Listeyle eşle…" on the board's data issues: which row of the planning list is this board cell? The rows of the
 * cell's own course are listed; another course code can be typed (the board often misspells one). The answer is kept
 * through later imports and can be taken back from the toast.
 */
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { spanText } from "@/components/timetable/model/check";
import { weeksLabel } from "@/components/studio/bulk-change";
import { boardLinksApi } from "@/lib/api/board-links";
import { serverMessage } from "@/lib/api/error-text";
import type { DataIssueItem } from "@/lib/api/shell-extra";
import { useI18n } from "@/lib/i18n/provider";
import { dayName } from "@/lib/time";

/** The board cells an issue is about (`params.assignment_ids`), empty when it is not about linkable cells. */
export function linkableCells(item: Pick<DataIssueItem, "params">): number[] {
  const ids = item.params.assignment_ids;
  return Array.isArray(ids) ? ids.filter((x): x is number => typeof x === "number") : [];
}

export function BoardLinkButton({ runId, ids }: { runId: number; ids: number[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="xs" variant="secondary" className="mt-1 pointer-coarse:min-h-11" onClick={() => setOpen(true)} data-testid="board-link-open">
        {t("glass.report.link.open")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg" data-testid="board-link">
          {open ? <LinkForm runId={runId} ids={ids} onDone={() => setOpen(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function LinkForm({ runId, ids, onDone }: { runId: number; ids: number[]; onDone: () => void }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const id = useId();
  const [code, setCode] = useState("");
  const [asked, setAsked] = useState("");
  const [picked, setPicked] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["board-links", runId, ids.join(","), asked], queryFn: () => boardLinksApi.get(runId, ids, asked), placeholderData: keepPreviousData, retry: false });
  const when = (s: { day?: number | null; start_period?: number | null; end_period?: number | null; room_codes: string[]; weeks: number[] }) =>
    [s.day && s.start_period && s.end_period ? `${dayName(s.day, locale, "short")} ${spanText(s.start_period, s.end_period)}` : null, s.room_codes.join(" + ") || null, s.weeks.length ? t("calendar.insp.weeks", { weeks: weeksLabel(s.weeks) }) : null].filter(Boolean).join(" · ");
  const current = q.data?.cells[0]?.request_id ?? null;
  const value = picked ?? current;
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["run-data-issues"] });
    void qc.invalidateQueries({ queryKey: ["board-links"] });
    void qc.invalidateQueries({ queryKey: ["classes"] });
  };
  const save = async () => {
    if (value === null) return;
    setBusy(true);
    setError(null);
    try {
      await boardLinksApi.link(runId, ids, value);
      refresh();
      toast.success(t("glass.report.link.done", { row: q.data?.options.find((o) => o.request_id === value)?.label ?? "" }), {
        action: {
          label: t("calendar.toast.undo"),
          onClick: () => void boardLinksApi.link(runId, ids, null).then(refresh, (e) => toast.error(serverMessage(e, locale) ?? t("glass.report.link.failed"))),
        },
      });
      onDone();
    } catch (e) {
      setError(serverMessage(e, locale) ?? t("glass.report.link.failed"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("glass.report.link.title")}</DialogTitle>
        <DialogDescription>{t("glass.report.link.lead")}</DialogDescription>
      </DialogHeader>
      {q.data ? (
        <div className="flex max-h-[60dvh] flex-col gap-4 overflow-y-auto">
          <ul className="flex flex-col gap-1 rounded-xl bg-fill-3 px-3 py-2 type-callout" aria-label={t("glass.report.link.board")}>
            {q.data.cells.map((c, i) => (
              <li key={i}>
                <span className="font-medium">{c.label}</span> <span className="text-label-2 tabular-nums">{when(c)}</span>
              </li>
            ))}
          </ul>
          <form
            className="flex items-end gap-2"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              setPicked(null);
              setAsked(code.trim());
            }}
          >
            <label htmlFor={`${id}-code`} className="grid min-w-0 flex-1 gap-1">
              <span className="type-footnote text-label-2">{t("glass.report.link.code")}</span>
              <Input id={`${id}-code`} value={code} onChange={(e) => setCode(e.target.value)} placeholder={q.data.code} autoComplete="off" />
            </label>
            <Button type="submit" variant="outline" busy={q.isFetching}>{t("glass.report.link.find")}</Button>
          </form>
          <fieldset className="flex flex-col gap-1" aria-live="polite">
            <legend className="mb-1 type-footnote text-label-2">{t("glass.report.link.rows", { code: q.data.code })}</legend>
            {q.data.options.map((o) => (
              <label key={o.request_id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 has-checked:bg-tint-soft hover:bg-fill-3">
                <input type="radio" name={`${id}-row`} checked={value === o.request_id} onChange={() => setPicked(o.request_id)} className="size-4 accent-(--tint)" />
                <span className="min-w-0 type-callout">
                  <span className="block font-medium">{o.label}</span>
                  <span className="block type-footnote text-label-2 tabular-nums">
                    {when(o)}
                    {o.source_row ? ` · ${t("glass.report.excelRows", { rows: o.source_row })}` : ""}
                  </span>
                </span>
              </label>
            ))}
            {!q.data.options.length ? <p className="type-callout text-label-2">{t("glass.report.link.none", { code: q.data.code })}</p> : null}
          </fieldset>
        </div>
      ) : q.isError ? (
        <p role="alert" className="type-callout text-status-infeasible-fg">{serverMessage(q.error, locale) ?? t("glass.report.link.failed")}</p>
      ) : (
        <Skeleton className="h-40" />
      )}
      {error ? <p role="alert" className="type-footnote text-status-infeasible-fg">{error}</p> : null}
      <DialogFooter>
        <Button variant="outline" onClick={onDone}>{t("common.cancel")}</Button>
        <Button onClick={() => void save()} busy={busy} disabled={value === null || !q.data?.options.some((o) => o.request_id === value) || (value === current && Boolean(q.data?.manual))} data-testid="board-link-save">
          {t("glass.report.link.save")}
        </Button>
      </DialogFooter>
    </>
  );
}
