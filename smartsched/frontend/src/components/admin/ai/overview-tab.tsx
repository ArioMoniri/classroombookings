"use client";
/**
 * Yapay zekâ › Genel bakış: "is anything wrong?" in one screen — this month's KPIs, the org budget meter, each
 * provider's status, the top users and the latest refusals, each with a way to the tab that explains it. First the
 * readiness checklist (owner report 2026-12): why AI is off, with the repair for each gate inline, then the
 * organisation's key, model and AI-policy cards (#ai-key, #ai-model, #ai-policy; IA lane C, formerly Ayarlar › Yapay zekâ).
 */
import { Alert, Loading } from "@/components/admin/kit";
import { SettleStack, Settling } from "@/components/common/settle-stack";
import { BarList } from "@/components/ui/bar-list";
import { Button } from "@/components/ui/button";
import { AiSettingsCards } from "@/components/settings/ai-settings";
import { Card } from "@/components/ui/card";
import { useAiProviders, useAiRefusals, useAiSummary, useAiUsage } from "@/lib/api/ai-admin";
import type { MessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { Meter, StatTile, StatusWord, Tokens, useAiLabels } from "./ai-kit";
import { compactTokens, errorMessage, meterState, providerLabel, providerStatus, resetDate, usd } from "./ai-model";
import { ReadinessCard } from "./readiness-card";

export function OverviewTab({ go }: { go: (tab: string) => void }) {
  const { t } = useI18n();
  const providers = useAiProviders();
  const ready = connectedProviders(providers.data).some((p) => !p.keyless || p.models.length > 0 || p.last_test?.ok === true);
  return (
    <SettleStack className="flex flex-col gap-4" data-testid="ai-overview">
      {/* #260: what a panel without a key can do. True for the code: the helper's index mode, council/fastpath and guardrails */}
      {providers.data && !ready ? (
        <p className="type-callout text-label-1" data-testid="ai-works-without-key">
          {t("aiAdmin.empty.worksWithout")}
        </p>
      ) : (
        <Settling when={providers.isLoading} />
      )}
      <ReadinessCard go={go} />
      <AiSettingsCards />
      <OverviewFigures go={go} />
    </SettleStack>
  );
}

/** a server that needs no key always "has credentials", also when none runs: it counts as ready once its models are synced or a test passed */
const connectedProviders = (data: ReturnType<typeof useAiProviders>["data"]) => (data?.providers ?? []).filter((p) => p.has_credentials && p.config.enabled !== false);

/** This month: the KPIs, the budget meter, the providers, the top users and the latest refusals. */
function OverviewFigures({ go }: { go: (tab: string) => void }) {
  const { t, locale } = useI18n();
  const labels = useAiLabels();
  const summary = useAiSummary();
  const providers = useAiProviders();
  const users = useAiUsage("user");
  const refusals = useAiRefusals();
  if (summary.isLoading) return (
      // mobile-b phase 2 (CLS 0.74 / 0.57 at 390): the tab's cards fill the screen; hold that height while they load
      <div className="min-h-[70dvh]" data-settling aria-busy="true" data-testid="ai-overview-loading">
        <Loading />
      </div>
    );
  if (!summary.data) return <Alert tone="error">{errorMessage(summary.error, locale, t("aiAdmin.error.load"))}</Alert>;
  const org = summary.data.org;
  const blocked = summary.data.by_feature.reduce((a, r) => a + r.refused, 0);
  const connected = connectedProviders(providers.data);
  const fmt = new Intl.NumberFormat(locale === "tr" ? "tr-TR" : "en-GB");
  return (
    <SettleStack className="flex flex-col gap-4">
      {org.state === "hard" || org.state === "soft" ? (
        <Alert tone={org.state === "hard" ? "error" : "warning"} testId="ai-org-banner">
          {t(org.state === "hard" ? "aiAdmin.banner.orgHard" : "aiAdmin.banner.orgSoft", { pct: String(Math.round(org.pct ?? 0)) })}
        </Alert>
      ) : null}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile testId="ai-ov-tokens" label={t("aiAdmin.kpi.tokens")} value={<Tokens n={org.month_tokens} />} />
        <StatTile testId="ai-ov-cost" label={t("aiAdmin.kpi.cost")} value={usd(org.month_cost_usd, locale)} note={t("aiAdmin.kpi.costNote")} />
        <StatTile testId="ai-ov-requests" label={t("aiAdmin.kpi.requests")} value={fmt.format(org.month_calls)} />
        <StatTile testId="ai-ov-blocked" label={t("aiAdmin.kpi.blocked")} value={fmt.format(blocked)} />
      </div>
      <Card className="px-4 py-4">
        {org.budget_tokens || org.budget_cost_usd ? (
          <Meter
            pct={org.pct}
            state={meterState(org.pct, org.soft_pct)}
            label={org.budget_tokens ? t("aiAdmin.budget.line", { used: compactTokens(org.month_tokens, locale), limit: compactTokens(org.budget_tokens, locale), date: resetDate("month", locale) }) : t("aiAdmin.budget.lineCost", { used: usd(org.month_cost_usd, locale), limit: usd(org.budget_cost_usd, locale), date: resetDate("month", locale) })}
          />
        ) : (
          <p className="type-callout text-label-2">{t("aiAdmin.budget.none")}</p>
        )}
      </Card>
      <div className="grid gap-4 lg:grid-cols-2" data-settling={providers.isLoading || users.isLoading || undefined}>
        <Card className="gap-3 px-4 py-4" data-testid="ai-ov-providers">
          <h3 className="type-headline text-label-1">{t("aiAdmin.tab.providers")}</h3>
          {!connected.length && providers.data ? <p className="type-callout text-label-2">{t("aiAdmin.empty.noProvider")}</p> : null}
          <ul className="flex flex-col gap-2">
            {connected.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="type-callout text-label-1">{providerLabel(p, locale)}</span>
                <StatusWord tone={providerStatus(p)}>{t(`aiAdmin.provider.status.${providerStatus(p)}` as MessageKey)}</StatusWord>
              </li>
            ))}
          </ul>
          <Button variant="outline" className="self-start" onClick={() => go("providers")}>
            {t("aiAdmin.overview.toProviders")}
          </Button>
        </Card>
        <Card className="gap-3 px-4 py-4" data-testid="ai-ov-top">
          <h3 className="type-headline text-label-1">{t("aiAdmin.overview.topUsers")}</h3>
          {users.data?.rows.length ? (
            <BarList aria-label={t("aiAdmin.overview.topUsers")} items={users.data.rows.slice(0, 5).map((r) => ({ key: String(r.key), label: r.label ?? t("aiAdmin.users.system"), value: r.tokens, display: compactTokens(r.tokens, locale) }))} />
          ) : (
            <p className="type-callout text-label-2">{t("aiAdmin.users.empty")}</p>
          )}
          <Button variant="outline" className="self-start" onClick={() => go("usage")}>
            {t("aiAdmin.overview.toUsage")}
          </Button>
        </Card>
      </div>
      <Card className="gap-3 px-4 py-4" data-testid="ai-ov-refusals">
        <h3 className="type-headline text-label-1">{t("aiAdmin.log.title")}</h3>
        {(refusals.data?.rows ?? []).slice(0, 5).map((r) => (
          <p key={r.id} className="type-callout text-label-1">
            {r.user_label ?? t("aiAdmin.users.system")} · {labels.reason(r.reason_code)} · <span className="text-label-2">{labels.feature(r.feature)}</span>
          </p>
        ))}
        {!refusals.data?.rows.length ? <p className="type-callout text-label-2">{t("aiAdmin.log.empty")}</p> : null}
        <Button variant="outline" className="self-start" onClick={() => go("guard")}>
          {t("aiAdmin.overview.toGuard")}
        </Button>
      </Card>
    </SettleStack>
  );
}
