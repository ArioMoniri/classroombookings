/** T-R2-15 (R2-S-11, R2-M-10, R2-A-12, R2-S-21): the calendar-sync card's disabled state is quiet text (no live
 * region the toast probes count), the copy buttons carry a word and tell a refused clipboard, the link wraps. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/my-bookings",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), message: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
type Tokens = { enabled: boolean; feeds: { tokens: object[]; url_templates: object } };
const api = vi.hoisted(() => ({ sync: null as unknown, options: { rooms: [], room_groups: [], departments: [] } as object, fail: false, department: null as number | null }));
vi.mock("@/lib/api/client", async (orig) => {
  const real = await orig<typeof import("@/lib/api/client")>();
  return {
    ...real,
    request: async (path: string) => {
      if (path === "/auth/me") return { id: 5, username: "ayse", email: "ayse@uni.edu.tr", department_id: api.department };
      if (path === "/calendar/sync") return api.sync;
      if (path === "/calendar/feeds/options") return api.options;
      if (path === "/calendar/feeds/tokens" && api.fail) throw new real.HttpError(500, "Sunucu hatası");
      if (path === "/calendar/feeds/tokens" || path === "/calendar/feeds/reset") {
        const s = api.sync as Tokens;
        const kept = path.endsWith("reset") ? [] : s.feeds.tokens;
        api.sync = { ...s, feeds: { ...s.feeds, tokens: [...kept, { id: 7, label: "SmartSched", hint: "abcd", created_at: "2026-10-18T10:00:00Z" }] } };
      }
      if (path === "/calendar/feeds/tokens" || path === "/calendar/feeds/reset") return { id: 7, label: "SmartSched", token: "sst_x", hint: "abcd", urls: { mine: "/api/v1/calendar/feeds/sst_x/mine.ics", room: "/api/v1/calendar/feeds/sst_x/room/{id}.ics", department: "/api/v1/calendar/feeds/sst_x/department/{id}.ics" } };
      throw new Error(`unexpected ${path}`);
    },
  };
});

import { CalendarSyncPanel } from "./calendar-sync";

const sync = (enabled: boolean) => ({ enabled, feeds: { tokens: [], url_templates: { mine: "/m", room: "/r/{id}", department: "/d/{id}" } }, connectors: [], consent: { purpose: "calendar_sync", required: true, granted: true } });
function renderIt(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nProvider initialLocale="tr">{ui}</I18nProvider>
    </QueryClientProvider>,
  );
}

describe("T-R2-15 calendar-sync card", () => {
  beforeEach(() => {
    toast.success.mockReset();
    toast.error.mockReset();
    window.sessionStorage.clear();
    Object.defineProperty(window, "location", { configurable: true, value: { ...window.location, origin: "https://rez.uni.edu.tr", assign: vi.fn() } });
  });
  it("says sync is off as quiet text: no role=status / alert the toast probes would count", async () => {
    api.sync = sync(false);
    renderIt(<CalendarSyncPanel />);
    const off = await screen.findByTestId("sync-off");
    expect(off).toHaveTextContent("Takvim eşitleme yönetici tarafından kapatıldı.");
    expect(off).not.toHaveAttribute("role");
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("copy buttons carry a word; a refused clipboard toasts and selects the link field", async () => {
    const user = userEvent.setup();
    api.sync = sync(true);
    Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockRejectedValue(new DOMException("Write permission denied", "NotAllowedError")) }, configurable: true });
    renderIt(<CalendarSyncPanel />);
    await user.click(await screen.findByTestId("sync-create"));
    const field = await screen.findByTestId("sync-url-mine");
    expect(field.tagName).toBe("TEXTAREA");
    expect(field).toHaveValue("https://rez.uni.edu.tr/api/v1/calendar/feeds/sst_x/mine.ics");
    const copy = screen.getByTestId("sync-copy-mine");
    expect(copy).toHaveTextContent("Kopyala");
    expect(screen.getByTestId("sync-copy-webcal-mine")).toHaveTextContent("webcal kopyala");
    await user.click(copy);
    expect(toast.error).toHaveBeenCalledWith("Kopyalanamadı: bağlantıyı alandan seçin");
    expect(toast.success).not.toHaveBeenCalled();
    expect(field).toHaveFocus();
    // with a working clipboard the old toast stays
    Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true });
    await user.click(copy);
    expect(toast.success).toHaveBeenCalledWith("Bağlantı kopyalandı");
    // motion audit T11: the pressed button says it too, then goes back to its label
    expect(copy).toHaveTextContent("Kopyalandı");
    expect(screen.getByTestId("sync-copy-webcal-mine")).toHaveTextContent("webcal kopyala");
    await waitFor(() => expect(copy).toHaveTextContent(/^Kopyala$/), { timeout: 2500 });
  });
  it("HX12B-F03: links made elsewhere: the reset waits behind 'Gelişmiş' as a quiet button; one date is said once", async () => {
    const made = { id: 1, label: "SmartSched", hint: "abcd", created_at: "2026-10-18T10:00:00Z" };
    api.sync = { ...sync(true), feeds: { tokens: [made, { ...made, id: 2 }, { ...made, id: 3 }], url_templates: { mine: "/m", room: "/r/{id}", department: "/d/{id}" } } };
    renderIt(<CalendarSyncPanel />);
    const existing = await screen.findByTestId("sync-existing");
    expect(existing.textContent?.match(/18\.10\.2026/g)?.length).toBe(1);
    const reset = screen.getByTestId("sync-reset");
    const details = reset.closest("details");
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute("open");
    expect(details!.querySelector("summary")).toHaveTextContent("Gelişmiş");
    expect(reset.className).not.toMatch(/\bbg-tint\b/);
  });
});

describe("flow-loop R8: the private links", () => {
  const other = { id: 1, label: "SmartSched", hint: "wxyz", created_at: "2026-10-18T10:00:00Z" };
  const withLinks = () => ({ ...sync(true), feeds: { tokens: [other], url_templates: { mine: "/m", room: "/r/{id}", department: "/d/{id}" } } });
  beforeEach(() => {
    toast.success.mockReset();
    toast.error.mockReset();
    window.sessionStorage.clear();
    api.fail = false;
    api.options = { rooms: [{ id: 13, code: "A108", name: "A 108" }], room_groups: [], departments: [{ id: 4, name: "Psikoloji" }] };
  });

  it("#216: after 'Özel bağlantılarımı oluştur' the focus is on the new link; after a failure on the button", async () => {
    const user = userEvent.setup();
    api.sync = sync(true);
    api.fail = true;
    renderIt(<CalendarSyncPanel />);
    await user.click(await screen.findByTestId("sync-create"));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByTestId("sync-create")).toHaveFocus());
    api.fail = false;
    await user.click(screen.getByTestId("sync-create"));
    const field = await screen.findByTestId("sync-url-mine");
    await waitFor(() => expect(field).toHaveFocus());
  });

  it.each(["Vazgeç", "Escape"])("#217: %s in the reset dialog keeps 'Gelişmiş' open with the focus on the reset", async (how) => {
    const user = userEvent.setup();
    api.sync = withLinks();
    renderIt(<CalendarSyncPanel />);
    const details = (await screen.findByTestId("sync-advanced")) as HTMLDetailsElement;
    details.open = true;
    fireEvent(details, new Event("toggle"));
    await user.click(screen.getByTestId("sync-reset"));
    const dialog = await screen.findByRole("alertdialog");
    if (how === "Escape") await user.keyboard("{Escape}");
    else await user.click(within(dialog).getByRole("button", { name: how }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByTestId("sync-advanced")).toHaveAttribute("open");
    await waitFor(() => expect(screen.getByTestId("sync-reset")).toHaveFocus());
  });

  it("#218: the cards have a full name before anything is picked, and the picked name after", async () => {
    const user = userEvent.setup();
    api.sync = sync(true);
    renderIt(<CalendarSyncPanel />);
    await user.click(await screen.findByTestId("sync-create"));
    const room = await screen.findByTestId("sync-feed-room");
    expect(within(room).getByRole("heading")).toHaveTextContent(/^Derslik takvimi$/);
    expect(room).toHaveAccessibleName("Derslik takvimi");
    expect(within(screen.getByTestId("sync-feed-department")).getByRole("heading")).toHaveTextContent(/^Bölüm takvimi$/);
    await user.selectOptions(screen.getByTestId("sync-room-select"), "13");
    expect(within(room).getByRole("heading")).toHaveTextContent("A 108 dersliği");
  });

  it("#213: a link that Profil removed or renewed meanwhile is not shown as if it still worked", async () => {
    window.sessionStorage.setItem("smartsched.calendar-link.5", JSON.stringify({ hint: "abcd", urls: { mine: "/m", room: "/r/{id}", department: "/d/{id}" } }));
    api.sync = withLinks();
    renderIt(<CalendarSyncPanel />);
    expect(await screen.findByTestId("sync-existing")).toBeInTheDocument();
    expect(screen.queryByTestId("sync-url-mine")).toBeNull();
  });
});

describe("#300: only calendars the person may open", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    api.fail = false;
    api.sync = sync(true);
  });

  it("no department row when there is none, whatever department the account or the page names", async () => {
    const user = userEvent.setup();
    api.department = 4;
    api.options = { rooms: [], room_groups: [], departments: [] };
    renderIt(<CalendarSyncPanel departmentId={9} />);
    await user.click(await screen.findByTestId("sync-create"));
    await screen.findByTestId("sync-url-mine");
    expect(screen.queryByTestId("sync-feed-department")).toBeNull();
  });

  it("a department that is not offered gives no link until one is picked", async () => {
    const user = userEvent.setup();
    api.department = 9;
    api.options = { rooms: [], room_groups: [], departments: [{ id: 4, name: "Psikoloji" }] };
    renderIt(<CalendarSyncPanel />);
    await user.click(await screen.findByTestId("sync-create"));
    expect(await screen.findByTestId("sync-url-department")).toHaveValue("");
    expect(screen.getByTestId("sync-dept-select")).toHaveValue("");
    await user.selectOptions(screen.getByTestId("sync-dept-select"), "4");
    expect((screen.getByTestId("sync-url-department") as HTMLTextAreaElement).value).toContain("/department/4.ics");
    api.department = null;
  });
});

describe("FL-R20-ACA-001: no panel address, no subscription link", () => {
  const link = { available: false, reason: "no_public_url", message_tr: "Abonelik bağlantısı için yöneticinizin panel adresini girmesi gerekiyor.", message_en: "A subscription link needs the panel address." };
  const withLink = (state: object, tokens: object[] = [], connectors: object[] = []) => {
    const s = sync(true);
    return { ...s, connectors, feeds: { ...s.feeds, tokens, link: state } };
  };
  beforeEach(() => {
    window.sessionStorage.clear();
    api.options = { rooms: [], room_groups: [], departments: [] };
  });

  it("says why in the server's words, offers no link and points to the .ics download", async () => {
    api.sync = withLink(link, [], [{ provider: "google", label: "Google", configured: true, connected: false }]);
    renderIt(<CalendarSyncPanel />);
    expect(await screen.findByTestId("sync-no-address")).toHaveTextContent(link.message_tr);
    expect(screen.queryByTestId("sync-create")).toBeNull();
    expect(screen.getByTestId("sync-export-link")).toHaveAttribute("href", "/profile?calendar=1#calendar");
    // the account connection does not need the address
    expect(screen.getByTestId("sync-connect-google")).toBeInTheDocument();
  });

  it("a link made earlier, also one this tab still knows, is neither shown nor reset", async () => {
    window.sessionStorage.setItem("smartsched.calendar-link.5", JSON.stringify({ hint: "abcd", urls: { mine: "/m", room: "/r/{id}", department: "/d/{id}" } }));
    api.sync = withLink(link, [{ id: 7, label: "SmartSched", hint: "abcd", created_at: "2026-10-18T10:00:00Z" }]);
    renderIt(<CalendarSyncPanel />);
    await screen.findByTestId("sync-no-address");
    for (const id of ["sync-url-mine", "sync-google-mine", "sync-outlook-mine", "sync-reset", "sync-existing"]) expect(screen.queryByTestId(id)).toBeNull();
  });

  it("with an address nothing changes", async () => {
    api.sync = withLink({ available: true });
    renderIt(<CalendarSyncPanel />);
    expect(await screen.findByTestId("sync-create")).toBeInTheDocument();
    expect(screen.queryByTestId("sync-no-address")).toBeNull();
  });
});
