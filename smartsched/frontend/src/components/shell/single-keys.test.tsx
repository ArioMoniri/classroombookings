/**
 * Round 19 (FL-R19-NAI-001): a stray letter must not change the page. "t" (theme) and "l" (language) are gone, a letter
 * does nothing while a dialog, a sheet or a menu is open, and the single-key shortcuts can be switched off for this
 * browser (WCAG 2.1.4). Theme, language and the shortcuts window are in the account menu and the command palette.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { useUiStore } from "@/stores/ui";

const h = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), setTheme: vi.fn(), saved: [] as unknown[] }));
vi.mock("next/navigation", () => ({ usePathname: () => "/bookings", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: h.push, replace: vi.fn(), refresh: h.refresh, prefetch: vi.fn() }) }));
vi.mock("next-themes", () => ({ useTheme: () => ({ theme: "system", setTheme: h.setTheme }) }));

import { ShortcutsSheet as CalendarShortcuts } from "@/components/timetable/shortcuts-sheet";
import { CommandPalette } from "./command-palette";
import { ShortcutsSheet } from "./shortcuts-sheet";
import { useGlobalShortcuts } from "./use-global-shortcuts";
import { UserMenu } from "./user-menu";

function Shortcuts() {
  useGlobalShortcuts();
  return null;
}
function wrap(ui: React.ReactNode) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <Shortcuts />
        {ui}
      </I18nProvider>
    </QueryClientProvider>,
  );
}
const press = (key: string, el: Element | Window = window) => fireEvent.keyDown(el, { key });
const go = (key: string, el?: Element) => {
  press("g", el);
  press(key, el);
};
/** the permission list (GET /auth/me) has answered once "g b" leads somewhere */
const armed = () =>
  waitFor(() => {
    go("b");
    expect(h.push).toHaveBeenCalledWith("/bookings");
  }).then(() => h.push.mockClear());

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn(); // cmdk; jsdom has none
  window.localStorage.clear();
  useUiStore.setState({ shortcutsOpen: false, paletteOpen: false, singleKeys: true });
  h.push.mockReset();
  h.refresh.mockReset();
  h.setTheme.mockReset();
  h.saved = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input instanceof Request ? input.url : input), "http://localhost").pathname;
    if (init?.method === "PUT") h.saved.push(JSON.parse(String(init.body)));
    const me = { id: 7, email: "a@example.test", username: "a", full_name: "A. T.", role: "TEACHER", permissions: ["book_single.create", "room.view"] };
    const body = path === "/api/v1/auth/me" ? me : path === "/api/v1/health" ? { version: "1" } : [];
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});

describe("single keys", () => {
  it("t and l do nothing; g then b still opens a page", async () => {
    wrap(<button type="button">x</button>);
    await armed();
    press("l", screen.getByText("x"));
    press("t", screen.getByText("x"));
    expect(h.refresh).not.toHaveBeenCalled();
    expect(h.setTheme).not.toHaveBeenCalled();
  });

  it.each([
    ["dialog", { role: "dialog", "aria-modal": "true" }],
    ["alertdialog", { role: "alertdialog" }],
    ["menu", { role: "menu" }],
    ["open list", { role: "listbox", "data-open": "" }],
  ])("nothing global while a %s is open, wherever the focus is", async (_n, attrs) => {
    wrap(<button type="button">page</button>);
    await armed();
    const layer = document.createElement("div");
    Object.entries(attrs).forEach(([k, v]) => layer.setAttribute(k, v));
    layer.innerHTML = "<button>chip</button>";
    document.body.appendChild(layer);
    for (const el of [layer.querySelector("button")!, screen.getByText("page")]) {
      go("b", el);
      press("?", el);
    }
    expect(h.push).not.toHaveBeenCalled();
    expect(useUiStore.getState().shortcutsOpen).toBe(false);
    layer.setAttribute("data-closed", ""); // the exit animation
    go("b");
    expect(h.push).toHaveBeenCalledWith("/bookings");
    layer.remove();
  });

  it("a layer that opens between g and the second key stops the sequence; a non-modal card does not", async () => {
    wrap(null);
    await armed();
    const card = document.createElement("div");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "false");
    document.body.appendChild(card);
    press("g");
    card.setAttribute("aria-modal", "true");
    press("b");
    expect(h.push).not.toHaveBeenCalled();
    card.setAttribute("aria-modal", "false");
    press("b"); // the g is used up
    expect(h.push).not.toHaveBeenCalled();
    go("b");
    expect(h.push).toHaveBeenCalledWith("/bookings");
    card.remove();
  });

  it("switched off in the shortcuts window: no letter and no ? any more, Ctrl+K stays; the choice is kept in the browser", async () => {
    wrap(<ShortcutsSheet />);
    await armed();
    press("?");
    const sw = await screen.findByRole("switch", { name: "Tek tuşlu kısayollar" });
    expect(sw).toBeChecked();
    await userEvent.click(sw);
    expect(sw).not.toBeChecked();
    expect(screen.getByTestId("shortcuts-sheet")).not.toHaveTextContent("sayfasına git");
    expect(JSON.parse(window.localStorage.getItem("smartsched.ui")!).state.singleKeys).toBe(false);
    act(() => useUiStore.setState({ shortcutsOpen: false }));
    await waitFor(() => expect(screen.queryByTestId("shortcuts-sheet")).toBeNull());
    go("b");
    press("?");
    expect(h.push).not.toHaveBeenCalled();
    expect(useUiStore.getState().shortcutsOpen).toBe(false);
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(useUiStore.getState().paletteOpen).toBe(true);
  });

  it("the calendar's own list of keys carries the same switch", async () => {
    wrap(<CalendarShortcuts open onOpenChange={() => undefined} />);
    await userEvent.click(await screen.findByRole("switch", { name: "Tek tuşlu kısayollar" }));
    expect(useUiStore.getState().singleKeys).toBe(false);
  });
});

describe("the shortcuts window names the keys of the grid and of the date picker (FL-R19-NAI-006)", () => {
  it("arrows, Home / End, Shift + arrows, Enter; days, weeks, four weeks; no t and no l", async () => {
    useUiStore.setState({ shortcutsOpen: true });
    wrap(<ShortcutsSheet />);
    const sheet = await screen.findByTestId("shortcuts-sheet");
    for (const text of ["Rezervasyon çizelgesi", "Tarih seçici", "Saatler ve derslikler arasında gezin", "Satırın başına ya da sonuna git", "Art arda ders saatlerini seç", "Önceki / sonraki gün", "Önceki / sonraki hafta", "Dört hafta geri / ileri"]) expect(sheet).toHaveTextContent(text);
    const keys = [...sheet.querySelectorAll("kbd")].map((k) => k.getAttribute("aria-label"));
    expect(keys).toEqual(expect.arrayContaining(["Home", "End", "Shift + ← / →", "PgUp", "PgDn"]));
    expect(keys).not.toContain("T");
    expect(keys).not.toContain("L");
  });
});

describe("where theme and language are now", () => {
  it("the account menu changes both and saves the language in the profile", async () => {
    wrap(<UserMenu compact />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await userEvent.click(screen.getByTestId("user-menu"));
    await userEvent.click(await screen.findByTestId("user-menu-theme"));
    expect(h.setTheme).toHaveBeenCalledWith("light");
    if (!screen.queryByTestId("user-menu-language")) await userEvent.click(screen.getByTestId("user-menu"));
    const lang = await screen.findByTestId("user-menu-language");
    expect(lang).toHaveTextContent("English");
    await userEvent.click(lang);
    await waitFor(() => expect(h.saved).toEqual([{ language: "en" }]));
    expect(h.refresh).toHaveBeenCalled();
  });

  it("the palette finds tema, dil and kısayol, without a key hint, and saves the language", async () => {
    useUiStore.setState({ paletteOpen: true });
    wrap(<CommandPalette />);
    const input = await screen.findByRole("combobox");
    for (const [q, name] of [["tema", "Temayı değiştir"], ["dil", "Dili değiştir"], ["kısayol", "Klavye kısayolları"]] as const) {
      await userEvent.clear(input);
      await userEvent.type(input, q);
      const row = (await screen.findByText(name)).closest("[role=option]")!;
      expect(row.querySelector("kbd")).toBeNull();
    }
    await userEvent.clear(input);
    await userEvent.type(input, "dil");
    await userEvent.click(await screen.findByText("Dili değiştir"));
    await waitFor(() => expect(h.saved).toEqual([{ language: "en" }]));
  });
});
