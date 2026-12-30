/** #273: names the product made read in the interface's language (the backend's own list: tests/test_r10_whats_new.py). */
import { describe, expect, it } from "vitest";
import { productName } from "./product-names";

describe("productName", () => {
  it("the built-in features", () => {
    expect(productName("Bilgisayar laboratuvarı", "en")).toBe("Computer lab");
    expect(productName("Tıp Fakültesi dersliği", "en")).toBe("Medical faculty room");
    expect(productName("Bilgisayar laboratuvarı", "tr")).toBe("Bilgisayar laboratuvarı");
  });
  it("buildings the import named, and nothing an administrator typed", () => {
    expect(productName("A Blok", "en")).toBe("Block A");
    expect(productName("A Blok", "tr")).toBe("A Blok");
    for (const own of ["Merkez Bina", "Amfi 2", "Eski A Blok", "Simülasyon"]) expect(productName(own, "en")).toBe(own);
  });
});
