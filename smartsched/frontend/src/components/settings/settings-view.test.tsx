/** IA lane C (spec §3.4): /settings is Tercihler, two personal tabs for an administrator and for an academician alike. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

const state = vi.hoisted(() => ({ perms: [] as string[], search: "" }));
const toastSpy = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", async (orig) => ({ ...(await orig<typeof import("sonner")>()), toast: Object.assign(vi.fn(), toastSpy) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/settings", useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(state.search) }));
vi.mock("@/lib/api/shell-extra", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/shell-extra")>()),
  usePermissions: () => ({ perms: state.perms, me: undefined, can: (p: string | readonly string[] | undefined) => (Array.isArray(p) ? p.some((x) => state.perms.includes(x)) : state.perms.includes(p as string)) }),
  useMeFull: () => ({ data: undefined }),
}));

import { SettingsView } from "./settings-view";

const ADMIN = ["planning.admin", "setup.settings", "setup.authentication", "setup.users", "setup.schedules"];
const ACADEMICIAN = ["book_single.create", "room.view"];

const mount = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <SettingsView />
      </I18nProvider>
    </QueryClientProvider>,
  );

describe("Tercihler", () => {
  it.each([
    ["an administrator", ADMIN],
    ["an academician", ACADEMICIAN],
  ])("shows exactly the two personal tabs for %s, none of the organisation tabs", (_who, perms) => {
    state.perms = perms;
    state.search = "";
    mount();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Tercihler");
    expect(screen.getAllByTestId(/^tab-/)).toHaveLength(2);
    expect(screen.getByTestId("tab-kisisel")).toHaveTextContent("Genel");
    expect(screen.getByTestId("tab-gorunum")).toHaveTextContent("Görünüm");
    for (const old of ["ai", "solver", "import", "integrations", "slots", "sso", "channels", "signin-security", "learning"]) expect(screen.queryByTestId(`tab-${old}`), old).toBeNull();
    expect(screen.queryByTestId("settings-section-select")).toBeNull();
    // Genel: the language and one link to the profile (no organisation card)
    expect(screen.getByTestId("locale-toggle")).toBeInTheDocument();
    expect(screen.getByTestId("settings-profile-link")).toHaveAttribute("href", "/profile");
    expect(screen.queryByTestId("settings-security-contact")).toBeNull();
    expect(screen.queryByTestId("settings-mail-notices")).toBeNull();
  });

  it("?tab=gorunum opens Görünüm; an unknown tab falls back to Genel", () => {
    state.perms = ACADEMICIAN;
    state.search = "tab=gorunum";
    const { unmount } = mount();
    expect(screen.getByTestId("tab-gorunum")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("appearance")).toBeInTheDocument();
    unmount();
    state.search = "tab=nonsense";
    mount();
    expect(screen.getByTestId("tab-kisisel")).toHaveAttribute("aria-selected", "true");
  });

  it("the tabs are 44 px on touch and each card has an anchor id with scroll margin (M-02, spec §4.3)", () => {
    state.perms = ACADEMICIAN;
    state.search = "";
    mount();
    expect(screen.getByTestId("tab-kisisel")).toHaveClass("pointer-coarse:min-h-11");
    const general = document.getElementById("general");
    expect(general).not.toBeNull();
    expect(general).toHaveClass("scroll-mt-16");
  });
});

/**
 * FLT R3 #58: Görünüm › Koyu was a browser setting (localStorage only). The segment now also saves `theme` on the
 * account (PUT /auth/profile, backend #54) and says "Kaydedildi"; the local switch stays instant.
 */
describe("#58 the appearance choice follows the account", () => {
  it("Koyu sends exactly one PUT /auth/profile with theme=dark and toasts Kaydedildi; focus stays on the segment", async () => {
    const calls: { url: string; method: string; body: string | null }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        calls.push({ url: new URL(url, "http://localhost").pathname, method: init?.method ?? "GET", body: typeof init?.body === "string" ? init.body : null });
        return new Response(JSON.stringify({ id: 7, role: "TEACHER", language: "tr", theme: "dark" }), { status: 200, headers: { "Content-Type": "application/json" } });
      }),
    );
    state.perms = ACADEMICIAN;
    state.search = "tab=gorunum";
    mount();
    const dark = screen.getByRole("tab", { name: "Koyu" });
    dark.focus();
    fireEvent.click(dark);
    await waitFor(() => expect(calls.filter((c) => c.url === "/api/v1/auth/profile" && c.method === "PUT")).toHaveLength(1));
    expect(JSON.parse(calls.find((c) => c.method === "PUT")!.body!)).toEqual({ theme: "dark" });
    await waitFor(() => expect(toastSpy.success).toHaveBeenCalledWith("Kaydedildi"));
    expect(document.activeElement).toBe(dark);
    vi.unstubAllGlobals();
  });
});
