/** #273: names the product made read in the interface's language; the names of the backend's own list are all here. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { productName } from "./product-names";

describe("productName", () => {
  it("knows every built-in feature of the backend, in its own English words", () => {
    const py = readFileSync(resolve(__dirname, "../../../../backend/app/services/rooms_features.py"), "utf8");
    const block = (name: string) => py.slice(py.indexOf(`${name}: dict`), py.indexOf("\n}", py.indexOf(`${name}: dict`)));
    const pairs = (text: string) => new Map([...text.matchAll(/"([A-Z_]+)": \(?"([^"]+)"/g)].map((m) => [m[1]!, m[2]!]));
    const tr = pairs(block("TAG_LABELS"));
    const en = pairs(block("TAG_LABELS_EN"));
    expect(tr.size).toBeGreaterThan(4);
    for (const [tag, name] of tr) {
      expect(productName(name, "en"), tag).toBe(en.get(tag));
      expect(productName(name, "tr"), tag).toBe(name);
    }
  });
  it("buildings the import named, and nothing an administrator typed", () => {
    expect(productName("A Blok", "en")).toBe("Block A");
    expect(productName("A Blok", "tr")).toBe("A Blok");
    for (const own of ["Merkez Bina", "Amfi 2", "Eski A Blok", "Simülasyon"]) expect(productName(own, "en")).toBe(own);
  });
});
