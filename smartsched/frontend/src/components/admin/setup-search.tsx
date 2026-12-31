"use client";
/**
 * "Ayarlarda ara" on the /admin index (docs/design/v3/ia-simplify-2026-12.md §3.3, §4.2; Stripe and incident.io
 * settings-overview pattern). One field above the six sections; it filters the page rows in place, with no
 * animation (palette rule). ⌘K keeps the global search. Matching is diacritics-insensitive and treats the Turkish
 * dotted / dotless i as one letter ("tatıl" finds "Tatiller", "ISI" finds "ısı"). The index covers the pages and
 * the controls inside them (`SetupSection.cards`, FLT R2 #41): a row found through a card opens the card.
 */
import { Search, X } from "lucide-react";
import { useId } from "react";
import { IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { MessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import type { AdminGroupId } from "@/lib/permissions";
import type { SetupCard, SetupSection } from "./wave1-sections";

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

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** a word of the query starts a word of the text (letters and digits; "e-posta" has two words, so "posta" finds it) */
const wordStart = (hay: string, w: string) => new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(w)}`, "u").test(hay);

/**
 * `true` when every word of `query` starts a word in one of `texts` (word order free, prefix match per word).
 * FLT R2 #41: a word start, not any substring: "ai" is not inside "mail", "dil" not inside "bildirim".
 */
export function matchesSearch(query: string, texts: readonly string[]): boolean {
  const words = foldSearchText(query).split(" ").filter(Boolean);
  if (!words.length) return true;
  const hay = texts.map(foldSearchText).join(" \n ");
  return words.every((w) => wordStart(hay, w));
}

/** The texts a card is found by: its title and its keywords. */
const cardSearchTexts = (c: SetupCard, t: (key: MessageKey) => string): string[] => [t(c.labelKey), ...(c.keywords ?? [])];

/** The texts a setup page is found by: title, description, keywords, the titles and keywords of its cards. */
export function sectionSearchTexts(s: SetupSection, t: (key: MessageKey) => string): string[] {
  return [t(s.labelKey), t(s.descriptionKey), ...(s.keywords ?? []), ...(s.cards ?? []).flatMap((c) => cardSearchTexts(c, t))];
}

/** A row of the filtered index: the page, or the page at one of its cards (`card` set, `href` and the sub-line are the card's). */
export type SetupSearchRow = SetupSection & { card?: SetupCard };

/**
 * How well `query` fits a page: 4 the title starts with it, 3 the title holds every word, 2 the page's keywords or one
 * of its cards, 1 the description only, 0 no match. Sections and rows are ordered by it while searching, so
 * "denetim" lists Denetim kaydı before Erişim denetimi and "yedek" Operasyon before the LDAP blurb's "yedekli".
 */
export function sectionSearchScore(s: SetupSection, query: string, t: (key: MessageKey) => string): { score: number; card?: SetupCard } {
  const q = foldSearchText(query);
  const title = foldSearchText(t(s.labelKey));
  if (title.startsWith(q)) return { score: 4 };
  if (matchesSearch(query, [title])) return { score: 3 };
  if (matchesSearch(query, [title, ...(s.keywords ?? [])])) return { score: 2 };
  const card = (s.cards ?? []).find((c) => matchesSearch(query, cardSearchTexts(c, t)));
  if (card) return { score: 2, card };
  if (matchesSearch(query, sectionSearchTexts(s, t))) return { score: 1 };
  return { score: 0 };
}

/**
 * The six groups with only the rows that match `query` (every row when the query is blank), empty groups dropped.
 * While searching, a page found only through a card becomes the card's row (FLT R2 #41: "onay modu" opens
 * Kurum ayarları at the approval mode and reads the card's title under the page's), and the groups and rows are
 * ordered by their best match.
 */
export function filterSetupSections(
  groups: readonly { id: AdminGroupId; items: SetupSection[] }[],
  query: string,
  t: (key: MessageKey) => string,
): { id: AdminGroupId; items: SetupSearchRow[] }[] {
  if (!foldSearchText(query)) return groups.map((g) => ({ id: g.id, items: [...g.items] }));
  return groups
    .map((g) => {
      const scored = g.items
        .map((s) => ({ s, ...sectionSearchScore(s, query, t) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score);
      const items: SetupSearchRow[] = scored.map(({ s, card }) => (card ? { ...s, href: card.href, descriptionKey: card.labelKey, card } : s));
      return { id: g.id, items, best: scored[0]?.score ?? 0 };
    })
    .filter((g) => g.items.length > 0)
    .sort((a, b) => b.best - a.best)
    .map(({ id, items }) => ({ id, items }));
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
