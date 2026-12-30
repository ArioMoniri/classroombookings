// @vitest-environment node
/** #256: the lint rule that keeps server times out of `new Date(…)` missed the camelCase names of parsed payloads. */
import { Linter } from "eslint";
import { describe, expect, it } from "vitest";
import config from "../../eslint.config.mjs";

const rule = (config as Linter.Config[]).find((c) => c.rules?.["no-restricted-syntax"])!.rules!["no-restricted-syntax"];
const parser = (config as Linter.Config[]).map((c) => c.languageOptions?.parser as (Linter.Parser & { meta?: { name?: string } }) | undefined).find((p) => p?.meta?.name === "typescript-eslint/parser")!;
const hits = (code: string) =>
  new Linter().verify(code, [{ languageOptions: { parser }, rules: { "no-restricted-syntax": rule } }]).map((m) => m.message);

describe("the lint rule for server times", () => {
  it.each(["new Date(c.updatedAt)", "new Date(c.updated_at)", "new Date(r.at)", "new Date(updatedAt)", "new Date(c.updatedAt!)", "new Date(c?.updatedAt)", 'new Date(c.updatedAt ?? "")', "new Date(`${r.at}Z`)", "Date.parse(u.lockedUntil)"])("refuses %s", (code) => {
    expect(hits(code)).toEqual([expect.stringContaining("serverDate()")]);
  });
  it.each(["new Date(q.dataUpdatedAt)", "new Date()", "new Date(ms)", "new Date(c.format)", "serverDate(c.updatedAt)"])("lets %s pass", (code) => {
    expect(hits(code)).toEqual([]);
  });
});
