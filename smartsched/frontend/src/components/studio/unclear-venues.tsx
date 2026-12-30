"use client";
/**
 * Venue requests of the imported list that no rule could be read from. Closed by default and absent when there are
 * none. With the AI on, one button reads them into proposals for the review tray; without it the planner reads the
 * text and opens a template for those classes. Nothing is applied from here.
 */
import { useQueryClient } from "@tanstack/react-query";
import { ScanText } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/endpoints";
import { sk, useUnclearVenues } from "@/lib/api/studio-hooks";
import type { Extraction } from "@/lib/api/studio-schemas";
import { pairLang } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { useStudio } from "./studio-context";

const SHOWN = 20;

export function UnclearVenues({ onRead, onError, onRule }: { onRead: (res: Extraction) => void; onError: (e: unknown) => void; onRule?: (requestIds: number[]) => void }) {
  const { t, n, locale } = useI18n();
  const { termId, kind } = useStudio();
  const qc = useQueryClient();
  const list = useUnclearVenues(termId, kind);
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const items = list.data?.items ?? [];
  if (!items.length) return null;
  const read = async () => {
    if (busy) return;
    setBusy(true);
    try {
      onRead(await api.studio.readUnclearVenues(termId, kind, pairLang(locale)));
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
      void qc.invalidateQueries({ queryKey: sk.unclearVenues(termId, kind) });
    }
  };
  return (
    <details className="rounded-lg border text-sm" data-testid="unclear-venues">
      <summary className="cursor-pointer px-2.5 py-2 pointer-coarse:min-h-11 pointer-coarse:py-3">{t("studio.write.venues.title", { n: items.length })}</summary>
      <div className="grid gap-2 border-t px-2.5 py-2">
        <p className="type-caption text-label-2">{t(list.data?.ai ? "studio.write.venues.hintAi" : "studio.write.venues.hint")}</p>
        {list.data?.ai ? (
          <Button size="sm" variant="outline" className="justify-self-start pointer-coarse:min-h-11" busy={busy} onClick={() => void read()} data-testid="read-venues">
            <ScanText aria-hidden /> {t("studio.write.venues.read")}
          </Button>
        ) : null}
        <ul className="grid gap-1.5">
          {(all ? items : items.slice(0, SHOWN)).map((x) => (
            <li key={x.text} className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-mono text-xs font-semibold">{x.courses.slice(0, 3).join(", ") + (x.courses.length > 3 ? ` +${n(x.courses.length - 3)}` : "")}</span>
              <span className="min-w-0 flex-1 break-words">{x.text}</span>
              {onRule ? (
                <Button size="xs" variant="ghost" className="pointer-coarse:min-h-11" onClick={() => onRule(x.request_ids)}>
                  {t("studio.write.venues.rule")}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
        {!all && items.length > SHOWN ? (
          <Button size="xs" variant="ghost" className="justify-self-start pointer-coarse:min-h-11" onClick={() => setAll(true)}>
            {t("studio.write.venues.more", { n: n(items.length - SHOWN) })}
          </Button>
        ) : null}
      </div>
    </details>
  );
}
