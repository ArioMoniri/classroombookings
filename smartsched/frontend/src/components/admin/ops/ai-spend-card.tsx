"use client";
/**
 * Operasyon › AI spend this month (W3E-07), from the recorded usage only (`GET /ai/admin/usage/summary`): the cost is
 * the sum the calls were metered with. Tokens without a recorded cost (a model without a price, a local server) are
 * said to have none instead of showing $0. Details and limits stay on Kurulum › Yapay zekâ.
 */
import Link from "next/link";
import { Alert, Loading } from "@/components/admin/kit";
import { Meter, Tokens } from "@/components/admin/ai/ai-kit";
import { compactTokens, meterState, resetDate, usd } from "@/components/admin/ai/ai-model";
import { Card } from "@/components/ui/card";
import { useAiSummary } from "@/lib/api/ai-admin";
import { intlLocale } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";

export function AiSpendCard() {
  const { t, locale } = useI18n();
  const q = useAiSummary();
  const org = q.data?.org;
  return (
    <section aria-labelledby="ops-ai-h" data-testid="ops-ai">
      <h2 id="ops-ai-h" className="mb-2 type-title-3 text-label-1">
        {t("ops.ai.title")}
      </h2>
      {q.isLoading ? <Loading /> : null}
      {q.isError ? <Alert tone="error">{t("ops.ai.error")}</Alert> : null}
      {org ? (
        <Card className="gap-3 px-4 py-3">
          {org.month_calls === 0 ? (
            <p className="type-callout text-label-2" data-testid="ops-ai-empty">
              {t("ops.ai.none")}
            </p>
          ) : (
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <dt className="type-footnote text-label-2">{t("aiAdmin.kpi.cost")}</dt>
                <dd className="type-headline text-label-1 tabular-nums" data-testid="ops-ai-cost">
                  {org.month_cost_usd > 0 ? usd(org.month_cost_usd, locale) : t("ops.ai.noCost")}
                </dd>
              </div>
              <div>
                <dt className="type-footnote text-label-2">{t("aiAdmin.kpi.tokens")}</dt>
                <dd className="type-headline text-label-1" data-testid="ops-ai-tokens">
                  <Tokens n={org.month_tokens} />
                </dd>
              </div>
              <div>
                <dt className="type-footnote text-label-2">{t("aiAdmin.kpi.requests")}</dt>
                <dd className="type-headline text-label-1 tabular-nums">{org.month_calls.toLocaleString(intlLocale(locale))}</dd>
              </div>
            </dl>
          )}
          {org.budget_tokens || org.budget_cost_usd ? (
            <Meter
              testId="ops-ai-budget"
              pct={org.pct}
              state={meterState(org.pct, org.soft_pct)}
              label={
                org.budget_cost_usd
                  ? t("aiAdmin.budget.lineCost", { used: usd(org.month_cost_usd, locale), limit: usd(org.budget_cost_usd, locale), date: resetDate("month", locale) })
                  : t("aiAdmin.budget.line", { used: compactTokens(org.month_tokens, locale), limit: compactTokens(org.budget_tokens, locale), date: resetDate("month", locale) })
              }
            />
          ) : (
            <p className="type-footnote text-label-2">{t("aiAdmin.budget.none")}</p>
          )}
          <Link href="/admin/ai?tab=usage" className="inline-flex items-center self-start type-footnote text-tint-text underline-offset-2 hover:underline pointer-coarse:min-h-11">
            {t("ops.ai.open")}
          </Link>
        </Card>
      ) : null}
    </section>
  );
}
