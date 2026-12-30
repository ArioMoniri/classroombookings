/** Entra: "Gizli anahtar yerine sertifika" in the wizard's values step. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

const panel = { url: PANEL as string | null };
const client = { client_id: "", client_secret: null, redirect_uri: "", configured: false };
const calendarSettings = () => ({ calendar_sync_enabled: false, calendar_sync_signoff: null, webhooks_enabled: false, public_url: panel.url, public_url_source: panel.url ? "setting" : null, feed_past_days: 90, feed_cancelled_grace_days: 14, google: client, microsoft: { ...client, tenant: "organizations" } });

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
      if (sent.client_key_remove) current = entra({ ...current, client_certificate: null, version: "v4" });
      if (url.includes("/calendar/admin/settings")) {
        panel.url = String(sent.public_url);
        return new Response(JSON.stringify(calendarSettings()), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (sent.client_auth) current = entra({ ...current, client_auth: sent.client_auth, version: "v3" });
      body = current;
    } else if (url.includes("/setup")) body = { provider: current, public_url: panel.url, public_url_secure: true, issuer_hint: null, console: panel.url ? [{ key: "redirect_uri", label_tr: "Yönlendirme adresi", label_en: "Redirect URI", value: `${panel.url}/api/v1/auth/sso/entra/callback` }] : [], steps: { tr: [], en: [] } };
    else if (url.includes("/calendar/admin/settings")) body = calendarSettings();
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
  panel.url = PANEL;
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

  it("#241: the focus stays in the card after making and after removing, and removing asks first", async () => {
    const puts = open({});
    fireEvent.click(await screen.findByTestId("idp-step-values"));
    fireEvent.click(await screen.findByTestId("idp-client-cert-toggle"));
    fireEvent.click(await screen.findByTestId("idp-client-cert-make"));
    await waitFor(() => expect(screen.getByTestId("idp-client-cert-download")).toHaveFocus());
    fireEvent.click(screen.getByTestId("idp-client-cert-remove"));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Sertifika kaldırılsın mı?");
    expect(puts).toHaveLength(1);
    fireEvent.click(within(dialog).getByRole("button", { name: "Kaldır" }));
    await waitFor(() => expect(puts).toHaveLength(2));
    expect(puts[1]).toMatchObject({ client_key_remove: true });
    await waitFor(() => expect(document.activeElement?.getAttribute("data-testid")).toMatch(/^idp-client-cert-(make|toggle)$/), { timeout: 3000 });
  });

  it("#240: step 2 without a public address asks for it there and goes on with the values", async () => {
    panel.url = null;
    const puts = open({});
    fireEvent.click(await screen.findByTestId("idp-step-console"));
    expect(await screen.findByTestId("idp-no-public-url")).toHaveTextContent("Önce panelin genel adresini ayarlayın");
    const field = await screen.findByTestId("calendar-push-public-url");
    fireEvent.change(field, { target: { value: PANEL } });
    fireEvent.submit(field.closest("form")!);
    expect(await screen.findByTestId("idp-console-next")).toBeInTheDocument();
    expect(puts[0]).toEqual({ public_url: PANEL });
    expect(screen.getByTestId("idp-console-values")).toHaveTextContent("Yönlendirme adresi");
    expect(screen.getByTestId("idp-copy-redirect_uri-copy")).toHaveFocus();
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
