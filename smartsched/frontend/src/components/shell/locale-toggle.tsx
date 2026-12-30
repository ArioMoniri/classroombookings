"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { LOCALE_INFO, type Locale } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";

/**
 * Language picker (shell, login card, settings): a segmented toggle of the languages the organisation enabled
 * (CRBS setup/Language; `GET /org/i18n` `languages`). Only Turkish and English are offered (product-owner
 * decision 2026-10-15, ROADMAP P18-LANG): they are the two fully translated languages. Each option shows its
 * code; its accessible name is the language in itself (aria-label, T-R2-05 / R2-S-19: a title alone is hover-only, MOBILE.md
 * M-11) and it has a 44 px hit area on touch screens.
 */
export function LocaleToggle({ className, onPick }: { className?: string; /** the language the person chose, once the screen has changed */ onPick?: (next: Locale) => void }) {
  const { locale, setLocale, languages, t } = useI18n();
  const router = useRouter();
  const change = (next: Locale) => {
    if (next === locale) return;
    setLocale(next);
    router.refresh();
    onPick?.(next);
  };

  return (
    <div role="group" aria-label={t("nav.language")} className={cn("inline-flex h-7 items-center gap-0.5 rounded-full bg-fill-2 p-[3px] edge-hairline pointer-coarse:h-[50px]", className)} data-testid="locale-toggle">
      {languages.map((l) => (
        <Button
          key={l}
          variant="ghost"
          size="xs"
          aria-pressed={locale === l}
          onClick={() => change(l)}
          lang={l}
          aria-label={LOCALE_INFO[l].name}
          title={LOCALE_INFO[l].name}
          data-testid={`locale-option-${l}`}
          className={cn(
            // the Button keeps a 44 px hit area on coarse pointers without changing the drawn pill (skill §8)
            // the track is 44 + 2 × 3 px inset on touch, so the 44 px option (Button xs, coarse min-h-11) stays inside it
            "h-full px-2.5 uppercase pointer-coarse:min-w-11",
            locale === l ? "bg-(--mat-thick) text-label-1 glass-edge hover:bg-(--mat-thick)" : "text-label-2 hover:bg-transparent hover:text-label-1",
          )}
        >
          {l}
        </Button>
      ))}
    </div>
  );
}
