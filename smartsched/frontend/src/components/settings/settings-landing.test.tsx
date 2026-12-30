/** #237: a link to one settings card ends at that card: scrolled to, focused, marked for a moment. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SETTINGS_INDEX, landingIdOf, settingsHref } from "./settings-index";
import { MARK_MS, landOn, landingFor } from "./settings-landing";

const locOf = (href: string) => {
  const u = new URL(href, "http://x");
  return { pathname: u.pathname, search: u.search, hash: u.hash };
};

describe("which card an address names", () => {
  it.each(SETTINGS_INDEX.map((c) => [c.id, c] as const))("%s: the ⌘K link ends at the card", (_id, c) => {
    expect(settingsHref(c)).toContain(`#${landingIdOf(c)}`);
    expect(landingFor(locOf(settingsHref(c)))).toBe(landingIdOf(c));
  });
  it("leaves every other anchor alone", () => {
    expect(landingFor(locOf("/admin/integrations?area=calendar"))).toBeNull();
    expect(landingFor(locOf("/admin/settings#general"))).toBeNull();
    expect(landingFor(locOf("/settings?tab=gorunum#general"))).toBeNull();
  });
  it("the cards of the sheets carry their ids themselves, wherever a sheet shows them", () => {
    const at = (f: string) => readFileSync(join(process.cwd(), "src/components", f), "utf8");
    expect(at("public-schedule/public-schedule-admin.tsx")).toContain('<Card id="public-schedule"');
    expect(at("settings/calendar-sync-admin.tsx")).toContain('<Card id="calendar-sync"');
    expect(at("settings/calendar-push-admin.tsx")).toContain('<Card id="calendar-push"');
    expect(at("settings/webhooks-admin.tsx")).toContain('<Card id="webhooks"');
    expect(at("shell/app-shell.tsx")).toContain("<SettingsLanding />");
    expect(at("shell/command-palette.tsx")).toContain("requestLanding()");
  });
});

describe("landing on the card", () => {
  const scroll = vi.fn();
  let top = 60;
  let height = 100;
  beforeEach(() => {
    vi.useFakeTimers();
    scroll.mockClear();
    Element.prototype.scrollIntoView = scroll;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => ({ top, height }) as DOMRect);
    top = 60;
    height = 100;
    document.body.innerHTML = '<h2 id="title" tabindex="-1">Google Takvim</h2><div id="gate" hidden><div id="public-schedule">Herkese açık</div></div>';
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });
  const el = () => document.getElementById("public-schedule")!;
  const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

  it("waits for the card to be shown, then scrolls, focuses and marks it, and the mark goes away", () => {
    landOn("public-schedule");
    pass(500);
    expect(scroll).not.toHaveBeenCalled();
    document.getElementById("gate")!.hidden = false;
    height = 0; // its section is there, its settings are not
    pass(200);
    expect(scroll).not.toHaveBeenCalled();
    height = 100;
    pass(200);
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(el()).toHaveFocus();
    expect(el()).toHaveAttribute("data-landed");
    pass(MARK_MS);
    expect(el()).not.toHaveAttribute("data-landed");
  });

  it("the sheet's own opening focus does not keep it, the person's key does", () => {
    document.getElementById("gate")!.hidden = false;
    landOn("public-schedule");
    document.getElementById("title")!.focus();
    pass(100);
    expect(el()).toHaveFocus();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
    document.getElementById("title")!.focus();
    pass(500);
    expect(document.getElementById("title")).toHaveFocus();
  });

  it("follows the card when something above it grows, and opens a folded card", () => {
    document.body.innerHTML = '<details id="import"><summary>Gelişmiş</summary></details>';
    const card = document.getElementById("import") as HTMLDetailsElement;
    landOn("import");
    expect(card.open).toBe(true);
    top = 400;
    pass(100);
    expect(scroll).toHaveBeenCalledTimes(2);
  });
});
