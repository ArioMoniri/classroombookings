/** FL-R19-ADM-005: request rows said only "#17", settings rows showed their keys. */
import { describe, expect, it } from "vitest";
import { translate, type MessageKey } from "@/lib/i18n";
import { requestTail } from "./audit-model";
import { settingKeyOf, settingName } from "./setting-names";

const tr = (k: MessageKey, v?: Record<string, string | number>) => translate("tr", k, v);
const en = (k: MessageKey, v?: Record<string, string | number>) => translate("en", k, v);

describe("audit rows in words", () => {
  it("a request names its room, date and period", () => {
    const e = { entity_type: "approval_request", entity_id: "17", refs: { request: { room: "A 102", date: "2026-02-19", period: "P1" } } };
    expect(requestTail(e, (d) => d.split("-").reverse().join("."))).toBe("A 102 · 19.02.2026 · P1 · #17");
    expect(requestTail({ ...e, refs: {} }, (d) => d)).toBeNull();
  });
  it("a setting reads as its section and name; a key without words as its section", () => {
    expect(settingName("smtp.port", tr)).toBe("E-posta sunucusu: bağlantı noktası");
    expect(settingName("bookings.approval_mode", tr)).toBe("Rezervasyon: onay düzeni");
    expect(settingName("bookings.approval_mode", en)).toBe("Booking: approval mode");
    expect(settingName("org.name", tr)).toBe("Kurum adı");
    expect(settingName("ai.routes", tr)).toBe("Yapay zekâ");
    expect(settingName("solver_workers", tr)).toBe("Diğer ayar");
    expect(settingKeyOf({ entity_type: "settings", entity_id: "smtp.port" })).toBe("smtp.port");
    expect(settingKeyOf({ entity_type: "room", entity_id: "4" })).toBeNull();
  });
});
