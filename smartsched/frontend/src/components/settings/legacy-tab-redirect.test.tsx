/** ENH R4 #105: /settings?tab=<old organisation tab> redirects by permission: admins to Kurulum, bookers to their own page. */
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

const nav = vi.hoisted(() => ({ replace: vi.fn() }));
const state = vi.hoisted(() => ({ perms: [] as string[], loading: false }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: nav.replace, refresh: vi.fn() }), usePathname: () => "/settings", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/permissions", async (orig) => ({
  ...(await orig<typeof import("@/lib/permissions")>()),
  usePermissions: () => ({ perms: state.perms, loading: state.loading, can: () => true, canAll: () => true, userId: 7, departmentId: null }),
}));

import { LegacyTabRedirect } from "./legacy-tab-redirect";

const ui = (tab: string) =>
  render(
    <I18nProvider initialLocale="tr">
      <LegacyTabRedirect tab={tab} />
    </I18nProvider>,
  );

beforeEach(() => {
  nav.replace.mockReset();
  state.perms = [];
  state.loading = false;
});

describe("LegacyTabRedirect (ENH R4 #105)", () => {
  it("the teacher's ?tab=general ends on Tercihler, ?tab=email on Profil › Bildirimler, ?tab=integrations on the calendar sheet", async () => {
    const { unmount } = ui("general");
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/settings"));
    unmount();
    ui("email");
    await waitFor(() => expect(nav.replace).toHaveBeenLastCalledWith("/profile#notifications"));
    unmount();
    ui("integrations");
    await waitFor(() => expect(nav.replace).toHaveBeenLastCalledWith("/profile?calendar=1"));
  });

  it("the admin still lands on Kurum ayarları; the wave-1 booking-rules page is checked by its own permission", async () => {
    state.perms = ["setup.settings"];
    const { unmount } = ui("general");
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/admin/settings#general"));
    unmount();
    ui("booking-rules");
    await waitFor(() => expect(nav.replace).toHaveBeenLastCalledWith("/admin/booking-rules"));
  });

  it("waits for the permissions (a busy status, no refusal page) and decides once", async () => {
    state.loading = true;
    ui("general");
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(nav.replace).not.toHaveBeenCalled();
  });
});
