import { expect, it } from "vitest";
import { entityLabelKey, entityLines } from "./import-preview";

const c = (create: number, update = 0) => ({ create, update, archive: 0, unchanged: 0, conflict: 0 });

it("record types without a name of their own share one line, at the end", () => {
  const lines = entityLines({ catalog_aliases: c(4), rooms: c(58), something_new: c(2, 1), assignments: c(10) });
  expect(lines).toEqual([["rooms", c(58)], ["assignments", c(10)], ["other", c(6, 1)]]);
  expect(lines.filter(([e]) => entityLabelKey(e) === "rf.preview.entity.other")).toHaveLength(1);
});

it("a preview with named types only has no other line", () => {
  expect(entityLines({ weeks: c(19) })).toEqual([["weeks", c(19)]]);
});
