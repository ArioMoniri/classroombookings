/**
 * The grid's own flags on a class (`services/grid.py`: "room overlap: A 204 with #98", "capacity: 175 > 156",
 * "seats: A 204 90 > 74", "block: A 204 ETKİNLİK") as a sentence in the reader's language. The inspector showed them
 * as they are: English, with an internal number (FL-R13-ADM-003).
 */
export type ReasonLang = "tr" | "en";

const T = {
  tr: {
    overlap: (room: string, other: string | null) => (other ? `${room} bu saatte ${other} ile dolu` : `${room} bu saatte başka bir derste`),
    capacity: (n: string, cap: string) => `Kapasite aşılıyor: ${n} öğrenci, ${cap} koltuk`,
    seats: (room: string, n: string, cap: string) => `${room} sınav kapasitesi aşılıyor: ${n} öğrenci, ${cap} koltuk`,
    block: (what: string) => `Takvimde kapalı: ${what}`,
    other: "Bu yerleşim bir kuralla çakışıyor",
  },
  en: {
    overlap: (room: string, other: string | null) => (other ? `${room} is taken by ${other} at this time` : `${room} is taken by another class at this time`),
    capacity: (n: string, cap: string) => `Over capacity: ${n} students, ${cap} seats`,
    seats: (room: string, n: string, cap: string) => `${room} exam seats exceeded: ${n} students, ${cap} seats`,
    block: (what: string) => `Blocked in the calendar: ${what}`,
    other: "This placement breaks a rule",
  },
} as const;

/** `labelOf`: the name of another class of the same run; without it (or for a class not loaded) no number is shown. */
export function reasonText(reason: string, lang: ReasonLang, labelOf?: (assignmentId: number) => string | null | undefined): string {
  const t = T[lang];
  let m = /^room overlap: (.+) with #(\d+)$/.exec(reason);
  if (m) return t.overlap(m[1], labelOf?.(Number(m[2])) ?? null);
  m = /^capacity: (\d+) > (\d+)$/.exec(reason);
  if (m) return t.capacity(m[1], m[2]);
  m = /^seats: (.+) (\d+) > (\d+)$/.exec(reason);
  if (m) return t.seats(m[1], m[2], m[3]);
  m = /^block: (.+)$/.exec(reason);
  if (m) return t.block(m[1]);
  return t.other;
}
