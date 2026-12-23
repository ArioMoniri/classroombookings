"use client";
/**
 * "Ayarlarda ara" on the /admin index (docs/design/v3/ia-simplify-2026-12.md §3.3, §4.2; Stripe and incident.io
 * settings-overview pattern). One field above the six sections; it filters the page rows in place, with no
 * animation (palette rule). ⌘K keeps the global search. Matching is diacritics-insensitive and treats the Turkish
 * dotted / dotless i as one letter ("tatıl" finds "Tatiller", "ISI" finds "ısı").
 */
import { Search, X } from "lucide-react";
import { useId } from "react";
import { IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { MessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import type { AdminGroupId } from "@/lib/permissions";
import type { SetupSection } from "./wave1-sections";

/** Lower-case, Turkish i's unified, diacritics stripped: the one normalisation for the query and the texts. */
export function foldSearchText(text: string): string {
  return text
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** `true` when every word of `query` appears in one of `texts` (word order free, prefix match per word). */
export function matchesSearch(query: string, texts: readonly string[]): boolean {
  const words = foldSearchText(query).split(" ").filter(Boolean);
  if (!words.length) return true;
  const hay = texts.map(foldSearchText).join(" \n ");
  return words.every((w) => hay.includes(w));
}

/** The texts a setup page is found by: title, description, keywords, card titles. */
export function sectionSearchTexts(s: SetupSection, t: (key: MessageKey) => string): string[] {
  return [t(s.labelKey), t(s.descriptionKey), ...(s.keywords ?? []), ...(s.cardAnchors ?? []).map((a) => t(a.labelKey))];
}

/** The six groups with only the rows that match `query` (every row when the query is blank), empty groups dropped. */
export function filterSetupSections(
  groups: readonly { id: AdminGroupId; items: SetupSection[] }[],
  query: string,
  t: (key: MessageKey) => string,
): { id: AdminGroupId; items: SetupSection[] }[] {
  if (!foldSearchText(query)) return [...groups];
  return groups.map((g) => ({ id: g.id, items: g.items.filter((s) => matchesSearch(query, sectionSearchTexts(s, t))) })).filter((g) => g.items.length > 0);
}

export function SetupSearch({ value, onChange, count }: { value: string; onChange: (next: string) => void; count: number }) {
  const { t } = useI18n();
  const id = useId();
  const active = foldSearchText(value).length > 0;
  return (
    <div className="flex flex-col gap-1.5" data-testid="setup-search">
      <label htmlFor={id} className="sr-only">
        {t("crbs.admin.search")}
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-label-3" aria-hidden />
        <Input
          id={id}
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && value) {
              e.preventDefault();
              onChange("");
            }
          }}
          placeholder={t("crbs.admin.search")}
          autoComplete="off"
          enterKeyHint="search"
          spellCheck={false}
          className="pl-9 pr-10 [&::-webkit-search-cancel-button]:hidden"
          aria-describedby={`${id}-hint`}
          data-testid="setup-search-input"
        />
        {active ? (
          <IconButton
            type="button"
            size="sm"
            shape="rect"
            label={t("crbs.admin.searchClear")}
            onClick={() => onChange("")}
            className="absolute top-1/2 right-1 -translate-y-1/2 text-label-2 hover:text-label-1"
            data-testid="setup-search-clear"
          >
            <X aria-hidden />
          </IconButton>
        ) : null}
      </div>
      <p id={`${id}-hint`} className="type-footnote text-label-3 tabular-nums" aria-live="polite" data-testid="setup-search-count">
        {active ? t("crbs.admin.searchCount", { n: count }) : t("crbs.admin.searchHint")}
      </p>
    </div>
  );
}
