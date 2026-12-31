/** W3E-04: the KVKK transfer register on its two admin pages: nothing is filled in, and the open fields are named. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

const state = vi.hoisted(() => ({ puts: [] as { path: string; body: unknown }[] }));
const OPEN = ["kvkk_mechanism", "region", "zdr", "retention"];
const provider = (id: string, credentials: boolean) => ({
  id,
  label_tr: id,
  label_en: id,
  kind: "cloud",
  secrets: ["api_key"],
  keys: { api_key: { set: credentials } },
  has_credentials: credentials,
  usable: credentials,
  transfer: {},
  transfer_ok: false,
  transfer_missing: OPEN,
});
const telegram = {
  kind: "telegram",
  label_tr: "Telegram",
  label_en: "Telegram",
  link: "telegram_deeplink",
  enabled: false,
  sent_this_month: 3,
  enabled_requested: true,
  configured: true,
  content_mode: "link_only",
  secrets: { bot_token: true },
  transfer: {},
  transfer_missing: OPEN,
  missing: ["transfer"],
};
/** every save moves `updated_at`; the sign-off is stored once it was sent */
const channel = () => {
  const signed = state.puts.some((p) => "kvkk_signoff" in (p.body as object));
  return { ...telegram, updated_at: `2026-12-30T08:00:0${state.puts.length}`, kvkk_signoff: signed ? { signed: true, legal_basis: "m. 9", officer: null } : null };
};
vi.mock("@/lib/api/client", async (orig) => {
  const real = await orig<typeof import("@/lib/api/client")>();
  return {
    ...real,
    request: async (path: string, o?: { method?: string; body?: unknown; schema?: { parse: (v: unknown) => unknown } }) => {
      if (o?.method === "PUT") state.puts.push({ path, body: o.body });
      const parse = (v: unknown) => (o?.schema ? o.schema.parse(v) : v);
      if (path === "/ai/admin/providers") return parse({ providers: [provider("anthropic", true), provider("openai", false)], kvkk_mechanisms: ["standard_contract", "adequacy"] });
      if (path === "/ai/admin/providers/anthropic") return parse(provider("anthropic", true));
      if (path === "/channels/admin") return parse({ channels: [channel()], public_url: "https://planlama.example", kvkk_mechanisms: ["standard_contract", "adequacy"] });
      if (path === "/channels/admin/telegram") return parse(channel());
      if (path === "/channels/admin/deliveries") return parse([]);
      throw new Error(`unexpected ${path}`);
    },
  };
});

import { ProvidersTab } from "@/components/admin/ai/providers-tab";
import { ChannelsAdmin } from "@/components/channels/channels-admin";

function renderIt(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nProvider initialLocale="tr">{ui}</I18nProvider>
    </QueryClientProvider>,
  );
}
beforeEach(() => void (state.puts = []));

describe("transfer register", () => {
  it("names the open fields of a provider in use and sends the answers as typed", async () => {
    renderIt(<ProvidersTab canEdit />);
    const box = within(await screen.findByTestId("ai-transfer-anthropic"));
    expect(box.getByText(/Eksik: aktarım dayanağı, bölge, sıfır veri saklama, saklama süresi/)).toBeInTheDocument();
    // no key: one word in the closed line, the list in the opened form
    const other = screen.getByTestId("ai-transfer-openai");
    expect(other.querySelector("summary")).toHaveTextContent(/· Eksik$/);
    expect(screen.getByTestId("ai-transfer-open-openai")).toHaveTextContent("Eksik: aktarım dayanağı, bölge, sıfır veri saklama, saklama süresi");
    expect(screen.queryByTestId("ai-transfer-open-anthropic")).toBeNull(); // its closed line has the list
    const zdr = box.getByLabelText("Sıfır veri saklama (ZDR)");
    expect(zdr).toHaveValue(""); // not answered is not "no"
    await userEvent.selectOptions(box.getByLabelText("Aktarım dayanağı (KVKK md. 9)"), "adequacy");
    await userEvent.selectOptions(zdr, "false");
    await userEvent.click(screen.getByTestId("ai-provider-save-anthropic"));
    await waitFor(() => expect(state.puts).toHaveLength(1));
    expect(state.puts[0]!.body).toMatchObject({ transfer: { kvkk_mechanism: "adequacy", zdr: false } });
  });

  it("a channel says the record is missing and saves it next to the sign-off", async () => {
    renderIt(<ChannelsAdmin />);
    expect(await screen.findByTestId("channel-missing-telegram")).toHaveTextContent("KVKK aktarım kaydı");
    expect(screen.getByTestId("channel-sent-telegram")).toHaveTextContent("Bu ay gönderilen: 3");
    await userEvent.click(screen.getByTestId("channel-toggle-telegram"));
    const form = within(screen.getByTestId("channel-transfer-telegram"));
    expect(form.getByText(/Eksik: aktarım dayanağı/)).not.toHaveClass("truncate"); // on a phone the list ended in "…"
    await userEvent.type(form.getByLabelText("Verinin işlendiği bölge"), "test");
    await userEvent.selectOptions(form.getByLabelText("Sıfır veri saklama (ZDR)"), "true");
    await userEvent.click(screen.getByTestId("channel-transfer-save-telegram"));
    await waitFor(() => expect(state.puts).toEqual([{ path: "/channels/admin/telegram", body: { transfer: { region: "test", zdr: true } } }]));
  });

  it("signing off keeps what was already chosen in the transfer entry", async () => {
    renderIt(<ChannelsAdmin />);
    await userEvent.click(await screen.findByTestId("channel-toggle-telegram"));
    await userEvent.type(screen.getByTestId("kvkk-basis-telegram"), "m. 9");
    await userEvent.selectOptions(screen.getByTestId("ai-transfer-mech-telegram"), "adequacy");
    await userEvent.click(screen.getByTestId("kvkk-sign-telegram"));
    expect(await screen.findByTestId("kvkk-withdraw-telegram")).toBeInTheDocument(); // the stored sign-off is on the page
    expect(screen.getByTestId("ai-transfer-mech-telegram")).toHaveValue("adequacy");
  });
});
