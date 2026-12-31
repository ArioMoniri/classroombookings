import type { ReactNode } from "react";

/**
 * Something that lies on the slots of a timetable grid (a class, a block, a booking) as a cell: a grid owns only rows
 * and a row only cells (axe `aria-required-children`), else a screen reader skips it. Draws no box of its own.
 * `row`: the cell needs a row of its own, because it sits directly in the grid.
 */
export function OnGrid({ row, col, sp, ep, children }: { row?: boolean; col?: number; sp?: number; ep?: number; children: ReactNode }) {
  const cell = (
    <div role="gridcell" className="contents" aria-colindex={col} aria-rowindex={sp} aria-rowspan={sp && ep ? ep - sp + 1 : undefined}>
      {children}
    </div>
  );
  return row ? <div role="row" className="contents">{cell}</div> : cell;
}
