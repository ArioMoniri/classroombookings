"use client";
/**
 * The panel's public address (`GET/PUT /calendar/admin/settings`, `public_url`; setup.settings): the addresses given to
 * Google / Microsoft and to a sign-in provider are built from it. Shown in the calendar setup and, when it is missing, in
 * step 2 of a sign-in provider's setup (#240). Few imports on purpose: the sign-in setup stays light.
 */
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { BusyLabel } from "@/components/ui/busy-label";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useIntegrationSettings, useSaveIntegrationSettings, type IntegrationSettings } from "@/lib/api/approval-first";
import { problemText } from "@/lib/api/error-text";
import { useI18n } from "@/lib/i18n/provider";

/** The panel's public address on its own, for a screen that needs it first (#240: step 2 of a sign-in provider's setup). */
export function PublicUrlField({ onSaved }: { onSaved: () => void }) {
  const { t, locale } = useI18n();
  const q = useIntegrationSettings();
  if (q.isError) return <p role="alert" className="type-footnote text-status-infeasible-fg">{problemText(q.error, locale) ?? t("identity.loadError")}</p>;
  return q.data ? <PublicUrl s={q.data} onSaved={onSaved} /> : null;
}

export function PublicUrl({ s, onSaved }: { s: IntegrationSettings; onSaved?: () => void }) {
  const { t, locale } = useI18n();
  const save = useSaveIntegrationSettings();
  const [url, setUrl] = useState(s.public_url_source === "setting" ? (s.public_url ?? "") : "");
  const [error, setError] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    save.mutate({ public_url: url.trim() }, { onSuccess: () => (onSaved ? onSaved() : toast.success(t("calendarPush.admin.urlSaved"))), onError: (er) => setError(t("calendarPush.admin.failed", { message: problemText(er, locale) ?? String(er) })) });
  };
  return (
    <form className="grid gap-1.5" onSubmit={submit} noValidate>
      <Label htmlFor="cp-public-url">{t("calendarPush.admin.publicUrl")}</Label>
      <div className="flex flex-wrap items-center gap-2">
        <Input id="cp-public-url" type="url" inputMode="url" autoComplete="off" spellCheck={false} placeholder={s.public_url_source === "env" ? (s.public_url ?? "") : "https://"} value={url} onChange={(e) => setUrl(e.target.value)} className="min-w-0 flex-1 font-mono sm:max-w-md" aria-describedby="cp-public-url-hint" data-testid="calendar-push-public-url" />
        <Button type="submit" variant="outline" shape="rect" busy={save.isPending}>
          <BusyLabel busy={save.isPending} label={t("busy.saving")}>{t("calendarPush.admin.saveUrl")}</BusyLabel>
        </Button>
      </div>
      <p id="cp-public-url-hint" className="type-footnote text-label-2" data-testid="calendar-push-url-source">
        {s.public_url_source === "env" ? t("calendarPush.admin.urlFromEnv", { url: s.public_url ?? "" }) : s.public_url ? t("calendarPush.admin.urlHint") : t("calendarPush.admin.urlMissing")}
      </p>
      {error ? <p role="alert" className="type-footnote text-status-infeasible-fg">{error}</p> : null}
    </form>
  );
}
