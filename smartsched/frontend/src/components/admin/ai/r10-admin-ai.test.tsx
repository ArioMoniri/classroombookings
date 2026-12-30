/** Round 10, admin tester, the AI admin pages: one describe per ticket (#250 to #260). */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import en from "../../../../messages/en.json";
import tr from "../../../../messages/tr.json";

const MASK = "••••9f3c";
const state = vi.hoisted(() => ({
  calls: [] as { path: string; method: string; body?: unknown }[],
  keySet: true,
  keyStatus: { status: "unverified", detail: null } as { status: string; detail: string | null },
  limits: {} as Record<string, unknown>,
  me: {} as Record<string, unknown>,
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams(""), usePathname: () => "/admin/ai" }));
vi.mock("@/lib/permissions", async (orig) => {
  const real = await orig<typeof import("@/lib/permissions")>();
  return { ...real, usePermissions: () => ({ loading: false, perms: ["setup.settings"], can: () => true, canAll: () => true, userId: 1, departmentId: null }) };
});
vi.mock("./readiness-card", () => ({ ReadinessCard: () => null }));
vi.mock("@/components/settings/ai-policy", () => ({ AiPolicyCard: () => null }));
vi.mock("@/components/helper/admin/faculty-limits", () => ({ FacultyLimits: () => null }));
vi.mock("@/components/helper/admin/faculty-usage", () => ({ FacultyUsageView: () => null }));

import { AiCard } from "@/components/settings/ai-settings";
import { HttpError } from "@/lib/api/client";
import { errorDetail, errorMessage } from "./ai-model";
import { LimitsTab } from "./limits-tab";
import { MyAiUsage } from "./my-ai-usage";
import { OverviewTab } from "./overview-tab";
import { ProvidersTab } from "./providers-tab";

const provider = () => ({
  id: "anthropic",
  label_tr: "Anthropic",
  label_en: "Anthropic",
  secrets: ["api_key"],
  config: { enabled: true },
  config_fields: [],
  keyless: false,
  keys: { api_key: state.keySet ? { set: true, masked: MASK } : { set: false } },
  has_credentials: state.keySet,
  usable: state.keySet,
  models: [],
  last_test: {},
  transfer: {},
  transfer_ok: true,
  local: false,
});
/** the entry every install has: no key needed, enabled, nothing running behind it */
const keyless = { ...provider(), id: "openai_compatible", label_tr: "OpenAI uyumlu", label_en: "OpenAI-compatible", keyless: true, keys: { api_key: { set: false } }, has_credentials: true, usable: true, local: true };
const org = { day_tokens: 0, month_tokens: 0, month_cost_usd: 0, month_calls: 0, budget_tokens: 0, budget_cost_usd: 0, pct: null, state: "none", soft_pct: 80, month: "2026-10" };
const baseLimits = { org_monthly_tokens: 0, org_monthly_cost_usd: 0, user_daily_tokens: 0, user_monthly_tokens: 0, soft_pct: 80, requests_per_minute: 30, max_concurrent: 2, roles: {}, users: {}, alert_recipients: [], topups: [], org };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
beforeEach(() => {
  Object.assign(state, { calls: [], keySet: true, keyStatus: { status: "unverified", detail: null }, limits: { ...baseLimits }, me: {} });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const path = new URL(url instanceof Request ? url.url : String(url), "http://t").pathname.replace(/^.*?\/v1/, "");
      const method = init?.method ?? "GET";
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      state.calls.push({ path, method, body });
      if (path === "/settings") {
        if (method !== "GET") state.keySet = true;
        return json({ anthropic_api_key: state.keySet ? { set: true, masked: MASK, source: "db", ...state.keyStatus } : { set: false, masked: null, status: "none" }, anthropic_model: "m-1", available_models: ["m-1"] });
      }
      if (path === "/ai/admin/providers") return json({ providers: [provider(), keyless], kvkk_mechanisms: [] });
      if (path === "/ai/admin/providers/anthropic") {
        if ((body as { clear?: string[] })?.clear) state.keySet = false;
        return json(provider());
      }
      if (path === "/ai/admin/limits") {
        if (method === "PUT") state.limits = { ...state.limits, ...body };
        return json(state.limits);
      }
      if (path === "/ai/admin/usage/summary") return json({ org, by_feature: [], feature_labels: {} });
      if (path === "/ai/admin/usage") return json({ rows: [] });
      if (path === "/ai/admin/refusals") return json({ rows: [], items: [] });
      if (path === "/ai/me/usage") return json(state.me);
      return json({}, 404);
    }),
  );
});

function show(ui: React.ReactNode, locale: "tr" | "en" = "en") {
  document.documentElement.lang = locale;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nProvider initialLocale={locale}>{ui}</I18nProvider>
    </QueryClientProvider>,
  );
}
const calls = (path: string, method = "GET") => state.calls.filter((c) => c.path === path && c.method === method);

describe("#250 a refusal says the server's reason", () => {
  const body = { detail: { code: "invalid_routes", message_tr: "Bazı model seçimleri geçersiz.", message_en: "Some model choices are invalid.", errors: [{ route: "chat", field: "model", code: "model_not_synced" }] } };

  it("reads the coded sentence in both languages and the row it is about", () => {
    const e = new HttpError(422, "422 Unprocessable Entity", body);
    expect(errorMessage(e, "en", "Could not save.")).toBe("Some model choices are invalid.");
    expect(errorMessage(e, "tr", "Kaydedilemedi.")).toBe("Bazı model seçimleri geçersiz.");
    expect(errorDetail(e)?.errors?.[0]?.route).toBe("chat");
  });
});

describe("#251 the key's mask", () => {
  it("is the server's own text, without an invented beginning", async () => {
    show(<AiCard />);
    const masked = await screen.findByTestId("api-key-masked");
    expect(masked).toHaveTextContent(MASK);
    expect(masked.textContent).toBe(MASK);
  });
});

describe("#252 one key, two tabs", () => {
  it("a key saved on the overview reaches the provider card without a reload", async () => {
    state.keySet = false;
    show(
      <>
        <AiCard />
        <ProvidersTab canEdit />
      </>,
    );
    await waitFor(() => expect(calls("/ai/admin/providers")).toHaveLength(1));
    fireEvent.change(await screen.findByLabelText(en.settings.apiKey), { target: { value: "typed-by-a-test" } });
    fireEvent.click(screen.getByTestId("save-key"));
    await waitFor(() => expect(calls("/ai/admin/providers").length).toBeGreaterThan(1));
    expect(await screen.findByTestId("api-key-masked")).toBeInTheDocument();
  });

  it("a key deleted on the provider card leaves the overview too", async () => {
    show(
      <>
        <AiCard />
        <ProvidersTab canEdit />
      </>,
    );
    await screen.findByTestId("api-key-masked");
    fireEvent.click(await screen.findByRole("button", { name: en.aiAdmin.provider.keyClear }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: en.aiAdmin.provider.keyClear }));
    await waitFor(() => expect(screen.queryByTestId("api-key-masked")).toBeNull());
  });
});

describe("#253 the last test result after a reload", () => {
  it("shows the stored refusal with its repair", async () => {
    state.keyStatus = { status: "failed", detail: "401 invalid x-api-key" };
    show(<AiCard />);
    expect(await screen.findByTestId("test-result")).toHaveTextContent(en.glass.settings.keyFail.auth);
  });
  it("says nothing was tested for a key that was not", async () => {
    show(<AiCard />);
    await screen.findByTestId("api-key-masked");
    expect(screen.queryByTestId("test-result")).toBeNull();
  });
});

describe("#254 deleting a key asks first", () => {
  it("sends nothing until the dialog is confirmed", async () => {
    show(<ProvidersTab canEdit />);
    fireEvent.click(await screen.findByRole("button", { name: en.aiAdmin.provider.keyClear }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(MASK);
    expect(calls("/ai/admin/providers/anthropic", "PUT")).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: en.aiAdmin.provider.keyClear }));
    await waitFor(() => expect(calls("/ai/admin/providers/anthropic", "PUT").map((c) => c.body)).toEqual([{ clear: ["api_key"] }]));
  });
});

describe("#255 what a limit of 0 and an empty limit mean", () => {
  const field = (i: number) => document.querySelectorAll<HTMLInputElement>('input[id*="-ADMIN-daily"]')[i]!;
  const save = async () => {
    fireEvent.click(await screen.findByRole("button", { name: en.aiAdmin.limits.save }));
  };

  it("a role's 0 is announced as blocked and sent as 0; an empty field is not sent", async () => {
    show(<LimitsTab canEdit />);
    await screen.findByTestId("ai-limits");
    expect(screen.getByText(en.aiAdmin.limits.rolesHint)).toBeInTheDocument();
    fireEvent.change(field(0), { target: { value: "0" } });
    expect(screen.getByText(en.aiAdmin.limits.blockedRole)).toBeInTheDocument();
    await save();
    await waitFor(() => expect(calls("/ai/admin/limits", "PUT")).toHaveLength(1));
    const body = calls("/ai/admin/limits", "PUT")[0]!.body as Record<string, unknown>;
    expect(body.limits_version).toBe(2);
    expect(body.roles).toEqual({ ADMIN: { daily: 0 } });
    expect(body.user_daily_tokens).toBe(0); // empty general field = no limit
  });

  it("a stored null reads as no limit and goes back as null", async () => {
    state.limits = { ...baseLimits, user_daily_tokens: 500, roles: { ADMIN: { daily: null } } };
    show(<LimitsTab canEdit />);
    await screen.findByTestId("ai-limits");
    expect(field(0)).toBeDisabled();
    expect(field(0)).toHaveAttribute("placeholder", en.aiAdmin.limits.noLimit);
    await save();
    await waitFor(() => expect(calls("/ai/admin/limits", "PUT")).toHaveLength(1));
    expect((calls("/ai/admin/limits", "PUT")[0]!.body as Record<string, unknown>).roles).toEqual({ ADMIN: { daily: null } });
  });

  it("a typed 0 in a general field is refused with the way to block", async () => {
    show(<LimitsTab canEdit />);
    await screen.findByTestId("ai-limits");
    const general = screen.getByLabelText(en.aiAdmin.limits.userDaily);
    expect(general).toHaveValue("");
    fireEvent.change(general, { target: { value: "0" } });
    await save();
    expect(await screen.findByText(en.aiAdmin.limits.generalZero)).toBeInTheDocument();
    expect(calls("/ai/admin/limits", "PUT")).toHaveLength(0);
  });

  it("tells a blocked person that an administrator did it, not that a limit was reached", async () => {
    state.me = { user_id: 3, day_tokens: 0, month_tokens: 0, day_calls: 0, month_calls: 0, daily_limit: 0, monthly_limit: 0, daily_pct: null, monthly_pct: null, pct: null, state: "hard", soft_pct: 80, org_state: "none", blocked: true, by_feature: [] };
    show(<MyAiUsage />);
    expect(await screen.findByTestId("ai-banner-blocked")).toHaveTextContent(en.aiAdmin.me.blocked);
    expect(screen.queryByTestId("ai-banner-at")).toBeNull();
  });
});

describe("#257 one word for the unit", () => {
  it("the AI admin counts in AI units; a token is named once, where the unit is explained", () => {
    const leaves = (o: unknown, path = ""): [string, string][] => (typeof o === "string" ? [[path, o]] : Object.entries(o as object).flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k)));
    const word = (m: { aiAdmin: unknown }) => leaves(m.aiAdmin).filter(([, v]) => /\b(token|jeton)/i.test(v)).map(([k]) => k);
    expect(word(en)).toEqual(["limits.orgNow"]);
    expect(word(tr)).toEqual(["limits.orgNow"]);
  });
});

describe("#259 the guardrail examples", () => {
  it("are written in the language of the page", () => {
    expect(en.aiAdmin.guard.ex1).not.toMatch(/[çğıöşüÇĞİÖŞÜ]/);
    expect(tr.aiAdmin.guard.ex1).toMatch(/[çğıöşü]/);
  });
});

describe("#260 a panel without a key", () => {
  it("says what works without one, and stops saying it once a key is there", async () => {
    state.keySet = false;
    const { unmount } = show(<OverviewTab go={() => {}} />);
    expect(await screen.findByTestId("ai-works-without-key")).toHaveTextContent(en.aiAdmin.empty.worksWithout);
    unmount();
    state.keySet = true;
    show(<OverviewTab go={() => {}} />);
    await screen.findByTestId("ai-overview");
    await waitFor(() => expect(calls("/ai/admin/providers").length).toBeGreaterThan(1));
    expect(screen.queryByTestId("ai-works-without-key")).toBeNull();
  });
});
