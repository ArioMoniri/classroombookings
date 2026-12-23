/** IA lane C: every former /settings?tab= value lands on the page and card that holds it now (spec §3.3 "Redirects"). */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SETTINGS_INDEX, settingsHref } from "./settings-index";
import { SETTINGS_TAB_REDIRECTS, settingsRedirect } from "./settings-redirects";

const APP = join(process.cwd(), "src/app/(app)");
const pathOf = (href: string) => href.split(/[?#]/)[0]!;

describe("settings redirects", () => {
  it("maps every organisation tab of the old Ayarlar page (and the two older ones) to a Kurulum address", () => {
    expect(Object.keys(SETTINGS_TAB_REDIRECTS).sort()).toEqual(["ai", "booking-rules", "channels", "import", "integrations", "ldap", "learning", "signin-security", "slots", "solver", "sso", "users"].sort());
    expect(settingsRedirect("solver")).toBe("/admin/planning#solver");
    expect(settingsRedirect("slots")).toBe("/admin/planning#slot-display");
    expect(settingsRedirect("learning")).toBe("/admin/planning#learning");
    expect(settingsRedirect("import")).toBe("/admin/planning#import");
    expect(settingsRedirect("sso")).toBe("/admin/authentication#sso");
    expect(settingsRedirect("signin-security")).toBe("/admin/authentication#signin-security");
    expect(settingsRedirect("channels")).toBe("/admin/email#channels");
    expect(settingsRedirect("ai")).toBe("/admin/integrations?area=ai#ai-key");
    expect(settingsRedirect("integrations")).toBe("/admin/integrations?area=calendar&setup=calendar.push");
  });

  it("the personal tabs stay on /settings; unknown values stay too", () => {
    expect(settingsRedirect("general")).toBeNull();
    expect(settingsRedirect("appearance")).toBeNull();
    expect(settingsRedirect(undefined)).toBeNull();
    expect(settingsRedirect("")).toBeNull();
    expect(settingsRedirect("constructor")).toBeNull();
  });

  it("every target is a page under app/(app) whose card (anchor or sheet) the index lists", () => {
    for (const [tab, href] of Object.entries(SETTINGS_TAB_REDIRECTS)) {
      expect(existsSync(join(APP, pathOf(href), "page.tsx")), `${tab} → ${href}`).toBe(true);
      if (tab === "users" || tab === "booking-rules") continue; // whole pages, not cards
      const card = SETTINGS_INDEX.find((c) => c.legacyTab === tab && settingsHref(c) === href);
      expect(card, `${tab}: ${href} is a card of the index`).toBeDefined();
    }
  });
});
