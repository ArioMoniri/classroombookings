/** Glisse sprint, layout lane (2026-12-25): the measured layout defects stay fixed. */
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = resolve(__dirname, "..");
const read = (p: string) => readFileSync(resolve(SRC, p), "utf8");
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx") && !f.includes(".test."));

describe("press feedback", () => {
  // Tailwind 4 writes `active:scale-*` to the CSS property `scale`; a list with only `transform` makes the press snap.
  // button.tsx and chip.tsx carry their own fix (motion lane).
  it("a control that shrinks on press names `scale` in its transition", () => {
    const snaps = files
      .filter((f) => !/ui\/(button|chip)\.tsx$/.test(f))
      .flatMap((f) => read(f).split("\n").map((line, i) => ({ at: `${f}:${i + 1}`, line })))
      .filter(({ line }) => /active:scale-(\[0\.|9\d)/.test(line) && !/transition-(\[[^\]]*\bscale\b[^\]]*\]|transform|all)/.test(line))
      .map((x) => x.at);
    expect(snaps).toEqual([]);
  });
});
