/** Where a suggestion sits in its file: the header, its row and one row on each side (`source_rows` of the answer). */
import type { SourceRef, SourceRows } from "@/lib/api/studio-schemas";

export interface RowsAround {
  header: string[];
  rows: { row: number; cells: string[]; hit: boolean }[];
}

export function rowsAround(all: readonly SourceRows[] | undefined, ref: SourceRef | null | undefined): RowsAround | undefined {
  if (!all?.length || typeof ref?.row !== "number") return undefined;
  const sheet = typeof ref.sheet === "string" ? ref.sheet : null;
  const table = all.find((x) => (x.sheet ?? null) === sheet);
  const at = table?.rows.findIndex((r) => r.row === ref.row) ?? -1;
  if (!table || at < 0) return undefined;
  return { header: table.header, rows: table.rows.slice(Math.max(0, at - 1), at + 2).map((r) => ({ ...r, hit: r.row === ref.row })) };
}
