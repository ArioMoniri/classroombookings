"use client";
/**
 * Yapay zekâ › Genel bakış › **Hazırlık** (owner report 2026-12: "the AI option and the AI in chat are not working"):
 * the one place that says why AI is off. Every gate between a saved key and an AI answer (`GET /ai/admin/readiness`,
 * app/ai/readiness.py) as a checklist, each failing row with its repair inline: a link to the screen that holds the
 * switch (the key is typed on Sağlayıcılar, never here; the KVKK default is a KVKK decision made on Yönetim › KVKK
 * with its own sign-off wording) or a one-click action (`POST /ai/admin/readiness/fix`, audited): route the helper,
 * switch the helper on, put it in AI mode, enable a provider. Hidden rows (`ok`) are behind "Tümünü göster".
 */
import { CheckCircle2, ChevronDown, CircleAlert, Info, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { toast } from "sonner";
import { Alert } from "@/components/admin/kit";
import { SettlingCard } from "@/components/common/settle-stack";
import { Button, buttonVariants } from "@/components/ui/button";
import { BusyLabel, busyProps } from "@/components/ui/busy-label";
import { Card } from "@/components/ui/card";
import { useAiReadiness, useFixReadiness, type ReadinessAction, type ReadinessGate } from "@/lib/api/ai-admin";
import type { MessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { errorMessage } from "./ai-model";

const ICON = {
  ok: { Icon: CheckCircle2, cls: "text-status-feasible-fg" },
  fail: { Icon: CircleAlert, cls: "text-status-infeasible-fg" },
  warn: { Icon: TriangleAlert, cls: "text-status-warning-fg" },
  info: { Icon: Info, cls: "text-label-3" },
} as const;

const KNOWN = new Set(["key", "provider", "transfer", "routes", "helper_enabled", "helper_mode", "turn", "kvkk_personal", "budget", "intake"]);
const WHO = new Set(["admin", "kvkk", "server", "person"]);

/** The tab of /admin/ai a link points at, so the card switches tabs in place instead of reloading the page. */
export function tabOf(href: string): string | null {
  const m = /^\/admin\/ai\?tab=([a-z]+)$/.exec(href);
  return m ? m[1] : null;
}

export function ReadinessCard({ go, canEdit = true }: { go: (tab: string) => void; canEdit?: boolean }) {
  const { t, locale } = useI18n();
  const q = useAiReadiness();
  const fix = useFixReadiness();
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const headId = useId();
  if (q.isLoading) return <SettlingCard title={t("aiAdmin.readiness.title")} description={t("aiAdmin.readiness.lead")} rows={3} data-testid="ai-readiness-loading" />;
  if (!q.data) return <Alert tone="error" testId="ai-readiness-error">{errorMessage(q.error, locale, t("aiAdmin.error.load"))}</Alert>;
  const data = q.data;
  const open = data.gates.filter((g) => g.state !== "ok");
  const rows = showAll ? data.gates : open;
  const run = (gate: ReadinessGate, action: ReadinessAction, provider?: string | null) => {
    setBusy(gate.id);
    fix.mutate(
      { action, provider: provider ?? undefined },
      {
        onSuccess: () => toast.success(t("aiAdmin.readiness.applied")),
        onError: (e) => toast.error(errorMessage(e, locale, t("aiAdmin.readiness.failed"))),
        onSettled: () => setBusy(null),
      },
    );
  };
  return (
    <Card className="gap-3 px-4 py-4" data-testid="ai-readiness" data-ready={data.ready} aria-labelledby={headId} role="region">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 id={headId} className="type-headline text-label-1">
            {t("aiAdmin.readiness.title")}
          </h3>
          <p className="type-footnote text-label-2">{t("aiAdmin.readiness.lead")}</p>
        </div>
        <span
          className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 type-caption font-medium", data.ready ? "bg-status-feasible text-status-feasible-fg" : "bg-status-infeasible text-status-infeasible-fg")}
          data-testid="ai-readiness-state"
        >
          {data.ready ? t("aiAdmin.readiness.ready") : t("aiAdmin.readiness.notReady", { n: String(data.failing.length) })}
        </span>
      </div>
      {data.ready && !open.length && !showAll ? <p className="type-callout text-label-2">{t("aiAdmin.readiness.allOk")}</p> : null}
      <ul className="flex flex-col divide-y divide-(--hairline)" data-testid="ai-readiness-gates">
        {rows.map((g) => {
          const { Icon, cls } = ICON[g.state];
          const name = KNOWN.has(g.id) ? t(`aiAdmin.readiness.gate.${g.id}` as MessageKey) : g.id;
          const who = WHO.has(g.who) ? t(`aiAdmin.readiness.who.${g.who}` as MessageKey) : null;
          const fixEl = (() => {
            if (!g.fix || g.state === "ok") return null;
            if (g.fix.kind === "link") {
              const tab = tabOf(g.fix.href);
              const label = g.id === "kvkk_personal" ? t("aiAdmin.readiness.openKvkk") : t("aiAdmin.readiness.open");
              return tab ? (
                <Button size="sm" variant="secondary" className="pointer-coarse:min-h-11" onClick={() => go(tab)} data-testid={`ai-readiness-fix-${g.id}`}>
                  {label}
                </Button>
              ) : (
                <Link href={g.fix.href} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "pointer-coarse:min-h-11")} data-testid={`ai-readiness-fix-${g.id}`}>
                  {label}
                </Link>
              );
            }
            if (!canEdit) return null;
            const { action, provider } = g.fix;
            return (
              <Button size="sm" className="pointer-coarse:min-h-11" {...busyProps(busy === g.id, fix.isPending)} onClick={() => run(g, action, provider)} data-testid={`ai-readiness-fix-${g.id}`}>
                <BusyLabel busy={busy === g.id} label={t("busy.saving")}>
                  {t(`aiAdmin.readiness.action.${action}` as MessageKey)}
                </BusyLabel>
              </Button>
            );
          })();
          return (
            <li key={g.id} className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-start sm:justify-between" data-testid={`ai-readiness-gate-${g.id}`} data-state={g.state}>
              <div className="flex min-w-0 items-start gap-2">
                <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", cls)} />
                <div className="min-w-0">
                  <p className="type-callout font-medium text-label-1">
                    {name}
                    <span className="sr-only">: {t(`aiAdmin.readiness.state.${g.state}` as MessageKey)}</span>
                  </p>
                  <p className="type-footnote text-label-2">{locale === "tr" ? g.message.tr : g.message.en}</p>
                  {who && g.state !== "ok" ? <p className="type-caption text-label-3">{who}</p> : null}
                </div>
              </div>
              {fixEl ? <div className="shrink-0 sm:pl-3">{fixEl}</div> : null}
            </li>
          );
        })}
      </ul>
      <Button variant="ghost" size="sm" className="self-start pointer-coarse:min-h-11" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll} data-testid="ai-readiness-toggle">
        <ChevronDown aria-hidden className={cn("size-4 transition-transform duration-(--dur-fast) motion-reduce:transition-none", showAll && "rotate-180")} />
        {showAll ? t("aiAdmin.readiness.showOpen") : t("aiAdmin.readiness.showAll", { n: String(data.gates.length) })}
      </Button>
    </Card>
  );
}
