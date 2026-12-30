/**
 * FL-R8-ADM-001 / #237: every link that settings, the setup checklists, the search and the backend produce opens what
 * it names. The walk reads the lists the screens use (settings index, old-tab redirects, setup pages and their cards,
 * the helper's feature index) and every address with a `?` or a `#` written in the frontend or the backend, and checks:
 * the page exists, the `#anchor` is an id in the app, the `?tab=` is a tab of that page, and `?setup=` opens a sheet of
 * the integrations page without "Bu bağlantı bulunamadı" on a new installation.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { AI_TABS } from "@/components/admin/ai/ai-admin";
import { AREA_SETUP, parseSetupHref, resolveSetup } from "@/components/admin/integrations/integrations-model";
import { ALL_SETUP_SECTIONS } from "@/components/admin/wave1-sections";
import { FEATURE_INDEX } from "@/components/helper/feature-index.gen";
import { TABS as MODERATION_TABS } from "@/components/moderation/moderation-model";
import { WELCOME_TABS } from "@/components/welcome/admin/welcome-admin";
import { AREA_KEYS, type ConnectorCard } from "@/lib/api/integrations";
import { SETTINGS_INDEX, settingsHref } from "./settings-index";
import { PERSONAL_FALLBACKS, SETTINGS_TAB_REDIRECTS } from "./settings-redirects";
import { PERSONAL_TABS } from "./settings-view";

const SRC = join(process.cwd(), "src");
const BACKEND = join(process.cwd(), "../backend/app");

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && ext.test(e.name) && !/\.test\./.test(e.name))
    .map((e) => join(e.parentPath, e.name));
}
const frontend = files(SRC, /\.tsx?$/).map((f) => [f, readFileSync(f, "utf8")] as const);
const backend = files(BACKEND, /\.py$/).map((f) => [f, readFileSync(f, "utf8")] as const);
const allFrontend = frontend.map(([, text]) => text).join("\n");
const allBackend = backend.map(([, text]) => text).join("\n");

/** page.tsx files as patterns: route groups dropped, `[id]` matches one segment. */
const pages = files(join(SRC, "app"), /^(page\.tsx|route\.ts)$/).map((f) => {
  const parts = relative(join(SRC, "app"), f).split("/").slice(0, -1).filter((p) => !/^\(.*\)$/.test(p));
  return new RegExp(`^/${parts.map((p) => (p.startsWith("[...") ? ".+" : p.startsWith("[") ? "[^/]+" : p)).join("/")}$`);
});

/** the tabs a page reads from its address; a page that is not here reads none */
const PAGE_TABS: Record<string, readonly string[]> = {
  "/settings": [...PERSONAL_TABS, ...Object.keys(SETTINGS_TAB_REDIRECTS)],
  "/admin/ai": AI_TABS,
  "/admin/welcome": WELCOME_TABS,
  "/admin/rooms": ["groups", "rooms", "features", "fields", "acl"],
  "/admin/kvkk": ["requests", "notice", "retention", "inventory", "ai"],
  "/admin/integrations": ["all", ...AREA_KEYS],
  "/moderation": MODERATION_TABS,
  "/exams/invigilation": ["plans", "pool"],
  "/analytics/heatmap": ["rooms", "instructors", "peaks", "report"],
};
/** written with a leading slash and a "?", but calls to a service and not pages */
const CALLS = ["/api/", "/ops/requests", "/models?pageSize"];
/** a value the code or a comment fills in: `${id}`, `{id}`, `<id>`, `…` */
const OPEN = /[${}<>…[\]]|\\u/;

type Link = { href: string; from: string };
const listed: Link[] = [
  ...SETTINGS_INDEX.map((c) => ({ href: settingsHref(c), from: `settings index ${c.id}` })),
  ...Object.entries(SETTINGS_TAB_REDIRECTS).map(([k, href]) => ({ href, from: `old tab ${k}` })),
  ...Object.entries(PERSONAL_FALLBACKS).map(([k, href]) => ({ href, from: `old tab ${k}, no permission` })),
  ...ALL_SETUP_SECTIONS.flatMap((s) => [{ href: s.href, from: `setup page ${s.id}` }, ...(s.cards ?? []).map((c) => ({ href: c.href, from: `setup card ${c.id}` }))]),
  ...FEATURE_INDEX.filter((f) => f.route).map((f) => ({ href: f.route!, from: `feature index ${f.id}` })),
];
const written: Link[] = [...frontend, ...backend].flatMap(([f, text]) =>
  [...text.matchAll(/["'`](\/[a-z][A-Za-z0-9/_-]*[?#][^"'`\s|]*)/g)].map((m) => ({ href: m[1]!, from: relative(process.cwd(), f) })).filter((l) => !CALLS.some((c) => l.href.startsWith(c))),
);
/** the plain addresses of the checklists, the guide and the buttons (`href: "/admin/rooms"`, `("rooms", "/rooms")`) */
const plain: Link[] = [
  ...frontend.flatMap(([f, text]) => [...text.matchAll(/\bhref(?:: |=\{?)"(\/[a-z][^"\s?#]*)"/g)].map((m) => ({ href: m[1]!, from: relative(process.cwd(), f) }))),
  ...backend.filter(([f]) => /welcome[a-z_]*\.py$|readiness\.py$/.test(f)).flatMap(([f, text]) => [...text.matchAll(/"(\/[a-z][a-z/-]*)"/g)].map((m) => ({ href: m[1]!, from: relative(process.cwd(), f) }))),
];
const links = [...listed, ...written, ...plain];

/** the cards `GET /integrations/status` answers on a new installation: no sign-in provider, every area readable */
const card = (key: string) => ({ key }) as ConnectorCard;
const FRESH = ["identity.ldap", "email.smtp", "calendar.google", "calendar.microsoft", "channels.telegram", "automation.webhooks", "automation.n8n"].map(card);

describe("every settings, checklist and search link opens what it names", () => {
  it("walks the lists and the addresses in the code", () => {
    expect(listed.length).toBeGreaterThan(60);
    expect(written.length).toBeGreaterThan(100);
    expect(plain.length).toBeGreaterThan(50);
    expect(links.map((l) => l.href)).toEqual(expect.arrayContaining(["/admin/integrations?area=calendar&setup=calendar.push", "/admin/ai?tab=limits", "/admin/rooms?tab=features", "/profile#security"]));
  });

  it("the page exists", () => {
    const bad = links.filter((l) => {
      const path = l.href.split(/[?#]/)[0]!;
      return !pages.some((p) => p.test(path));
    });
    expect(bad).toEqual([]);
  });

  it("the #anchor is an id of the app", () => {
    const bad = links.filter((l) => {
      const id = l.href.split("#")[1];
      if (!id || OPEN.test(id)) return false;
      return !new RegExp(`\\bid(=|: ?|=\\{)["'\`]${id}["'\`]`).test(allFrontend);
    });
    expect(bad).toEqual([]);
  });

  it("the ?tab= is a tab of that page", () => {
    const bad = links.filter((l) => {
      const [path, q] = l.href.split("#")[0]!.split("?");
      const tab = new URLSearchParams(q ?? "").get("tab");
      return tab !== null && tab !== "" && !OPEN.test(tab) && !(PAGE_TABS[path!] ?? []).includes(tab);
    });
    expect(bad).toEqual([]);
  });

  it("?setup= opens a sheet without the not-found warning on a new installation", () => {
    const setups = links.map((l) => ({ ...l, target: parseSetupHref(l.href) })).filter((l) => l.target?.setup && !OPEN.test(l.target.setup));
    expect(setups.length).toBeGreaterThan(5);
    const bad = setups.filter((l) => resolveSetup(l.target!.setup, l.target!.tab, FRESH).kind === "missing" && !allBackend.includes(`"key": "${l.target!.setup}"`));
    expect(bad.map((l) => `${l.from}: ${l.href}`)).toEqual([]);
  });

  it("the area keys are the keys the backend gives the one card of an area it cannot read", () => {
    const placeholder = readFileSync(join(BACKEND, "api/v1/integrations.py"), "utf8").split("PLACEHOLDER: dict")[1]!.split("\n}")[0]!;
    for (const [area, key] of Object.entries(AREA_SETUP)) expect(placeholder, area).toMatch(new RegExp(`"${area}": \\(\\s*"${key.replace(".", "\\.")}"`));
    expect(existsSync(join(SRC, "app/(app)/admin/integrations/[key]/page.tsx"))).toBe(true);
  });
});
