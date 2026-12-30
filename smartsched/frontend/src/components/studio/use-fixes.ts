"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { HttpError } from "@/lib/api/client";
import { api } from "@/lib/api/endpoints";
import { sk } from "@/lib/api/studio-hooks";
import type { ClassRow, Fix, MeetingPatch, PrecheckItem } from "@/lib/api/studio-schemas";
import { useI18n } from "@/lib/i18n/provider";
import { restoreDraft, type ExamPatch } from "./studio-history";
import type { FixChange } from "./studio-store";
import { localFromDraft } from "./studio-reducer";
import { useStudio } from "./studio-context";
import { pairLang } from "@/lib/i18n";

/** Where an applied fix landed (`applied.scope` of POST /studio/precheck/fix). */
export function fixScopeKey(applied: Record<string, unknown>): "studio.check.scopeDraft" | "studio.check.scopeTerm" {
  return applied.scope === "term" ? "studio.check.scopeTerm" : "studio.check.scopeDraft";
}

/** What a fix changed on the classes or exams themselves (their dersliks, tags, seats), for the "everyone too" offer; unlocking
 *  stays in the draft, as the server keeps it. */
export function classChange(fix: Fix, classes: readonly ClassRow[]): FixChange | null {
  const exam = fix.action.type === "exam_update";
  if (!exam && fix.action.type !== "meeting_update") return null;
  const { patch = {}, request_ids: ids } = fix.action.payload as { patch?: Record<string, unknown>; request_ids?: unknown };
  const kept = Object.fromEntries(Object.entries(patch).filter(([k]) => k !== "locked" && k !== "status")) as MeetingPatch;
  const rows = Array.isArray(ids) ? classes.filter((c) => ids.map(Number).includes(c.id)) : [];
  if (!rows.length || !Object.keys(kept).length) return null;
  return exam ? { rows, exam: kept as ExamPatch } : { rows, patch: kept };
}

/** Apply a pre-check fix into the draft (exclusion, class edit, per-draft rule switch) and undo it. */
export function useApplyFix() {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const { termId, kind, store, dispatch, flush, refresh, classes, record } = useStudio();
  const [busy, setBusy] = useState<string | null>(null);

  const apply = useCallback(
    async (item: PrecheckItem, fix: Fix): Promise<boolean> => {
      setBusy(`${item.id}:${fix.option}`);
      try {
        await flush();
        const before = store.getState().studio.local;
        // the version the fix was chosen on: a draft changed in another tab answers 409 instead of being overwritten
        const res = await api.studio.applyFix(termId, kind, item.id, fix.option, { version: store.getState().studio.server?.version ?? 0 });
        dispatch({ type: "saved", draft: res.draft, sent: [] });
        qc.setQueryData(sk.draft(termId, kind), res.draft);
        store.getState().setPrecheck(res.precheck);
        await refresh(fix.action.type === "meeting_update" || fix.action.type === "exam_update" ? ["classes", "summary", "rules"] : ["summary", "rules"]);
        const label = fix.label[pairLang(locale)] || fix.label.en;
        // a fix lands in the draft only (review M5): undoing it must not write the classes
        record(label, restoreDraft(before, localFromDraft(res.draft)), null, {
          redo: async () => {
            await flush();
            const p = await api.studio.precheck(termId, kind);
            store.getState().setPrecheck(p);
            const again = p.items.find((x) => x.id === item.id);
            if (again) {
              const r = await api.studio.applyFix(termId, kind, item.id, fix.option, { version: p.version });
              dispatch({ type: "saved", draft: r.draft, sent: [] });
              store.getState().setPrecheck(r.precheck);
              await refresh();
            }
          },
        });
        const change = classChange(fix, classes ?? []);
        toast.success(t("studio.check.fixed", { label }), { description: t(fixScopeKey(res.applied)), cancel: change ? { label: t("studio.check.everyone"), onClick: () => store.setState({ fixOffer: { ...change, label } }) } : undefined, action: { label: t("common.undo"), onClick: () => void store.getState().undo() }, duration: 8000 });
        return true;
      } catch (e) {
        if (e instanceof HttpError && e.status === 409) {
          // the draft changed since this list was computed: show the current list instead of a stale fix
          toast.warning(t("studio.check.fixStale"));
          store.getState().setPrecheck(await api.studio.precheck(termId, kind).catch(() => null));
          return false;
        }
        toast.error(t("studio.check.fixFailed", { reason: e instanceof Error ? e.message : String(e) }));
        return false;
      } finally {
        setBusy(null);
      }
    },
    [flush, store, classes, record, termId, kind, dispatch, qc, refresh, locale, t],
  );

  return { apply, busy };
}
