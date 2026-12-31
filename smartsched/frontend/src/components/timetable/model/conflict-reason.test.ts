import { describe, expect, it } from "vitest";
import { reasonText } from "./conflict-reason";

describe("reasonText", () => {
  it("names the other class, never its internal number", () => {
    expect(reasonText("room overlap: A 204 with #98", "tr", (id) => (id === 98 ? "PHY 102 §1" : null))).toBe("A 204 bu saatte PHY 102 §1 ile dolu");
    expect(reasonText("room overlap: A 204 with #98", "tr")).toBe("A 204 bu saatte başka bir derste");
    expect(reasonText("room overlap: A 204 with #98", "en")).toBe("A 204 is taken by another class at this time");
  });
  it("reads capacity, exam seats and blocks", () => {
    expect(reasonText("capacity: 175 > 156", "tr")).toBe("Kapasite aşılıyor: 175 öğrenci, 156 koltuk");
    expect(reasonText("seats: A 204 90 > 74", "tr")).toBe("A 204 sınav kapasitesi aşılıyor: 90 öğrenci, 74 koltuk");
    expect(reasonText("block: A 204 ETKİNLİK", "tr")).toBe("Takvimde kapalı: A 204 ETKİNLİK");
  });
  it("never passes an unknown English text on", () => {
    expect(reasonText("something new: #4", "tr")).toBe("Bu yerleşim bir kuralla çakışıyor");
  });
});
