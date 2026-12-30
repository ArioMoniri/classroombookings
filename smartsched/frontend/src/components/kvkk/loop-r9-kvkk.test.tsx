/** Loop round 9, KVKK admin: the open inventory rows (#232), the counts before "Şimdi uygula" (#233), the typed word (#234), no table names (#235). */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

const state = vi.hoisted(() => ({ calls: [] as { path: string; method: string; body?: unknown }[], preview: null as unknown, runError: null as unknown, eraseError: null as unknown }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api/client", async (orig) => {
  const real = await orig<typeof import("@/lib/api/client")>();
  return {
    ...real,
    request: async (path: string, opts: { method?: string; body?: unknown; schema?: { parse: (v: unknown) => unknown } } = {}) => {
      const method = opts.method ?? "GET";
      state.calls.push({ path, method, body: opts.body });
      const out = (v: unknown) => (opts.schema ? opts.schema.parse(v) : v);
      if (path === "/admin/retention") return out([{ ...policy("audit"), last_run_at: "2026-12-29T01:00:00", last_result: { audit_events: 3, brand_new_table: 2 } }, policy("booking")]);
      if (path === "/admin/retention/preview") return out(state.preview);
      if (path === "/admin/retention/run") {
        if (state.runError) throw new real.HttpError(409, "409", { detail: state.runError });
        return out({});
      }
      if (path === "/admin/kvkk/inventory")
        return out({
          generated_at: "2026-12-30T09:00:00",
          classes: [
            { code: "audit", label_tr: "Denetim kaydı", label_en: "Audit log", tables: ["audit_events"], rows: { audit_events: 4 }, legal_basis: "KVKK m.5/2(ç)", kept: "730 gün" },
            { code: "wishes", label_tr: "Tercihler", label_en: "Wishes", tables: ["constraints"], rows: { constraints: 2 }, legal_basis: "Belirlenmedi", kept: null, to_confirm: ["legal_basis", "retention"] },
          ],
        });
      if (path === "/admin/dsr") return out([dsr("OPEN")]);
      if (path === "/admin/dsr/5/complete") {
        if (state.eraseError) throw new real.HttpError(422, "422", { detail: state.eraseError });
        return out({ ...dsr("DONE"), result: { counts: { known_devices: 2, brand_new_table: 1 } } });
      }
      throw new Error(`unexpected ${method} ${path}`);
    },
  };
});

import { DsrQueue } from "./dsr-queue";
import { InventoryTable } from "./inventory-table";
import { RetentionEditor } from "./retention-editor";

function policy(data_class: string) {
  return { data_class, label_tr: data_class === "audit" ? "Denetim kaydı" : "Rezervasyonlar", label_en: data_class, retain_days: 730, floor_days: 365, action: data_class === "booking" ? "anonymise" : "delete", enabled: data_class === "audit", legal_hold: false, legal_hold_reason: null, last_run_at: null, last_result: null, updated_at: null };
}
const dsr = (status: string) => ({ id: 5, kind: "erase", status, created_at: "2026-12-10T09:00:00", due_at: "2027-01-09T09:00:00", overdue: false, days_left: 10, subject: "A. Y.", downloadable: false });
const preview = (audit: number, notes = 0) => ({
  rules: [
    { ...policy("audit"), state: "run", counts: { audit_events: audit }, total: audit },
    { ...policy("booking"), state: "off", counts: {}, total: 0 },
  ],
  automatic: { helper_notes: notes },
  total: audit + notes,
});

function renderIt(ui: React.ReactNode, locale: "en" | "tr" = "tr") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nProvider initialLocale={locale}>{ui}</I18nProvider>
    </QueryClientProvider>,
  );
}
const posts = (path: string) => state.calls.filter((c) => c.path === path && c.method === "POST");

beforeEach(() => {
  state.calls = [];
  state.preview = preview(1200, 3);
  state.runError = null;
  state.eraseError = null;
});

describe("#232 inventory", () => {
  it("says what the KVKK officer must confirm, and only there", async () => {
    renderIt(<InventoryTable />);
    expect(await screen.findByTestId("inventory-undecided")).toHaveTextContent("1 satırın hukuki dayanağı ve süresi henüz belirlenmedi");
    expect(within(screen.getByTestId("inventory-wishes")).getAllByTestId("inventory-to-confirm")).toHaveLength(2);
    expect(screen.getByTestId("inventory-wishes")).toHaveTextContent("KVKK sorumlusu onaylamalı");
    expect(within(screen.getByTestId("inventory-audit")).queryByTestId("inventory-to-confirm")).toBeNull();
  });
});

describe("#233 the counts before the run", () => {
  it("lists every rule with its count and sends the confirmed total", async () => {
    renderIt(<RetentionEditor />);
    await userEvent.click(await screen.findByTestId("retention-run"));
    const dialog = await screen.findByTestId("retention-dialog");
    expect(await within(dialog).findByTestId("retention-preview-audit")).toHaveTextContent("1.200 denetim kaydı");
    expect(within(dialog).getByTestId("retention-preview-booking")).toHaveTextContent("Kural kapalı");
    expect(within(dialog).getByTestId("retention-preview-automatic")).toHaveTextContent("3 yardımcı notu");
    expect(posts("/admin/retention/run")).toHaveLength(0);
    await userEvent.click(within(dialog).getByTestId("retention-confirm"));
    await waitFor(() => expect(posts("/admin/retention/run")).toEqual([{ path: "/admin/retention/run", method: "POST", body: { expected: 1203 } }]));
    await waitFor(() => expect(screen.queryByTestId("retention-dialog")).toBeNull());
  });
  it("nothing to remove: says so and offers no confirm", async () => {
    state.preview = preview(0);
    renderIt(<RetentionEditor />);
    await userEvent.click(await screen.findByTestId("retention-run"));
    expect(await screen.findByText("Silinecek kayıt yok")).toBeInTheDocument();
    expect(screen.queryByTestId("retention-confirm")).toBeNull();
  });
  it("numbers that changed meanwhile: the new ones are shown and nothing is reported as done", async () => {
    state.runError = { code: "counts_changed", message_en: "changed", message_tr: "değişti", preview: preview(7) };
    renderIt(<RetentionEditor />);
    await userEvent.click(await screen.findByTestId("retention-run"));
    await userEvent.click(await screen.findByTestId("retention-confirm"));
    expect(await screen.findByTestId("retention-changed")).toHaveTextContent("hiçbir şey silinmedi");
    expect(screen.getByTestId("retention-preview-audit")).toHaveTextContent("7 denetim kaydı");
    expect(screen.getByTestId("retention-confirm")).toHaveTextContent("7");
  });
});

describe("#234 the typed word", () => {
  it("keeps the button off until SİL or ERASE is typed, and sends the word", async () => {
    renderIt(<DsrQueue />);
    await userEvent.click(await screen.findByTestId("dsr-complete-5"));
    const confirm = await screen.findByTestId("dsr-confirm");
    expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByTestId("dsr-word"), "sıl");
    expect(screen.getByTestId("dsr-word-error")).toHaveTextContent("Yazılan kelime eşleşmiyor.");
    expect(confirm).toBeDisabled();
    await userEvent.clear(screen.getByTestId("dsr-word"));
    await userEvent.type(screen.getByTestId("dsr-word"), "sil");
    expect(confirm).toBeEnabled();
    await userEvent.click(confirm);
    await waitFor(() => expect(posts("/admin/dsr/5/complete")[0]?.body).toEqual({ note: null, confirm_word: "sil" }));
  });
  it("a refusal needs no word; the server's refusal of the word reads at the field", async () => {
    state.eraseError = { code: "erase_word_mismatch", field: "confirm_word", message_en: "x", message_tr: "y" };
    renderIt(<DsrQueue />, "en");
    await userEvent.click(await screen.findByTestId("dsr-refuse-5"));
    expect(await screen.findByTestId("dsr-confirm")).toBeEnabled();
    expect(screen.queryByTestId("dsr-word")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(screen.getByTestId("dsr-complete-5"));
    await userEvent.type(await screen.findByTestId("dsr-word"), "ERASE");
    await userEvent.click(screen.getByTestId("dsr-confirm"));
    expect(await screen.findByTestId("dsr-word-error")).toHaveTextContent("The word does not match.");
  });
});

describe("#235 no table names", () => {
  it("the erasure result and the last run use words, also for a key this screen does not know", async () => {
    renderIt(<DsrQueue />);
    await userEvent.click(await screen.findByTestId("dsr-complete-5"));
    await userEvent.type(await screen.findByTestId("dsr-word"), "SİL{Enter}");
    const result = await screen.findByTestId("dsr-result");
    expect(result).toHaveTextContent("2 tanınan cihaz kaydı silindi");
    expect(result).toHaveTextContent("1 başka kayıt işlendi");
    expect(result.textContent).not.toMatch(/[a-z]+_[a-z]+/);
  });
  it("retention: the last run", async () => {
    renderIt(<RetentionEditor />);
    const line = await screen.findByTestId("retention-last-audit");
    expect(line).toHaveTextContent("3 denetim kaydı, 2 başka kayıt");
  });
});
