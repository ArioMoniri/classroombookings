import type EnMessages from "../../../messages/en.json";

/**
 * Turkish and English, the two fully translated languages (product-owner decision 2026-10-15, ROADMAP P18-LANG;
 * docs/CRBS_PARITY.md §6 "Languages"). The 12 other classroombookings languages had about 36 of 2,743 strings,
 * so they are no longer offered: `smartsched/backend/tools/crbs_lang_import.py` still generates their message
 * files (`messages/<code>.json`), but the app does not ship them. Codes are lower case, the same in the cookie,
 * the profile (`PUT /auth/profile`), the org settings and `GET /org/i18n`. A user or an organisation whose
 * stored language is another code (an older SmartSched, a CRBS import) keeps it and is shown English
 * ({@link displayLocale}); an organisation can still override any text (Admin → Settings → Translations,
 * overlaid at runtime by the provider).
 */
export const LOCALES = ["tr", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "tr";
export const LOCALE_COOKIE = "NEXT_LOCALE";
/** the backend's default `languages` org setting (what the picker offers before `GET /org/i18n` answers) */
export const DEFAULT_ENABLED: readonly Locale[] = ["tr", "en"];

type Messages = typeof EnMessages;
type DeepPartial<T> = { [K in keyof T]?: T[K] extends string ? string : DeepPartial<T[K]> };

type Leaves<T, Prefix extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : Leaves<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

export type MessageKey = Leaves<Messages>;

/**
 * F-CH-1 (fix-c-2026-10-18): one chunk per language, fetched when it is first needed (the provider loads the
 * active one before its first render and the other one before a switch). Both were static imports before, so
 * every route's first load carried ~250 kB gz of texts in the root layout chunk. The server registers both at
 * once (`./server`); tests load both in `src/test/setup.ts`.
 */
const dictionaries: Partial<Record<Locale, DeepPartial<Messages>>> = {};

/** the per-language chunks (called through the object so tests can observe them) */
export const messageLoaders: Record<Locale, () => Promise<unknown>> = {
  tr: () => import("../../../messages/tr.json"),
  en: () => import("../../../messages/en.json"),
};

/** a promise React's `use()` reads synchronously once settled (`status`), so a loaded language never suspends */
type Loading = Promise<void> & { status?: "pending" | "fulfilled"; value?: undefined };
const loading: Partial<Record<Locale, Loading>> = {};
const listeners = new Set<() => void>();
let version = 0;

function settled(): Loading {
  const p = Promise.resolve() as Loading;
  p.status = "fulfilled";
  return p;
}

/** Puts a language's texts in place (the server's static copy, a loaded chunk) and tells subscribers. */
export function registerMessages(locale: Locale, dict: DeepPartial<Messages>): void {
  dictionaries[locale] = dict;
  // a request under way keeps its promise: React replays the suspended provider when it settles, and another promise from
  // `use()` in that replay is the "suspended by an uncached promise" error (glisse sprint, seen on the phone's /bookings)
  const inFlight = loading[locale];
  if (inFlight) inFlight.status = "fulfilled";
  else loading[locale] = settled();
  version++;
  listeners.forEach((l) => l());
}

export function hasMessages(locale: Locale): boolean {
  return dictionaries[locale] !== undefined;
}

/**
 * Fetches a language's texts once (the same promise while it loads). It never rejects: a failed chunk leaves the
 * language unloaded (texts read as their keys) and the next call tries again.
 */
export function loadMessages(locale: Locale): Promise<void> {
  const have = loading[locale];
  if (have) return have;
  const p = messageLoaders[locale]()
    .then((mod) => {
      const m = mod as { default?: DeepPartial<Messages> } & DeepPartial<Messages>;
      registerMessages(locale, (m.default ?? m) as DeepPartial<Messages>);
    })
    .catch(() => {
      delete loading[locale];
    })
    .finally(() => {
      p.status = "fulfilled";
    }) as Loading;
  p.status = "pending";
  loading[locale] = p;
  return p;
}

/** `useSyncExternalStore` pair: changes whenever a language's texts arrive */
export function subscribeMessages(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export const messagesVersion = (): number => version;

export interface LocaleInfo {
  /** endonym: the language's name in itself */
  name: string;
  /** BCP 47 tag for Intl (numbers, plural rules) */
  tag: string;
}

export const LOCALE_INFO: Record<Locale, LocaleInfo> = {
  tr: { name: "Türkçe", tag: "tr" },
  en: { name: "English", tag: "en-GB" },
};

export function isLocale(value: string | undefined | null): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** `TR`, ` en ` → an offered code; anything else (also the 12 CRBS codes such as `de`) → null */
export function normalizeLocale(value: string | undefined | null): Locale | null {
  if (!value) return null;
  const v = value.trim().toLowerCase().replace(/_/g, "-");
  return isLocale(v) ? v : null;
}

/**
 * The language a stored value is shown in: `tr` / `en` as they are; any other non-empty code (a legacy CRBS
 * language such as `de`, kept in the profile or the org settings) is English; empty → null (use the default).
 * Mirrors the backend's `bookings_i18n.display_language`.
 */
export function displayLocale(value: string | undefined | null): Locale | null {
  if (!value || !value.trim()) return null;
  return normalizeLocale(value) ?? "en";
}

/** BCP 47 tag of a locale for `Intl`. English is British: "en" alone is American to Intl and writes the month first. */
export function intlLocale(locale: string): string {
  return LOCALE_INFO[locale as Locale]?.tag ?? locale;
}

function lookup(dict: DeepPartial<Messages> | Messages, key: string): string | undefined {
  let node: unknown = dict;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" ? node : undefined;
}

export type Vars = Record<string, string | number>;

/**
 * Admin translation overrides of one language, flattened to full message keys (`crbs.bookings.title` → text).
 * They come from `GET /org/i18n` (CRBS `lang` table, edited in /admin/settings) and win over the shipped
 * messages at runtime, so an override needs no rebuild.
 */
export type MessageOverrides = Readonly<Record<string, string>>;

/**
 * `GET /org/i18n` `messages` (set → key → text) → overrides for this frontend. The set is the first segment
 * of the message key and the key is the rest (`crbs` + `bookings.title`), as the admin editor explains.
 * Only keys this frontend ships are kept (the bundle also carries the backend's own sets, e.g. the e-mail
 * texts), and an empty text means "no override" so a cleared row falls back to the shipped string.
 */
export function overridesFromBundle(messages: Readonly<Record<string, Readonly<Record<string, string>>>> | null | undefined): MessageOverrides {
  const out: Record<string, string> = {};
  if (!messages) return out;
  for (const [set, keys] of Object.entries(messages)) {
    const prefix = set.trim();
    if (!prefix || !keys) continue;
    for (const [key, text] of Object.entries(keys)) {
      const k = key.trim();
      if (!k || typeof text !== "string" || text.trim() === "") continue;
      const full = `${prefix}.${k}`;
      if (!LOCALES.some((l) => {
        const d = dictionaries[l];
        return d !== undefined && lookup(d, full) !== undefined;
      }))
        continue;
      out[full] = text;
    }
  }
  return out;
}

const pluralRules = new Map<Locale, Intl.PluralRules>();

/** CLDR plural category of `n` in the locale (`one`, `few`, `many`, `other`, … Welsh has six). */
export function pluralCategory(locale: Locale, n: number): Intl.LDMLPluralRule {
  let rules = pluralRules.get(locale);
  if (!rules) {
    rules = new Intl.PluralRules(intlLocale(locale));
    pluralRules.set(locale, rules);
  }
  return rules.select(n);
}

/** index after the `}` that closes the `{` at `open` (or -1) */
function closing(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) return i + 1;
  }
  return -1;
}

/**
 * ICU-style plurals in a message (`{n, plural, =0 {none} one {# room} other {# rooms}}`), chosen with the
 * locale's CLDR rules; `#` is the number in the locale's format. They let translators and organisation
 * overrides write correct plurals.
 */
function formatPlurals(raw: string, vars: Vars, locale: Locale): string {
  const head = /\{(\w+),\s*plural,/g;
  let out = "";
  let last = 0;
  for (let m = head.exec(raw); m; m = head.exec(raw)) {
    const end = closing(raw, m.index);
    if (end < 0) break;
    const name = m[1]!;
    const value = Number(vars[name]);
    if (!(name in vars) || Number.isNaN(value)) continue;
    const body = raw.slice(m.index + m[0].length, end - 1);
    const forms = new Map<string, string>();
    const sel = /\s*(=\d+|zero|one|two|few|many|other)\s*\{/g;
    for (let s = sel.exec(body); s; s = sel.exec(body)) {
      const open = s.index + s[0].length - 1;
      const stop = closing(body, open);
      if (stop < 0) break;
      forms.set(s[1]!, body.slice(open + 1, stop - 1));
      sel.lastIndex = stop;
    }
    const form = forms.get(`=${value}`) ?? forms.get(pluralCategory(locale, value)) ?? forms.get("other") ?? "";
    out += raw.slice(last, m.index) + form.replace(/#/g, formatNumber(locale, value));
    last = end;
    head.lastIndex = end;
  }
  return out + raw.slice(last);
}

/**
 * English after a count of one: "1 class", not "1 classes". Most messages hold the plural only, so the noun that follows
 * a placeholder worth 1 (with up to two words between: "1 free room") loses its plural, and "are/have/were" right after it
 * follow. Messages with an explicit `plural` keep what they say.
 */
const COUNTED =
  "rooms|classes|bookings|requests|people|periods|days|dates|weeks|files|rows|items|events|sections|changes|exams|courses|records|matches|results|seats|students|places|groups|rules|users|accounts|entries|warnings|conflicts|errors|minutes|hours|programmes|departments|holidays|sessions|terms|times|runs|reasons|wishes|notes|decisions|links|devices|invitations|filters|messages|buildings|permissions|placements|blocks|duties|deliveries|cohorts|instructors|cells|tables|blockers|signatures|meetings|gaps|lines|issues|slots|attempts";
const COUNT_ONE = new RegExp(`(?<![/\\w,.}]|\\ball )\\{(\\w+)\\}( (?:(?!(?:of|and|or|in|on|at|by|for|from|to|per|than|with|without|the|a|your|is|are|has|have) )[a-z-]+ ){0,2})(${COUNTED})\\b((?:(?: still| already)? (?:are|have|were|keep|need|stay|ask|get|do|change)\\b)?)`, "g");
const VERB: Record<string, string> = { are: "is", have: "has", were: "was", do: "does" };

export function singularNoun(noun: string): string {
  if (noun === "people") return "person";
  if (noun.endsWith("ies")) return `${noun.slice(0, -3)}y`;
  return /(?:ss|ch|sh)es$/.test(noun) ? noun.slice(0, -2) : noun.slice(0, -1);
}

function countOfOne(raw: string, vars: Vars): string {
  if (!Object.values(vars).some((v) => v === 1 || v === "1")) return raw;
  return raw.replace(COUNT_ONE, (all, name: string, between: string, noun: string, tail: string, at: number) => {
    if (String(vars[name]) !== "1") return all;
    // the verb belongs to the count only where the count opens the sentence ("the last {n} days are deleted" does not)
    const opens = /(?:^|[.;:(·] |^\+|The )$/.test(raw.slice(0, at));
    const verb = opens ? tail.replace(/[a-z]+$/, (w) => (/^(?:still|already)$/.test(w) ? w : (VERB[w] ?? `${w}s`))) : tail;
    return `{${name}}${between}${singularNoun(noun)}${verb}`;
  });
}

export function translate(locale: Locale, key: MessageKey, vars?: Vars, overrides?: MessageOverrides): string {
  const own = overrides && Object.hasOwn(overrides, key) ? overrides[key] : undefined;
  // per key: the override, the locale's own text, English, the key itself
  const mine = dictionaries[locale];
  const en = dictionaries.en;
  const raw = own ?? (mine && lookup(mine, key)) ?? (en && lookup(en, key)) ?? key;
  if (!vars) return raw;
  const text = raw.includes(", plural,") ? formatPlurals(raw, vars, locale) : locale === "en" ? countOfOne(raw, vars) : raw;
  return text.replace(/\{(\w+)\}/g, (_, name: string) => (name in vars ? String(vars[name]) : `{${name}}`));
}

export function formatNumber(locale: Locale, n: number, opts?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(intlLocale(locale), opts).format(n);
}

/** Turkish-aware upper-casing for codes (i → İ). */
export function upperCode(text: string, locale: Locale): string {
  return text.toLocaleUpperCase(locale === "tr" ? "tr-TR" : "en-US");
}

/** The side of a Turkish/English text pair (`{ tr, en }` from the solver, studio and diagnosis APIs) to show. */
export function pairLang(locale: Locale): "tr" | "en" {
  return locale === "tr" ? "tr" : "en";
}
