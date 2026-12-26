/**
 * W3E-16: the one-line box on /reserve ("yarın 14:00-16:00 40 kişilik projektörlü derslik"). A deterministic Turkish /
 * English reader: no AI, no network. It shares the folding rules and the word lists of the helper shortcuts
 * (components/helper/intents.ts) and differs from them where a booking form needs it:
 * - it fills fields, it never chooses an action, and it never books;
 * - words it did not use come back in `unknown`, as the person typed them;
 * - a day or an hour with more than one reading comes back as a question (`asks`), never as a guess;
 * - days are read from the institution's `today` and the open terms, not from the browser's clock.
 * The optional AI fallback (`booking_nl`, not built) would take `unknown` + `asks` and answer in this same shape.
 */
import { foldText, MONTHS, NOT_ROOM, WEEKDAYS } from "@/components/helper/intents";
import { addDay } from "./quick-reserve-model";

/** What was said about the time; the page maps it onto the day's own periods. */
export interface TimeWant {
  /** HH:MM */
  start?: string;
  end?: string;
  /** "3. ders" (and "3-4. ders": `lastPeriod`) */
  period?: number;
  lastPeriod?: number;
  /** a length: "2 ders" */
  periods?: number;
  /** a length: "90 dakika", "2 saat" */
  minutes?: number;
}

export interface AskOption {
  day?: string;
  time?: TimeWant;
}

export interface Ask {
  /** choice: several readings · either: a day or a time ("10.10") · part: "öğleden sonra" · week: "haftaya" */
  why: "choice" | "either" | "part" | "week" | "past" | "invalid";
  /** the words, as typed */
  said: string;
  /** the fields that stay empty until it is answered */
  day: boolean;
  time: boolean;
  options: AskOption[];
  /** why = part: the free slots that start in this window are offered */
  window?: { from: string; to: string };
  /** why = past: the day that was meant */
  past?: string;
}

export interface Heard {
  day?: string;
  time?: TimeWant;
  people?: number;
  features: number[];
  /** building codes */
  buildings: string[];
  /** "A 204" */
  room?: string;
  asks: Ask[];
  unknown: string[];
}

export interface ReadContext {
  /** YYYY-MM-DD in the institution's time zone */
  today: string;
  terms: readonly { start: string; end: string; is_selectable: boolean }[];
  features: readonly { id: number; name: string; solver_tag?: string | null }[];
  buildings: readonly { code: string; name: string }[];
}

/* ------------------------------------------------------------------------------------------------ words */

const NUMBERS: Record<string, number> = {
  bir: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10, yirmi: 20, otuz: 30, kirk: 40, elli: 50, altmis: 60, yetmis: 70, seksen: 80, doksan: 90, yuz: 100,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100,
};
const ORDINALS: Record<string, number> = {
  ilk: 1, birinci: 1, ikinci: 2, ucuncu: 3, dorduncu: 4, besinci: 5, altinci: 6, yedinci: 7, sekizinci: 8, dokuzuncu: 9, onuncu: 10,
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
};
const oneOf = (words: readonly string[]) => [...words].sort((a, b) => b.length - a.length).join("|");
const W = `(?:${oneOf(Object.keys(NUMBERS))})`;
/** a number in digits or words ("40", "yirmi beş") */
const N = `(?:\\d{1,4}|${W}(?:\\s+${W}){0,3})`;
/** an hour in words ("on bir", "nine") */
const HW = `(?:on\\s+(?:bir|iki)|${oneOf(["bir", "iki", "uc", "dort", "bes", "alti", "yedi", "sekiz", "dokuz", "on", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"])})`;
const MONTH = `(?:${oneOf(Object.keys(MONTHS))})`;
const PEOPLE = "(?:kisi\\w*|ogrenci\\w*|koltuk\\w*|kapasiteli|people|persons?|students?|seats?|seater|attendees|capacity)";
const FROM = "'?(?:den|dan|ten|tan)";
const AP = "(?:\\s*(am\\b|pm\\b|a\\.m\\.?|p\\.m\\.?))?";
/** the case ending after a clock time: 14:00'te, 9'da, 14:00ten */
const END = "(?:\\s?'\\s?[a-z]{1,4}\\b|(?:da|de|ta|te|den|dan|ten|tan)\\b)?";

const num = (text: string): number => (/^\d+$/.test(text) ? Number(text) : text.split(/\s+/).reduce((sum, w) => (NUMBERS[w] === 100 ? (sum || 1) * 100 : sum + (NUMBERS[w] ?? 0)), 0));
const pad = (n: number) => String(n).padStart(2, "0");
const at = (h: number, m: number) => `${pad(h)}:${pad(m)}`;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Words that carry no wish of their own; everything else that is left over is shown to the person. */
const QUIET = new Set(
  (
    "derslik dersligi derslige sinif sinifi salon salonu oda odasi yer mekan bos musait uygun lazim gerek gerekli gerekiyor istiyorum isterim istiyoruz rezerve rezervasyon rezervasyonu ayir ayirt ayirir misin misiniz " +
    "et etmek yap yapmak icin ve ile olan olsun olarak lutfen bana bize bir var mi mu acaba bul bulur saat saati saatinde saatleri saatler arasi arasinda gun gunu gunku tarihinde tarihi ders dersi dersim da de ta te kisi kisilik en az itibaren kadar ihtiyacim ihtiyac " +
    "an the room rooms classroom classrooms for at on in from to of with and book booking reserve need i we want would like please find me us free available between o'clock starting is there any some least which has have"
  ).split(" "),
);

interface Concept {
  re: string;
  tag?: string;
  /** folded feature names that mean it */
  name: RegExp;
}
/** Equipment people ask for in other words than the institution's own feature name. */
const CONCEPTS: readonly Concept[] = [
  { re: "(?:bilgisayar|computer)\\w*(?:\\s+(?:lab\\w*|room))?|\\bpc\\w*(?:\\s+lab\\w*)?", tag: "PC", name: /bilgisayar|computer|\bpc\b/ },
  { re: "projeksiyon\\w*|projekt[oe]r\\w*|projector\\w*|beamer", name: /projeksiyon|projekt|projector|beamer/ },
  { re: "akilli\\s+tahta\\w*|smart\\s?board\\w*", name: /akilli tahta|smart ?board/ },
  { re: "mikrofon\\w*|microphone\\w*", name: /mikrofon|microphone/ },
  { re: "amfi\\w*|amphi\\w*", tag: "AMPHI", name: /amfi|amphi/ },
  { re: "engelli\\w*(?:\\s+eris\\w*)?|tekerlekli\\s+sandalye\\w*|wheelchair\\w*(?:\\s+access\\w*)?|step[- ]free", tag: "STEP_FREE", name: /engelli|tekerlekli|wheelchair|accessib/ },
  { re: "lab(?:oratuvar\\w*|oratory|li|i)?\\b", tag: "LAB", name: /^(?!.*(?:bilgisayar|computer|\bpc\b)).*\blab/ },
];

const DAY_PARTS: readonly { re: string; part: "am" | "noon" | "pm" | "eve"; from: string; to: string }[] = [
  { re: "\\bogleden\\s+sonra\\w*|\\bafternoon\\b", part: "pm", from: "13:00", to: "17:00" },
  { re: "\\bogleden\\s+once\\w*|\\bsabah\\w*|\\bmorning\\b", part: "am", from: "08:00", to: "12:00" },
  { re: "\\baksam\\w*|\\bevening\\b", part: "eve", from: "17:00", to: "23:00" },
  { re: "\\bogle(?:n|yin|nleyin)?\\b|\\bnoon\\b|\\bmidday\\b", part: "noon", from: "12:00", to: "14:00" },
];

/* ------------------------------------------------------------------------------------------------ reader */

const USED = "|";

/** foldText letter by letter, so a position in the folded text is the same position in what was typed. */
function foldKeep(src: string): string {
  let out = "";
  for (const ch of src) {
    const f = foldText(ch);
    out += ch === USED || f.length !== ch.length ? " ".repeat(ch.length) : f;
  }
  return out;
}

class Reader {
  text: string;
  /** words that were read but turned out not to fit the rest */
  readonly unused: string[] = [];
  constructor(readonly src: string) {
    this.text = foldKeep(src);
  }
  said(m: RegExpExecArray): string {
    return this.src.slice(m.index, m.index + m[0].length).trim();
  }
  /** Hand every match to `take`; what it accepts (anything but `false`) is marked as read. */
  read(pattern: string, take: (m: RegExpExecArray, said: string) => unknown) {
    const re = new RegExp(pattern, "g");
    for (let m = re.exec(this.text); m; m = re.exec(this.text)) {
      if (!m[0]) re.lastIndex++;
      else if (take(m, this.said(m)) !== false) this.text = this.text.slice(0, m.index) + USED.repeat(m[0].length) + this.text.slice(m.index + m[0].length);
    }
  }
  /** The words nobody read, neighbours together, as typed. */
  rest(): string[] {
    const out: string[] = [];
    let end = -1;
    for (const m of this.text.matchAll(/[^\s|,;!?()"“”]+/g)) {
      const from = m.index;
      const word = m[0].replace(/^[.:'&+-]+|[.:'&+-]+$/g, "");
      const typed = this.src.slice(from, from + m[0].length).replace(/^[,;:'&+-]+|[,:;'&-]+$/g, "");
      // the article "a" is quiet, the building letter "A" is not
      if (!word || QUIET.has(word) || (word === "a" && typed === "a")) continue;
      if (out.length && /^ +$/.test(this.text.slice(end, from))) out[out.length - 1] += ` ${typed}`;
      else out.push(typed);
      end = from + m[0].length;
    }
    return [...new Set([...this.unused, ...out])];
  }
}

/* -------------------------------------------------------------------------------------------------- days */

const isoWeekday = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay() || 7;

function isoOf(y: number, m: number, d: number): string | null {
  const x = new Date(Date.UTC(y, m - 1, d, 12));
  return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : null;
}

const apart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b));

interface DayMention {
  options: string[];
  /** a date or "yarın"; a weekday name is checked against it */
  exact: boolean;
  weekday?: number;
  said: string;
  why?: "week" | "invalid";
}

function readDays(r: Reader, ctx: ReadContext): DayMention[] {
  const { today } = ctx;
  const inOpenTerm = (d: string) => ctx.terms.some((t) => t.is_selectable && t.start <= d && d <= t.end);
  const out: DayMention[] = [];
  const exact = (d: string | null, said: string) => void out.push(d ? { options: [d], exact: true, said } : { options: [], exact: true, said, why: "invalid" });
  /** a date without a year: the year that lies in an open term, else the nearest one (so last week's date is past) */
  const dated = (day: number, month: number, year?: string): string | null => {
    if (year) return isoOf(year.length === 2 ? 2000 + Number(year) : Number(year), month, day);
    const y = Number(today.slice(0, 4));
    const all = [y - 1, y, y + 1].map((x) => isoOf(x, month, day)).filter((x) => x !== null);
    return all.find((d) => d >= today && inOpenTerm(d)) ?? all.sort((a, b) => apart(a, today) - apart(b, today))[0] ?? null;
  };

  r.read("\\b(\\d{4})-(\\d{2})-(\\d{2})\\b", (m, said) => exact(isoOf(+m[1]!, +m[2]!, +m[3]!), said));
  r.read("\\b(\\d{1,2})[./-](\\d{1,2})[./-](\\d{4}|\\d{2})\\b(?![:.]\\d)", (m, said) => exact(+m[2]! <= 12 ? dated(+m[1]!, +m[2]!, m[3]) : null, said));
  // "12-14 Kasım" names more than one day; the page takes one
  r.read(`\\b(\\d{1,2})\\s*[-–]\\s*(\\d{1,2})\\s+(${MONTH})\\w*`, (m, said) => {
    const both = [m[1]!, m[2]!].map((d) => dated(+d, MONTHS[m[3]!]!)).filter((d) => d !== null);
    out.push({ options: both, exact: false, said });
  });
  r.read(`\\b(\\d{1,2})\\s*(?:'|\\.)?\\s*(${MONTH})(?:'?[a-z]{1,4})?\\b(?:\\s+(20\\d{2})\\b)?`, (m, said) => exact(dated(+m[1]!, MONTHS[m[2]!]!, m[3]), said));
  r.read(`\\b(${MONTH})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?![:.]\\d)(?:,?\\s+(20\\d{2})\\b)?`, (m, said) => exact(dated(+m[2]!, MONTHS[m[1]!]!, m[3]), said));
  r.read("\\b(\\d{1,2})/(\\d{1,2})\\b", (m, said) => (+m[2]! <= 12 ? exact(dated(+m[1]!, +m[2]!), said) : false));

  let week: { n: number; said: string } | null = null;
  const weekIs = (n: number, said: string) => (week ? false : void (week = { n, said }));
  r.read(`\\b(${N})\\s+hafta\\s+sonra\\w*|\\bin\\s+(${N})\\s+weeks?\\b`, (m, said) => weekIs(num((m[1] ?? m[2])!), said));
  r.read("\\bhaftaya\\b|\\b(?:gelecek|onumuzdeki)\\s+hafta\\w*(?!\\s+son)|\\bnext\\s+week\\b", (_, said) => weekIs(1, said));
  r.read("\\bbu\\s+hafta\\w*(?!\\s+son)|\\bthis\\s+week\\b", (_, said) => weekIs(0, said));
  const wk = week as { n: number; said: string } | null;

  const ahead = (n: number) => (_: RegExpExecArray, said: string) => {
    if (n === 0 && wk) week = null; // "haftaya bugün"
    exact(addDay(today, n + (n === 0 && wk ? wk.n * 7 : 0)), said);
  };
  r.read("\\b(?:yarindan\\s+sonra\\w*(?:\\s+gun\\w*)?|obur\\s+gun\\w*|(?:the\\s+)?day\\s+after\\s+tomorrow)\\b", ahead(2));
  r.read(`\\b(${N})\\s+gun\\s+sonra\\w*|\\bin\\s+(${N})\\s+days?\\b`, (m, said) => exact(addDay(today, num((m[1] ?? m[2])!)), said));
  r.read("\\bbugun\\w*|\\btoday\\b", ahead(0));
  r.read("\\byarin(?:'?[a-z]{1,3})?\\b|\\btomorrow\\b", ahead(1));
  r.read("\\bdun\\b|\\byesterday\\b", ahead(-1));

  const tw = isoWeekday(today);
  const monday = addDay(today, 1 - tw);
  const short: [string, number][] = [["pzt", 1], ["crs", 3], ["prs", 4], ["cmt", 6], ["mon", 1], ["tues?", 2], ["wed", 3], ["thu(?:rs?)?", 4], ["fri", 5]];
  const names = [...WEEKDAYS.map(([w, n]) => [w, n || 7] as [string, number]), ...short];
  const NAME = names.map(([w]) => `(${w})`).join("|");
  r.read(`\\b(?:(bu|this|gelecek|next|onumuzdeki|(?:the\\s+)?coming)\\s+)?(?:${NAME})(?:'?(?:yi|ya|ye|si|i|a|e|da|de|dan|den|nin))?\\b(?:\\s+gun\\w*)?`, (m, said) => {
    const wd = names[m.slice(2, 2 + names.length).findIndex(Boolean)]![1];
    const gap = (wd - tw + 7) % 7;
    const soon = addDay(today, gap || 7);
    // Monday to Friday "haftaya" is the next calendar week; said on a weekend it can mean either of two weeks
    const twoWeeks = [soon, addDay(soon, 7)];
    let options: string[];
    if (wk || m[1] === "bu" || m[1] === "this") {
      const n = wk?.n ?? 0;
      const d = addDay(monday, n * 7 + wd - 1);
      options = n === 1 && tw > 5 ? twoWeeks : [d];
      week = null;
    } else if (m[1] === "gelecek" || m[1] === "next") options = tw <= 5 && soon >= addDay(monday, 7) ? [soon] : twoWeeks;
    else if (m[1]) options = [soon];
    else options = gap ? [soon] : [today, soon];
    const open = options.filter(inOpenTerm);
    out.push({ options: open.length ? open : options, exact: false, weekday: wd, said: wk ? `${wk.said} ${said}` : said });
  });
  // "haftaya" alone: the school days of that week that can still be booked
  const left = week as { n: number; said: string } | null;
  const inWeek = (d: string) => !!left && d >= addDay(monday, left.n * 7) && d <= addDay(monday, left.n * 7 + 6);
  if (left && out.length) {
    if (!out.every((m) => m.options.every(inWeek))) r.unused.push(left.said);
  } else if (left) {
    const days = [0, 1, 2, 3, 4].map((i) => addDay(monday, left.n * 7 + i)).filter((d) => d >= today && inOpenTerm(d));
    out.push({ options: days, exact: false, said: left.said, why: "week" });
  }
  return out;
}

function settleDays(found: DayMention[], today: string, heard: Heard) {
  if (!found.length) return;
  let [one] = found as [DayMention, ...DayMention[]];
  if (found.length > 1) {
    const exact = found.filter((f) => f.exact);
    const days = new Set(exact.flatMap((f) => f.options));
    const [d] = days;
    // "12 Kasım Perşembe": the date and its own weekday are one day
    if (days.size === 1 && exact.every((f) => !f.why) && found.every((f) => f.exact || f.weekday === isoWeekday(d!))) one = exact[0]!;
    else one = { options: [...new Set(found.flatMap((f) => f.options))].sort(), exact: false, said: found.map((f) => f.said).join(", ") };
  }
  const ask = (why: Ask["why"], options: string[], past?: string) => void heard.asks.push({ why, said: one.said, day: true, time: false, options: options.map((day) => ({ day })), ...(past ? { past } : {}) });
  if (one.why) return ask(one.why, one.options);
  const ahead = one.options.filter((d) => d >= today);
  if (!ahead.length) return ask("past", one.weekday ? [addDay(one.options[0]!, 7)] : [], one.options[0]);
  if (one.options.length > 1) return ask("choice", ahead);
  heard.day = ahead[0];
}

/* ------------------------------------------------------------------------------------------------- times */

type Part = (typeof DAY_PARTS)[number]["part"];

/** The readings of a spoken hour: "2" is 02:00 or 14:00 unless "öğleden sonra", "pm" … says which. */
function hours(h: number, flag: string | undefined, part: Part | undefined): number[] {
  if (flag?.startsWith("p")) return [h < 12 ? h + 12 : h];
  if (flag?.startsWith("a")) return [h === 12 ? 0 : h];
  if (h > 12 || h === 0) return [h];
  if (part === "pm") return h === 12 || h <= 6 ? [(h % 12) + 12] : [h, h + 12];
  if (part === "eve") return [h === 12 ? 12 : h + 12];
  if (part === "noon") return [h <= 3 ? h + 12 : h];
  if (part === "am" || h >= 7) return [h];
  return [h, h + 12];
}

const clockOk = (h: number, m: number) => h <= 23 && m <= 59;

/** "14:00-16:00", "9'dan 11'e", "2-4 pm": the end is the first reading after the start. */
function ranges(a: { h: number; m: number; f?: string }, b: { h: number; m: number; f?: string }, part: Part | undefined): TimeWant[] {
  const ends = hours(b.h, b.f, undefined);
  if (!b.f && b.h >= 1 && b.h <= 12 && !ends.includes(b.h + 12)) ends.push(b.h + 12);
  let starts = hours(a.h, a.f, part);
  if (!a.f && b.f?.startsWith("p") && a.h < 12) starts = [a.h + 12 < ends[0]! || (a.h + 12 === ends[0]! && a.m < b.m) ? a.h + 12 : a.h];
  return starts.flatMap((s) => {
    const e = ends.sort((x, y) => x - y).find((x) => x * 60 + b.m > s * 60 + a.m && x < 24);
    return e === undefined ? [] : [{ start: at(s, a.m), end: at(e, b.m) }];
  });
}

function readTimes(r: Reader, heard: Heard) {
  const found: { options: TimeWant[]; said: string }[] = [];
  let length: TimeWant | null = null;
  let part: { part: Part; from: string; to: string; said: string } | null = null;
  let open: { from: string; to: string; said: string } | null = null;
  let bad: string | null = null;
  let either: { date: string; clock: string; said: string } | null = null;
  const times = (options: TimeWant[], said: string) => void (options.length ? found.push({ options, said }) : (bad ??= said));
  const lengthIs = (v: TimeWant) => (length ? false : void (length = v));

  // the lesson hours: "3. ders", "3-4. ders", "3. dersten 5. derse", "3rd period", "periods 3-4", "P3"
  const ORD = `(?:\\d{1,2}(?:\\.|'?(?:inci|nci|uncu|ncu|st|nd|rd|th))|${oneOf(Object.keys(ORDINALS))})`;
  const LESSON = "(?:ders(?!li)\\w*(?:\\s+saat\\w*)?|saat\\w*|periods?|lesson)";
  const nth = (s: string) => ORDINALS[s] ?? parseInt(s, 10);
  r.read(`(?<![\\d.:])\\b(${ORD}|\\d{1,2})(?:\\s*${LESSON})?(?:\\s*([-–])\\s*|\\s+(ve|ile|ila|and|to)\\s+|(?<=[dt][ea]n)\\s+)(${ORD})\\s*${LESSON}\\b(?:\\s+(?:aras\\w*|kadar))?`, (m, said) => {
    const [a, b] = [nth(m[1]!), nth(m[4]!)];
    if (!a || a >= b || b > 30 || (/^(?:ve|and)$/.test(m[3] ?? "") && b !== a + 1)) return false;
    times([{ period: a, lastPeriod: b }], said);
  });
  r.read(`(?<![\\d.:])\\b(${ORD})\\s*${LESSON}\\b|\\bp\\s?(\\d{1,2})\\b(?![:.]\\d)`, (m, said) => {
    const n = m[1] ? nth(m[1]) : +m[2]!;
    return n >= 1 && n <= 30 ? times([{ period: n }], said) : false;
  });
  r.read("\\bperiods?\\s+(\\d{1,2})(?:\\s*(?:[-–]|to|and)\\s*(\\d{1,2}))?\\b", (m, said) => (m[2] && +m[2] <= +m[1]! ? false : times([{ period: +m[1]!, ...(m[2] ? { lastPeriod: +m[2] } : {}) }], said)));

  for (const p of DAY_PARTS) r.read(p.re, (_, said) => (part ? false : void (part = { ...p, said })));
  const partNow = () => (part as { part: Part } | null)?.part;

  // ranges
  const RANGE = `\\b(\\d{1,2})(?:[:.](\\d{2}))?${AP}(?:\\s*[-–—]\\s*|\\s+(ile|ila|to|until|till|ve|and)\\s+|${FROM}\\s+)(?:saat\\s+)?(\\d{1,2})(?:[:.](\\d{2}))?(?!\\d)${AP}(?:'?(?:ya|ye|a|e|da|de|ta|te)\\b)?(?!\\s*(?:${PEOPLE}|saat(?!l)|ders|dakika|dk|hours?|min|gun|hafta|kat\\b))(?:\\s+(?:saatleri\\s+)?(?:aras\\w*|kadar))?`;
  r.read(`(?:\\bbetween\\s+|\\bfrom\\s+)?${RANGE}`, (m, said) => {
    if (/^(?:ve|and)$/.test(m[4] ?? "") && !/aras|between/.test(m[0])) return false;
    const a = { h: +m[1]!, m: +(m[2] ?? 0), f: m[3] };
    const b = { h: +m[5]!, m: +(m[6] ?? 0), f: m[7] };
    if (!clockOk(a.h, a.m) || !clockOk(b.h, b.m)) return m[2] || m[6] ? times([], said) : false;
    times(ranges(a, b, partNow()), said);
  });
  r.read(`\\b(${HW})(?:den|dan|ten|tan)\\s+(${HW})y?[ea]\\b(?:\\s+kadar)?|\\b(${HW})\\s+(?:ile|ila|ve)\\s+(${HW})\\s+aras\\w*`, (m, said) => times(ranges({ h: num((m[1] ?? m[3])!), m: 0 }, { h: num((m[2] ?? m[4])!), m: 0 }, partNow()), said));

  // lengths: "2 saat", "bir buçuk saatlik", "3 ders", "90 dakika", "for two hours"; "2 derslik" is two rooms
  r.read(`(?<![\\d:.])(?<!\\b(?:saat|at)\\s)\\b(${N})(\\s+bucuk)?[\\s-]*(?:(saat(?:lik\\w*)?|hours?|hrs?|h)|(dakika\\w*|dk|min(?:ute)?s?)|(ders(?:\\s+saat\\w*)?|periods?|lessons?))\\b(?!\\s+(?:sonra|once|later))`, (m) => {
    const n = num(m[1]!);
    const minutes = m[3] ? n * 60 + (m[2] ? 30 : 0) : m[4] ? n : 0;
    if (m[5] ? n < 1 || n > 8 : minutes < 10 || minutes > 600) return false;
    return lengthIs(m[5] ? { periods: n } : { minutes });
  });
  r.read("\\byarim\\s+saat\\w*|\\bhalf\\s+an\\s+hour\\b", () => lengthIs({ minutes: 30 }));
  r.read("\\ban\\s+hour\\b", () => lengthIs({ minutes: 60 }));

  // "14:00'ten sonra", "before 4 pm": a window, so the hour is asked
  const CLOCK = `(\\d{1,2})(?:[:.](\\d{2}))?${AP}`;
  const late = (m: RegExpExecArray, i: number) => {
    const h = hours(+m[i]!, m[i + 2], partNow()).at(-1)!;
    return clockOk(h, +(m[i + 1] ?? 0)) ? at(h, +(m[i + 1] ?? 0)) : null;
  };
  const window_ = (after: boolean, t: string | null, said: string) => (!t || open ? false : void (open = after ? { from: t, to: "24:00", said } : { from: "00:00", to: t, said }));
  r.read(`\\b(?:saat\\s+)?${CLOCK}(?:${FROM})?\\s+(sonra\\w*|once\\w*)`, (m, said) => window_(m[4]!.startsWith("sonra"), late(m, 1), said));
  r.read(`\\b(?:saat\\s+)?${CLOCK}'?y?[ea]\\s+kadar\\b`, (m, said) => window_(false, late(m, 1), said));
  r.read(`\\b(after|before|until|by)\\s+${CLOCK}\\b(?!\\s*[:.]\\d)`, (m, said) => window_(m[1] === "after", late(m, 2), said));

  const clock = (h: number, min: number, flag: string | undefined, said: string) => times(clockOk(h, min) ? hours(h, flag, partNow()).map((x) => ({ start: at(x, min) })) : [], said);
  r.read(`\\b(?:saat\\s+|at\\s+)?(\\d{1,2}|${HW})\\s+bucuk(?:ta|tan|a)?\\b(?!\\s+(?:saat|hour))`, (m, said) => clock(num(m[1]!), 30, undefined, said));

  // "10.10" can be ten past ten or the tenth of October
  const knowsDay = !!heard.day || heard.asks.some((a) => a.day);
  r.read("(?<!\\bsaat\\s)(?<![\\d:.])\\b(\\d{1,2})\\.(\\d{1,2})\\b(?![:.]\\d)(?!\\s*(?:am|pm)\\b)", (m, said) => {
    const [d, mo] = [+m[1]!, +m[2]!];
    if (mo < 1 || mo > 12 || d < 1 || knowsDay || either) return false;
    const asClock = m[2]!.length === 2 && d <= 23 && mo % 5 === 0;
    either = { date: `${d}.${mo}`, clock: asClock ? at(d, mo) : "", said };
  });

  r.read(`(?<!\\d\\s)\\b(?:saat|at)\\s*(\\d{1,2})(?:[:.](\\d{2}))?(?!\\d)${AP}${END}`, (m, said) => clock(+m[1]!, +(m[2] ?? 0), m[3], said));
  r.read(`(?<!\\d\\s)\\b(?:saat|at)\\s+(${HW})(?:(?:da|de|ta|te|den|dan|ten|tan)\\b|\\b)`, (m, said) => clock(num(m[1]!), 0, undefined, said));
  r.read(`\\b(\\d{1,2})[:.](\\d{2})(?!\\d)${AP}${END}`, (m, said) => clock(+m[1]!, +m[2]!, m[3], said));
  r.read("\\b(\\d{1,2})\\s*(am\\b|pm\\b|a\\.m\\.?|p\\.m\\.?)", (m, said) => clock(+m[1]!, 0, m[2], said));
  r.read(`\\b(\\d{1,2}|${HW})\\s*o'?clock\\b`, (m, said) => clock(num(m[1]!), 0, undefined, said));
  r.read("(?<![\\d:.])\\b(\\d{1,2})(?:'(?:da|de|ta|te|den|dan|ten|tan|a|e|ya|ye)|(?:da|de|ta|te))\\b", (m, said) => clock(+m[1]!, 0, undefined, said));
  r.read(`\\b(${HW})(?:da|de|ta|te)\\b`, (m, said) => clock(num(m[1]!), 0, undefined, said));

  // a bare number: with "öğleden sonra" it is the hour, alone it is a question
  if (!found.length && !open && !either) {
    const bare: { options: TimeWant[]; said: string }[] = [];
    r.read(`(?<![\\w:.'/+-])(\\d{1,2}|${part ? HW : "(?!)"})(?![\\w:.'/+%-])(?!\\s+(?:derslik|sinif|salon|oda|rooms?|classrooms?|kat|hafta|gun|days?|weeks?))`, (m, said) => {
      if (/^(?:bir|one|on)$/.test(m[1]!)) return false;
      const h = num(m[1]!);
      if (h < 1 || h > 22 || (!part && bare.length > 1)) return false;
      bare.push({ options: hours(h, undefined, partNow()).map((x) => ({ start: at(x, 0) })), said });
    });
    if (part && bare.length === 1) found.push(bare[0]!);
    else if (bare.length) heard.asks.push({ why: "choice", said: bare.map((b) => b.said).join(", "), day: false, time: true, options: bare.flatMap((b) => b.options).map((time) => ({ time })) });
  }

  if (length) heard.time = length;
  const e = either as { date: string; clock: string; said: string } | null;
  const w = (open ?? part) as { from: string; to: string; said: string } | null;
  const distinct = [...new Map(found.flatMap((f) => f.options).map((o) => [JSON.stringify(o), o])).values()];
  if (bad && !distinct.length) heard.asks.push({ why: "invalid", said: bad, day: false, time: true, options: [] });
  else if (distinct.length === 1) heard.time = { ...heard.time, ...distinct[0] };
  else if (distinct.length) heard.asks.push({ why: "choice", said: found.map((f) => f.said).join(", "), day: false, time: true, options: distinct.map((time) => ({ time })) });
  else if (w && !heard.asks.some((a) => a.time)) heard.asks.push({ why: "part", said: w.said, day: false, time: true, options: [], window: { from: w.from, to: w.to } });
  return { either: e, timeKnown: distinct.length > 0 || !!w };
}

/* ------------------------------------------------------------------------------------------------ the rest */

function readPeople(r: Reader, heard: Heard) {
  const people = (n: number) => (n < 1 || n > 5000 || (heard.people !== undefined && heard.people !== n) ? false : void (heard.people = n));
  r.read(`\\b(\\d{1,4})\\s*(?:[-–]|ile|ila|to)\\s*(\\d{1,4})\\s*${PEOPLE}`, (m) => people(Math.max(+m[1]!, +m[2]!)));
  r.read(`(?<![\\d:.])\\b(${N})\\s*[+-]?\\s*${PEOPLE}`, (m) => people(num(m[1]!)));
  r.read("\\b(?:kapasite\\w*|capacity(?:\\s+of)?)\\s*:?\\s*(\\d{1,4})\\b", (m) => people(+m[1]!));
  r.read(`\\bfor\\s+(\\d{1,4})\\b(?!\\s*(?:[-–:./]\\s?\\d|am\\b|pm\\b|hours?|hrs?|h\\b|min|periods?|lessons?|st\\b|nd\\b|rd\\b|th\\b|${MONTH}\\b))`, (m) => people(+m[1]!));
}

function readPlaces(r: Reader, ctx: ReadContext, heard: Heard) {
  // "projektörsüz", "without a projector", "projektör olmasın": the page cannot ask for that, so the words stay
  const denied = (m: RegExpExecArray) => /s[iu]z/.test(m[0]) || /\b(?:without|no)\s+(?:an?\s+)?$/.test(r.text.slice(0, m.index)) || /^\s+(?:olmasin|istemi\w*|gerekm\w*|gerek\s+yok|yok|sart\s+degil|degil)/.test(r.text.slice(m.index + m[0].length));
  const add = (id: number) => void (heard.features.includes(id) || heard.features.push(id));
  const named = ctx.features.map((f) => ({ ...f, key: foldText(f.name) })).filter((f) => f.key.length > 2);
  for (const f of [...named].sort((a, b) => b.key.length - a.key.length)) r.read(`\\b${escape(f.key)}\\w*`, (m) => (denied(m) ? false : add(f.id)));
  for (const c of CONCEPTS) {
    const hit = named.find((f) => c.tag && f.solver_tag === c.tag) ?? named.find((f) => c.name.test(f.key));
    r.read(`\\b(?:${c.re})`, (m) => (!hit || denied(m) ? false : add(hit.id)));
  }

  const codes = new Map(ctx.buildings.map((b) => [foldText(b.code), b.code]));
  const build = (code: string | undefined) => (code === undefined ? false : void (heard.buildings.includes(code) || heard.buildings.push(code)));
  r.read("\\b([a-z0-9]{1,4})\\s*(?:veya|ya\\s+da|or|ve|and|,|/)\\s*([a-z0-9]{1,4})\\s?-?(?:blo[kgc]|bina)\\w*", (m) => (codes.has(m[1]!) && codes.has(m[2]!) ? (build(codes.get(m[1]!)), build(codes.get(m[2]!))) : false));
  for (const b of [...ctx.buildings].sort((x, y) => y.name.length - x.name.length)) if (b.name.length > 2) r.read(`\\b${escape(foldText(b.name))}\\w*(?:\\s+bina\\w*)?`, () => build(b.code));
  r.read("\\b([a-z0-9]{1,4})\\s?-?(?:blo[kgc]|bina)\\w*", (m) => build(codes.get(m[1]!)));
  r.read("\\b(?:block|building)\\s+([a-z0-9]{1,4})\\b", (m) => build(codes.get(m[1]!)));

  r.read(`(?<![a-z0-9])([a-z]{1,2})\\s?-?\\s?(\\d{2,4})(?!\\d|[:.\\-–/]\\d|\\s*(?:am\\b|pm\\b|${PEOPLE}|min|hours?|saat|dakika|dk|ders|periods?|bucuk|${MONTH}))(?:'[a-z]*|[a-z]{0,3}\\b)`, (m) => {
    if (NOT_ROOM.has(m[1]!) || m[1] === "en" || (m[1] === "p" && m[2]!.length < 3) || heard.room) return false;
    heard.room = `${m[1]!.toLocaleUpperCase("tr-TR")} ${m[2]}`;
  });
}

/** One line of text → the fields of /reserve it names, the questions it leaves open and the words it did not use. */
export function readReserveText(text: string, ctx: ReadContext): Heard {
  const r = new Reader(text.normalize("NFC"));
  const heard: Heard = { features: [], buildings: [], asks: [], unknown: [] };
  readPeople(r, heard);
  readPlaces(r, ctx, heard);
  settleDays(readDays(r, ctx), ctx.today, heard);
  const { either, timeKnown } = readTimes(r, heard);
  if (either) {
    const sub: Heard = { features: [], buildings: [], asks: [], unknown: [] };
    settleDays(readDays(new Reader(either.date.replace(".", "/")), ctx), ctx.today, sub);
    if (either.clock && !timeKnown) {
      const days = sub.day ? [{ day: sub.day }] : [];
      if (days.length) heard.asks.push({ why: "either", said: either.said, day: true, time: true, options: [...days, { time: { start: either.clock } }] });
      else heard.time = { ...heard.time, start: either.clock };
    } else {
      heard.day = sub.day;
      heard.asks.push(...sub.asks.map((a) => ({ ...a, said: either.said })));
    }
  }
  heard.unknown = r.rest();
  return heard;
}
