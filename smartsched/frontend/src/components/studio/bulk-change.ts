/** Bulk changes of the studio class list (generator-studio.md method h): one value for every selected class, or a
 *  column copied from Excel, one line per class in the order of the list. */
import { parseWeeks } from "@/components/findroom/find-room-model";
import type { ClassRow, MeetingPatch } from "@/lib/api/studio-schemas";

export type BulkField = "students" | "weeks" | "building";
export interface BulkContext {
  /** week numbers of the term; empty = unknown */
  termWeeks: readonly number[];
  buildings: readonly string[];
}

/** "1–14" for a run of weeks, "1,3,5" otherwise. */
export function weeksLabel(w: readonly number[]): string {
  if (!w.length) return "—";
  const run = w.every((x, i) => i === 0 || x === w[i - 1] + 1);
  return run && w.length > 1 ? `${w[0]}–${w[w.length - 1]}` : w.join(",");
}

/** The typed or pasted text as an edit; `null` = not a value of this field. */
export function patchFor(field: BulkField, text: string, ctx: BulkContext): MeetingPatch | null {
  const s = text.trim();
  if (field === "students") {
    // "1.250" / "1,250" from a formatted Excel cell
    const v = /^\d{1,3}([.,]\d{3})+$/.test(s) ? s.replace(/[.,]/g, "") : s;
    return /^\d{1,4}$/.test(v) && Number(v) <= 5000 ? { enrolment: Number(v) } : null;
  }
  if (field === "weeks") {
    const weeks = parseWeeks(s);
    if (!weeks?.length || (ctx.termWeeks.length && weeks.some((w) => !ctx.termWeeks.includes(w)))) return null;
    return { weeks };
  }
  const words = s.toLocaleUpperCase("tr-TR").split(/[\s-]+/);
  const hit = ctx.buildings.find((b) => words.includes(b.toLocaleUpperCase("tr-TR")));
  return hit ? { requested_building: hit } : null;
}

export interface PastePlan {
  items: { row: ClassRow; patch: MeetingPatch; text: string }[];
  /** lines that hold no value of the field */
  bad: string[];
  lines: number;
}

/** First cell of every pasted line → the class at the same place in `rows`. An empty line leaves its class alone. */
export function pastePlan(text: string, field: BulkField, rows: readonly ClassRow[], ctx: BulkContext): PastePlan {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n").map((l) => l.split("\t")[0].trim());
  const plan: PastePlan = { items: [], bad: [], lines: text.trim() ? lines.length : 0 };
  if (!plan.lines) return plan;
  lines.slice(0, rows.length).forEach((cell, i) => {
    if (!cell) return;
    const patch = patchFor(field, cell, ctx);
    if (patch) plan.items.push({ row: rows[i], patch, text: cell });
    else plan.bad.push(cell);
  });
  return plan;
}
