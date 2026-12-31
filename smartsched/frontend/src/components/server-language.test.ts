/**
 * #301: the grid's refusal was Turkish on English pages. `bookingErrorMessage` guessed the language by comparing the
 * words of `t` with the Turkish ones; a page loads only its own language, both sides fell back to the same text, and
 * every English page counted as Turkish. Tests load both languages, so they never saw it.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/api/client";
import { crbsError } from "@/lib/api/crbs";
import type { MessageKey } from "@/lib/i18n";
import { bookingErrorMessage } from "./bookings/booking-errors";
import { forceRefusal } from "./timetable/force-reason";
import { forcedBreaksOf, scopeReductionOf } from "./runs/publish-run";

const SRC = join(import.meta.dirname, "..");
const PAIR = { message: "no term covers 18.10.2026", message_tr: "18.10.2026 hiçbir dönemin içinde değil.", message_en: "No term covers 18.10.2026." };
const lang = document.documentElement.lang;
afterEach(() => {
  document.documentElement.lang = lang;
  vi.resetModules();
});

describe("a server sentence is in the language of the page", () => {
  it.each(["en", "tr"] as const)("%s page with only its own texts loaded", async (l) => {
    vi.resetModules();
    const i18n = await import("@/lib/i18n");
    await i18n.loadMessages(l);
    expect(i18n.hasMessages(l === "en" ? "tr" : "en")).toBe(false);
    document.documentElement.lang = l;
    const fresh = await import("./bookings/booking-errors");
    const t = (k: MessageKey) => i18n.translate(l, k);
    const e = crbsError(new HttpError(409, "", { detail: { code: "calendar", ...PAIR } }));
    expect(fresh.bookingErrorMessage(e, t)).toBe(l === "en" ? PAIR.message_en : PAIR.message_tr);
    expect(fresh.bookingErrorMessage(e, t, { locale: l })).toBe(l === "en" ? PAIR.message_en : PAIR.message_tr);
  });

  it("the caller's language wins over the page's", () => {
    document.documentElement.lang = "tr";
    const e = crbsError(new HttpError(409, "", { detail: { code: "calendar", ...PAIR } }));
    expect(bookingErrorMessage(e, (k) => k, { locale: "en" })).toBe(PAIR.message_en);
  });

  it("the publish dialog's refusals", () => {
    const e = (code: string) => new HttpError(409, "", { detail: { code, breaks: [], ...PAIR } });
    document.documentElement.lang = "en";
    expect(forcedBreaksOf(e("forced_breaks"))?.message).toBe(PAIR.message_en);
    expect(scopeReductionOf(e("scope_reduction"))?.message).toBe(PAIR.message_en);
    document.documentElement.lang = "tr";
    expect(forcedBreaksOf(e("forced_breaks"))?.message).toBe(PAIR.message_tr);
  });
});

it("the reasons of a forced move", () => {
  const d = { detail: { rules: ["capacity"], conflicts: ["80 öğrenci 30 kişilik C 606'ya sığmaz"], conflicts_tr: ["80 öğrenci 30 kişilik C 606'ya sığmaz"], conflicts_en: ["80 students do not fit"] } };
  document.documentElement.lang = "en";
  expect(forceRefusal(d)?.conflicts).toEqual(["80 students do not fit"]);
  document.documentElement.lang = "tr";
  expect(forceRefusal(d)?.conflicts).toEqual(["80 öğrenci 30 kişilik C 606'ya sığmaz"]);
});

describe("the screens never pick a server sentence without a language", () => {
  const files = (readdirSync(SRC, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));
  const code = (f: string) => readFileSync(join(SRC, f), "utf8").replace(/\/\*[^]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

  it("no language is guessed from the words of a translation", () => {
    expect(files.filter((f) => /[!=]==?\s*translate\(\s*"(tr|en)"|translate\(\s*"(tr|en)"[^\n]*\)\s*[!=]==/.test(code(f)))).toEqual([]);
  });

  it("`message_tr ?? …` stands behind a check of the language", () => {
    const loose = files.flatMap((f) => {
      const lines = code(f).split("\n");
      // the check is on the line itself or just above it
      return lines.flatMap((line, i) => (/message_tr\s*(\?\?|\|\|)/.test(line) && !/locale|turkish|isTr|\btr\b|message_en/i.test(lines.slice(Math.max(0, i - 3), i + 1).join("\n").replaceAll("message_tr", "")) ? [`${f}: ${line.trim().slice(0, 120)}`] : []));
    });
    expect(loose).toEqual([]);
  });
});
