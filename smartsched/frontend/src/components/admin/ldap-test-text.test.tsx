/** r12 ADM-003: the LDAP test says one plain sentence; codes and the library's English only behind "Ayrıntılar". */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { translate } from "@/lib/i18n";
import { crbs } from "@/lib/api/crbs";
import { ldapTestText } from "./ldap-test-text";
import { LdapSettingsView } from "./ldap-settings";

vi.mock("@/lib/permissions", async (orig) => ({ ...(await orig<object>()), usePermissions: () => ({ can: () => false }) }));

describe("ldapTestText", () => {
  it.each([
    [["no_socket_connection", "invalid server address"], "Sunucu adı bulunamadı"],
    [["no_socket_connection", "socket connection error while opening: [Errno 111] Connection refused"], "bu portta bağlantı kabul etmiyor"],
    [["no_socket_connection", "socket connection error while opening: timed out"], "zamanında yanıt vermedi"],
    [["no_socket_connection", "socket ssl wrapping error: certificate verify failed"], "Güvenli bağlantı kurulamadı"],
    [["no_socket_connection", "x"], "Sunucuya bağlanılamadı"],
    [["bind_error", "invalidCredentials"], "Kullanıcı adı ya da parola yanlış"],
    [["bind_error", "protocolError"], "oturum açılamadı"],
    [["search_error"], "kişi aranamadı"],
    [["search_num_results_error"], "tek bir kişi bulmadı"],
    [["no_server_or_port"], "port boş"],
    [["no_username_or_password"], "Kullanıcı adını ve parolayı"],
    [["something_new", "x"], "Deneme tamamlanamadı"],
  ])("%j → a Turkish sentence", (errors, said) => {
    const r = ldapTestText(errors)!;
    expect(translate("tr", r.key)).toContain(said);
    expect(translate("tr", r.key)).not.toMatch(/errno|socket|_/i);
    expect(r.raw).toBe(errors.join(", "));
  });
  it("nothing to say without an error", () => expect(ldapTestText([])).toBeNull());
});

it("the page shows the sentence, the raw text only behind Ayrıntılar", async () => {
  vi.spyOn(crbs.org, "ldap").mockResolvedValue({ enabled: false, server: "x", port: 389 } as never);
  vi.spyOn(crbs.org, "testLdap").mockResolvedValue({ ok: false, connection_error: true, errors: ["no_socket_connection", "[Errno 111] Connection refused"] });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <LdapSettingsView />
      </I18nProvider>
    </QueryClientProvider>,
  );
  await user.type(await screen.findByLabelText("Kullanıcı adı"), "deneme");
  await user.type(screen.getByLabelText("Parola"), "x");
  await user.click(screen.getByRole("button", { name: /Dene/ }));
  expect(await screen.findByText(/bu portta bağlantı kabul etmiyor/)).toBeVisible();
  const raw = screen.getByText(/Errno 111/);
  expect(raw).not.toBeVisible();
  await user.click(screen.getByText("Ayrıntılar"));
  expect(raw).toBeVisible();
});
