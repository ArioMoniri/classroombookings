"use client";
/** "Öncelik" of the selected classes in one step (Yüksek / Normal / Düşük, or back to each class's own source), with
 * an undo. It acts at the next solve; the published plan stays. */
import { useQueryClient } from "@tanstack/react-query";
import { Flag } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { TIERS } from "@/components/moderation/moderation-model";
import { TierGlyph } from "@/components/moderation/verdict-badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { moderationApi, refusal, type PriorityItem, type TierCode } from "@/lib/api/moderation";
import { useI18n } from "@/lib/i18n/provider";

export function BulkPriority({ ids, variant = "ghost" }: { ids: readonly number[]; variant?: "ghost" | "secondary" }) {
  const { t, n, locale } = useI18n();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const send = async (items: PriorityItem[]): Promise<PriorityItem[] | null> => {
    setBusy(true);
    try {
      const res = await moderationApi.setRequestPriorities(items);
      void qc.invalidateQueries({ queryKey: ["moderation"] });
      return res.previous;
    } catch (e) {
      toast.error(refusal(e, locale === "tr" ? "tr" : "en").message);
      return null;
    } finally {
      setBusy(false);
    }
  };
  const apply = async (tier: TierCode | null) => {
    const before = await send(ids.map((request_id) => ({ request_id, priority: tier })));
    if (!before) return;
    if (!before.length) return void toast(t("classes.bulk.prioritySame"));
    toast.success(t("classes.bulk.prioritySaved", { n: n(before.length) }), {
      description: t("moderation.nextSolve"),
      duration: 8000,
      action: {
        label: t("common.undo"),
        onClick: () => void send(before).then((ok) => ok && toast(t("classes.bulk.priorityUndone"))),
      },
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="sm" variant={variant} busy={busy} data-testid="bulk-priority" />}>
        <Flag aria-hidden />
        {t("moderation.priority.label")}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-60">
        {TIERS.map((v) => (
          <DropdownMenuItem key={v} onClick={() => void apply(v)}>
            <TierGlyph tier={v} />
            {t(`moderation.tier.${v}`)}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void apply(null)}>{t("classes.bulk.priorityOwn")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
