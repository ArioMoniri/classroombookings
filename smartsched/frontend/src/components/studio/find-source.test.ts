import { describe, expect, it } from "vitest";
import { findSource } from "./find-source";

const TEXT = "Tıp dersleri  A blokta olsun.\nHemşirelik’in akşam dersi OLMASIN. İNG 101 küçük derslikte.";
const cut = (q: string) => {
  const r = findSource(TEXT, q);
  return r && TEXT.slice(...r);
};

describe("findSource", () => {
  it("finds the sentence over case, spaces, line breaks and quote style", () => {
    expect(cut("tıp dersleri A blokta olsun")).toBe("Tıp dersleri  A blokta olsun");
    expect(cut("Hemşirelik'in akşam dersi olmasın.")).toBe("Hemşirelik’in akşam dersi OLMASIN");
    expect(cut("ing 101")).toBe("İNG 101");
    expect(cut("olsun. hemşirelik")).toBe("olsun.\nHemşirelik");
  });
  it("marks nothing for a reworded or empty quote", () => {
    expect(cut("Tıp dersleri B blokta")).toBeNull();
    expect(cut("")).toBeNull();
    expect(findSource(TEXT, null)).toBeNull();
    expect(findSource("a (b", "(b")).toBeNull();
  });
});
