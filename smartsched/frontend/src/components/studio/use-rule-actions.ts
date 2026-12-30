"use client";

import { useCallback } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api/endpoints";
import type { Constraint, ProposedConstraint } from "@/lib/api/schemas";
import type { ProposedSectionEdit, StudioRule } from "@/lib/api/studio-schemas";
import { useI18n } from "@/lib/i18n/provider";
import { renumber, runOps } from "./studio-history";
import { useStudio } from "./studio-context";
import type { TrayItem } from "./studio-store";
import { travelPairs } from "./tray-travel";

/** after the smooth spring settles (≈ 280 ms) the rule cards drop their layoutId: filters and sorting never animate */
const TRAVEL_CLEAR_MS = 400;

export interface NewRule {
  kind: string;
  params: Record<string, unknown>;
  hardness: "hard" | "soft";
  weight: number;
  nl_text: string | null;
  source?: Constraint["source"];
  /** an administrator's written reason for a hard pin into a room the class does not fit (`capacity_override`) */
  reason?: string;
}

/** Every rule mutation in the studio, each recorded on the undo stack with its inverse. */
export function useRuleActions() {
  const { t } = useI18n();
  const { termId, store, dispatch, refresh, local, record } = useStudio();

  const undoToast = useCallback(
    (message: string) =>
      toast.success(message, {
        duration: 8000,
        action: {
          label: t("common.undo"),
          onClick: () => {
            void store.getState().undo();
          },
        },
      }),
    [store, t],
  );

  const setOverride = useCallback(
    (rule: StudioRule, next: { hardness?: "hard" | "soft"; weight?: number }) => {
      const prev = store.getState().studio.local.rule_overrides[String(rule.id)] ?? null;
      const merged = { hardness: next.hardness ?? prev?.hardness ?? null, weight: next.weight ?? prev?.weight ?? null };
      // an override equal to the stored rule is no override
      const clean = { hardness: merged.hardness === rule.hardness ? null : merged.hardness, weight: merged.weight === rule.weight ? null : merged.weight };
      dispatch({ type: "setOverride", ruleId: rule.id, override: clean });
      record(t("studio.history.ruleChanged"), [{ type: "setOverride", ruleId: rule.id, override: prev }], [{ type: "setOverride", ruleId: rule.id, override: clean }]);
    },
    [dispatch, record, t],
  );

  const setInPlay = useCallback(
    (rule: StudioRule, inPlay: boolean) => {
      dispatch({ type: "setRuleInPlay", ruleId: rule.id, inPlay });
      record(inPlay ? t("studio.history.ruleOn") : t("studio.history.ruleOff"), [{ type: "setRuleInPlay", ruleId: rule.id, inPlay: !inPlay }], [{ type: "setRuleInPlay", ruleId: rule.id, inPlay }]);
    },
    [dispatch, record, t],
  );

  const updateParams = useCallback(
    async (rule: StudioRule, params: Record<string, unknown>, nlText?: string | null) => {
      const before = { params: rule.params, nl_text: rule.nl_text };
      await api.constraints.update(rule.id, { params, ...(nlText !== undefined ? { nl_text: nlText } : {}) });
      await refresh(["rules", "classes"]);
      record(t("studio.history.ruleChanged"), [{ type: "updateRule", id: rule.id, body: before }], [{ type: "updateRule", id: rule.id, body: { params } }]);
    },
    [refresh, record, t],
  );

  const create = useCallback(
    /** `wait: false`: resolves on the save's own answer and reloads the lists behind it, for a caller that says so in a
     * toast (rules, every class and the summary take seconds on a full term; the confirmation waited for all three). */
    async (r: NewRule, label?: string, { wait = true }: { wait?: boolean } = {}): Promise<number> => {
      // `reason`: the pin guard's override text for an administrator (round-2 T-R2-30); the API ignores it otherwise
      const body = { term_id: termId, run_id: null, kind: r.kind, params: r.params, hardness: r.hardness, weight: r.weight, source: r.source ?? "ADMIN", nl_text: r.nl_text, enabled: true, ...(r.reason ? { reason: r.reason } : {}) } as const;
      const { id } = await api.constraints.create(body);
      record(label ?? t("studio.history.ruleAdded"), [{ type: "dropRules", ids: [id] }], [{ type: "addRule", id, body }]);
      const reloaded = refresh(["rules", "classes", "summary"]);
      if (wait) await reloaded;
      return id;
    },
    [termId, refresh, record, store, t],
  );

  const remove = useCallback(
    async (rule: StudioRule) => {
      await api.constraints.remove(rule.id);
      await refresh(["rules", "classes", "summary"]);
      const body = { term_id: termId, run_id: null, kind: rule.kind, params: rule.params, hardness: rule.hardness, weight: rule.weight, source: (["FILE", "ADMIN", "AI", "UPLOAD"].includes(rule.source) ? rule.source : "ADMIN") as Constraint["source"], nl_text: rule.nl_text, enabled: rule.enabled };
      record(t("studio.history.ruleDeleted"), [{ type: "addRule", id: rule.id, body }], [{ type: "dropRules", ids: [rule.id] }]);
      undoToast(t("studio.rules.deleted"));
    },
    [termId, refresh, record, store, t, undoToast],
  );

  const duplicate = useCallback(
    async (rule: StudioRule) => {
      await create({ kind: rule.kind, params: rule.params, hardness: rule.hardness, weight: rule.weight, nl_text: rule.nl_text, source: "ADMIN" }, t("studio.history.ruleDuplicated"));
      toast.success(t("studio.rules.duplicated"));
    },
    [create, t],
  );

  /** Accept review-tray items (NL proposals, upload rows, section edits) in one call. */
  const accept = useCallback(
    async (items: TrayItem[]): Promise<number> => {
      const proposals: ProposedConstraint[] = [];
      const edits: ProposedSectionEdit[] = [];
      for (const it of items) {
        if (it.type === "rule") proposals.push(it.proposal);
        else if (it.type === "edit") edits.push(it.edit);
      }
      if (!proposals.length && !edits.length) return 0;
      const res = await api.studio.accept(termId, proposals, edits);
      const keys = items.map((i) => i.key);
      // the hand-off (motion audit T5): the new rule cards mount with the tray cards' layoutId while those are
      // still in the tray, so each card travels into its rule group; then the tray lets them go
      store.getState().setTravel(travelPairs(items, res.created));
      await refresh(["rules", "classes", "summary"]);
      store.getState().setTrayState(keys, "accepted", res.created);
      window.setTimeout(() => store.getState().setTravel({}), TRAVEL_CLEAR_MS);
      const added = res.created.length + edits.length;
      record(t("studio.history.accepted", { n: added }), [{ type: "dropRules", ids: res.created }], null, {
        undo: async () => {
          await runOps(store, [{ type: "dropRules", ids: res.created }]);
          store.getState().setTrayState(keys, "pending");
          await refresh(["rules", "classes", "summary"]);
        },
        redo: async () => {
          const again = await api.studio.accept(termId, proposals, edits);
          renumber(store, res.created, again.created);
          store.getState().setTrayState(keys, "accepted", again.created);
          await refresh(["rules", "classes", "summary"]);
        },
      });
      if (res.rejected.length) toast.warning(t("studio.tray.someRejected", { n: res.rejected.length }), { description: res.rejected.map((r) => String(r.reason ?? r.error ?? "")).filter(Boolean).join("; ") });
      return added;
    },
    [termId, refresh, record, store, t],
  );

  return { setOverride, setInPlay, updateParams, create, remove, duplicate, accept, undoToast, local };
}
