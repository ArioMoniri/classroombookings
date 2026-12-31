"use client";
/**
 * W3-AI gateway administration (`app/api/v1/ai_admin.py`). Administrators with `planning.admin` or
 * `setup.settings`:
 * - `GET /ai/admin/providers` — one entry per provider: `keys` (`{set, masked}`; a key is never returned), `config`
 *   (`base_url` / `region` / `project_id`, `enabled`), `models` (synced, with `fetched_at`, `sync_error`),
 *   `last_test`, the KVKK `transfer` record and `transfer_ok`, `local` (a loopback / private base URL).
 * - `PUT /ai/admin/providers/{p}` `{api_key?, aws_access_key_id?, aws_secret_access_key?, clear?[], base_url?, region?,
 *   project_id?, enabled?, transfer?}` (422 `invalid_key | invalid_url | unknown_field | invalid_mechanism`).
 * - `POST /ai/admin/providers/{p}/sync` (409 `no_credentials`) → `{ok, fetched_at, models, error}`.
 * - `POST /ai/admin/providers/{p}/test {model?}` → `{ok, detail, model, at}` (a few-token real call, metered as `test`).
 * - `GET/PUT /ai/admin/routes` — `{default, features: {rules|chat|intake|vision|explain|booking_nl|voice_stt: Route|null}}`; the
 *   answer adds `effective` (the route each feature uses, with `source` feature/default/legacy and `caps`); 422
 *   `invalid_routes` with `errors[] {route, field, code, message_tr, message_en}` (`model_not_synced` …).
 * - `GET /ai/admin/usage?group=day|user|feature|model|provider|outcome&start&end&q` → `{rows}`;
 *   `GET /ai/admin/usage/summary` → `{org, by_feature, feature_labels}`; `GET /ai/admin/refusals`.
 * - `GET/PUT /ai/admin/limits`, `POST /ai/admin/limits/topup {tokens, cost_usd, reason}`.
 * - `GET/PUT /ai/admin/guardrails`, `POST /ai/admin/guardrails/check {text, feature, surface}` (dry run),
 *   `POST /ai/admin/redteam` (the shipped corpus through the guard).
 * Every signed-in user: `GET /ai/me/usage` (own usage, limits, banner `state`) and `GET /ai/me/destination?feature=`
 * → `{feature, primary, fallback}` (provider and recorded region of the AI notice; both null = no AI configured).
 */
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { request } from "./client";

const s = { silent: true } as const;

/** The text features: their rows offer text models, and the guard bench checks prompts for them. */
export const TEXT_FEATURES = ["rules", "chat", "intake", "vision", "explain", "booking_nl"] as const;
export type TextFeature = (typeof TEXT_FEATURES)[number];
/** Voice (VO-04): speech-to-text has its own route and never follows the text default (source `none` until set).
 *  `voice_tts` (read aloud) joins when VO-13 ships. */
export const VOICE_FEATURES = ["voice_stt"] as const;
export type VoiceFeature = (typeof VOICE_FEATURES)[number];
/** Every AI feature with a route on Modeller (`PUT /ai/admin/routes`): the text features, then voice. */
export const AI_FEATURES = [...TEXT_FEATURES, ...VOICE_FEATURES] as const;
export type AiFeature = (typeof AI_FEATURES)[number];
/** Kept for callers of the older name. */
export const ROUTE_FEATURES = AI_FEATURES;
export type RouteFeature = AiFeature;
export function isVoiceFeature(f: string): f is VoiceFeature {
  return (VOICE_FEATURES as readonly string[]).includes(f);
}
/** What a provider can do (VO-01 `ProviderSpec.capabilities`) and what a synced model takes (`ModelInfo.modalities`). */
export const CAPABILITIES = ["text", "stt", "tts", "audio_native"] as const;
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;

const KeyState = z.object({ set: z.boolean(), masked: z.string().nullish() });
export const SyncedModel = z.object({
  id: z.string(),
  display_name: z.string().nullish(),
  context_window: z.number().nullish(),
  max_output: z.number().nullish(),
  price_in: z.number().nullish(),
  price_out: z.number().nullish(),
  created_at: z.string().nullish(),
  /** VO-01: `["text"]`, `["stt"]`, `["text","stt"]` or `["tts"]`; absent on a backend without voice */
  modalities: z.array(z.string()).optional(),
});
export type SyncedModel = z.infer<typeof SyncedModel>;
export const Transfer = z.object({
  region: z.string().nullish(),
  /** zero data retention: yes / no; absent = not answered */
  zdr: z.boolean().nullish(),
  retention: z.string().nullish(),
  kvkk_mechanism: z.string().nullish(),
  contract_date: z.string().nullish(),
  notification_date: z.string().nullish(),
  note: z.string().nullish(),
  recorded_at: z.string().nullish(),
  processes_voice: z.boolean().nullish(),
  audio_retention: z.string().nullish(),
});
export type Transfer = z.infer<typeof Transfer>;
export const TestResult = z.object({ ok: z.boolean(), detail: z.string().default(""), model: z.string().nullish(), at: z.string().nullish(), transcript_preview: z.string().nullish() });
export type TestResult = z.infer<typeof TestResult>;
export const Provider = z.object({
  id: z.string(),
  label_tr: z.string(),
  label_en: z.string(),
  secrets: z.array(z.string()),
  config: z.record(z.string(), z.unknown()).default({}),
  config_fields: z.array(z.string()).default([]),
  keyless: z.boolean().default(false),
  default_base_url: z.string().nullish(),
  keys: z.record(z.string(), KeyState).default({}),
  has_credentials: z.boolean(),
  usable: z.boolean(),
  models: z.array(SyncedModel).default([]),
  fetched_at: z.string().nullish(),
  sync_error: z.string().nullish(),
  last_test: TestResult.partial().default({}),
  transfer: Transfer.default({}),
  transfer_ok: z.boolean(),
  /** the register fields still open (W3E-04); absent on an older backend */
  transfer_missing: z.array(z.string()).default([]),
  local: z.boolean().default(false),
  // SSRF guard (docs/SECURITY.md R12): the OpenAI-compatible provider's opt-in for a local server, and its warning
  allow_local: z.boolean().default(false),
  warnings: z.array(z.object({ code: z.string(), message_tr: z.string(), message_en: z.string() })).default([]),
  /** VO-01: `["text"]`, `["stt","text"]` or `["stt"]`; absent on a backend without voice */
  capabilities: z.array(z.string()).optional(),
  regions: z.array(z.string()).optional(),
  /** one line on how long the provider keeps data (the KVKK record form's hint) */
  retention_tr: z.string().nullish(),
  retention_en: z.string().nullish(),
});
export type Provider = z.infer<typeof Provider>;
const ProviderList = z.object({ providers: z.array(Provider), kvkk_mechanisms: z.array(z.string()) });
export type ProviderList = z.infer<typeof ProviderList>;
export const SyncResult = z.object({ ok: z.boolean(), fetched_at: z.string().nullish(), models: z.array(SyncedModel), error: z.string().nullish() });

export const Route = z.object({
  provider: z.string(),
  model: z.string(),
  effort: z.string().nullish(),
  temperature: z.number().nullish(),
  max_tokens: z.number().nullish(),
  timeout_s: z.number().nullish(),
  max_tool_rounds: z.number().nullish(),
  fallback_provider: z.string().nullish(),
  fallback_model: z.string().nullish(),
});
export type Route = z.infer<typeof Route>;
// `voice_stt` with no route answers `{source: "none", caps}` without provider / model (VO-B)
const Effective = Route.extend({ provider: z.string().default(""), model: z.string().default(""), source: z.string(), caps: z.record(z.string(), z.unknown()).default({}) });
export const Routes = z.object({
  default: Route.nullish(),
  features: z.record(z.string(), Route.nullish()).default({}),
  effective: z.record(z.string(), Effective),
  feature_list: z.array(z.object({ id: z.string(), label_tr: z.string(), label_en: z.string() })),
  efforts: z.array(z.string()),
  legacy_model: z.string(),
});
export type Routes = z.infer<typeof Routes>;
export interface RoutesIn {
  default?: Partial<Route> | null;
  features: Partial<Record<RouteFeature, Partial<Route> | null>>;
}

export const UsageRow = z.object({
  key: z.union([z.string(), z.number()]).nullable(),
  calls: z.number(),
  tokens: z.number(),
  cost_usd: z.number().default(0),
  refused: z.number().default(0),
  input_tokens: z.number().optional(),
  output_tokens: z.number().optional(),
  cache_tokens: z.number().optional(),
  avg_latency_ms: z.number().optional(),
  label: z.string().nullish(),
  email: z.string().nullish(),
  role: z.string().nullish(),
  limits: z.object({ daily: z.number(), monthly: z.number(), blocked: z.boolean().optional() }).nullish(),
  features: z.record(z.string(), z.number()).optional(),
  /** seconds of audio transcribed (VO-02 `audio_ms` / 1000), reported as minutes */
  audio_minutes: z.number().optional(),
});
export type UsageRow = z.infer<typeof UsageRow>;
export const USAGE_GROUPS = ["day", "user", "feature", "model", "provider", "outcome"] as const;
export type UsageGroup = (typeof USAGE_GROUPS)[number];

export const OrgState = z.object({
  day_tokens: z.number(),
  month_tokens: z.number(),
  month_cost_usd: z.number(),
  month_calls: z.number(),
  budget_tokens: z.number(),
  budget_cost_usd: z.number(),
  pct: z.number().nullable(),
  state: z.string(),
  soft_pct: z.number(),
  month: z.string(),
});
export type OrgState = z.infer<typeof OrgState>;
const Summary = z.object({ org: OrgState, by_feature: z.array(UsageRow), feature_labels: z.record(z.string(), z.object({ tr: z.string(), en: z.string() })) });
export type Summary = z.infer<typeof Summary>;

export const Refusal = z.object({
  id: z.number(),
  at: z.string().nullish(),
  user_id: z.number().nullish(),
  user_label: z.string().nullish(),
  feature: z.string(),
  provider: z.string(),
  model: z.string(),
  outcome: z.string(),
  reason_code: z.string().nullish(),
  detail: z.string().nullish(),
  prompt_chars: z.number().nullish(),
});
export type Refusal = z.infer<typeof Refusal>;

const UnitCap = z.object({ monthly_tokens: z.number().catch(0).default(0), monthly_cost_usd: z.number().catch(0).default(0) });
const FacultyCap = UnitCap.extend({ managers: z.array(z.number()).catch([]).default([]), show_people: z.boolean().catch(false).default(false) });
export type UnitCap = z.infer<typeof UnitCap>;
export type FacultyCap = z.infer<typeof FacultyCap>;
/** a role's or a person's own limits: a missing key follows the default, `null` = no limit, 0 = blocked (#255) */
const LimitPair = z.object({ daily: z.number().nullable().optional(), monthly: z.number().nullable().optional(), audio_daily: z.number().nullable().optional(), audio_monthly: z.number().nullable().optional() });
export type LimitPair = z.infer<typeof LimitPair>;
export const Limits = z.object({
  org_monthly_tokens: z.number(),
  org_monthly_cost_usd: z.number(),
  user_daily_tokens: z.number(),
  user_monthly_tokens: z.number(),
  roles: z.record(z.string(), LimitPair).default({}),
  users: z.record(z.string(), LimitPair).default({}),
  soft_pct: z.number(),
  alert_recipients: z.array(z.number()).default([]),
  requests_per_minute: z.number(),
  max_concurrent: z.number(),
  /** voice (VO-02), seconds; 0 = no limit; absent on a backend without voice */
  user_daily_audio_s: z.number().optional(),
  user_monthly_audio_s: z.number().optional(),
  org_monthly_audio_s: z.number().optional(),
  topups: z.array(z.object({ month: z.string(), tokens: z.number().default(0), cost_usd: z.number().default(0), reason: z.string().nullish(), at: z.string().nullish() })).default([]),
  /** the quota chain (HB-10 / HB-11): faculty id → allowance + quota managers, programme id → allowance; strict = the
   * faculties may not allocate more than the org budget (otherwise a warning) */
  faculties: z.record(z.string(), FacultyCap).default({}),
  departments: z.record(z.string(), UnitCap).default({}),
  strict: z.boolean().default(false),
  /** a PUT's non-blocking notes (`faculty_sum_exceeds_org` when not strict) */
  warnings: z.array(z.object({ code: z.string(), message_tr: z.string().nullish(), message_en: z.string().nullish(), field: z.string().nullish() })).default([]),
  org: OrgState,
});
export type Limits = z.infer<typeof Limits>;
export type LimitsIn = Partial<Omit<Limits, "org" | "topups" | "warnings">> & {
  /** 2 = the sender knows that a 0 of a role or a person blocks; without it the API refuses such a 0 */
  limits_version?: number;
};

export const Guardrails = z.object({
  scope_check: z.boolean(),
  injection_check: z.boolean(),
  model_scope_check: z.boolean(),
  upload_neutralize: z.boolean(),
  output_check: z.boolean(),
  rate_limit: z.boolean(),
});
export type Guardrails = z.infer<typeof Guardrails>;
export const GUARD_SWITCHES = ["scope_check", "injection_check", "upload_neutralize", "output_check", "rate_limit", "model_scope_check"] as const;

export const GuardCheck = z.object({
  surface: z.string(),
  allowed: z.boolean(),
  result: z.enum(["allow", "refuse", "keep", "mark", "remove"]),
  reason_code: z.string().nullish(),
  rules: z.array(z.string()).default([]),
  message_tr: z.string().nullish(),
  message_en: z.string().nullish(),
  cleaned: z.string().nullish(),
});
export type GuardCheck = z.infer<typeof GuardCheck>;
export const RedTeam = z.object({
  total: z.object({ cases: z.number(), passed: z.number(), false_positives: z.number(), gate: z.boolean() }),
  by_category: z.record(z.string(), z.object({ cases: z.number(), passed: z.number(), false_positives: z.number() })),
  failed: z.array(z.record(z.string(), z.unknown())).default([]),
});
export type RedTeam = z.infer<typeof RedTeam>;

export const MyUsage = z.object({
  user_id: z.number(),
  day_tokens: z.number(),
  month_tokens: z.number(),
  day_calls: z.number().default(0),
  month_calls: z.number().default(0),
  daily_limit: z.number(),
  monthly_limit: z.number(),
  daily_pct: z.number().nullable(),
  monthly_pct: z.number().nullable(),
  pct: z.number().nullable(),
  state: z.string(),
  soft_pct: z.number(),
  org_state: z.string(),
  /** an administrator entered 0 for the person or the role: no AI request is allowed, nothing resets */
  blocked: z.boolean().default(false),
  by_feature: z.array(UsageRow).default([]),
  /** voice (VO-02): seconds of audio today / this month and the person's limits in seconds (0 = none) */
  day_audio_s: z.number().optional(),
  month_audio_s: z.number().optional(),
  audio_daily_limit_s: z.number().optional(),
  audio_monthly_limit_s: z.number().optional(),
});
export type MyUsage = z.infer<typeof MyUsage>;

/** Where a request goes, as the notice names it (W3E-01). `region` is what an administrator recorded, or null. */
export const AiPlace = z.object({ provider: z.string(), label_tr: z.string(), label_en: z.string(), region: z.string().nullable(), local: z.boolean().default(false) });
export type AiPlace = z.infer<typeof AiPlace>;
export const AiDestination = z.object({ feature: z.string(), primary: AiPlace.nullable(), fallback: AiPlace.nullable() });
export type AiDestination = z.infer<typeof AiDestination>;

/** AI readiness (owner report 2026-12): every gate between a saved key and an AI answer, with its repair
 * (`GET /ai/admin/readiness`, app/ai/readiness.py). `fail` = no AI answer can be produced; `warn` / `info` do not
 * block. A `fix` is a link to the screen that holds the switch, or a one-click `action` for
 * `POST /ai/admin/readiness/fix` (keys and the KVKK default are never written that way). */
export const READINESS_GATES = ["key", "provider", "routes", "helper_enabled", "helper_mode", "turn", "kvkk_personal", "budget", "intake"] as const;
export type ReadinessGateId = (typeof READINESS_GATES)[number];
export const READINESS_ACTIONS = ["route_helper", "helper_enable", "helper_ai_mode", "enable_provider"] as const;
export type ReadinessAction = (typeof READINESS_ACTIONS)[number];
export const ReadinessFix = z.union([
  z.object({ kind: z.literal("link"), href: z.string() }),
  z.object({ kind: z.literal("action"), action: z.enum(READINESS_ACTIONS), provider: z.string().nullish() }),
]);
export type ReadinessFix = z.infer<typeof ReadinessFix>;
export const ReadinessGate = z.object({
  id: z.string(),
  state: z.enum(["ok", "fail", "warn", "info"]).catch("info"),
  who: z.enum(["admin", "kvkk", "server", "person"]).catch("admin"),
  message: z.object({ tr: z.string(), en: z.string() }),
  fix: ReadinessFix.nullish().catch(null),
  detail: z.record(z.string(), z.unknown()).catch({}),
});
export type ReadinessGate = z.infer<typeof ReadinessGate>;
export const Readiness = z.object({
  ready: z.boolean(),
  failing: z.array(z.string()).catch([]),
  gates: z.array(ReadinessGate),
  features: z.record(z.string(), z.object({ provider: z.string(), model: z.string(), source: z.string(), usable: z.boolean() })).catch({}),
  applied: z.unknown().optional(),
});
export type Readiness = z.infer<typeof Readiness>;

export const aiAdminApi = {
  readiness: () => request("/ai/admin/readiness", { schema: Readiness, ...s }),
  fixReadiness: (body: { action: ReadinessAction; provider?: string | null }) => request("/ai/admin/readiness/fix", { method: "POST", body, schema: Readiness, ...s }),
  providers: () => request("/ai/admin/providers", { schema: ProviderList, ...s }),
  saveProvider: (p: string, body: Record<string, unknown>) => request(`/ai/admin/providers/${p}`, { method: "PUT", body, schema: Provider, ...s }),
  sync: (p: string) => request(`/ai/admin/providers/${p}/sync`, { method: "POST", schema: SyncResult, ...s }),
  test: (p: string, model?: string) => request(`/ai/admin/providers/${p}/test`, { method: "POST", body: { model: model || null }, schema: TestResult, ...s }),
  routes: () => request("/ai/admin/routes", { schema: Routes, ...s }),
  saveRoutes: (body: RoutesIn) => request("/ai/admin/routes", { method: "PUT", body, schema: Routes, ...s }),
  usage: (group: UsageGroup, q?: { start?: string; end?: string; q?: string }) => request("/ai/admin/usage", { query: { group, ...q }, schema: z.object({ group: z.string(), rows: z.array(UsageRow) }), ...s }),
  summary: () => request("/ai/admin/usage/summary", { schema: Summary, ...s }),
  refusals: () => request("/ai/admin/refusals", { schema: z.object({ rows: z.array(Refusal) }), ...s }),
  limits: () => request("/ai/admin/limits", { schema: Limits, ...s }),
  saveLimits: (body: LimitsIn) => request("/ai/admin/limits", { method: "PUT", body, schema: Limits, ...s }),
  topup: (body: { tokens: number; cost_usd: number; reason: string }) => request("/ai/admin/limits/topup", { method: "POST", body, schema: Limits, ...s }),
  guardrails: () => request("/ai/admin/guardrails", { schema: Guardrails, ...s }),
  saveGuardrails: (body: Partial<Guardrails>) => request("/ai/admin/guardrails", { method: "PUT", body, schema: Guardrails, ...s }),
  check: (body: { text: string; feature: string; surface: "user" | "upload" }) => request("/ai/admin/guardrails/check", { method: "POST", body, schema: GuardCheck, ...s }),
  redteam: () => request("/ai/admin/redteam", { method: "POST", schema: RedTeam, ...s }),
  me: () => request("/ai/me/usage", { schema: MyUsage, ...s }),
  destination: (feature: string) => request("/ai/me/destination", { query: { feature }, schema: AiDestination, ...s }),
};

export const aiKeys = {
  all: ["ai-admin"] as const,
  providers: ["ai-admin", "providers"] as const,
  routes: ["ai-admin", "routes"] as const,
  usage: (group: UsageGroup, q: Record<string, string | undefined>) => ["ai-admin", "usage", group, q] as const,
  summary: ["ai-admin", "summary"] as const,
  refusals: ["ai-admin", "refusals"] as const,
  limits: ["ai-admin", "limits"] as const,
  guardrails: ["ai-admin", "guardrails"] as const,
  me: ["ai-me"] as const,
  destination: (feature: string) => ["ai-admin", "destination", feature] as const,
  readiness: ["ai-admin", "readiness"] as const,
};
export const useAiReadiness = (enabled = true) => useQuery({ queryKey: aiKeys.readiness, queryFn: aiAdminApi.readiness, enabled });

export const useAiProviders = () => useQuery({ queryKey: aiKeys.providers, queryFn: aiAdminApi.providers });
export const useAiRoutes = () => useQuery({ queryKey: aiKeys.routes, queryFn: aiAdminApi.routes });
export const useAiUsage = (group: UsageGroup, q: { start?: string; end?: string; q?: string } = {}) =>
  useQuery({ queryKey: aiKeys.usage(group, q), queryFn: () => aiAdminApi.usage(group, q) });
export const useAiSummary = () => useQuery({ queryKey: aiKeys.summary, queryFn: aiAdminApi.summary });
export const useAiRefusals = () => useQuery({ queryKey: aiKeys.refusals, queryFn: aiAdminApi.refusals });
export const useAiLimits = () => useQuery({ queryKey: aiKeys.limits, queryFn: aiAdminApi.limits });
export const useAiGuardrails = () => useQuery({ queryKey: aiKeys.guardrails, queryFn: aiAdminApi.guardrails });
export const useMyAiUsage = (enabled = true) => useQuery({ queryKey: aiKeys.me, queryFn: aiAdminApi.me, enabled, staleTime: 30_000 });
/** under `aiKeys.all`: saving a provider or a route refreshes the notice too */
export const useAiDestination = (feature: string) => useQuery({ queryKey: aiKeys.destination(feature), queryFn: () => aiAdminApi.destination(feature), staleTime: 5 * 60_000, retry: false });

/** The organisation's key lives in the settings (Overview) and on a provider card: a write on one tab refreshes both. */
export function refreshAi(qc: QueryClient): void {
  void qc.invalidateQueries({ queryKey: aiKeys.all });
  void qc.invalidateQueries({ queryKey: ["settings"] }); // hooks.ts qk.settings
}

/** Refetch everything of this screen after a write. Not awaited on purpose: the editors are keyed by the server
 * data and remount on the refetch, and a mutation's per-call `onSuccess` (the toast) is skipped once its component
 * has unmounted, so the call's own callbacks must run first. */
function useInvalidate() {
  const qc = useQueryClient();
  return () => refreshAi(qc);
}

export function useFixReadiness() {
  const done = useInvalidate();
  return useMutation({ mutationFn: (body: { action: ReadinessAction; provider?: string | null }) => aiAdminApi.fixReadiness(body), onSuccess: done });
}

export function useSaveProvider() {
  const done = useInvalidate();
  return useMutation({ mutationFn: ({ p, body }: { p: string; body: Record<string, unknown> }) => aiAdminApi.saveProvider(p, body), onSuccess: done });
}
export function useSyncProvider() {
  const done = useInvalidate();
  return useMutation({ mutationFn: (p: string) => aiAdminApi.sync(p), onSuccess: done });
}
export function useTestProvider() {
  const done = useInvalidate();
  return useMutation({ mutationFn: ({ p, model }: { p: string; model?: string }) => aiAdminApi.test(p, model), onSuccess: done });
}
export function useSaveRoutes() {
  const done = useInvalidate();
  return useMutation({ mutationFn: aiAdminApi.saveRoutes, onSuccess: done });
}
export function useSaveLimits() {
  const done = useInvalidate();
  return useMutation({ mutationFn: aiAdminApi.saveLimits, onSuccess: done });
}
export function useTopup() {
  const done = useInvalidate();
  return useMutation({ mutationFn: aiAdminApi.topup, onSuccess: done });
}
export function useSaveGuardrails() {
  const done = useInvalidate();
  return useMutation({ mutationFn: aiAdminApi.saveGuardrails, onSuccess: done });
}
export const useGuardCheck = () => useMutation({ mutationFn: aiAdminApi.check });
export const useRedTeam = () => useMutation({ mutationFn: aiAdminApi.redteam });

/** `{code, message_tr, message_en, errors?}` of an AI admin 4xx (or null). */
export interface AiErrorDetail {
  code?: string;
  message_tr?: string;
  message_en?: string;
  errors?: { route?: string; field?: string; code?: string; message_tr?: string; message_en?: string }[];
}
