/**
 * Pure helpers of Yönetim › Yapay zekâ (docs/design/v3/ai-admin.md): number formats, meter states, provider status,
 * route drafts and their checks, the stacked daily chart's data, the per-user table order, reason / outcome labels.
 * No React here (vitest: ai-model.test.ts).
 */
import { HttpError } from "@/lib/api/client";
import { refusalBody } from "@/lib/api/error-text";
import type { AiErrorDetail, Provider, Route, RouteFeature, RoutesIn, SyncedModel, UsageRow } from "@/lib/api/ai-admin";
import { ROUTE_FEATURES } from "@/lib/api/ai-admin";

const TAG: Record<string, string> = { tr: "tr-TR", en: "en-GB" };
const tag = (locale: string) => TAG[locale] ?? "en-GB";

/** "2,41 Mn" / "2.41M"; full value for `title` / `aria-label` comes from {@link fullNumber}. */
export function compactTokens(n: number, locale: string): string {
  return new Intl.NumberFormat(tag(locale), { notation: "compact", maximumFractionDigits: 2 }).format(n);
}

export function fullNumber(n: number, locale: string): string {
  return new Intl.NumberFormat(tag(locale)).format(n);
}

export function usd(n: number, locale: string): string {
  return new Intl.NumberFormat(tag(locale), { style: "currency", currency: "USD", maximumFractionDigits: n < 1 ? 4 : 2 }).format(n);
}

export function pctText(pct: number | null | undefined, locale: string): string {
  if (pct == null) return "";
  const v = new Intl.NumberFormat(tag(locale), { maximumFractionDigits: 0 }).format(pct);
  return locale === "tr" ? `%${v}` : `${v}%`;
}

export type MeterState = "none" | "ok" | "near" | "at";

/** A meter against a limit: no limit → none; ≥ 100 → at; ≥ soft threshold → near. */
export function meterState(pct: number | null | undefined, soft: number): MeterState {
  if (pct == null) return "none";
  if (pct >= 100) return "at";
  if (pct >= soft) return "near";
  return "ok";
}

/** Fill colour of a meter (same-ramp track; warning at the threshold, danger at 100 %; the word always next to it). */
export function meterFill(state: MeterState): string {
  return state === "at" ? "var(--status-infeasible-fg)" : state === "near" ? "var(--status-warning-fg)" : "var(--seq-4)";
}

export function pctOf(used: number, limit: number): number | null {
  return limit > 0 ? Math.round((1000 * used) / limit) / 10 : null;
}

export type ProviderStatus = "ok" | "noKey" | "error" | "disabled" | "untested";

export function providerStatus(p: Provider): ProviderStatus {
  if (p.config.enabled === false && p.id !== "anthropic") return "disabled";
  if (!p.has_credentials) return "noKey";
  if (p.last_test?.ok === false || p.sync_error) return "error";
  if (p.last_test?.ok) return "ok";
  return "untested";
}

export function providerLabel(p: Pick<Provider, "label_tr" | "label_en">, locale: string): string {
  return locale === "tr" ? p.label_tr : p.label_en;
}

/** Providers a route may pick: usable ones with at least one synced model. */
export function routableProviders(providers: readonly Provider[]): Provider[] {
  return providers.filter((p) => p.usable && p.models.length > 0);
}

export function syncedIds(providers: readonly Provider[], providerId: string | null | undefined): string[] {
  return providers.find((p) => p.id === providerId)?.models.map((m) => m.id) ?? [];
}

export type RouteIssue = "providerUnusable" | "modelNotSynced" | "fallbackSame" | "fallbackIncomplete" | "transferMissing" | "fallbackTransferMissing";

/** Problems the screen shows before saving (the backend re-checks every one). */
export function routeIssues(route: Partial<Route> | null | undefined, providers: readonly Provider[], feature?: string): RouteIssue[] {
  if (!route?.provider) return [];
  const out: RouteIssue[] = [];
  const p = providers.find((x) => x.id === route.provider);
  if (!p?.usable) out.push("providerUnusable");
  if (!route.model || !syncedIds(providers, route.provider).includes(route.model)) out.push("modelNotSynced");
  if (route.fallback_provider || route.fallback_model) {
    if (!route.fallback_provider || !route.fallback_model) out.push("fallbackIncomplete");
    else if (route.fallback_provider === route.provider && route.fallback_model === route.model) out.push("fallbackSame");
    else if (!syncedIds(providers, route.fallback_provider).includes(route.fallback_model)) out.push("modelNotSynced");
  }
  if (feature && p && !p.transfer_ok) out.push("transferMissing");
  const fallback = route.fallback_provider && route.fallback_provider !== route.provider ? providers.find((x) => x.id === route.fallback_provider) : undefined;
  if (feature && fallback && !fallback.transfer_ok) out.push("fallbackTransferMissing");
  return [...new Set(out)];
}

const ROUTE_FIELDS = ["provider", "model", "effort", "temperature", "max_tokens", "timeout_s", "max_tool_rounds", "fallback_provider", "fallback_model"] as const;

function cleanRoute(r: Partial<Route> | null | undefined): Partial<Route> | null {
  if (!r?.provider || !r.model) return null;
  const out: Record<string, unknown> = {};
  for (const k of ROUTE_FIELDS) {
    const v = r[k];
    if (v !== null && v !== undefined && v !== "") out[k] = v;
  }
  return out as Partial<Route>;
}

/** Draft (default + per feature, `null` = follow the default) → the `PUT /ai/admin/routes` body. */
export function routesBody(def: Partial<Route> | null, features: Partial<Record<RouteFeature, Partial<Route> | null>>): RoutesIn {
  const out: RoutesIn = { default: cleanRoute(def), features: {} };
  for (const f of ROUTE_FEATURES) {
    const r = cleanRoute(features[f]);
    if (r) out.features[f] = r;
  }
  return out;
}

/**
 * Stacked chart series (charts.md §4 row 1: "≤ 5 + Diğer"; F-CH-4): the five features with the most tokens in the
 * range are named, every other one folds into "other" (Diğer). The named ones are listed in a fixed feature order
 * and keep their own colour (chat = cat-1, rules = cat-2, …); a feature without one takes the first categorical
 * colour that no shown series holds. Before, only these five had a series and any other feature (booking_nl,
 * voice_stt, guard) went to Diğer even when fewer than five were in use.
 */
export const MAX_NAMED_SERIES = 5;
export const OTHER_SERIES = "other";
/** the fixed order (also the colour order of the first five) */
export const CHART_SERIES = ["chat", "rules", "intake", "explain", "vision", "booking_nl", "voice_stt", "guard"] as const;
export type ChartSeries = string;
const CAT_COLORS = ["var(--cat-1)", "var(--cat-2)", "var(--cat-3)", "var(--cat-4)", "var(--cat-5)"] as const;
export const SERIES_COLOR: Record<string, string> = {
  chat: CAT_COLORS[0],
  rules: CAT_COLORS[1],
  intake: CAT_COLORS[2],
  explain: CAT_COLORS[3],
  vision: CAT_COLORS[4],
  [OTHER_SERIES]: "var(--label-3)",
};

/** a stable rank: the fixed order first, then any other feature by name */
function featureRank(feature: string): [number, string] {
  const i = (CHART_SERIES as readonly string[]).indexOf(feature);
  return [i < 0 ? CHART_SERIES.length : i, feature];
}
const byFeatureOrder = (a: string, b: string) => {
  const [ra, na] = featureRank(a);
  const [rb, nb] = featureRank(b);
  return ra - rb || na.localeCompare(nb);
};

/** `day`, `label`, `total`, `other` and one number per feature seen in the range */
export type DayPoint = { day: string; label: string; total: number; other: number; [feature: string]: string | number };

const NOT_SERIES = new Set(["day", "label", "total"]);
const num = (v: unknown) => (typeof v === "number" ? v : 0);

/** `GET /ai/admin/usage?group=day` rows → one point per day with every feature in the range (0 when absent). */
export function dayChartData(rows: readonly UsageRow[], locale: string, lastDays?: number): DayPoint[] {
  const fmt = new Intl.DateTimeFormat(tag(locale), { day: "numeric", month: "short", timeZone: "UTC" });
  const picked = lastDays ? rows.slice(-lastDays) : rows;
  const features = new Set<string>();
  for (const r of picked) for (const f of Object.keys(r.features ?? {})) if (!NOT_SERIES.has(f)) features.add(f);
  return picked.map((r) => {
    const day = String(r.key ?? "");
    const p: DayPoint = { day, label: day ? fmt.format(new Date(`${day}T00:00:00Z`)) : "", total: r.tokens, other: 0 };
    for (const f of features) p[f] = 0;
    for (const [feature, n] of Object.entries(r.features ?? {})) if (!NOT_SERIES.has(feature)) p[feature] = num(p[feature]) + n;
    return p;
  });
}

/** every feature key of the points (not day/label/total/other) */
function featureKeys(points: readonly DayPoint[]): string[] {
  const keys = new Set<string>();
  for (const p of points) for (const k of Object.keys(p)) if (!NOT_SERIES.has(k) && k !== OTHER_SERIES) keys.add(k);
  return [...keys];
}

/** The chart's series: the (up to) five busiest features in the fixed order, then "other" when anything is left. */
export function activeSeries(points: readonly DayPoint[]): ChartSeries[] {
  const sums = featureKeys(points)
    .map((f) => ({ f, v: points.reduce((a, p) => a + num(p[f]), 0) }))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v || byFeatureOrder(a.f, b.f));
  const named = sums.slice(0, MAX_NAMED_SERIES).map((x) => x.f).sort(byFeatureOrder);
  const rest = sums.slice(MAX_NAMED_SERIES).reduce((a, x) => a + x.v, 0) + points.reduce((a, p) => a + num(p[OTHER_SERIES]), 0);
  return rest > 0 ? [...named, OTHER_SERIES] : named;
}

/** Points with every feature outside `series` summed into "other" (what the chart, the table and the CSV show). */
export function foldOther(points: readonly DayPoint[], series: readonly ChartSeries[]): DayPoint[] {
  const keep = new Set(series);
  return points.map((p) => {
    const out: DayPoint = { day: p.day, label: p.label, total: p.total, other: num(p[OTHER_SERIES]) };
    for (const k of Object.keys(p)) {
      if (NOT_SERIES.has(k) || k === OTHER_SERIES) continue;
      if (keep.has(k)) out[k] = num(p[k]);
      else out.other += num(p[k]);
    }
    return out;
  });
}

/** The share of a user's monthly (else daily) limit used this period; null without a limit. */
export function userPct(row: UsageRow): number | null {
  const lim = row.limits;
  if (!lim || lim.blocked) return null;
  if (lim.monthly > 0) return pctOf(row.tokens, lim.monthly);
  if (lim.daily > 0) return pctOf(row.tokens, lim.daily);
  return null;
}

/** Users table: search on name / e-mail, sorted by share of limit (then tokens), descending. */
export function sortUsers(rows: readonly UsageRow[], q: string): UsageRow[] {
  const needle = q.trim().toLocaleLowerCase("tr");
  const filtered = needle ? rows.filter((r) => `${r.label ?? ""} ${r.email ?? ""}`.toLocaleLowerCase("tr").includes(needle)) : [...rows];
  return filtered.sort((a, b) => (userPct(b) ?? -1) - (userPct(a) ?? -1) || b.tokens - a.tokens);
}

/** Known reason codes have their own label key (`aiAdmin.reason.<code>`); others show the code's family. */
export const REASONS = [
  "out_of_scope_code",
  "out_of_scope_translation",
  "out_of_scope_writing",
  "out_of_scope_general",
  "input_too_long",
  "code_like_input",
  "prompt_injection_override",
  "prompt_injection_roleplay",
  "prompt_injection_exfiltration",
  "prompt_injection_tool_smuggling",
  "prompt_injection_encoded",
  "prompt_injection_addressed",
  "model_scope_check",
  "rate_limited",
  "too_many_concurrent",
  "tool_rounds_exceeded",
  "output_unexpected_tool",
  "output_invalid_json",
  "ai_limit_reached",
  "ai_user_blocked",
  "ai_budget_exceeded",
  "ai_transfer_basis_missing",
  "provider_error",
  "provider_refusal",
  "provider_unsupported",
] as const;
export type Reason = (typeof REASONS)[number];

export function reasonOf(code: string | null | undefined): Reason | "other" {
  return code && (REASONS as readonly string[]).includes(code) ? (code as Reason) : "other";
}

export const OUTCOMES = ["ok", "refused_by_guardrail", "provider_error", "limit_reached"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export function outcomeOf(o: string): Outcome {
  return (OUTCOMES as readonly string[]).includes(o) ? (o as Outcome) : "provider_error";
}

/** The backend's `{code, message_tr, message_en, errors}` from a failed request, out of FastAPI's `{detail: …}` (#250). */
export function errorDetail(e: unknown): AiErrorDetail | null {
  return refusalBody(e) as AiErrorDetail | null;
}

export function errorMessage(e: unknown, locale: string, fallback: string): string {
  const d = errorDetail(e);
  const text = locale === "tr" ? d?.message_tr : d?.message_en;
  if (text) return text;
  if (locale === "tr") return e instanceof HttpError ? (e.messageTr ?? fallback) : fallback;
  return e instanceof HttpError && e.message && !/^\d{3}\b/.test(e.message) ? e.message : fallback;
}

/** The day the daily / monthly limit resets (Europe/Istanbul): tomorrow, or the 1st of next month. */
export function resetDate(kind: "day" | "month", locale: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(now).split("-").map(Number);
  const [y, m, d] = parts as [number, number, number];
  const next = kind === "day" ? new Date(Date.UTC(y, m - 1, d + 1)) : new Date(Date.UTC(y, m, 1));
  return new Intl.DateTimeFormat(tag(locale), { day: "numeric", month: "long", timeZone: "UTC" }).format(next);
}

/** `Number(input)` for budget fields: empty → 0 (no limit), negative / NaN → null (invalid). */
export function parseLimit(raw: string): number | null {
  const t = raw.trim().replace(/[.\s]/g, "");
  if (!t) return 0;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

/**
 * A role's or a person's own limit (#255). The field is empty when the default applies, "0" when the person is blocked
 * and holds {@link NO_LIMIT} when there is no limit whatever the default says; the API says the same with a missing
 * key, 0 and `null` (`limits_version` 2).
 */
export const NO_LIMIT = "none";
export const LIMITS_VERSION = 2;

export function ownLimitText(v: number | null | undefined, unit = 1): string {
  if (v === undefined) return "";
  if (v === null) return NO_LIMIT;
  return String(v > 0 ? Math.max(1, Math.round(v / unit)) : 0);
}
/** The API value of {@link ownLimitText}'s field; "invalid" for anything but a whole number of 0 or more. */
export function ownLimit(text: string, unit = 1): number | null | undefined | "invalid" {
  if (text === NO_LIMIT) return null;
  if (!text.trim()) return undefined;
  const n = parseLimit(text);
  return n === null ? "invalid" : n * unit;
}

/** A general limit or budget: empty = no limit (the API's 0). A typed 0 is refused: it reads like "block everybody". */
export function generalLimitText(v: number | undefined, unit = 1): string {
  return v ? ownLimitText(v, unit) : "";
}
export function generalLimit(text: string, unit = 1): number | "invalid" | "zero" {
  if (!text.trim()) return 0;
  const n = parseLimit(text);
  return n === null ? "invalid" : n === 0 ? "zero" : n * unit;
}

/* ------------------------------------------------------------------ voice (VO-07) */

export type SpeechKind = "stt" | "tts";

/** A synced model that can do `kind`: its synced modalities when the backend sent them, else its id
 *  (`*transcribe*`, `whisper*` for speech-to-text; `*tts*` for read-aloud). */
export function isSpeechModel(m: Pick<SyncedModel, "id" | "modalities">, kind: SpeechKind = "stt"): boolean {
  if (m.modalities?.length) return m.modalities.includes(kind);
  return kind === "stt" ? /transcribe|whisper/i.test(m.id) : /(^|[-_])tts([-_]|$)/i.test(m.id);
}

/** Whether a provider says it can do `kind` (providers from a backend without capabilities: judged by models). */
export function providerCan(p: Pick<Provider, "capabilities" | "models">, kind: SpeechKind = "stt"): boolean {
  if (p.capabilities?.length) return p.capabilities.includes(kind);
  return (p.models ?? []).some((m) => isSpeechModel(m, kind));
}

/** The providers a speech route may use, each with only its speech-capable models. */
export function speechProviders(providers: readonly Provider[], kind: SpeechKind = "stt"): Provider[] {
  return providers.filter((p) => providerCan(p, kind)).map((p) => ({ ...p, models: p.models.filter((m) => isSpeechModel(m, kind)) }));
}

/** The providers a text route may use, each without its speech-only models (VO-B: text rows offer text models). */
export function textProviders(providers: readonly Provider[]): Provider[] {
  return providers
    .filter((p) => !p.capabilities?.length || p.capabilities.includes("text"))
    .map((p) => ({ ...p, models: (p.models ?? []).filter((m) => !m.modalities?.length || m.modalities.includes("text")) }));
}

/** The first speech-capable synced model of a provider (what its voice test transcribes with). */
export function firstSpeechModel(p: Provider, kind: SpeechKind = "stt"): string | null {
  if (!providerCan(p, kind)) return null;
  return p.models.find((m) => isSpeechModel(m, kind))?.id ?? null;
}

/** Audio minutes per day from `GET /ai/admin/usage?group=day` rows (rows without audio are left out). */
export function audioDays(rows: readonly UsageRow[], locale: string): { day: string; label: string; minutes: number }[] {
  const fmt = new Intl.DateTimeFormat(tag(locale), { day: "numeric", month: "short", timeZone: "UTC" });
  return rows
    .filter((r) => (r.audio_minutes ?? 0) > 0)
    .map((r) => {
      const day = String(r.key ?? "");
      return { day, label: day ? fmt.format(new Date(`${day}T00:00:00Z`)) : "", minutes: Math.round((r.audio_minutes ?? 0) * 10) / 10 };
    });
}

// ── CH-05 (docs/design/v3/charts.md §4 row 1): helpers for "Günlük token kullanımı" on the shared ChartCard ──────

/** Legend entries for the active series, in the fixed order; the colour follows the feature, not the position. */
export function dailyLegend(series: readonly ChartSeries[], label: (s: ChartSeries) => string): { key: ChartSeries; label: string; color: string }[] {
  const ordered = [...series].filter((s) => s !== OTHER_SERIES).sort(byFeatureOrder);
  const taken = new Set(ordered.map((s) => SERIES_COLOR[s]).filter(Boolean));
  const free = CAT_COLORS.filter((c) => !taken.has(c));
  const out = ordered.map((s) => ({ key: s, label: label(s), color: SERIES_COLOR[s] ?? free.shift() ?? SERIES_COLOR[OTHER_SERIES]! }));
  return series.includes(OTHER_SERIES) ? [...out, { key: OTHER_SERIES, label: label(OTHER_SERIES), color: SERIES_COLOR[OTHER_SERIES]! }] : out;
}

/**
 * Phones (charts.md §7): days → weekly sums, 7-day blocks counted back from the latest day (so the current, unfinished
 * week is the last column). `day` is the block's first ISO day; `label(from, to)` names the block.
 */
export function foldWeeks(points: readonly DayPoint[], label: (from: string, to: string) => string): DayPoint[] {
  const out: DayPoint[] = [];
  for (let end = points.length; end > 0; end -= 7) {
    const block = points.slice(Math.max(0, end - 7), end);
    const p: DayPoint = { day: block[0]!.day, label: label(block[0]!.day, block.at(-1)!.day), total: 0, other: 0 };
    for (const d of block) {
      p.total += d.total;
      for (const [k, v] of Object.entries(d)) if (!NOT_SERIES.has(k)) p[k] = num(p[k]) + num(v);
    }
    out.unshift(p);
  }
  return out;
}

/** The last point is today in Europe/Istanbul (the day is not over: hatched, and said in the summary). */
export function lastIsToday(points: readonly DayPoint[], now: Date = new Date()): boolean {
  const last = points.at(-1);
  if (!last) return false;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return last.day === today;
}
