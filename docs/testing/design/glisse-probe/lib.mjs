// Shared by shots.mjs and probe.mjs (glisse design sprint, 2026-12-25): browser, contexts, sign-in, settle helpers.
// Env / flags: --base (WEB), --out, --state (folder for the signed-in storage states; never commit it).
import { createRequire } from "node:module";
import { chmodSync, existsSync, mkdirSync, statSync } from "node:fs";
import os from "node:os";

const PW = process.env.PW ?? "/home/user/classroombookings/smartsched/frontend/node_modules/playwright";
export const { chromium } = createRequire(import.meta.url)(PW);

export function args(defaults) {
  const out = { ...defaults };
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i += 1) {
    if (!a[i].startsWith("--")) continue;
    const [k, v] = a[i].slice(2).split("=");
    out[k] = v ?? (a[i + 1] && !a[i + 1].startsWith("--") ? a[(i += 1)] : "1");
  }
  return out;
}

export const load1 = () => +os.loadavg()[0].toFixed(2);

export async function launch() {
  const executablePath = process.env.CHROME ?? ["/opt/pw-browsers/chromium_headless_shell", "/opt/pw-browsers/chromium"].find((p) => existsSync(p));
  return chromium.launch({ executablePath, args: ["--hide-scrollbars"] });
}

export const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};

export const ACCOUNTS = {
  admin: { email: "admin@smartsched.local", password: "Admin-2026!" },
  academician: { email: "akademisyen.test@smartsched.local", password: "Flow-2026!pw" },
};

/** The sign-in storage state of one account; re-used for 40 minutes, 0600, never printed. */
export async function signIn(browser, base, dir, who) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = `${dir}/${who}-${new URL(base).port || "80"}.json`;
  if (existsSync(file) && Date.now() - statSync(file).mtimeMs < 40 * 60_000) return file;
  const ctx = await browser.newContext({ ...VIEWPORTS.desktop, locale: "tr-TR", timezoneId: "Europe/Istanbul" });
  const page = await ctx.newPage();
  await page.goto(`${base}/login`, { waitUntil: "load" });
  const id = page.getByTestId("login-identifier");
  if (!(await id.isVisible().catch(() => false))) await page.getByTestId("login-disclosure").click({ timeout: 5000 }).catch(() => {});
  await id.fill(ACCOUNTS[who].email);
  await page.getByTestId("login-password").fill(ACCOUNTS[who].password);
  await page.getByTestId("login-submit").click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60_000 });
  await page.waitForTimeout(2500);
  await ctx.storageState({ path: file });
  chmodSync(file, 0o600);
  await ctx.close();
  return file;
}

/**
 * A page in one viewport and theme. `theme` is next-themes' localStorage key; colorScheme follows it, so a profile set to
 * "system" gives the same picture. `transparency: "reduced"` sets the in-app attribute (the OS media feature is not emulated).
 */
export async function open(browser, { vp = "desktop", theme = "light", state, motion, transparency, initScripts = [], dsf } = {}) {
  const ctx = await browser.newContext({
    ...VIEWPORTS[vp], ...(dsf ? { deviceScaleFactor: dsf } : {}),
    locale: "tr-TR", timezoneId: "Europe/Istanbul", colorScheme: theme, reducedMotion: motion === "reduced" ? "reduce" : "no-preference", storageState: state,
  });
  await ctx.addInitScript(([t, tr]) => {
    try { localStorage.setItem("theme", t); } catch { /* private mode */ }
    if (tr === "reduced") {
      const on = () => document.documentElement && (document.documentElement.dataset.transparency = "reduced");
      on(); document.addEventListener("DOMContentLoaded", on);
    }
  }, [theme, transparency ?? ""]);
  for (const s of initScripts) await ctx.addInitScript(s);
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  return { ctx, page };
}

/**
 * Loaded, fonts ready, and the main region quiet (same node count and text length, no visible skeleton or busy region) for
 * `quiet` ms. Never throws: a query that is slower than `ms` leaves its skeleton in the picture and `ready` returns false.
 */
export async function ready(page, { ms = 40_000, quiet = 700 } = {}) {
  await page.waitForLoadState("load").catch(() => {});
  return page.evaluate(([limit, q]) => new Promise((done) => {
    const t0 = performance.now();
    let last = "", since = t0;
    const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && r.top < innerHeight && r.bottom > 0 && getComputedStyle(e).visibility !== "hidden"; };
    const tick = () => {
      const now = performance.now(), root = document.querySelector("main") ?? document.body;
      const busy = [...document.querySelectorAll("[data-slot=skeleton],[aria-busy=true],main .animate-spin")].some(seen);
      const key = `${root.querySelectorAll("*").length}:${root.innerText.length}`;
      const empty = root.innerText.trim().length < 20;
      if (key !== last || busy || empty || document.fonts.status !== "loaded") { last = key; since = now; }
      if (now - since >= q) return done(true);
      if (now - t0 > limit) return done(false);
      setTimeout(tick, 100);
    };
    tick();
  }), [ms, quiet]).catch(() => false);
}
