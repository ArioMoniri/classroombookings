/** Turkish and English hold the same keys: `auth.advanced` was in en.json only, so the Turkish sign-in page fell back. */
import { expect, it } from "vitest";
import en from "../../../messages/en.json";
import tr from "../../../messages/tr.json";

const paths = (node: unknown, at = ""): string[] => (node && typeof node === "object" ? Object.entries(node).flatMap(([k, v]) => paths(v, at ? `${at}.${k}` : k)) : [at]);

it("messages/tr.json and messages/en.json have the same keys", () => {
  const [t, e] = [new Set(paths(tr)), new Set(paths(en))];
  expect({ onlyEnglish: [...e].filter((k) => !t.has(k)), onlyTurkish: [...t].filter((k) => !e.has(k)) }).toEqual({ onlyEnglish: [], onlyTurkish: [] });
});
