/** FLT R4 #99 (#41's deep link): /admin/settings#approval-mode scrolls to the card and focuses it once the settings
 * query has data; the browser's own hash jump fired on an empty page. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/admin/settings", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), message: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/client")>()),
  request: async (path: string, opts: { method?: string } = {}) => {
    if (path === "/org/settings") return { name: "Üniversite", approval_mode: "rules" };
    throw new Error(`unexpected ${opts.method ?? "GET"} ${path}`);
  },
}));

import { landOnHash, OrgSettingsView } from "./org-settings";

const scroll = vi.fn();
beforeEach(() => {
  Element.prototype.scrollIntoView = scroll;
  scroll.mockClear();
});
afterEach(() => window.history.replaceState(null, "", "/"));

function mount() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <OrgSettingsView />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe("org settings · deep link (FLT R4 #99)", () => {
  it("scrolls the hashed card into view and focuses it once the settings loaded", async () => {
    window.history.replaceState(null, "", "/admin/settings#approval-mode");
    mount();
    expect(scroll).not.toHaveBeenCalled(); // nothing to land on while the query loads
    await screen.findByTestId("approval-mode-control");
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
    const card = document.getElementById("approval-mode")!;
    expect(scroll.mock.instances[0]).toBe(card);
    expect(scroll).toHaveBeenCalledWith({ block: "start", behavior: "smooth" });
    expect(document.activeElement).toBe(card);
    expect(card).toHaveAttribute("tabindex", "-1");
  });

  it("#general lands on the organisation card; reduced motion scrolls without animation", async () => {
    window.history.replaceState(null, "", "/admin/settings#general");
    mount();
    await screen.findByTestId("org-name");
    await waitFor(() => expect(document.activeElement).toBe(document.getElementById("general")));
    scroll.mockClear();
    expect(landOnHash(true, "#org-login")).toBe(document.getElementById("org-login"));
    expect(scroll).toHaveBeenCalledWith({ block: "start", behavior: "auto" });
    expect(landOnHash(true, "#nowhere")).toBeNull();
    expect(landOnHash(true, "")).toBeNull();
  });
});
