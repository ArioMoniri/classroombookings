"use client";
/**
 * Two departments that are one department written twice become one (#359, `setup.departments`).
 *
 * `DepartmentDoubles` is the quiet notice above the list: the pairs `GET /departments/doubles` finds by spelling (daytime
 * and evening teaching are never a pair). `DepartmentMergeSheet` opens from a pair, or from a department's row menu (then
 * the other one is chosen first): which name stays, what moves in words, one button. The confirmed counts go with the
 * merge; when they changed meanwhile the server moves nothing (409 `counts_changed`) and the sheet shows the new ones.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { ResponsiveDialog } from "@/components/approvals/responsive-dialog";
import { BareButton } from "@/components/shell/bare-button";
import { BusyLabel, busyProps } from "@/components/ui/busy-label";
import { Button } from "@/components/ui/button";
import { crbs, DepartmentMergePreview, type Department, type DepartmentBrief, type DepartmentPair } from "@/lib/api/crbs";
import { errorText, wave1Error } from "@/lib/api/wave1";
import type { MessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { Alert, Field, Loading, SelectField } from "./kit";

/** what the sheet starts from: a pair of the notice, or one department of the list */
export type MergeStart = { pair: DepartmentPair } | { department: Department };

const SHOWN = 3;
const KINDS = ["classes", "requests", "exams", "people", "memberships", "bookings", "series", "room_permissions", "channels", "priorities", "calendar_links", "habits", "rules", "wishes", "settings"] as const;
const BOTH = ["channels", "priorities", "ai_limits"] as const;
const previewKey = (keep?: number, other?: number) => ["crbs", "department-merge", keep, other];

export function DepartmentDoubles({ onOpen }: { onOpen: (pair: DepartmentPair) => void }) {
  const { t } = useI18n();
  const [all, setAll] = useState(false);
  const pairs = useQuery({ queryKey: ["crbs", "departments", "doubles"], queryFn: crbs.departments.doubles, retry: false }).data ?? [];
  if (!pairs.length) return null;
  return (
    <Alert tone="neutral" once title={t("crbs.departments.doublesTitle", { n: pairs.length })} testId="department-doubles">
      <p className="text-label-2">{t("crbs.departments.doublesLead")}</p>
      <ul className="mt-2 flex flex-col">
        {(all ? pairs : pairs.slice(0, SHOWN)).map((p) => (
          <li key={`${p.keep.id}-${p.other.id}`} className="not-last:edge-hairline-b">
            <BareButton
              className="flex min-h-11 w-full items-center gap-2 rounded-lg py-2 text-left"
              aria-label={t("crbs.departments.doublesOpen", { a: p.keep.name, b: p.other.name })}
              onClick={() => onOpen(p)}
              data-testid={`department-double-${p.other.id}`}
            >
              <span className="min-w-0 flex-1 break-words">
                <span className="block text-label-1">{p.keep.name}</span>
                <span className="block text-label-2">{p.other.name}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-label-3" aria-hidden />
            </BareButton>
          </li>
        ))}
      </ul>
      {!all && pairs.length > SHOWN ? (
        <Button variant="ghost" size="sm" className="mt-1 -ml-2 pointer-coarse:h-11" onClick={() => setAll(true)} data-testid="department-doubles-all">
          {t("crbs.departments.doublesAll", { n: pairs.length })}
        </Button>
      ) : null}
    </Alert>
  );
}

export function DepartmentMergeSheet({ start, onClose }: { start: MergeStart; onClose: () => void }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const group = useId();
  const from = "department" in start ? start.department : null;
  const [otherId, setOtherId] = useState<number | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [error, setError] = useState<{ tone: "warning" | "error"; text: string } | null>(null);

  const options = useQuery({ queryKey: ["crbs", "departments", "merge-options", from?.id], queryFn: () => crbs.departments.mergeOptions(from!.id), enabled: !!from, retry: false, gcTime: 0 });
  const picked = options.data?.options.find((o) => o.id === otherId);
  // the one with more classes stays unless the reader chooses the other
  const pair: DepartmentBrief[] | null = "pair" in start ? [start.pair.keep, start.pair.other] : options.data && picked ? [options.data.department, picked].sort((a, b) => b.classes - a.classes) : null;
  const keep = pair ? (pair.find((d) => d.id === chosen) ?? pair[0]!) : null;
  const other = pair?.find((d) => d.id !== keep?.id) ?? null;

  // the numbers of the moment the sheet opened: never cached ones
  const preview = useQuery({
    queryKey: previewKey(keep?.id, other?.id),
    queryFn: () => crbs.departments.mergePreview(keep!.id, other!.id),
    enabled: !!keep && !!other,
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const p = preview.data;
  const merge = useMutation({
    mutationFn: (v: DepartmentMergePreview) => crbs.departments.merge(v.keep.id, v.other.id, v.counts),
    onSuccess: (done) => {
      onClose();
      toast.success(t("crbs.departments.merge.done", { name: done.name }));
      // classes, people, bookings and calendars all name their department; only the pair just merged is not asked for again
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[1] !== "department-merge" });
    },
    onError: (e, sent) => {
      const err = wave1Error(e);
      const fresh = DepartmentMergePreview.safeParse(err.data.preview);
      if (err.data.code === "counts_changed" && fresh.success) {
        qc.setQueryData(previewKey(sent.keep.id, sent.other.id), fresh.data);
        setError({ tone: "warning", text: t("crbs.departments.merge.changed") });
      } else setError({ tone: "error", text: errorText(err, locale) });
    },
  });
  const failed = options.error ?? preview.error;
  const kinds = p ? [...KINDS.filter((k) => p.counts[k]), ...Object.keys(p.counts).filter((k) => !(KINDS as readonly string[]).includes(k))] : [];
  const word = (k: string) => t(((KINDS as readonly string[]).includes(k) ? `crbs.departments.merge.k.${k}` : "crbs.departments.merge.k.other") as MessageKey, { n: p?.counts[k] ?? 0 });
  const both = p ? BOTH.filter((k) => p.both[k]).map((k) => t(`crbs.departments.merge.b.${k}`)) : [];
  const same = options.data?.options.filter((o) => o.same_name) ?? [];
  const others = options.data?.options.filter((o) => !o.same_name) ?? [];
  const option = (o: DepartmentBrief) => (
    <option key={o.id} value={o.id}>
      {o.name}
    </option>
  );

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && !merge.isPending && onClose()}
      title={t("crbs.departments.merge.title")}
      description={t("crbs.departments.merge.lead")}
      testId="department-merge"
      footer={
        <>
          <Button variant="ghost" className="pointer-coarse:min-h-11" onClick={onClose} disabled={merge.isPending}>
            {t("crbs.common.cancel")}
          </Button>
          <Button variant="destructive" className="pointer-coarse:min-h-11" onClick={() => p && !merge.isPending && (setError(null), merge.mutate(p))} {...busyProps(merge.isPending, !p)} data-testid="department-merge-confirm">
            <BusyLabel busy={merge.isPending} label={t("busy.working")}>
              {t("crbs.departments.merge.confirm")}
            </BusyLabel>
          </Button>
        </>
      }
    >
      {options.isLoading ? <Loading /> : null}
      {from && options.data && !options.data.options.length ? <Alert tone="neutral">{t("crbs.departments.merge.noOptions")}</Alert> : null}
      {from && options.data?.options.length ? (
        <Field label={t("crbs.departments.merge.which", { name: from.name })} htmlFor={`${group}-other`}>
          <SelectField
            id={`${group}-other`}
            value={otherId ?? ""}
            disabled={merge.isPending}
            onChange={(e) => (setOtherId(e.target.value ? Number(e.target.value) : null), setChosen(null), setError(null))}
            data-testid="department-merge-other"
          >
            <option value="">{t("crbs.departments.merge.choose")}</option>
            {same.length ? <optgroup label={t("crbs.departments.merge.sameName")}>{same.map(option)}</optgroup> : null}
            {others.length ? <optgroup label={t("crbs.departments.merge.others")}>{others.map(option)}</optgroup> : null}
          </SelectField>
        </Field>
      ) : null}
      {pair && keep ? (
        <fieldset className="flex flex-col gap-2" disabled={merge.isPending}>
          <legend className="mb-1.5 type-footnote font-medium text-label-2">{t("crbs.departments.merge.keep")}</legend>
          {pair.map((d) => (
            <label key={d.id} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl bg-(--mat-thick) px-3 py-2.5 edge-hairline has-checked:bg-tint-soft has-checked:edge-tint has-focus-visible:outline-2 has-focus-visible:outline-solid has-focus-visible:outline-(--focus)">
              <input type="radio" name={group} value={d.id} checked={keep.id === d.id} onChange={() => (setChosen(d.id), setError(null))} className="mt-1 accent-(--accent)" data-testid={`department-merge-keep-${d.id}`} />
              <span className="min-w-0 break-words">
                <span className="block type-callout font-semibold text-label-1">{d.name}</span>
                <span className="block type-footnote text-label-2">{[t("crbs.departments.merge.classes", { n: d.classes }), d.faculty].filter(Boolean).join(" · ")}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}
      {error ? <Alert tone={error.tone} testId="department-merge-error">{error.text}</Alert> : null}
      {failed ? <Alert tone="error">{errorText(wave1Error(failed), locale)}</Alert> : null}
      {preview.isLoading ? <Loading label={t("crbs.departments.merge.counting")} /> : null}
      {p ? (
        <div className="flex flex-col gap-3" data-testid="department-merge-preview">
          {kinds.length ? (
            <div>
              <h3 className="type-footnote font-medium text-label-2">{t("crbs.departments.merge.moves")}</h3>
              <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-5 type-callout text-label-1 marker:text-label-3">
                {kinds.map((k) => (
                  <li key={k}>{word(k)}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="type-callout text-label-1">{t("crbs.departments.merge.movesNone")}</p>
          )}
          {both.length ? <p className="type-footnote text-label-2">{t("crbs.departments.merge.both", { list: both.join(", ") })}</p> : null}
          <p className="type-footnote text-label-2">{t("crbs.departments.merge.published")}</p>
          <p className="type-callout font-semibold text-label-1">{t("crbs.departments.merge.final")}</p>
        </div>
      ) : null}
    </ResponsiveDialog>
  );
}
