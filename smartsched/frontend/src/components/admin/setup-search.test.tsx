/** IA lane B (ia-simplify §3.3): "Ayarlarda ara" filters the setup pages, Turkish-insensitively. */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { translate, type MessageKey } from "@/lib/i18n";
import { filterSetupSections, foldSearchText, matchesSearch, SetupSearch } from "./setup-search";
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
