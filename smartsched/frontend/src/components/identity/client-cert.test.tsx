/** Entra: "Gizli anahtar yerine sertifika" in the wizard's values step. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { missingFields } from "./providers-model";
import { ProviderWizard } from "./provider-wizard";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/permissions", async (orig) => ({
  ...(await orig<typeof import("@/lib/permissions")>()),
  usePermissions: () => ({ perms: [], can: () => true, canAll: () => true, userId: 1, loading: false, departmentId: null }),
}));
vi.mock("@/lib/api/crbs", () => ({
  useRoles: () => ({ data: [] }),
  useDepartments: () => ({ data: [] }),
  crbs: { org: { i18n: () => Promise.reject(new Error("x")) } },
}));

const PANEL = "https://rezervasyon.uni.edu.tr";
const CERT = { subject: "CN=rezervasyon.uni.edu.tr", not_after: "2028-12-30T09:00:00", sha256: "12:34", pem: "PEM" };

function entra(over: Record<string, unknown> = {}) {
  return {
    id: 7,
    name: "entra",
    kind: "entra",
    badge: "MS",
    label: "Microsoft",
    label_en: "Microsoft",
    enabled: false,
    configured: true,
    status: "disabled",
    sort_order: 10,
    invite_only: true,
    self_signup: false,
    role_mapping_enabled: false,
    allow_admin_mapping: false,
    oidc_only_non_admins: false,
    invite_days: 30,
    client_id: "11111111-2222-4333-8444-555555555555",
    client_secret_set: true,
    client_auth: "secret",
    client_certificate: null,
    tenant_id: "99999999-2222-4333-8444-555555555555",
    discovery: { ok: true, checks: [] },
    start_url: "/api/v1/auth/sso/entra/start",
    version: "v1",
    ...over,
  };
}

function open(first: Record<string, unknown>) {
  let current = entra(first);
  const puts: Record<string, unknown>[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    let body: unknown;
    if (init?.method === "PUT") {
      const sent = JSON.parse(String(init.body)) as Record<string, unknown>;
      puts.push(sent);
      if (sent.client_key_generate) current = entra({ ...current, client_certificate: CERT, version: "v2" });
      if (sent.client_auth) current = entra({ ...current, client_auth: sent.client_auth, version: "v3" });
      body = current;
    } else if (url.includes("/setup")) body = { provider: current, public_url: PANEL, public_url_secure: true, issuer_hint: null, console: [], steps: { tr: [], en: [] } };
    else return new Response("{}", { status: 404 });
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <ProviderWizard providerId={7} onBack={() => undefined} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return puts;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Entra client certificate", () => {
  it("is closed by default; making one leaves the secret in use until the switch", async () => {
    const puts = open({});
    fireEvent.click(await screen.findByTestId("idp-step-values"));
    const toggle = await screen.findByTestId("idp-client-cert-toggle");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("idp-client-cert-make")).toBeNull();
    fireEvent.click(toggle);
    fireEvent.click(await screen.findByTestId("idp-client-cert-make"));
    const use = await screen.findByTestId("idp-client-cert-use");
    expect(puts).toHaveLength(1);
    expect(puts[0]).toMatchObject({ client_key_generate: true });
    expect(use).not.toBeChecked();
    expect(screen.getByTestId("idp-client-cert-info")).toHaveTextContent("30.12.2028");
    fireEvent.click(use);
    await waitFor(() => expect(screen.getByTestId("idp-client-cert-use")).toBeChecked());
    expect(puts[1]).toMatchObject({ client_auth: "certificate" });
  });

  it("a certificate that sign-ins use can be neither renewed nor removed", async () => {
    open({ client_auth: "certificate", client_certificate: CERT, enabled: true });
    fireEvent.click(await screen.findByTestId("idp-step-values"));
    await screen.findByTestId("idp-client-cert-download");
    expect(screen.queryByTestId("idp-client-cert-renew")).toBeNull();
    expect(screen.queryByTestId("idp-client-cert-remove")).toBeNull();
    expect(screen.getByText(/önce gizli anahtara dönün/)).toBeInTheDocument();
  });

  it("the client secret is not missing when the certificate is used", () => {
    const p = { kind: "entra" as const, configured: true, enabled: false, client_id: "x", tenant_id: "y", client_secret_set: false };
    expect(missingFields(p)).toEqual(["client_secret"]);
    expect(missingFields({ ...p, client_auth: "certificate" })).toEqual([]);
  });
});
