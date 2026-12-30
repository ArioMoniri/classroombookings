/**
 * A confirmation's ✕ is named "Kapat" (common close) and cancels. Its action must not have the same name: read aloud,
 * "Kapat" and "Kapat" would do opposite things (found on the calendar sync's "off" question).
 */
import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";
import en from "../../../messages/en.json";
import tr from "../../../messages/tr.json";

const at = (tree: unknown, key: string): unknown => key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], tree);

it("no confirmation's action is named like its close button", () => {
  const src = execFileSync("grep", ["-rhoE", "confirmLabel=\\{[^}]*\\}", "src", "--include=*.tsx"], { encoding: "utf-8" });
  const keys = [...new Set([...src.matchAll(/"([\w.]+)"/g)].map((m) => m[1]!))].filter((k) => typeof at(tr, k) === "string");
  expect(keys.length).toBeGreaterThan(20);
  expect(keys.filter((k) => at(tr, k) === "Kapat" || at(en, k) === "Close")).toEqual([]);
});
