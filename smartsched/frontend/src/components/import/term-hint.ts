/**
 * PER-F04: a Bahar file previewed onto Güz (the target defaults to the current term) would change 1,900 Güz rows on
 * one click. The file's season word (bahar / güz / yaz, in its name) against the target term's name: a mismatch is
 * said above the counts and "Uygula" waits until the person confirms the target.
 *
 * FLT R4 #100: the likely term matches the season **and** the year when the file name carries one ("2026",
 * "2025-26", "2026 Bahar"); with no year it is the season's term whose start year is nearest the target's (the
 * earlier one on a tie: the list a planner imports into Güz 2026-27 is the previous spring's), and when the file
 * names a year no term carries, nothing is named (the sentence says "a Bahar term" instead of the wrong one).
 */
type Season = "spring" | "fall" | "summer";

const fold = (s: string) =>
  s
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .replace(/ü/g, "u")
    .replace(/ğ/g, "g")
    .replace(/ş/g, "s")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c");

export function seasonOf(text: string): Season | null {
  const s = fold(text);
  const has = (w: string) => new RegExp(`(^|[^a-z])${w}([^a-z]|$)`).test(s);
  const found = new Set<Season>();
  if (has("bahar") || has("spring")) found.add("spring");
  if (has("guz") || has("fall") || has("autumn")) found.add("fall");
  if (has("yaz") || has("summer")) found.add("summer");
  return found.size === 1 ? [...found][0]! : null;
}

/** The years a name carries: "2026" → [2026]; "2025-26", "2025_2026", "2025/26" → [2025, 2026]; "v5" → []. */
export function yearsOf(text: string): number[] {
  const out = new Set<number>();
  for (const m of text.matchAll(/(?<![0-9])(20\d{2})(?:\s*[-–/_]\s*(20\d{2}|\d{2}))?(?![0-9])/g)) {
    const a = Number(m[1]);
    out.add(a);
    if (m[2]) out.add(m[2].length === 2 ? Math.floor(a / 100) * 100 + Number(m[2]) : Number(m[2]));
  }
  return [...out].sort((x, y) => x - y);
}

export interface TermMismatch {
  /** the target term's name */
  target: string;
  /** a term whose name matches the file's season (and year), the likely right target, if any */
  likely: { id: number; name: string } | null;
  /** the file's season, for the sentence when no term can be named (absent when the server named none) */
  season?: Season | null;
}

/** The season's term the file most likely belongs to (see the header), or null when none can be named. */
export function likelyTerm<T extends { id: number; name: string }>(season: Season, fileYears: number[], target: { name: string }, terms: readonly T[]): T | null {
  const candidates = terms.filter((t) => seasonOf(t.name) === season);
  if (!candidates.length) return null;
  const sameSet = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => v === b[i]);
  if (fileYears.length) {
    const exact = candidates.find((t) => sameSet(yearsOf(t.name), fileYears));
    if (exact) return exact;
    return candidates.find((t) => yearsOf(t.name).some((y) => fileYears.includes(y))) ?? null;
  }
  const targetStart = yearsOf(target.name)[0];
  if (targetStart == null) return candidates[0] ?? null;
  const start = (t: T) => yearsOf(t.name)[0] ?? Number.POSITIVE_INFINITY;
  return [...candidates].sort((a, b) => Math.abs(start(a) - targetStart) - Math.abs(start(b) - targetStart) || start(a) - start(b))[0] ?? null;
}

export function termMismatch(filename: string, target: { name: string } | undefined, terms: readonly { id: number; name: string }[]): TermMismatch | null {
  if (!target) return null;
  const stem = filename.replace(/\.[a-z0-9]+$/i, "");
  const file = seasonOf(stem);
  const want = seasonOf(target.name);
  if (!file || !want || file === want) return null;
  const likely = likelyTerm(file, yearsOf(stem), target, terms);
  return { target: target.name, likely: likely ? { id: likely.id, name: likely.name } : null, season: file };
}

/**
 * PER-F04 (fix-h-2026-10-18): the server's reading of the file (`summary.term_check`: its name, else its sheet
 * titles, matched like the council's term matcher). When the server answered, it decides: `null` = no mismatch.
 * `undefined` = an older backend, so the caller falls back to the file-name check above.
 */
export function serverTermMismatch(check: { target_name: string; mismatch: boolean; suggested_term_id?: number | null; suggested_term_name?: string | null; season?: string | null } | undefined): TermMismatch | null | undefined {
  if (!check) return undefined;
  if (!check.mismatch) return null;
  const season = check.season === "spring" || check.season === "fall" || check.season === "summer" ? check.season : seasonOf(check.suggested_term_name ?? "");
  return { target: check.target_name, likely: check.suggested_term_id != null && check.suggested_term_name ? { id: check.suggested_term_id, name: check.suggested_term_name } : null, season };
}
