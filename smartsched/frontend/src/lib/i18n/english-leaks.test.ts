/**
 * L197: keeps English out of the Turkish interface. Three checks, all from the sources (nothing is rendered):
 *
 *  1. every text exists in both languages, and a Turkish text that reads the same as the English one is a name or a
 *     word both languages share ({@link SAME}),
 *  2. no Turkish text carries an English word that has a Turkish one here ({@link ENGLISH_WORDS}),
 *  3. no component writes words straight into the page (JSX text, `aria-label`, `title`, `placeholder`, `alt`, toasts):
 *     they go through `t()`, or through a pair chosen by the language (`locale === "tr" ? … : …`).
 *
 * Backend refusals have the same gate in `smartsched/backend/tests/test_error_texts.py`.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import en from "../../../messages/en.json";
import tr from "../../../messages/tr.json";

type Tree = { [k: string]: string | Tree };
const flat = (t: Tree, prefix = ""): Map<string, string> => new Map(Object.entries(t).flatMap(([k, v]) => (typeof v === "string" ? [[prefix + k, v] as const] : [...flat(v, `${prefix}${k}.`)])));
const TR = flat(tr as Tree);
const EN = flat(en as Tree);
/** the words of a text without its placeholders */
const words = (s: string): string => s.replace(/\{\w+, plural,|=\d+ \{|\b(one|other) \{/g, " ").replace(/\{[^{}]*\}/g, " ").trim();

/** Product and protocol names, key names, and words Turkish spells the same. */
const SAME = new Set([
  "API", "Account SID", "Auth token", "Ctrl+Shift+M", "Ctrl/⌘ + Enter", "Disk", "Final", "Grafana", "KVKK", "LDAP", "Logo", "Microsoft", "Microsoft 365", "Microsoft Teams", "Model", "Normal",
  "OAuth 2.0", "Online", "Plan #", "Platform", "Pod CI", "Port", "Program", "Prometheus", "SMS", "SMTP", "Slack", "SmartSched", "Telegram", "Twilio", "Vonage", "Webhook", "WhatsApp",
]);
/** a text shown in Turkish in both languages on purpose (an example of what a person might type) */
const SAME_KEYS = new Set(["aiAdmin.guard.ex1"]);

const ENGLISH_WORDS = /(?<![\p{L}'’.\-/_])(run|runs|the|and|with|from|your|this|is|are|upload|download|settings|dashboard|save|delete|cancel|room|rooms|class|classes|users|failed|loading|draft|review|status|update|preview|export|import|override|toggle|building|floor|seats|week|solver|gap|publish|job|jobs|backup)(?![\p{L}\-/_])/iu;
/** Turkish texts that quote another product's English button or a file's column names */
const QUOTES_ENGLISH = new Set(["importFlows.roomMaster.dropHint", "channels.admin.targetsTeams", "integrations.guided.how.activepieces", "integrations.guided.how.pipedream", "integrations.guided.how.n8n", "integrations.guided.how.zapier"]);

const SRC = resolve(process.cwd(), "src");
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) => {
    const p = join(dir, f.name);
    if (f.isDirectory()) return /^(__fixtures__|test)$/.test(f.name) ? [] : files(p);
    return /\.tsx$/.test(f.name) && !/\.test\.|test-helpers/.test(f.name) ? [p] : [];
  });

/** Vendored parts no screen uses, or whose English default every caller replaces. */
const VENDORED = ["components/charts/evil/", "components/ui/beui/"];
/** Names, units, keys and examples that are the same in every language. */
const LITERALS = new Set([
  "SmartSched", "Microsoft 365", "Google", "STARTTLS", "SSL/TLS", "LDAPv2", "LDAPv3", "· LDAP", "SSO", "HTTP", "esc", "Türkçe", "English", "&nbsp;",
  "Bir hata oluştu · Something went wrong", // global-error.tsx: the language is unknown there
  "XXXX-XXXX-XXXX-XXXX", "2027-BAHAR", "TEACHER, VIEWER", "sk-ant-•••••••", "sk-ant-…", "2026-2027 GÜZ", "/personel/planlama", "SmartSched.Planner", "SmartSched ({}) · {}",
]);
const EXAMPLE = /^(https?:\/\/|mysql:\/\/|urn:|[\w.-]+@|[\w.-]+\.(edu|com)(\.tr)?\b|E-posta;Ad Soyad)/;
const ATTRIBUTES = /^(aria-label|aria-description|aria-roledescription|aria-valuetext|title|placeholder|alt|label|description|hint|caption|summary|emptyText|removeLabel)$/;
const LANGUAGE = /\b(tr|turkish|locale|lang)\b/i;

/** Words written into the page by `source`, as `line: text`. */
export function literalTexts(source: string, name = "x.tsx"): string[] {
  const file = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: string[] = [];
  const report = (node: ts.Node, text: string) => {
    const said = text.replace(/\s+/g, " ").trim();
    if (!/\p{L}{3,}/u.test(said.replace(/\{\}/g, "")) || LITERALS.has(said) || EXAMPLE.test(said)) return;
    out.push(`${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}: ${said.slice(0, 80)}`);
  };
  /** the strings an expression can show; a choice between languages is fine */
  const shown = (e: ts.Expression): void => {
    if (ts.isStringLiteralLike(e)) report(e, e.text);
    else if (ts.isTemplateExpression(e)) report(e, e.head.text + e.templateSpans.map((s) => `{}${s.literal.text}`).join(""));
    else if (ts.isParenthesizedExpression(e)) shown(e.expression);
    else if (ts.isConditionalExpression(e)) {
      if (!LANGUAGE.test(e.condition.getText())) [e.whenTrue, e.whenFalse].forEach(shown);
    } else if (ts.isBinaryExpression(e) && /^(\|\||\?\?|&&|\+)$/.test(e.operatorToken.getText())) {
      if (e.operatorToken.getText() === "+") shown(e.left);
      shown(e.right);
    }
  };
  const visit = (node: ts.Node): void => {
    if (ts.isJsxText(node)) report(node, node.text);
    else if (ts.isJsxAttribute(node) && node.initializer && ATTRIBUTES.test(node.name.getText())) {
      if (ts.isStringLiteral(node.initializer)) shown(node.initializer);
      else if (ts.isJsxExpression(node.initializer) && node.initializer.expression) shown(node.initializer.expression);
    } else if (ts.isJsxExpression(node) && node.expression && ((ts.isJsxElement(node.parent) && node.parent.openingElement.tagName.getText() !== "style") || ts.isJsxFragment(node.parent))) shown(node.expression);
    else if (ts.isCallExpression(node) && /^toast(\.\w+)?$/.test(node.expression.getText()) && node.arguments[0]) shown(node.arguments[0]);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return out;
}

describe("no English in the Turkish interface", () => {
  it("has every text in both languages", () => {
    expect([...EN.keys()].filter((k) => !TR.has(k))).toEqual([]);
    expect([...TR.keys()].filter((k) => !EN.has(k))).toEqual([]);
    expect([...TR].filter(([k, v]) => !v.trim() && EN.get(k)?.trim()).map(([k]) => k)).toEqual([]);
  });

  it("translates every text that is not a name", () => {
    const same = [...TR].filter(([k, v]) => v === EN.get(k) && /\p{L}{3,}/u.test(words(v)) && !SAME.has(words(v)) && !SAME_KEYS.has(k));
    expect(same.map(([k, v]) => `${k}: ${v}`)).toEqual([]);
  });

  it("uses the Turkish word where there is one", () => {
    const mixed = [...TR].filter(([k, v]) => !QUOTES_ENGLISH.has(k) && ENGLISH_WORDS.test(words(v).replace(/[“"`][^”"`]*[”"`]|https?:\S+|:\w+/g, " ")));
    expect(mixed.map(([k, v]) => `${k}: ${v}`)).toEqual([]);
  });

  it("writes no words straight into a component", { timeout: 60_000 }, () => {
    const found = files(SRC).flatMap((f) => {
      const rel = relative(SRC, f).split("\\").join("/");
      if (VENDORED.some((v) => rel.startsWith(v))) return [];
      return literalTexts(readFileSync(f, "utf8"), f).map((x) => `${rel}:${x}`);
    });
    expect(found).toEqual([]);
  });

  it("the component check sees a hard-coded label and accepts a language pair", () => {
    expect(literalTexts(`<button aria-label="Close panel">{busy ? "Saving" : t("save")} Run #{id}</button>`)).toEqual(["1: Close panel", "1: Saving", "1: Run #"]);
    expect(literalTexts(`<p title={t("x")}>{locale === "tr" ? "Kaydet" : "Save"}</p>`)).toEqual([]);
    expect(literalTexts(`toast.error("Could not save")`)).toEqual(["1: Could not save"]);
  });
});
