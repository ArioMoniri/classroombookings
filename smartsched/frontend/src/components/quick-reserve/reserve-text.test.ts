/**
 * W3E-16: the one-line box of /reserve. A table of Turkish and English lines, wrong and half-finished ones included:
 * what is read, what is asked back, and which words are handed back as not understood.
 */
import { describe, expect, it } from "vitest";
import { readReserveText, type Heard, type ReadContext } from "./reserve-text";

// Wednesday 14 October 2026
const ctx: ReadContext = {
  today: "2026-10-14",
  terms: [
    { start: "2026-09-21", end: "2026-12-27", is_selectable: true },
    { start: "2027-02-01", end: "2027-05-14", is_selectable: true },
  ],
  features: [
    { id: 1, name: "Projeksiyon" },
    { id: 2, name: "Akıllı tahta" },
    { id: 3, name: "Bilgisayar laboratuvarı", solver_tag: "PC" },
    { id: 4, name: "Klima" },
  ],
  buildings: [
    { code: "A", name: "A Blok" },
    { code: "B", name: "B Blok" },
    { code: "MF", name: "Mühendislik" },
  ],
};
const read = (text: string, today = ctx.today) => readReserveText(text, { ...ctx, today });
/** only the fields that say something */
const brief = (h: Heard) => Object.fromEntries(Object.entries(h).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)));

const THU = "2026-10-15";
const PLAIN: [string, Partial<Heard>][] = [
  ["yarın 14:00-16:00 40 kişilik projektörlü derslik", { day: THU, time: { start: "14:00", end: "16:00" }, people: 40, features: [1] }],
  ["YARIN 14.00 – 16.00 ARASI 40 KİŞİLİK PROJEKSİYONLU SINIF", { day: THU, time: { start: "14:00", end: "16:00" }, people: 40, features: [1] }],
  ["tomorrow 14:00-16:00, a room for 40 people with a projector", { day: THU, time: { start: "14:00", end: "16:00" }, people: 40, features: [1] }],
  ["bugün saat 15:30'da boş yer var mı?", { day: "2026-10-14", time: { start: "15:30" } }],
  ["Yarın 9'dan 11'e kadar", { day: THU, time: { start: "09:00", end: "11:00" } }],
  ["yarın dokuzdan on bire", { day: THU, time: { start: "09:00", end: "11:00" } }],
  ["yarın 9 ile 11 arası", { day: THU, time: { start: "09:00", end: "11:00" } }],
  ["yarın 11-1 arası", { day: THU, time: { start: "11:00", end: "13:00" } }],
  ["yarın öğleden sonra 2-4", { day: THU, time: { start: "14:00", end: "16:00" } }],
  ["tomorrow from 2 to 4 pm", { day: THU, time: { start: "14:00", end: "16:00" } }],
  ["tomorrow 11 to 1 pm", { day: THU, time: { start: "11:00", end: "13:00" } }],
  ["yarın 14.00", { day: THU, time: { start: "14:00" } }],
  ["yarın 10.10", { day: THU, time: { start: "10:10" } }],
  ["yarın saat dokuzda", { day: THU, time: { start: "09:00" } }],
  ["yarın 9 buçukta", { day: THU, time: { start: "09:30" } }],
  ["tomorrow at 2 pm for 30", { day: THU, time: { start: "14:00" }, people: 30 }],
  ["Friday at nine", { day: "2026-10-16", time: { start: "09:00" } }],
  ["salı günü 3. ders", { day: "2026-10-20", time: { period: 3 } }],
  ["SALI GÜNÜ 3. DERS SAATİ", { day: "2026-10-20", time: { period: 3 } }],
  ["cuma 3-4. ders", { day: "2026-10-16", time: { period: 3, lastPeriod: 4 } }],
  ["cuma 3. ve 4. ders", { day: "2026-10-16", time: { period: 3, lastPeriod: 4 } }],
  ["cuma üçüncü dersten beşinci derse kadar", { day: "2026-10-16", time: { period: 3, lastPeriod: 5 } }],
  ["3rd period on Friday", { day: "2026-10-16", time: { period: 3 } }],
  ["yarın 14:00'te 2 saatlik", { day: THU, time: { start: "14:00", minutes: 120 } }],
  ["yarın 10:10 bir buçuk saat", { day: THU, time: { start: "10:10", minutes: 90 } }],
  ["yarın saat 14 2 ders", { day: THU, time: { start: "14:00", periods: 2 } }],
  ["tomorrow at 10 for two hours", { day: THU, time: { start: "10:00", minutes: 120 } }],
  // days
  ["haftaya çarşamba 14:00", { day: "2026-10-21", time: { start: "14:00" } }],
  ["haftaya salı", { day: "2026-10-20" }],
  ["haftaya bugün", { day: "2026-10-21" }],
  ["önümüzdeki hafta perşembe", { day: "2026-10-22" }],
  ["next week on Friday", { day: "2026-10-23" }],
  ["bu cuma", { day: "2026-10-16" }],
  ["gelecek salı", { day: "2026-10-20" }],
  ["yarından sonra 10:10", { day: "2026-10-16", time: { start: "10:10" } }],
  ["3 gün sonra", { day: "2026-10-17" }],
  ["12 Kasım'da", { day: "2026-11-12" }],
  ["12 Kasım Perşembe", { day: "2026-11-12" }],
  ["12.11.2026 14:00", { day: "2026-11-12", time: { start: "14:00" } }],
  ["12.11 14:00", { day: "2026-11-12", time: { start: "14:00" } }],
  ["November 12 at 10:10", { day: "2026-11-12", time: { start: "10:10" } }],
  // the year that lies in an open term
  ["3 Mart", { day: "2027-03-03" }],
  // a day outside every term is passed on: the page explains it with the backend's own words
  ["20 Ocak", { day: "2027-01-20" }],
  // people, places, features
  ["30-40 kişilik", { people: 40 }],
  ["yirmi beş kişilik", { people: 25 }],
  ["B blokta 60 kişi", { people: 60, buildings: ["B"] }],
  ["A veya B blok", { buildings: ["A", "B"] }],
  ["Mühendislik binasında", { buildings: ["MF"] }],
  ["bilgisayarlı lab ve klimalı", { features: [4, 3] }],
  ["a 204 yarın 10:10", { day: THU, time: { start: "10:10" }, room: "A 204" }],
  ["A-204'ü yarın 10:10 için ayır", { day: THU, time: { start: "10:10" }, room: "A 204" }],
];

describe("what a line fills in", () => {
  it.each(PLAIN)("%s", (text, want) => {
    expect(brief(read(text))).toEqual(want);
  });
});

/** a line → which question comes back, its choices, the fields already read and the words not understood */
const ASKED: [string, { why: string; options?: unknown[]; window?: object; day?: string; time?: object; unknown?: string[] }][] = [
  ["yarın 2'de", { why: "choice", options: [{ time: { start: "02:00" } }, { time: { start: "14:00" } }], day: THU }],
  ["yarın 2-4", { why: "choice", options: [{ time: { start: "02:00", end: "04:00" } }, { time: { start: "14:00", end: "16:00" } }], day: THU }],
  ["yarın 10", { why: "choice", options: [{ time: { start: "10:00" } }], day: THU }],
  ["yarın saat 9 veya 10'da", { why: "choice", options: [{ time: { start: "09:00" } }, { time: { start: "10:00" } }], day: THU, unknown: ["veya"] }],
  ["cuma öğleden sonra", { why: "part", options: [], window: { from: "13:00", to: "17:00" }, day: "2026-10-16" }],
  ["tomorrow morning", { why: "part", options: [], window: { from: "08:00", to: "12:00" }, day: THU }],
  ["yarın 14:00'ten sonra", { why: "part", options: [], window: { from: "14:00", to: "24:00" }, day: THU }],
  ["yarın öğleden sonra 2 saat", { why: "part", options: [], window: { from: "13:00", to: "17:00" }, day: THU, time: { minutes: 120 } }],
  ["çarşamba 10:10", { why: "choice", options: [{ day: "2026-10-14" }, { day: "2026-10-21" }], time: { start: "10:10" } }],
  ["gelecek cuma", { why: "choice", options: [{ day: "2026-10-16" }, { day: "2026-10-23" }] }],
  ["next Friday", { why: "choice", options: [{ day: "2026-10-16" }, { day: "2026-10-23" }] }],
  ["salı veya perşembe", { why: "choice", options: [{ day: THU }, { day: "2026-10-20" }], unknown: ["veya"] }],
  ["12-14 Kasım", { why: "choice", options: [{ day: "2026-11-12" }, { day: "2026-11-14" }] }],
  ["haftaya", { why: "week", options: ["19", "20", "21", "22", "23"].map((d) => ({ day: `2026-10-${d}` })) }],
  ["dün 10:10", { why: "past", options: [], time: { start: "10:10" } }],
  ["bu pazartesi", { why: "past", options: [{ day: "2026-10-19" }] }],
  ["2 Ekim", { why: "past", options: [] }],
  ["31 Kasım 10:10", { why: "invalid", options: [], time: { start: "10:10" } }],
  ["yarın 25:00", { why: "invalid", options: [], day: THU }],
  ["yarın 16:00-14:00", { why: "invalid", options: [], day: THU }],
];

describe("what a line leaves open", () => {
  it.each(ASKED)("%s", (text, want) => {
    const h = read(text);
    expect(h.asks).toHaveLength(1);
    expect(h.asks[0]!.why).toBe(want.why);
    if (want.options) expect(h.asks[0]!.options).toEqual(want.options);
    expect(h.asks[0]!.window).toEqual(want.window);
    expect(h.day).toBe(want.day);
    expect(h.time).toEqual(want.time);
    expect(h.unknown).toEqual(want.unknown ?? []);
  });

  it("asks about the day and the hour at once", () => {
    expect(read("gelecek cuma öğleden sonra").asks.map((a) => [a.why, a.day, a.time])).toEqual([["choice", true, false], ["part", false, true]]);
  });
  it("on a weekend 'haftaya' can mean either week; near the end of a term only the open one is left", () => {
    expect(read("haftaya çarşamba", "2026-10-18").asks[0]!.options).toEqual([{ day: "2026-10-21" }, { day: "2026-10-28" }]);
    expect(read("gelecek cuma", "2026-12-21").day).toBe("2026-12-25");
  });
  it("'10.10' is a date or an hour: asked while the date is still ahead; 9.11 is no lesson time", () => {
    expect(read("10.10", "2026-10-05").asks).toEqual([{ why: "either", said: "10.10", day: true, time: true, options: [{ day: "2026-10-10" }, { time: { start: "10:10" } }] }]);
    expect(brief(read("10.10"))).toEqual({ time: { start: "10:10" } });
    expect(brief(read("9.11"))).toEqual({ day: "2026-11-09" });
  });
  it("the past day is named", () => {
    expect(read("dün").asks[0]!.past).toBe("2026-10-13");
  });
});

const UNKNOWN: [string, string[], Partial<Heard>?][] = [
  ["", []],
  ["   ", []],
  ["merhaba", ["merhaba"]],
  ["asdf qwer 14:00", ["asdf qwer"], { time: { start: "14:00" } }],
  ["yarın Çilekli Pasta 40 kişilik", ["Çilekli Pasta"], { day: THU, people: 40 }],
  ["yarın mikrofonlu derslik", ["mikrofonlu"], { day: THU }],
  ["projektörsüz sınıf", ["projektörsüz"]],
  ["room without a projector", ["without", "projector"]],
  ["Z blokta", ["Z blokta"]],
  ["her salı 10:10", ["her"], { day: "2026-10-20", time: { start: "10:10" } }],
  ["salıları 10:10", ["salıları"], { time: { start: "10:10" } }],
  ["yarın 2 derslik", ["2"], { day: THU }],
  ["3. kat yarın", ["3. kat"], { day: THU }],
  ["pazarlama dersi için", ["pazarlama"]],
  ["40 kişi 60 kişi", ["60"], { people: 40 }],
  ["yarın 0 kişilik", ["0"], { day: THU }],
  ["yarın 14:", ["14"], { day: THU }],
  ["haftaya 12 Kasım", ["haftaya"], { day: "2026-11-12" }],
  ["BIO 101 sınavı yarın 14:00", ["BIO 101 sınavı"], { day: THU, time: { start: "14:00" } }],
];

describe("words that were not understood are handed back as typed", () => {
  it.each(UNKNOWN)("%s", (text, unknown, rest = {}) => {
    const { unknown: got, ...fields } = brief(read(text));
    expect(got ?? []).toEqual(unknown);
    expect(fields).toEqual(rest);
  });
  it("survives odd input", () => {
    for (const s of ["|", "\\", "((((", "yarın 😀 14:00", "ﬁ ß İIıi", "9".repeat(400), "a".repeat(4000), "- - -", "3. 3. 3."]) expect(() => read(s)).not.toThrow();
    expect(read("yarın 😀 14:00")).toMatchObject({ day: THU, time: { start: "14:00" }, unknown: ["😀"] });
  });
});
