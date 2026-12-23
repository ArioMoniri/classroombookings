/** Flow-loop round 1 #22: Kurulum › Organizasyon's Kaydet shows the gerund while the PUT is pending. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

const state = vi.hoisted(() => ({ putStarted: 0 }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/admin/organisation", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), message: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/client")>()),
  request: async (path: string, opts: { method?: string } = {}) => {
    if (path === "/org/settings" && opts.method === "PUT") {
      state.putStarted++;
      return new Promise(() => undefined); // the slow network of R01-ADM-1: the PUT never answers in this test
    }
    if (path === "/org/settings") return { name: "Üniversite", approval_mode: "rules" };
    throw new Error(`unexpected ${opts.method ?? "GET"} ${path}`);
  },
}));

import { OrgSettingsView } from "./org-settings";

describe("org settings · flow-loop round 1", () => {
  it("#22: Kaydet reads Kaydediliyor… with aria-busy while the PUT is pending", async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
        <I18nProvider initialLocale="tr">
          <OrgSettingsView />
        </I18nProvider>
      </QueryClientProvider>,
    );
    const name = await screen.findByTestId("org-name");
    await user.type(name, " Ek");
    const save = screen.getByTestId("org-save");
    expect(save).toHaveTextContent("Kaydet");
    await user.click(save);
    await waitFor(() => expect(state.putStarted).toBe(1));
    expect(screen.getByTestId("org-save")).toHaveAttribute("aria-busy", "true");
    // the label swaps to the gerund after the 150 ms anti-flicker delay (BusyLabel); a 2.5 s save shows it
    await waitFor(() => expect(screen.getByTestId("org-save")).toHaveTextContent("Kaydediliyor…"));
  });
});
