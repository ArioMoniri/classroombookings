"use client";
/** "Rezervasyon sınırları" of the season profile form (FL-R14-ADM-006): one card per limit, and the sentence it makes. */
import { Plus } from "lucide-react";
import { useId } from "react";
import { Field, SelectField } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n/provider";
import { EMPTY_LIMIT, LIMIT_FIELDS, limitsText, writeLimits, type LimitRow, type Scope } from "./booking-limits";

export function BookingLimitsField({ rows, onChange, scopes }: { rows: LimitRow[]; onChange: (rows: LimitRow[]) => void; scopes?: Scope[] }) {
  const { t, locale } = useI18n();
  const lang = locale === "tr" ? "tr" : "en";
  const id = useId();
  const all: Scope[] = scopes?.length ? scopes : [{ key: "all", label: { tr: "Bütün derslikler", en: "All rooms" } }];
  const patch = (i: number, p: Partial<LimitRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const sentence = limitsText(writeLimits(rows) ?? [], lang, scopes);
  return (
    <fieldset className="flex flex-col gap-2" data-testid="pf-limits">
      <legend className="mb-1 type-footnote font-medium text-label-2">{t("seasons.limits.title")}</legend>
      <p className="type-footnote text-label-2">{t("seasons.limits.hint")}</p>
      {rows.map((r, i) => (
        <div key={i} className="grid gap-2 rounded-lg bg-fill-3 p-3" data-testid={`pf-limit-${i}`}>
          <div className="grid gap-2 sm:grid-cols-2">
            <SelectField aria-label={t("seasons.limits.scope")} value={r.scope} onChange={(e) => patch(i, { scope: e.target.value })} data-testid={`pf-limit-scope-${i}`}>
              {all.some((s) => s.key === r.scope) ? null : <option value={r.scope}>{r.scope.split(":").slice(1).join(":") || r.scope}</option>}
              {all.map((s) => (
                <option key={s.key} value={s.key}>{s.label[lang]}</option>
              ))}
            </SelectField>
            <SelectField aria-label={t("seasons.limits.effect")} value={r.effect} onChange={(e) => patch(i, { effect: e.target.value === "request" ? "request" : "refuse" })} data-testid={`pf-limit-effect-${i}`}>
              <option value="refuse">{t("seasons.limits.refuse")}</option>
              <option value="request">{t("seasons.limits.request")}</option>
            </SelectField>
          </div>
          {LIMIT_FIELDS.map((f) => (
            <Field key={f.key} label={t(`seasons.limits.${f.key}`)} htmlFor={`${id}-${i}-${f.key}`}>
              <Input id={`${id}-${i}-${f.key}`} type="number" inputMode="numeric" min={f.min} max={f.max} value={r.values[f.key]} onChange={(e) => patch(i, { values: { ...r.values, [f.key]: e.target.value } })} className="w-32 tnum" data-testid={`pf-limit-${f.key}-${i}`} />
            </Field>
          ))}
          <Button size="sm" variant="ghost" className="self-start pointer-coarse:min-h-11" onClick={() => onChange(rows.filter((_, j) => j !== i))} data-testid={`pf-limit-remove-${i}`}>
            {t("seasons.limits.remove")}
          </Button>
        </div>
      ))}
      <Button size="sm" variant="ghost" className="self-start pointer-coarse:min-h-11" onClick={() => onChange([...rows, EMPTY_LIMIT])} data-testid="pf-limit-add">
        <Plus /> {t("seasons.limits.add")}
      </Button>
      {sentence ? <p className="type-footnote text-label-1" aria-live="polite" data-testid="pf-limits-text">{sentence}</p> : null}
    </fieldset>
  );
}
