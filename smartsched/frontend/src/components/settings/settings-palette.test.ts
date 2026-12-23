/** IA lane C: ⌘K lists the settings cards by name under "Ayarlar" ("E-posta ve bildirimler › SMTP"). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { translate, type MessageKey } from "@/lib/i18n";
import { searchSettingsCards } from "./settings-index";

const admin = () => true;
const t = (k: MessageKey) => translate("tr", k);
const tEn = (k: MessageKey) => translate("en", k);

describe("settings cards in the palette", () => {
  it("'smtp' lists E-posta ve bildirimler › SMTP", () => {
    const rows = searchSettingsCards("smtp", admin, t);
    expect(rows.map((r) => `${r.page} › ${r.label}`)).toContain("E-posta ve bildirimler › SMTP");
  });
  it("folds Turkish ('cozucu' finds Çözücü, 'ogrenme' finds Öğrenme belleği) and searches keywords ('passkey')", () => {
    expect(searchSettingsCards("cozucu", admin, t).map((r) => r.id)).toContain("solver");
    expect(searchSettingsCards("ogrenme", admin, t).map((r) => r.id)).toContain("learning");
    expect(searchSettingsCards("passkey", admin, t).map((r) => r.id)).toContain("signin-security");
    expect(searchSettingsCards("anthropic", admin, tEn).map((r) => r.id)).toContain("ai-key");
  });
  it("lists nothing for an empty query and nothing a person may not open", () => {
    expect(searchSettingsCards("", admin, t)).toEqual([]);
    expect(searchSettingsCards("smtp", () => false, t)).toEqual([]);
    expect(searchSettingsCards("tema", () => false, t).map((r) => r.id)).toContain("appearance");
  });
  it("the palette renders the group from the index and opens the card's address", () => {
    const src = readFileSync(join(process.cwd(), "src/components/shell/command-palette.tsx"), "utf8");
    expect(src).toContain('import { searchSettingsCards, settingsHref } from "@/components/settings/settings-index"');
    expect(src).toContain('heading={t("palette.settingsGroup")}');
    expect(src).toContain("go(settingsHref(c))");
  });
});
