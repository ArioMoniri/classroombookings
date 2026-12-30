/**
 * BUG-02 (launch video, 2026-10-18): the audit diff table showed raw field names (`room_id`) and raw ids (14 → 17).
 * The field column reads a label in the UI language ("Derslik" / "Room"); an id the backend named for this viewer
 * (`refs`, app/services/audit_refs.py) reads as the name, an id it did not name stays a number.
 */
import { describe, expect, it } from "vitest";
import { dateFormatter } from "@/components/bookings/date-format";
import { ACTION_PREFIX_ENTITY, ACTION_PREFIXES, AUDIT_FIELD_KEYS, diffRows, diffValueText, fieldLabel, isErasedAccount } from "./audit-model";
import { entityLabel } from "./audit-view";
import { translate, type MessageKey } from "@/lib/i18n";

const tr = (k: MessageKey, v?: Record<string, string | number>) => translate("tr", k, v);
const en = (k: MessageKey, v?: Record<string, string | number>) => translate("en", k, v);
const RAW = /^[a-z]+(_[a-z]+)+$|_id\b/;

describe("BUG-02 audit diff labels", () => {
  it("names the booking fields in Turkish and English", () => {
    expect(fieldLabel("room_id", tr)).toBe("Derslik");
    expect(fieldLabel("room_id", en)).toBe("Room");
    expect(fieldLabel("user_id", tr)).toBe("Kişi");
    expect(fieldLabel("period_id", tr)).toBe("Ders saati");
    expect(fieldLabel("start_period", tr)).toBe("İlk ders saati");
    expect(fieldLabel("cancel_reason", en)).toBe("Cancellation reason");
  });
  it("never shows a snake_case key, not even for a field without a label", () => {
    for (const f of Object.keys(AUDIT_FIELD_KEYS)) {
      expect(fieldLabel(f, tr), f).not.toMatch(RAW);
      expect(fieldLabel(f, en), f).not.toMatch(RAW);
    }
    expect(fieldLabel("some_new_field", en)).toBe("Some new field");
  });
  it("#236: approval, import and account fields read in Turkish", () => {
    expect(["booking_ids", "room", "rule_id", "held_until", "expires_at"].map((f) => fieldLabel(f, tr))).toEqual(["Rezervasyonlar", "Derslik", "Onay kuralı", "Yer tutma sonu", "Son geçerlilik"]);
    expect(["filename", "warnings_count", "is_active", "auth_source"].map((f) => fieldLabel(f, tr))).toEqual(["Dosya adı", "Uyarı sayısı", "Etkin", "Hesap kaynağı"]);
    for (const f of Object.keys(AUDIT_FIELD_KEYS)) for (const t of [tr, en]) expect(fieldLabel(f, t), f).not.toMatch(/^wave1\./);
  });
  it("#236: the action filter names records, and an erased account has no made-up name", () => {
    const names = ACTION_PREFIXES.map((p) => entityLabel(ACTION_PREFIX_ENTITY[p], tr));
    expect(names).toContain("Rezervasyon");
    expect(new Set(names).size).toBe(names.length);
    for (const n of names) expect(n).not.toMatch(/[._*]/);
    expect(isErasedAccount("silinmis-446618b2")).toBe(true);
    expect(isErasedAccount("silinmis.ad")).toBe(false);
  });
  it("shows the names the backend resolved for this viewer, and the number otherwise", () => {
    const e = { diff: { room_id: [14, 17], user_id: [5, 9] }, before: null, after: null, refs: { room_id: { "14": "A 101", "17": "A 106" }, user_id: { "9": "Ayşe Yılmaz" } } };
    const [room, user] = diffRows(e);
    expect(diffValueText(room!.field, room!.before, e.refs)).toBe("A 101");
    expect(diffValueText(room!.field, room!.after, e.refs)).toBe("A 106");
    expect(diffValueText(user!.field, user!.after, e.refs)).toBe("Ayşe Yılmaz");
    expect(diffValueText(user!.field, user!.before, e.refs)).toBe("5"); // not visible to this viewer: the id only
    expect(diffValueText("notes", null, e.refs)).toBe("—");
    expect(diffValueText("is_bookable", true, undefined, { yes: "evet", no: "hayır" })).toBe("evet");
  });
});

it("R15 ADM-007: a time in a diff cell is written with the page's date patterns, never as the raw stamp", () => {
  const dates = dateFormatter(null, "tr");
  const cell = (v: unknown) => diffValueText("expires_at", v, undefined, undefined, dates);
  // the deadline is on the booking clock: 11:50 in every browser zone
  expect(cell("2027-02-09T11:50:00+03:00")).toBe(dates.wallTime("2027-02-09T11:50:00+03:00"));
  expect(cell("2027-02-09T11:50:00+03:00")).toMatch(/^9 Şub 2027 11:50$/);
  expect(cell("2027-02-09")).toBe("09.02.2027");
  expect(cell("2027-02-09T11:50:00")).not.toContain("T");
  expect(cell("P5")).toBe("P5");
});
