/** #285: a user administrator without `setup.roles` sees every role, and those out of reach cannot be chosen. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { InviteSheet } from "./users-admin-identity";
import { UsersAdmin } from "./users-admin";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/admin/users" }));

const ROLES = [
  { id: 2, code: "TEACHER", name: "Teacher", permissions: ["room.view", "book_recur.view_other_notes"] },
  { id: 9, code: null, name: "Kullanıcı sorumlusu", permissions: ["setup.users", "room.view"] },
];
const res = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const routes: Record<string, unknown> = {
  "/api/v1/auth/me": { id: 1, username: "sinirli", role: "NONE", permissions: ["setup.users", "room.view"], department_id: null },
  "/api/v1/roles": ROLES,
  "/api/v1/users/search": { items: [], total: 0, limit: 25, offset: 0 },
  "/api/v1/auth/sso/providers": { auth: { microsoft: { enabled: false }, local_enabled: true } },
  "/api/v1/auth/sso/admin/user-status": {},
  "/api/v1/auth/sso/admin/invite-mail": { configured: false, public_url: true },
};
beforeEach(() => vi.stubGlobal("fetch", vi.fn(async (url: string) => res(routes[String(url).split("?")[0]!] ?? []))));
afterEach(() => vi.unstubAllGlobals());

const wrap = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">{ui}</I18nProvider>
    </QueryClientProvider>,
  );

it("Yeni kullanıcı: a role out of reach is disabled and says what is missing", async () => {
  wrap(<UsersAdmin />);
  fireEvent.click(await screen.findByTestId("users-new"));
  const own = await within(await screen.findByRole("dialog")).findByRole("option", { name: "Kullanıcı sorumlusu" });
  expect(own).toBeEnabled();
  const teacher = within(screen.getByRole("dialog")).getByRole("option", { name: /Öğretim elemanı/ });
  expect(teacher).toBeDisabled();
  expect(teacher.textContent).toMatch(/eksik: /);
  expect(teacher.textContent).not.toMatch(/book_recur|view_other_notes/);
});

it("Davet et offers only the roles this person may grant", async () => {
  wrap(<InviteSheet open onOpenChange={() => undefined} auth={undefined} canListRoles local />);
  expect(await screen.findByTestId("invite-role-id:9")).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByTestId("invite-role-id:2")).toBeNull());
  expect(screen.queryByTestId("invite-role-code:TEACHER")).toBeNull();
});

it("with Microsoft sign-in off no text of the invite sheet names Microsoft (#308)", async () => {
  wrap(<InviteSheet open onOpenChange={() => undefined} auth={undefined} canListRoles local />);
  const sheet = await screen.findByTestId("invite-sheet");
  fireEvent.change(screen.getByLabelText("E-posta"), { target: { value: "kisi.c@ornek.edu.tr" } });
  expect(sheet).toHaveTextContent("kisi.c@ornek.edu.tr bağlantıyı açıp parolasını belirler ve bu adresle giriş yapar.");
  expect(sheet.textContent).not.toMatch(/Microsoft/);
  expect(sheet.innerHTML).not.toMatch(/Microsoft/);
});

it("a bottom sheet narrower than the screen stands in the middle (#309)", async () => {
  wrap(<InviteSheet open onOpenChange={() => undefined} auth={undefined} canListRoles local />);
  expect((await screen.findByTestId("invite-sheet")).className).toContain("data-[side=bottom]:mx-auto");
});
