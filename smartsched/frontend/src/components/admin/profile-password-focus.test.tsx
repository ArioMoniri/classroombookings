/** R20 NAI-005: after "Change password" the keyboard stays in the password section, never on <body>. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { HttpError } from "@/lib/api/client";
import { I18nProvider } from "@/lib/i18n/provider";

const change = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));
vi.mock("next/navigation", () => ({ usePathname: () => "/profile", useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/api/crbs", async (orig) => {
  const real = await orig<typeof import("@/lib/api/crbs")>();
  return {
    ...real,
    useProfile: () => ({ data: { id: 7, email: "a@example.test", username: "a", firstname: "A.", lastname: "Y.", displayname: null, ext: null, language: "tr", department_id: null, role: "TEACHER", role_name: "Öğretim elemanı" }, isLoading: false }),
    useCrbsMe: () => ({ data: { id: 7, force_password_reset: false } }),
    useOrgPublic: () => ({ data: { default_language: "tr", languages: ["tr", "en"] } }),
    useOrgI18n: () => ({ data: { default_language: "tr", languages: ["tr", "en"] } }),
    crbs: { ...real.crbs, auth: { ...real.crbs.auth, changePassword: change } },
  };
});

import { ProfileView } from "./profile-view";

const el = (id: string) => document.getElementById(id) as HTMLInputElement;

it("the focus stays in the section after the change, and on the button after a refusal", async () => {
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <ProfileView />
      </I18nProvider>
    </QueryClientProvider>,
  );
  const fill = async (id: string) => {
    await user.clear(el(id));
    await user.type(el(id), ["Flow", "2026", "round", "pw"].join("-"));
  };
  for (const id of ["pw-cur", "pw-new", "pw-again"]) await fill(id);
  const button = screen.getByRole("button", { name: "Parolayı değiştir" });
  change.mockRejectedValueOnce(new HttpError(403, "x", { detail: "x" }));
  await user.click(button);
  await within(el("password")).findByRole("alert");
  expect(button).toHaveFocus();

  change.mockResolvedValueOnce({ ok: true, signedOut: false });
  await new Promise((r) => setTimeout(r, 700)); // the double-press lock
  await user.click(button);
  await waitFor(() => expect(el("pw-new")).toHaveValue(""));
  await waitFor(() => expect(el("password")).toHaveFocus());
});
