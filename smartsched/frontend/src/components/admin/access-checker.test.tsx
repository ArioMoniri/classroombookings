/** #239: the access checker answers in one sentence, in the reader's language, and offers only people and rooms that make sense. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

const state = vi.hoisted(() => ({ search: [] as Record<string, unknown>[], verdict: {} as unknown }));
vi.mock("next/navigation", () => ({ usePathname: () => "/admin/access", useRouter: () => ({ replace: vi.fn() }), useSearchParams: () => new URLSearchParams("user=4&room=2") }));
vi.mock("@/lib/permissions", async (orig) => ({ ...(await orig<typeof import("@/lib/permissions")>()), usePermissions: () => ({ perms: [], can: () => true, canAll: () => true, userId: 1, loading: false, departmentId: null }) }));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/client")>()),
  request: async (path: string, opts: { query?: Record<string, unknown> } = {}) => {
    const person = { id: 4, username: "p.t", displayname: "P. T.", role: "TEACHER", role_name: "Teacher" };
    if (path === "/users/search") {
      state.search.push(opts.query ?? {});
      const items = opts.query?.q ? [] : [person];
      return { items, total: items.length, limit: 50, offset: 0 };
    }
    if (path === "/users/4") return person;
    if (path === "/booking-admin/access-check") return { user_id: 4, room_id: 2, role: "Teacher", role_label: { tr: "Öğretim elemanı", en: "Teacher" }, from_role: [], from_acl: [], effective: {}, room_bookable: true, verdict: state.verdict };
    if (path.includes("rooms")) return [{ id: 1, display_name: "B 10" }, { id: 2, display_name: "A 207" }, { id: 3, display_name: "A 21" }];
    throw new Error(`unexpected ${path}`);
  },
}));

import { AccessChecker } from "./access-checker";

const open = (locale: "tr" | "en" = "tr") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale={locale}>
        <AccessChecker />
      </I18nProvider>
    </QueryClientProvider>,
  );

beforeEach(() => {
  state.search = [];
  state.verdict = { answer: "approval", reason: "rule", rule: "Sınav salonları" };
});

describe("access checker (#239)", () => {
  it("answers first, with the reason and the role in Turkish", async () => {
    open();
    const v = await screen.findByTestId("access-verdict");
    await waitFor(() => expect(v).toHaveTextContent("Onay gerekir: P. T., A 207 dersliği için talep gönderebilir"));
    expect(v).toHaveTextContent("“Sınav salonları” onay kuralı geçerli.");
    expect(screen.getByTestId("access-result")).toHaveTextContent("Rol: Öğretim elemanı");
  });
  it("says no in English too", async () => {
    state.verdict = { answer: "no", reason: "not_bookable", rule: null };
    open("en");
    const v = await screen.findByTestId("access-verdict");
    expect(v).toHaveTextContent("No: P. T. cannot book A 207.");
    expect(v).toHaveTextContent("The room is closed for bookings.");
  });
  it("sorts the rooms, asks only for active accounts and says when nobody matches", async () => {
    open();
    await screen.findByTestId("access-verdict");
    const names = within(screen.getByTestId("access-room")).getAllByRole("option").slice(1).map((o) => o.textContent);
    expect(names).toEqual(["A 21", "A 207", "B 10"]);
    expect(state.search[0]).toMatchObject({ enabled: true });
    await userEvent.type(screen.getByRole("searchbox"), "xyz");
    await waitFor(() => expect(screen.getByTestId("access-no-match")).toHaveTextContent("“xyz” için etkin bir kişi bulunamadı."));
  });
});
