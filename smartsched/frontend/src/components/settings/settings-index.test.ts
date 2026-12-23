/** IA lane C: the settings index is complete (no card of the eleven old tabs lost), bilingual and reachable. */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import en from "../../../messages/en.json";
import tr from "../../../messages/tr.json";
import { SETTINGS_INDEX, allowedSettingsCards, settingsHref } from "./settings-index";

const APP = join(process.cwd(), "src/app/(app)");
const get = (o: unknown, key: string): unknown => key.split(".").reduce<unknown>((a, k) => (a && typeof a === "object" ? (a as Record<string, unknown>)[k] : undefined), o);

/** the cards of the old settings-view.tsx (commit 28b49aee), tab by tab */
const FORMER_ORG_CARDS = {
  general: ["security-contact", "mail-notices"], // the org cards that sat in the personal Genel tab
  ai: ["ai-key", "ai-model", "ai-policy"],
  solver: ["solver", "relaxation"],
  import: ["import-hosts"],
  integrations: ["calendar-sync", "calendar-push", "public-schedule", "webhooks"],
  slots: ["slot-display"],
  learning: ["learning"],
  sso: ["sso"],
  channels: ["channels"],
  "signin-security": ["signin-security"],
};
const FORMER_PERSONAL_CARDS = ["general", "appearance", "accessibility"];

describe("settings index", () => {
  it("keeps every card: count before (17 organisation + 3 personal) = count after", () => {
    const former = Object.values(FORMER_ORG_CARDS).flat();
    expect(former).toHaveLength(17);
    const ids = SETTINGS_INDEX.map((c) => c.id);
    for (const id of [...former, ...FORMER_PERSONAL_CARDS]) expect(ids, id).toContain(id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(SETTINGS_INDEX.filter((c) => c.scope === "personal").map((c) => c.id).sort()).toEqual([...FORMER_PERSONAL_CARDS].sort());
    // the extra rows are pages that already existed under Kurulum (LDAP, SMTP), never a card that moved away
    expect(ids.filter((id) => !former.includes(id) && !FORMER_PERSONAL_CARDS.includes(id)).sort()).toEqual(["ldap", "smtp"]);
  });

  it("every card has a Turkish and an English title and page name", () => {
    for (const c of SETTINGS_INDEX) {
      for (const key of [c.labelKey, c.pageKey]) {
        const trText = get(tr, key);
        const enText = get(en, key);
        expect(typeof trText, `${c.id} tr ${key}`).toBe("string");
        expect(typeof enText, `${c.id} en ${key}`).toBe("string");
        expect(trText, `${c.id} ${key} has no placeholder`).not.toMatch(/\{\w+\}/);
      }
    }
  });

  it("every card points at a route that exists under app/(app) and its anchor id is on that page's component", () => {
    for (const c of SETTINGS_INDEX) {
      expect(existsSync(join(APP, c.route, "page.tsx")), `${c.id} route ${c.route}`).toBe(true);
      expect(settingsHref(c).startsWith(c.route)).toBe(true);
    }
    const sources = {
      "/admin/planning": readFileSync(join(process.cwd(), "src/components/admin/planning-settings.tsx"), "utf8"),
      "/admin/authentication": readFileSync(join(process.cwd(), "src/components/admin/ldap-settings.tsx"), "utf8"),
      "/admin/email": readFileSync(join(process.cwd(), "src/components/admin/email-settings.tsx"), "utf8"),
      "/admin/integrations": readFileSync(join(process.cwd(), "src/components/settings/ai-settings.tsx"), "utf8"),
      "/settings": readFileSync(join(process.cwd(), "src/components/settings/settings-view.tsx"), "utf8"),
    };
    for (const c of SETTINGS_INDEX) {
      if (!c.anchor) continue;
      expect(sources[c.route as keyof typeof sources], `${c.id} id="${c.anchor}"`).toContain(`id="${c.anchor}"`);
    }
  });

  it("every organisation card carries a permission; the personal ones are for everyone", () => {
    for (const c of SETTINGS_INDEX) {
      if (c.scope === "personal") expect(c.permission, c.id).toBeNull();
      else expect(c.permission?.length, c.id).toBeGreaterThan(0);
    }
  });

  it("filters by the route's gate and the card's own gate (no widening)", () => {
    const has = (perms: string[]) => (need: string | readonly string[] | undefined) => (need === undefined ? true : (Array.isArray(need) ? need : [need as string]).some((p) => perms.includes(p)));
    const nobody = allowedSettingsCards(has([])).map((c) => c.id);
    expect(nobody.sort()).toEqual([...FORMER_PERSONAL_CARDS].sort());
    const settingsOnly = allowedSettingsCards(has(["setup.settings"])).map((c) => c.id);
    expect(settingsOnly).toContain("solver");
    expect(settingsOnly).toContain("smtp");
    expect(settingsOnly).not.toContain("slot-display"); // planning.admin card
    expect(settingsOnly).not.toContain("ldap"); // setup.authentication page
    const planningOnly = allowedSettingsCards(has(["planning.admin"])).map((c) => c.id);
    expect(planningOnly).toContain("slot-display");
    expect(planningOnly).toContain("ai-policy");
    expect(planningOnly).not.toContain("channels");
  });
});
