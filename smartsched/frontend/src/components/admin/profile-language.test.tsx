/**
 * P18-LANG (owner decision 2026-10-15: Turkish and English only): a user whose stored profile language is a
 * CRBS code (`de`, from a legacy import) keeps it and is shown English; the profile offers only tr / en.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider, useI18n } from "@/lib/i18n/provider";

const state = vi.hoisted(() => ({
  profile: { id: 7, email: "ogretmen@uni.edu.tr", username: "ogretmen", firstname: "Ayşe", lastname: "Yılmaz", displayname: null, ext: null, language: "de" as string | null, department_id: null, role: "TEACHER", role_name: "Öğretim elemanı" },
  put: vi.fn(),
  refresh: vi.fn(),
  success: vi.fn(),
  orgLanguage: "tr",
}));
vi.mock("sonner", () => ({ toast: { success: state.success, error: vi.fn(), message: vi.fn() } }));
vi.mock("next/navigation", () => ({ usePathname: () => "/profile", useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: state.refresh }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/api/crbs", async (orig) => {
  const real = await orig<typeof import("@/lib/api/crbs")>();
  return {
    ...real,
    useProfile: () => ({ data: state.profile, isLoading: false }),
    useCrbsMe: () => ({ data: { id: 7, force_password_reset: false } }),
    useOrgPublic: () => ({ data: { default_language: state.orgLanguage, languages: ["tr", "en"] } }),
    useOrgI18n: () => ({ data: { default_language: "tr", languages: ["tr", "en"] } }),
    crbs: { ...real.crbs, auth: { ...real.crbs.auth, putProfile: (body: unknown) => state.put(body) } },
  };
});

import { ProfileView } from "./profile-view";
import { useProfileLanguage } from "@/components/bookings/use-booking-format";

function Locale() {
  useProfileLanguage();
  return <p data-testid="locale">{useI18n().locale}</p>;
}

function renderProfile() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nProvider initialLocale="tr">
        <Locale />
        <ProfileView />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe("profile language: Turkish and English only", () => {
  beforeEach(() => {
    state.profile.language = "de";
    state.orgLanguage = "tr";
    state.put.mockReset();
    state.success.mockReset();
    state.put.mockImplementation(async (body: Record<string, unknown>) => ({ ...state.profile, ...body }));
    sessionStorage.clear();
  });

  // R2-A-19 (owner decision 2026-10-15, decided 2026-10-17): no third "Kurum varsayılanı (Türkçe)" entry
  it("offers Turkish and English only", () => {
    renderProfile();
    const select = screen.getByTestId("profile-language");
    expect(within(select).getAllByRole("option").map((o) => (o as HTMLOptionElement).value)).toEqual(["tr", "en"]);
    expect(select).not.toHaveTextContent("Kurum varsayılanı");
  });

  it("reads a stored institution-default preference as the institution's language", async () => {
    state.profile.language = null;
    state.orgLanguage = "en";
    renderProfile();
    expect(screen.getByTestId("profile-language")).toHaveValue("en");
    await userEvent.click(screen.getByTestId("profile-save"));
    await waitFor(() => expect(state.put).toHaveBeenCalledTimes(1));
    expect(state.put.mock.calls[0]![0]).not.toHaveProperty("language"); // nothing changes until the user picks one
    await userEvent.selectOptions(screen.getByTestId("profile-language"), "tr");
    await userEvent.click(screen.getByTestId("profile-save"));
    await waitFor(() => expect(state.put).toHaveBeenCalledTimes(2));
    expect(state.put.mock.calls[1]![0]).toMatchObject({ language: "tr" });
  });

  it("renders a user stored as de in English and keeps the stored code on save", async () => {
    renderProfile();
    // the session applies the profile language: de is shown English
    await waitFor(() => expect(screen.getByTestId("locale")).toHaveTextContent("en"));
    expect(screen.getByTestId("profile-language")).toHaveValue("en");
    expect(screen.getByText(/Your stored language \(de\) is no longer offered/)).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("profile-save"));
    await waitFor(() => expect(state.put).toHaveBeenCalledTimes(1));
    expect(state.put.mock.calls[0]![0]).not.toHaveProperty("language"); // de is kept, never re-sent
  });

  it("sends the language only when the user picks another one", async () => {
    renderProfile();
    await userEvent.selectOptions(screen.getByTestId("profile-language"), "tr");
    await userEvent.click(screen.getByTestId("profile-save"));
    await waitFor(() => expect(state.put).toHaveBeenCalledTimes(1));
    expect(state.put.mock.calls[0]![0]).toMatchObject({ language: "tr" });
  });

  it("#306: a language that changed also asks the server for the page's title", async () => {
    state.profile.language = "tr";
    sessionStorage.setItem("crbs.profile-language", "7");
    state.refresh.mockReset();
    renderProfile();
    await userEvent.click(screen.getByTestId("profile-save"));
    await waitFor(() => expect(state.success).toHaveBeenCalledTimes(1));
    expect(state.refresh).not.toHaveBeenCalled(); // the same language: nothing to ask for
    await userEvent.selectOptions(screen.getByTestId("profile-language"), "en");
    await userEvent.click(screen.getByTestId("profile-save"));
    await waitFor(() => expect(state.refresh).toHaveBeenCalledTimes(1));
  });

  it("#306: so does the language a session takes from the profile", async () => {
    state.profile.language = "en";
    state.refresh.mockReset();
    renderProfile();
    await waitFor(() => expect(screen.getByTestId("locale")).toHaveTextContent("en"));
    await waitFor(() => expect(state.refresh).toHaveBeenCalledTimes(1));
  });

  // T-R1-37 (round-1 R1-A-30): the "saved" toast is in the language just chosen, not the previous one
  it("says Saved after switching to English and Kaydedildi after switching back", async () => {
    state.profile.language = "tr";
    renderProfile();
    await waitFor(() => expect(screen.getByTestId("locale")).toHaveTextContent("tr"));
    await userEvent.selectOptions(screen.getByTestId("profile-language"), "en");
    await userEvent.click(screen.getByTestId("profile-save"));
    await waitFor(() => expect(state.success).toHaveBeenCalledTimes(1));
    expect(state.success).toHaveBeenLastCalledWith("Saved");
    await waitFor(() => expect(screen.getByTestId("locale")).toHaveTextContent("en"));
    state.profile.language = "en";
    await userEvent.selectOptions(screen.getByTestId("profile-language"), "tr");
    await userEvent.click(screen.getByTestId("profile-save"));
    await waitFor(() => expect(state.success).toHaveBeenCalledTimes(2));
    expect(state.success).toHaveBeenLastCalledWith("Kaydedildi");
  });
});

// #13 (R01-USR-6 / R01-ACA-7, regression of T-R1-12): a focused button that becomes `disabled` is blurred by desktop
// browsers and the keyboard user lands on <body>. While the save runs the button stays focusable (aria-disabled +
// aria-busy, the reject-dialog pattern) and keeps the focus after the "Kaydedildi" toast.
describe("#13: profile save keeps the focus", () => {
  beforeEach(() => {
    state.profile.language = "tr";
    state.put.mockReset();
    state.success.mockReset();
  });

  it("the save button is never `disabled`: aria-disabled + aria-busy while saving, focus stays on it afterwards", async () => {
    let release!: (v: unknown) => void;
    state.put.mockImplementation(() => new Promise((res) => (release = res)));
    renderProfile();
    const save = screen.getByTestId("profile-save");
    await userEvent.click(save);
    await waitFor(() => expect(save).toHaveAttribute("aria-busy", "true"));
    expect(save).not.toHaveAttribute("disabled");
    expect(save).toHaveAttribute("aria-disabled", "true");
    expect(document.activeElement).toBe(save);
    // a second press while it runs sends nothing
    await userEvent.click(save);
    expect(state.put).toHaveBeenCalledTimes(1);
    release({ ...state.profile });
    await waitFor(() => expect(state.success).toHaveBeenCalledWith("Kaydedildi"));
    await waitFor(() => expect(save).not.toHaveAttribute("aria-busy"));
    expect(save).not.toHaveAttribute("aria-disabled");
    expect(document.activeElement).toBe(save);
  });
});
