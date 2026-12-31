/** "1 free rooms", "1 classes": English messages hold the plural only, so a count of one read wrongly on many pages. */
import { expect, it } from "vitest";
import en from "../../../messages/en.json";
import { singularNoun, translate, type MessageKey } from "./index";

const say = (key: string, vars: Record<string, string | number>, locale: "en" | "tr" = "en") => translate(locale, key as MessageKey, vars);

it("a count of one takes the singular noun and its verb", () => {
  expect(say("glass.dashboard.needRoom", { n: 1, id: 8 })).toMatch(/^1 class still needs a room/);
  expect(say("crbs.displaced.others", { n: 1 })).toBe("1 other booking");
  expect(say("classes.subtitle", { n: "1", run: 3 })).toBe("1 class · Run #3");
  expect(say("moderation.publish.notifyUnlinked", { n: 1 })).toMatch(/^1 person has no account/);
  expect(say("quickReserve.rooms.capacity", { n: 1 })).toBe("1 seat");
});

it("a verb that belongs to another noun stays", () => {
  expect(say("helper.memory.history", { days: 1 })).toBe("Conversations from the last 1 day are kept.");
  expect(say("importFlows.roomMaster.counts", { changed: 1, same: 80, unmatched: 0, errors: 0 })).toMatch(/^1 room changes/);
});

it("each count in a sentence is judged on its own", () => {
  expect(say("importFlows.crbs.diffSummary", { rows: 1, tables: 4 })).toBe("1 new row in 4 tables.");
  expect(say("roomsV2.subtitle", { n: 87, b: 1 })).toBe("87 rooms · 1 building");
  expect(say("programWizard.landing.rowCounts", { courses: 1, sections: 2 })).toBe("1 course · 2 sections");
});

it("nouns in -ies and the like", () => {
  expect(["duties", "entries", "people", "classes", "matches", "courses", "changes"].map(singularNoun)).toEqual(["duty", "entry", "person", "class", "match", "course", "change"]);
});

it("every other count, and Turkish, stay as written", () => {
  expect(say("integrations.summary", { connected: 2, error: 1, notConfigured: 3 })).toContain("1 with errors");
  expect(say("roomsV2.subtitle", { n: 0, b: 21 })).toBe("0 rooms · 21 buildings");
  expect(say("roomsV2.subtitle", { n: "1,031", b: 11 })).toBe("1,031 rooms · 11 buildings");
  expect(say("classes.subtitle", { n: 1, run: 1 }, "tr")).not.toMatch(/class/);
});

it("no message with a count of one ends up with a broken word", () => {
  const all: string[] = [];
  const walk = (node: unknown): void => void (typeof node === "string" ? all.push(node) : node && typeof node === "object" ? Object.values(node).forEach(walk) : null);
  walk(en);
  const nouns = new Set(all.flatMap((m) => [...m.matchAll(/\{\w+\} ([a-z]+s|people)\b/g)].map((x) => x[1]!)));
  for (const noun of ["classes", "wishes", "matches", "courses", "changes", "places", "entries", "people", "devices"]) nouns.add(noun);
  const bad = [...nouns].map(singularNoun).filter((w) => /(?:sse|she|che|ie)$/.test(w));
  expect(bad).toEqual([]);
});

it("no text writes a plural in brackets, and the counts that did read well at one", () => {
  expect(JSON.stringify(en)).not.toMatch(/[a-z]\((?:s|es)\)/);
  expect(say("runs.broken.compactHeadline", { n: 1 })).toBe("1 hard rule broken");
  expect(say("crbs.multi.title", { n: 1 })).toBe("Book 1 slot");
  expect(say("crbs.limits.remaining", { n: 2 })).toBe("You can make 2 more bookings");
});
