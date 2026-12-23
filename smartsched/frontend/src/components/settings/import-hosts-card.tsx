"use client";
/**
 * Kurulum › Planlama ayarları › Gelişmiş › Canlı classroombookings veritabanları (`/admin/planning#import`; IA lane C).
 * Review D16: the CRBS database servers a live-DSN upgrade may connect to (empty = SQL dumps only). Formerly
 * Ayarlar › İçe aktarma (`/settings?tab=import`, redirected).
 */
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { HttpError } from "@/lib/api/client";
import { useSettings, useUpdateSettings } from "@/lib/api/hooks";
import { useI18n } from "@/lib/i18n/provider";

export function ImportCard() {
  const settings = useSettings();
  if (!settings.data) return null;
  return <ImportForm key={settings.dataUpdatedAt} initial={settings.data.crbs_dsn_allowed_hosts} />;
}

function ImportForm({ initial }: { initial: string }) {
  const { t } = useI18n();
  const update = useUpdateSettings();
  const [hosts, setHosts] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setError(null);
    try {
      await update.mutateAsync({ crbs_dsn_allowed_hosts: hosts.trim() });
      toast.success(t("settings.saved"));
    } catch (e) {
      setError(e instanceof HttpError && e.status === 422 ? e.message : t("settings.importHosts.failed"));
    }
  };
  return (
    <Card data-testid="settings-import">
      <CardHeader>
        <CardTitle>{t("settings.importHosts.title")}</CardTitle>
        <CardDescription>{t("settings.importHosts.lead")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-1 sm:max-w-md">
          <Label htmlFor="crbs-hosts">{t("settings.importHosts.label")}</Label>
          <Input id="crbs-hosts" value={hosts} onChange={(e) => setHosts(e.target.value)} placeholder="db.uni.edu.tr, 10.0.4.12:3306" autoComplete="off" spellCheck={false} className="font-mono" aria-describedby="crbs-hosts-hint" data-testid="crbs-hosts" />
          <p id="crbs-hosts-hint" className="text-[12px] text-label-3">{hosts.trim() ? t("settings.importHosts.hint") : t("settings.importHosts.empty")}</p>
        </div>
        {error ? <p role="alert" className="text-[12.5px] text-status-infeasible-fg">{error}</p> : null}
        <Button size="sm" className="pointer-coarse:h-11" onClick={() => void save()} disabled={update.isPending || hosts.trim() === initial.trim()} data-testid="save-crbs-hosts">{t("common.save")}</Button>
      </CardContent>
    </Card>
  );
}
