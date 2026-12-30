import type { useI18n } from "@/lib/i18n/provider";

type T = ReturnType<typeof useI18n>["t"];

/**
 * A closed day nobody named: a holiday week added without a label. The server sends an empty name, or the word "Tatil"
 * where the field has to say that the day is closed at all; either way the page says it in its own language (ADM-004).
 */
export function isUnnamedHoliday(name: string | null | undefined): boolean {
  return !name?.trim() || /^(tat[iİı]l|holiday)$/i.test(name.trim());
}

/** "23 Nisan"; "Tatil" / "Holiday" for a day without a name. */
export function holidayName(name: string | null | undefined, t: T): string {
  return isUnnamedHoliday(name) ? t("crbs.legend.holiday") : name!.trim();
}

/** "Tatil: 23 Nisan"; "Tatil" / "Holiday" for a day without a name. */
export function holidayLine(name: string | null | undefined, t: T): string {
  return isUnnamedHoliday(name) ? t("crbs.legend.holiday") : t("crbs.slot.reason.holiday", { name: name!.trim() });
}
