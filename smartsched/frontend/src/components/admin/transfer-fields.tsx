"use client";
/**
 * One entry of the KVKK transfer register (W3E-04; backend app/services/transfer_register.py): the same fields for an
 * AI provider (Yapay zekâ › Sağlayıcılar) and a messaging channel (Bildirim kanalları). Nothing is filled in for the
 * administrator: an unanswered field is empty, and the backend's `transfer_missing` list says which ones are open.
 */
import type { ReactNode } from "react";
import { Field } from "@/components/admin/kit";
import { DateField } from "@/components/ui/date-field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { Transfer } from "@/lib/api/ai-admin";
import type { MessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";

/** what the form holds: every value as text, yes / no as "true" / "false", "" = not answered */
export type TransferDraft = Record<string, string>;
const YES_NO = ["zdr", "processes_voice"];

export function transferDraft(record: Transfer | null | undefined): TransferDraft {
  return Object.fromEntries(Object.entries(record ?? {}).map(([k, v]) => [k, String(v ?? "")]));
}

export function transferBody(draft: TransferDraft): Record<string, string | boolean> {
  return Object.fromEntries(
    Object.entries(draft)
      .filter(([, v]) => v.trim())
      .map(([k, v]) => [k, YES_NO.includes(k) ? v === "true" : v.trim()]),
  );
}

export function useTransferMissing(): (fields: readonly string[]) => string {
  const { t } = useI18n();
  return (fields) => t("aiAdmin.transfer.missingList", { list: fields.map((f) => t(`aiAdmin.transfer.short.${f}` as MessageKey)).join(", ") });
}

export function TransferFields({
  id,
  name,
  draft,
  onChange,
  mechanisms,
  disabled = false,
  children,
}: {
  id: string;
  /** the provider or the channel, for the test ids */
  name: string;
  draft: TransferDraft;
  onChange: (next: TransferDraft) => void;
  mechanisms: readonly string[];
  disabled?: boolean;
  /** fields only one of the two pages has (voice) */
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const set = (k: string, v: string) => onChange({ ...draft, [k]: v });
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Field label={t("aiAdmin.transfer.mechanism")} htmlFor={`${id}-mech`}>
        <NativeSelect id={`${id}-mech`} value={draft.kvkk_mechanism ?? ""} disabled={disabled} onChange={(e) => set("kvkk_mechanism", e.target.value)} data-testid={`ai-transfer-mech-${name}`}>
          <option value="">{t("aiAdmin.transfer.mech.none")}</option>
          {mechanisms.map((m) => (
            <option key={m} value={m}>
              {t(`aiAdmin.transfer.mech.${m}` as MessageKey)}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {children}
      <Field label={t("aiAdmin.transfer.zdr")} htmlFor={`${id}-tr-zdr`}>
        <NativeSelect id={`${id}-tr-zdr`} value={draft.zdr ?? ""} disabled={disabled} onChange={(e) => set("zdr", e.target.value)} data-testid={`ai-transfer-zdr-${name}`}>
          <option value="">{t("aiAdmin.transfer.zdrNone")}</option>
          <option value="true">{t("aiAdmin.transfer.zdrYes")}</option>
          <option value="false">{t("aiAdmin.transfer.zdrNo")}</option>
        </NativeSelect>
      </Field>
      {(["region", "retention", "contract_date", "notification_date", "note"] as const).map((k) => (
        <Field key={k} label={t(`aiAdmin.transfer.${k}`)} htmlFor={`${id}-tr-${k}`}>
          {k === "contract_date" || k === "notification_date" ? (
            <DateField id={`${id}-tr-${k}`} value={draft[k] ?? ""} disabled={disabled} onChange={(v) => set(k, v)} />
          ) : (
            <Input id={`${id}-tr-${k}`} value={draft[k] ?? ""} disabled={disabled} onChange={(e) => set(k, e.target.value)} />
          )}
        </Field>
      ))}
    </div>
  );
}
