/**
 * r12 ADM-001: the "…" of every row of /admin/users was off screen at 768 and 1440 px. A table's actions column is
 * pinned to the right edge of its box; the source walk keeps the next table from forgetting it.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./table";

const SRC = join(process.cwd(), "src");
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : /\.tsx$/.test(n) && !/\.test\./.test(n) ? [join(d, n)] : []));

describe("a table's actions stay in view", () => {
  it('pin="end" sticks the cell to the right edge on an opaque ground', () => {
    render(
      <Table>
        <TableHeader><TableRow><TableHead pin="end">E</TableHead></TableRow></TableHeader>
        <TableBody><TableRow><TableCell pin="end">…</TableCell></TableRow></TableBody>
      </Table>,
    ); // prettier-ignore
    for (const el of [screen.getByText("E"), screen.getByText("…")]) {
      expect(el).toHaveClass("sticky", "right-0");
      expect(el.className).toContain("bg-(--table-surface,");
      expect(el).not.toHaveAttribute("pin");
    }
  });

  it("every table with an actions column pins it, header and rows", () => {
    const withActions = walk(SRC).map((f) => ({ f: relative(SRC, f), s: readFileSync(f, "utf8") })).filter(({ s }) => /<TableHead[^>]*>\s*<span className="sr-only">\{t\("crbs\.common\.actions"\)\}/.test(s));
    expect(withActions.length).toBeGreaterThan(5);
    const bad = withActions.filter(({ s }) => !/<TableHead pin="end"[^>]*>\s*<span className="sr-only">\{t\("crbs\.common\.actions"\)\}/.test(s) || !/<TableCell pin="end"/.test(s));
    expect(bad.map((b) => b.f)).toEqual([]);
  });
});
