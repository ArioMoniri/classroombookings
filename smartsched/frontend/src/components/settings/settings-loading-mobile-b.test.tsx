/**
 * mobile-b phase 2, fix 1 (CLS): /settings used to render the fallback tab while /auth/me was loading and then swap to
 * the requested tab when the permissions arrived (session-window CLS 0.41-0.63 at 390 and 768), so it showed a
 * fixed-height placeholder meanwhile. IA lane C made the page personal (two tabs, no permission branch): the tab
 * list is known before any answer, so nothing is swapped and nothing waits.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

const state = vi.hoisted(() => ({ perms: undefined as string[] | undefined }));
vi.mock("next/navigation", () => ({ usePathname: () => "/settings", useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams("tab=appearance") }));
vi.mock("@/lib/api/shell-extra", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/shell-extra")>()),
  usePermissions: () => ({ perms: state.perms, me: undefined, can: () => false }),
  useMeFull: () => ({ data: undefined }),
}));

import { SettingsView } from "./settings-view";

describe("/settings while the permissions load", () => {
  it("renders the requested personal tab at once: no placeholder, no later swap", () => {
    state.perms = undefined;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <I18nProvider initialLocale="tr">
          <SettingsView />
        </I18nProvider>
      </QueryClientProvider>,
    );
    expect(screen.queryByTestId("settings-loading")).toBeNull();
    // the page's own tabs (the appearance segmented controls are tabs too, so count by test id)
    expect(screen.getAllByTestId(/^tab-/)).toHaveLength(2);
    expect(screen.getByTestId("tab-appearance")).toHaveAttribute("aria-selected", "true");
  });
});
