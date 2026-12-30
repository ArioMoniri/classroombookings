/** FL-R14-ADM-006: a season profile's booking limits are set in the form and said in one sentence. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { seasonsApi, type Profile, type ProfileList } from "@/lib/api/seasons";
import { I18nProvider } from "@/lib/i18n/provider";
import { limitsText, readLimits, writeLimits } from "./booking-limits";
import { SeasonProfiles } from "./season-profiles";

vi.mock("@/components/shell/term-switcher", () => ({ useActiveTerm: () => ({ term: { id: 2, name: "2026 Bahar" }, terms: [], isLoading: false }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const scopes = [
  { key: "all", label: { tr: "Bütün derslikler", en: "All rooms" } },
  { key: "tag:PC", label: { tr: "Bilgisayar laboratuvarı", en: "Computer lab" } },
];
const profile: Profile = {
  id: 1, key: "final_pc", version: 1, name: { tr: "Final PC", en: "Final PC" }, name_tr: "Final PC", name_en: "Final PC",
  applies_to: [{ season: "*", period_kind: "EXAM" }], solver_weights: {}, booking_overlays: [{ scope: "tag:PC", effect: "refuse", max_active_bookings: 2, max_advance_days: 14 }], peak_threshold_pct: 85,
  status: "draft", builtin: false, origin: "admin", parent_id: null, approved_at: null, explanation: {}, evidence: {}, source: "x", weights_diff: [],
};
const list: ProfileList = { profiles: [profile], weight_keys: [], defaults: {}, seasons: [], period_kinds: [{ key: "EXAM", label: { tr: "Sınav dönemi", en: "Exam period" } }], scopes };
const SAID = "Profil etkinken şu rezervasyonlar reddedilir: Bilgisayar laboratuvarı (kişi başına 2 etkin rezervasyondan fazlası ve 14 günden ilerisi).";

function mount() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr"><SeasonProfiles /></I18nProvider>
    </QueryClientProvider>,
  );
}

describe("FL-R14-ADM-006 booking limits of a profile", () => {
  beforeEach(() => {
    vi.spyOn(seasonsApi, "periods").mockResolvedValue({ term_id: 2, periods: [], segments: [] });
    vi.spyOn(seasonsApi, "profiles").mockResolvedValue(list);
  });
  afterEach(() => vi.restoreAllMocks());

  it("the row and the activate confirm say which bookings it refuses", async () => {
    mount();
    expect(await screen.findByTestId("profile-limits")).toHaveTextContent(SAID);
    fireEvent.click(screen.getByTestId("profile-activate"));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent(SAID);
  });

  it("the form sets a limit for a room type and sends it with the draft", async () => {
    const create = vi.spyOn(seasonsApi, "create").mockResolvedValue(profile);
    mount();
    fireEvent.click(await screen.findByTestId("profile-new"));
    const form = await screen.findByTestId("profile-form");
    fireEvent.change(within(form).getByTestId("pf-name-tr"), { target: { value: "Final" } });
    fireEvent.click(within(form).getByTestId("pf-limit-add"));
    fireEvent.click(within(form).getByTestId("pf-save"));
    expect(within(form).getByTestId("pf-error")).toHaveTextContent("en az bir sayı");
    fireEvent.change(within(form).getByTestId("pf-limit-scope-0"), { target: { value: "tag:PC" } });
    fireEvent.change(within(form).getByTestId("pf-limit-max_active_bookings-0"), { target: { value: "2" } });
    fireEvent.change(within(form).getByTestId("pf-limit-max_duration_minutes-0"), { target: { value: "120" } });
    expect(within(form).getByTestId("pf-limits-text")).toHaveTextContent("Bilgisayar laboratuvarı");
    // the refused press ends its double-press lock in a task of its own (press-once.ts): no person is quicker
    await act(() => new Promise((r) => setTimeout(r, 5)));
    await act(async () => { fireEvent.click(within(form).getByTestId("pf-save")); });
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0]![0].booking_overlays).toEqual([{ scope: "tag:PC", effect: "refuse", max_active_bookings: 2, max_duration_minutes: 120 }]);
  });

  it("a stored limit goes through the form unchanged, with the keys the form does not show", () => {
    const stored = [{ scope: "building:A", effect: "request", max_duration_minutes: 120, min_notice_workdays: 3, period_kinds: ["EXAM"] }];
    expect(writeLimits(readLimits(stored))).toEqual(stored);
    expect(limitsText(stored, "tr", scopes)).toBe("Profil etkinken şunlar onaya gider: A binası (aynı derslikte art arda 120 dakikadan uzunu ve 3 iş gününden yakını).");
    expect(limitsText([], "tr")).toBe("");
  });
});
