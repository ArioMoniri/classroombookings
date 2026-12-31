/** IA lane C: every former /settings?tab= value lands on the page and card that holds it now (spec §3.3 "Redirects"). */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SETTINGS_INDEX, settingsHref } from "./settings-index";
import { PERSONAL_FALLBACKS, SETTINGS_TAB_REDIRECTS, settingsRedirect } from "./settings-redirects";
import { PERSONAL_TABS } from "./settings-view";

const APP = join(process.cwd(), "src/app/(app)");
const pathOf = (href: string) => href.split(/[?#]/)[0]!;

describe("settings redirects", () => {
  it("maps every organisation tab of the old Ayarlar page (and the two older ones) to a Kurulum address", () => {
    expect(Object.keys(SETTINGS_TAB_REDIRECTS).sort()).toEqual(["ai", "booking-rules", "channels", "email", "general", "import", "integrations", "ldap", "learning", "signin-security", "slots", "solver", "sso", "users"].sort());
    expect(settingsRedirect("solver")).toBe("/admin/planning#solver");
    expect(settingsRedirect("slots")).toBe("/admin/planning#slot-display");
    expect(settingsRedirect("learning")).toBe("/admin/planning#learning");
    expect(settingsRedirect("import")).toBe("/admin/planning#import");
    expect(settingsRedirect("sso")).toBe("/admin/authentication#sso");
    expect(settingsRedirect("signin-security")).toBe("/admin/authentication#signin-security");
    expect(settingsRedirect("channels")).toBe("/admin/email#channels");
    expect(settingsRedirect("ai")).toBe("/admin/ai#ai-key");
    expect(settingsRedirect("integrations")).toBe("/admin/integrations?area=calendar&setup=calendar.push");
    // FLT R2 #42: the old E-posta tab is the whole Kurulum › E-posta page; the old Genel tab is Kurum ayarları' first card
    expect(settingsRedirect("email")).toBe("/admin/email");
    expect(settingsRedirect("general")).toBe("/admin/settings#general");
    expect(readFileSync(join(process.cwd(), "src/components/admin/org-settings.tsx"), "utf8")).toContain('id="general"');
  });

  it("the personal tabs stay on /settings (settings-view.tsx PERSONAL_TABS reads ?tab=kisisel|gorunum); unknown values stay too", () => {
    expect(PERSONAL_TABS).toEqual(["kisisel", "gorunum"]);
    expect(settingsRedirect("kisisel")).toBeNull();
    expect(settingsRedirect("gorunum")).toBeNull();
    expect(settingsRedirect("appearance")).toBeNull();
    expect(settingsRedirect(undefined)).toBeNull();
    expect(settingsRedirect("")).toBeNull();
    expect(settingsRedirect("constructor")).toBeNull();
  });

  it("every target is a page under app/(app) whose card (anchor or sheet) the index lists", () => {
    for (const [tab, href] of Object.entries(SETTINGS_TAB_REDIRECTS)) {
      expect(existsSync(join(APP, pathOf(href), "page.tsx")), `${tab} → ${href}`).toBe(true);
      if (tab === "users" || tab === "booking-rules" || tab === "email" || tab === "general") continue; // whole pages (general: the page's first card), not index cards
      // the old Entegrasyonlar tab is the calendar sheet as a whole: the address of its cards without the card (#237)
      const card = SETTINGS_INDEX.find((c) => c.legacyTab === tab && (settingsHref(c) === href || (c.anchor === null && settingsHref(c).split("#")[0] === href)));
      expect(card, `${tab}: ${href} is a card of the index`).toBeDefined();
    }
  });

  // ENH R4 #105: a booker's old link never lands on the admin refusal page
  it("without the target page's permission the old tab lands on the person's own page (Tercihler, Profil)", () => {
    const none = () => false;
    const all = () => true;
    expect(settingsRedirect("general", none)).toBe("/settings");
    expect(settingsRedirect("email", none)).toBe("/profile#notifications");
    expect(settingsRedirect("integrations", none)).toBe("/profile?calendar=1");
    expect(settingsRedirect("solver", none)).toBe("/settings");
    expect(settingsRedirect("users", none)).toBe("/settings");
    // admins and the permission-less call (the server page's "is this a legacy tab?" check) are unchanged
    expect(settingsRedirect("general", all)).toBe("/admin/settings#general");
    expect(settingsRedirect("email")).toBe("/admin/email");
    expect(settingsRedirect("kisisel", none)).toBeNull();
    for (const href of Object.values(PERSONAL_FALLBACKS)) expect(existsSync(join(APP, pathOf(href), "page.tsx")), href).toBe(true);
    expect(readFileSync(join(process.cwd(), "src/components/admin/profile-view.tsx"), "utf8")).toContain('id="notifications"');
  });
});
