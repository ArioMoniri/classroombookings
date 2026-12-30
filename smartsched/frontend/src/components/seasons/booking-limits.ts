/**
 * The booking limits of a season profile (`booking_overlays`, backend `services/seasons.validate_overlays`) as form rows
 * and as one sentence (FL-R14-ADM-006). A key the form does not show (notice, buffer, exam rooms, period kinds) is
 * kept as it is on save and still said in the sentence.
 */
type Lang = "tr" | "en";
export type Overlay = Record<string, unknown>;
export type Scope = { key: string; label: { tr: string; en: string } };

/** the limits of the form: `min`..`max` are the server's */
export const LIMIT_FIELDS = [
  { key: "max_active_bookings", min: 0, max: 10_000 },
  { key: "max_advance_days", min: 0, max: 3650 },
  { key: "max_duration_minutes", min: 10, max: 1440 },
] as const;
export type LimitKey = (typeof LIMIT_FIELDS)[number]["key"];
export interface LimitRow {
  scope: string;
  effect: "refuse" | "request";
  values: Record<LimitKey, string>;
  /** keys of the stored limit that the form does not show */
  rest: Overlay;
}

export const EMPTY_LIMIT: LimitRow = { scope: "all", effect: "refuse", values: { max_active_bookings: "", max_advance_days: "", max_duration_minutes: "" }, rest: {} };

export function readLimits(raw: readonly Overlay[]): LimitRow[] {
  return raw.map(({ scope, effect, max_active_bookings, max_advance_days, max_duration_minutes, ...rest }) => {
    const text = (v: unknown) => (typeof v === "number" ? String(v) : "");
    return {
      scope: typeof scope === "string" ? scope : "all",
      effect: effect === "request" ? "request" : "refuse",
      values: { max_active_bookings: text(max_active_bookings), max_advance_days: text(max_advance_days), max_duration_minutes: text(max_duration_minutes) },
      rest,
    };
  });
}

/** The body the server takes; `null` when a number is out of range or a row has no limit at all. */
export function writeLimits(rows: readonly LimitRow[]): Overlay[] | null {
  const out: Overlay[] = [];
  for (const r of rows) {
    const o: Overlay = { ...r.rest, scope: r.scope, effect: r.effect };
    for (const f of LIMIT_FIELDS) {
      const text = r.values[f.key].trim();
      if (!text) continue;
      const v = Number(text);
      if (!Number.isInteger(v) || v < f.min || v > f.max) return null;
      o[f.key] = v;
    }
    const said = LIMIT_FIELDS.some((f) => o[f.key] !== undefined) || ["min_notice_workdays", "buffer_minutes", "exam_hold"].some((k) => o[k] !== undefined && o[k] !== null);
    if (!said) return null;
    out.push(o);
  }
  return out;
}

const list = (parts: string[], lang: Lang) => (parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} ${lang === "tr" ? "ve" : "and"} ${parts[parts.length - 1]}`);

function what(o: Overlay, lang: Lang): string[] {
  const tr = lang === "tr";
  const num = (k: string) => (typeof o[k] === "number" ? (o[k] as number) : null);
  const out: string[] = [];
  const active = num("max_active_bookings");
  if (active !== null) out.push(tr ? `kişi başına ${active} etkin rezervasyondan fazlası` : `more than ${active} active booking${active === 1 ? "" : "s"} per person`);
  const ahead = num("max_advance_days");
  if (ahead !== null) out.push(tr ? `${ahead} günden ilerisi` : `bookings more than ${ahead} day${ahead === 1 ? "" : "s"} ahead`);
  const length = num("max_duration_minutes");
  if (length !== null) out.push(tr ? `aynı derslikte art arda ${length} dakikadan uzunu` : `more than ${length} minutes back to back in one room`);
  const notice = num("min_notice_workdays");
  if (notice) out.push(tr ? `${notice} iş gününden yakını` : `less than ${notice} working day${notice === 1 ? "" : "s"} of notice`);
  const buffer = num("buffer_minutes");
  if (buffer) out.push(tr ? `arada ${buffer} dakika bırakmayanı` : `less than ${buffer} minutes between bookings`);
  const hold = o.exam_hold;
  if (hold === "slots") out.push(tr ? "sınavın olduğu saatler" : "the hours that hold an exam");
  else if (hold === "closed" || hold === "request") out.push(tr ? "sınav döneminde sınav derslikleri" : "the exam rooms during the exam period");
  return out;
}

/** "Etkinken bu rezervasyonlar reddedilir: PC (kişi başına 2 etkin rezervasyondan fazlası ve 14 günden ilerisi)." */
export function limitsText(raw: readonly Overlay[] | undefined, lang: Lang, scopes?: readonly Scope[]): string {
  const tr = lang === "tr";
  const place = (scope: unknown) => {
    const key = typeof scope === "string" ? scope : "all";
    const label = scopes?.find((s) => s.key === key)?.label[lang];
    if (label) return label;
    const [kind, value] = [key.split(":")[0], key.split(":").slice(1).join(":")];
    if (kind === "building") return tr ? `${value} binası` : `Building ${value}`;
    return kind === "all" ? (tr ? "Bütün derslikler" : "All rooms") : value;
  };
  const group = (asks: boolean) =>
    (raw ?? [])
      .filter((o) => (o.exam_hold === "request" || o.effect === "request") === asks)
      .map((o) => ({ at: place(o.scope), parts: what(o, lang) }))
      .filter((x) => x.parts.length)
      .map((x) => `${x.at} (${list(x.parts, lang)})`);
  const [refused, asked] = [group(false), group(true)];
  if (!refused.length && !asked.length) return "";
  const said = [
    refused.length ? `${tr ? "şu rezervasyonlar reddedilir" : "these bookings are refused"}: ${refused.join("; ")}` : "",
    asked.length ? `${tr ? "şunlar onaya gider" : "these go to approval"}: ${asked.join("; ")}` : "",
  ].filter(Boolean);
  return `${tr ? "Profil etkinken" : "While the profile is active,"} ${said.join(tr ? "; " : "; ")}.`;
}
