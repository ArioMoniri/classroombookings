/** The sentence a suggestion was read from, found again in the text it was typed into. */

/** One comparable character per source character, so positions stay valid: case, quote style and any white space. */
function fold(s: string): string {
  return Array.from({ length: s.length }, (_, i) => {
    const c = s[i]!;
    if (/\s/.test(c)) return " ";
    if (/[’‘`´]/.test(c)) return "'";
    if (/[“”]/.test(c)) return '"';
    const low = c.toLocaleLowerCase("tr-TR");
    return low.length === 1 ? low : c;
  }).join("");
}

/** `[start, end)` of `quote` in `text`, or null. Runs of spaces and line breaks in either one match each other. */
export function findSource(text: string, quote: string | null | undefined): [number, number] | null {
  const words = fold(quote ?? "")
    .trim()
    .replace(/[.!;,]+$/, "")
    .split(/ +/)
    .filter(Boolean);
  if (!words.length || words.join("").length < 3) return null;
  const m = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(" +")).exec(fold(text));
  return m ? [m.index, m.index + m[0].length] : null;
}
