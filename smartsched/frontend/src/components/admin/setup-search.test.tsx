/** IA lane B (ia-simplify §3.3): "Ayarlarda ara" filters the setup pages, Turkish-insensitively. */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { translate, type MessageKey } from "@/lib/i18n";
import { filterSetupSections, foldSearchText, matchesSearch, sectionSearchTexts, SetupSearch } from "./setup-search";
import { groupSetupSections, ALL_SETUP_SECTIONS } from "./wave1-sections";

const t = (k: MessageKey) => translate("tr", k);
const groups = groupSetupSections(ALL_SETUP_SECTIONS);

describe("foldSearchText / matchesSearch (TR diacritics, ı/i)", () => {
  it("unifies the dotted and dotless i and strips diacritics", () => {
    expect(foldSearchText("Tatİller")).toBe("tatiller");
    expect(foldSearchText("ISI")).toBe("isi");
    expect(foldSearchText("ısı")).toBe("isi");
    expect(foldSearchText("Öğretim üyesi, şifre ç")).toBe("ogretim uyesi, sifre c");
  });
  it("matches every word, order-free, with a prefix", () => {
    expect(matchesSearch("tatıl", ["Tatiller"])).toBe(true);
    expect(matchesSearch("ISI", ["Doluluk ısı haritası"])).toBe(true);
    expect(matchesSearch("saat ders", ["Ders saatleri"])).toBe(true);
    expect(matchesSearch("smtp", ["E-posta", "smtp sunucusu"])).toBe(true);
    expect(matchesSearch("xyz", ["Tatiller"])).toBe(false);
    expect(matchesSearch("   ", ["anything"])).toBe(true);
  });
  it("matches word starts only (FLT R2 #41): 'ai' is not found inside 'mail', 'dil' not inside 'bildirim'; a hyphen starts a word", () => {
    expect(matchesSearch("ai", ["mail", "detaylı"])).toBe(false);
    expect(matchesSearch("ai", ["AI anahtarı"])).toBe(true);
    expect(matchesSearch("dil", ["bildirim kutusu"])).toBe(false);
    expect(matchesSearch("dil", ["saat dilimi, diller"])).toBe(true);
    expect(matchesSearch("posta", ["E-posta"])).toBe(true);
  });
});

/** FLT R2 #41: the Kurulum search covers the controls inside a page (approval mode, the room-feature catalogue). */
describe("filterSetupSections: cards (FLT R2 #41)", () => {
  const first = (q: string) => filterSetupSections(groups, q, t)[0]?.items[0];
  const settings = ALL_SETUP_SECTIONS.find((s) => s.id === "settings")!;
  const rooms = ALL_SETUP_SECTIONS.find((s) => s.id === "rooms")!;

  it("'onay modu' and 'approval mode' find Kurum ayarları through its card; the row opens the card and names it", () => {
    expect(matchesSearch("onay modu", sectionSearchTexts(settings, t))).toBe(true);
    expect(matchesSearch("approval mode", sectionSearchTexts(settings, t))).toBe(true);
    const row = first("onay modu")!;
    expect(row.id).toBe("settings");
    expect(row.href).toMatch(/^\/admin\/settings#approval-mode/);
    expect(t(row.labelKey)).toBe("Kurum ayarları");
    expect(t(row.descriptionKey)).toBe("Rezervasyon onayı");
  });
  it("'özellik', 'derslik özellikleri', 'etiket' and 'room features' find the feature catalogue first (not Karşılama rehberi)", () => {
    for (const q of ["özellik", "derslik özellikleri", "etiket", "room features"]) {
      const row = first(q)!;
      expect(row?.id, q).toBe("rooms");
      expect(row.href).toBe("/admin/rooms?tab=features");
      expect(t(row.descriptionKey)).toBe("Özellikler");
    }
    expect(matchesSearch("özellik", sectionSearchTexts(rooms, t))).toBe(true);
  });
  it("a page found by its own words keeps its page row (href and blurb unchanged)", () => {
    const row = first("kurum")!;
    expect(row.id).toBe("settings");
    expect(row.href).toBe("/admin/settings");
    expect(row.descriptionKey).toBe(settings.descriptionKey);
  });
  it("coverage probe (r02-admin): every word finds at least one row and the first row is the page that holds the control", () => {
    const expected: Record<string, string> = {
      "onay modu": "settings",
      özellik: "rooms",
      "e-posta": "email",
      tatil: "holidays",
      LDAP: "authentication",
      dil: "settings",
      "ders saatleri": "schedules",
      KVKK: "kvkk",
      AI: "ai",
      SSO: "authentication",
      bakım: "settings",
      bina: "rooms",
      logo: "settings",
      parola: "users",
      yedek: "ops",
      denetim: "audit",
    };
    for (const [q, id] of Object.entries(expected)) expect(first(q)?.id, q).toBe(id);
  });
  it("while searching, the sections are ordered by their best match (Denetim kaydı before Erişim denetimi)", () => {
    const out = filterSetupSections(groups, "denetim", t);
    expect(out[0]!.id).toBe("system");
    expect(out.flatMap((g) => g.items.map((s) => s.id))).toContain("access");
    // a blank query keeps the index order
    expect(filterSetupSections(groups, "", t).map((g) => g.id)).toEqual(["people", "rooms", "calendar", "planning", "organisation", "system"]);
  });
});

describe("filterSetupSections", () => {
  it("'tatil' leaves one row, in the calendar section", () => {
    const out = filterSetupSections(groups, "tatil", t);
    expect(out).toHaveLength(1);
    expect(out[0]!.id).toBe("calendar");
    expect(out[0]!.items.map((s) => s.id)).toEqual(["holidays"]);
  });
  it("searches descriptions and keywords too ('smtp' → E-posta, 'ldap' → Oturum açma) and keeps every group when blank", () => {
    expect(filterSetupSections(groups, "smtp", t).flatMap((g) => g.items.map((s) => s.id))).toEqual(["email"]);
    expect(filterSetupSections(groups, "LDAP", t).flatMap((g) => g.items.map((s) => s.id))).toEqual(["authentication"]);
    expect(filterSetupSections(groups, "", t)).toHaveLength(6);
    expect(filterSetupSections(groups, "zzzz", t)).toHaveLength(0);
  });
});

describe("SetupSearch", () => {
  it("is a labelled search field with 16 px text on touch (M-03) and a 44 px clear button (M-02)", () => {
    const onChange = vi.fn();
    const { rerender } = render(<SetupSearch value="" onChange={onChange} count={23} />);
    const input = screen.getByRole("searchbox", { name: "Ayarlarda ara" });
    expect(input.className).toContain("pointer-coarse:text-base");
    expect(screen.getByTestId("setup-search-count")).toHaveTextContent("Sayfa adı, içerik veya anahtar kelime");
    expect(screen.queryByTestId("setup-search-clear")).toBeNull();
    fireEvent.change(input, { target: { value: "tat" } });
    expect(onChange).toHaveBeenCalledWith("tat");
    rerender(<SetupSearch value="tat" onChange={onChange} count={1} />);
    expect(screen.getByTestId("setup-search-count")).toHaveTextContent("1 sonuç");
    const clear = screen.getByRole("button", { name: "Aramayı temizle" });
    expect(clear.className).toContain("pointer-coarse:min-h-11");
    expect(clear.className).toContain("pointer-coarse:min-w-11");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onChange).toHaveBeenLastCalledWith("");
  });
});
