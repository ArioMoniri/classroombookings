/** IA lane C (spec §3.4): /settings is Tercihler, two personal tabs for an administrator and for an academician alike. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

const state = vi.hoisted(() => ({ perms: [] as string[], search: "" }));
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
    expect(screen.getByTestId("tab-general")).toHaveTextContent("Genel");
    expect(screen.getByTestId("tab-appearance")).toHaveTextContent("Görünüm");
    for (const old of ["ai", "solver", "import", "integrations", "slots", "sso", "channels", "signin-security", "learning"]) expect(screen.queryByTestId(`tab-${old}`), old).toBeNull();
    expect(screen.queryByTestId("settings-section-select")).toBeNull();
    // Genel: the language and one link to the profile (no organisation card)
    expect(screen.getByTestId("locale-toggle")).toBeInTheDocument();
    expect(screen.getByTestId("settings-profile-link")).toHaveAttribute("href", "/profile");
    expect(screen.queryByTestId("settings-security-contact")).toBeNull();
    expect(screen.queryByTestId("settings-mail-notices")).toBeNull();
  });

  it("?tab=appearance opens Görünüm; an unknown tab falls back to Genel", () => {
    state.perms = ACADEMICIAN;
    state.search = "tab=appearance";
    const { unmount } = mount();
    expect(screen.getByTestId("tab-appearance")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("appearance")).toBeInTheDocument();
    unmount();
    state.search = "tab=nonsense";
    mount();
    expect(screen.getByTestId("tab-general")).toHaveAttribute("aria-selected", "true");
  });

  it("the tabs are 44 px on touch and each card has an anchor id with scroll margin (M-02, spec §4.3)", () => {
    state.perms = ACADEMICIAN;
    state.search = "";
    mount();
    expect(screen.getByTestId("tab-general")).toHaveClass("pointer-coarse:min-h-11");
    const general = document.getElementById("general");
    expect(general).not.toBeNull();
    expect(general).toHaveClass("scroll-mt-16");
  });
});
