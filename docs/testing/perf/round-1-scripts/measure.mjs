// Perf round 1 probes (docs/testing/perf/2026-12-23-perf-round-1.md §1). Run from a scratch folder, one Chromium at a time,
// under `nice -n 10`: `OUT=./out WEB=http://127.0.0.1:3610 node measure.mjs login` then `… measure.mjs all`.
// PERF round 1 probe (docs/testing/flows/README.md §3 + §8; motion-audit §1 LoAF probe).
// Modes: cls | reflow | hyd | loaf | all. Output JSON lines in OUT/<mode>.jsonl.
import { createRequire } from "node:module";
import { mkdirSync, appendFileSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import os from "node:os";
const require = createRequire("/home/user/classroombookings/smartsched/frontend/package.json");
const { chromium } = require("playwright");
const T = await import("/home/user/classroombookings/scripts/record/lib/touch.mjs");

const WEB = process.env.WEB ?? "http://127.0.0.1:3610";
const OUT = process.env.OUT ?? "./out"; // storage states + jsonl rows; run `measure.mjs login` first
mkdirSync(OUT, { recursive: true });
const MODE = process.argv[2] ?? "all";
const ACCOUNTS = {
  admin: { email: "admin@smartsched.local", password: "Admin-2026!" },
  staff: { email: "personel.test@smartsched.local", password: "Flow-2026!pw" },
};
const load = () => os.loadavg().map((x) => x.toFixed(2)).join("/");
const log = (mode, row) => {
  row.load = load();
  row.at = new Date().toISOString();
  appendFileSync(`${OUT}/${mode}.jsonl`, JSON.stringify(row) + "\n");
  console.log(mode, JSON.stringify(row).slice(0, 400));
};

const INIT = `
(() => {
  window.__cls = { value: 0, shifts: [] };
  window.__loaf = [];
  window.__errs = [];
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        if (e.hadRecentInput) continue;
        window.__cls.value += e.value;
        const src = (e.sources || []).slice(0, 3).map((s) => {
          const n = s.node; if (!n) return "?";
          const id = n.getAttribute && (n.getAttribute("data-testid") || n.id);
          return (n.tagName || n.nodeName) + (id ? "#" + id : "") + (n.className && typeof n.className === "string" ? "." + n.className.split(" ").slice(0, 3).join(".") : "") + " " + JSON.stringify([s.previousRect.y, s.previousRect.height, s.currentRect.y, s.currentRect.height]);
        });
        window.__cls.shifts.push({ t: Math.round(e.startTime), v: +e.value.toFixed(4), src });
      }
    }).observe({ type: "layout-shift", buffered: true });
  } catch (err) { window.__errs.push("cls-observer " + err); }
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        window.__loaf.push({ t: Math.round(e.startTime), d: Math.round(e.duration), block: Math.round(e.blockingDuration || 0),
          scripts: (e.scripts || []).slice(0, 3).map((s) => (s.invoker || s.name || "") + ":" + Math.round(s.duration) + (s.forcedStyleAndLayoutDuration ? " fl" + Math.round(s.forcedStyleAndLayoutDuration) : "")) });
      }
    }).observe({ type: "long-animation-frame", buffered: true });
  } catch (err) { window.__errs.push("loaf-observer " + err); }
})();`;

async function loginState(browser, who) {
  const file = `${OUT}/state-${who}.json`;
  if (existsSync(file)) return file;
  const ctx = await browser.newContext(T.VIEWPORTS.desktop);
  const page = await ctx.newPage();
  await page.goto(`${WEB}/login`);
  await page.getByTestId("login-identifier").fill(ACCOUNTS[who].email);
  await page.getByTestId("login-password").fill(ACCOUNTS[who].password);
  await page.getByTestId("login-submit").click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60_000 });
  await page.waitForTimeout(4000);
  // dismiss a welcome sheet if one opened (its dismissal is stored server-side)
  const sheet = page.getByTestId("welcome-sheet");
  if (await sheet.isVisible().catch(() => false)) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(800);
    log("setup", { who, welcomeSheet: "dismissed", stillVisible: await sheet.isVisible().catch(() => false) });
  }
  await ctx.storageState({ path: file });
  await ctx.close();
  return file;
}

function readPage(page) {
  return page.evaluate(() => {
    const se = document.scrollingElement;
    const wide = [];
    if (se.scrollWidth > innerWidth) {
      for (const el of document.querySelectorAll("body *")) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > innerWidth + 1 && !wide.find((w) => w.el.contains(el) && w.r.right >= r.right)) {
          wide.push({ el, r });
        }
        if (wide.length > 6) break;
      }
    }
    const js = performance.getEntriesByType("resource").filter((r) => /\/_next\/static\/.*\.js/.test(r.name));
    return {
      url: location.pathname + location.search,
      cls: +window.__cls.value.toFixed(4),
      shifts: window.__cls.shifts.filter((s) => s.v >= 0.005).slice(0, 8),
      scrollWidth: se.scrollWidth, innerWidth, hscroll: se.scrollWidth > innerWidth,
      wide: wide.map((w) => `${w.el.tagName}${w.el.getAttribute("data-testid") ? "#" + w.el.getAttribute("data-testid") : ""}.${(typeof w.el.className === "string" ? w.el.className : "").split(" ").slice(0, 3).join(".")} right=${Math.round(w.r.right)}`),
      dialog: !!document.querySelector("[role=dialog]"),
      js: { n: js.length, transfer: Math.round(js.reduce((a, r) => a + (r.transferSize || 0), 0) / 1024), decoded: Math.round(js.reduce((a, r) => a + (r.decodedBodySize || 0), 0) / 1024) },
      errs: window.__errs,
      touch: matchMedia("(pointer: coarse)").matches,
    };
  });
}

function hookConsole(page, sink) {
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") sink.push(m.type() + ": " + m.text().slice(0, 300)); });
  page.on("pageerror", (e) => sink.push("pageerror: " + String(e.message).slice(0, 300)));
}
const isHyd = (s) => /#418|#423|#425|Hydration|hydrat/i.test(s);

async function visit(browser, vp, state, route, extra = {}) {
  const { ctx, page } = await T.newFlowPage(browser, vp, { storageState: state, ...extra });
  const cons = [];
  hookConsole(page, cons);
  await page.addInitScript(INIT);
  const t0 = Date.now();
  await page.goto(`${WEB}${route}`, { waitUntil: "load", timeout: 90_000 }).catch((e) => cons.push("goto: " + e.message));
  const loadMs = Date.now() - t0;
  await page.waitForTimeout(5000);
  if (vp !== "desktop" && vp !== "zoom200") await T.assertTouch(page);
  const r = await readPage(page);
  r.loadMs = loadMs;
  r.hyd = cons.filter(isHyd);
  r.consoleErrors = cons.filter((c) => c.startsWith("error") || c.startsWith("pageerror")).length;
  r.consoleSample = cons.filter((c) => !isHyd(c)).slice(0, 3);
  await ctx.close();
  return r;
}

const CLS_ROUTES = ["/dashboard", "/admin", "/reserve", "/bookings", "/settings?tab=integrations", "/exams/invigilation", "/my-bookings"];
const REFLOW_ROUTES = ["/dashboard", "/reserve", "/bookings", "/my-bookings", "/find-room", "/timetable", "/admin", "/settings", "/generate", "/analytics/heatmap", "/profile", "/exams/invigilation", "/admin/rooms"];

async function runCls(browser) {
  const admin = await loginState(browser, "admin");
  const staff = await loginState(browser, "staff");
  for (const vp of ["phone", "desktop"]) {
    for (const route of CLS_ROUTES) {
      const who = route === "/my-bookings" ? "staff" : "admin";
      const r = await visit(browser, vp, who === "staff" ? staff : admin, route);
      log("cls", { vp, who, route, ...r });
    }
    // staff dashboard too (different cards)
    const r = await visit(browser, vp, staff, "/dashboard");
    log("cls", { vp, who: "staff", route: "/dashboard", ...r });
  }
}

async function runReflow(browser) {
  const admin = await loginState(browser, "admin");
  for (const route of REFLOW_ROUTES) {
    const a = await visit(browser, "phone", admin, route, { viewport: { width: 320, height: 568 } });
    log("reflow", { vp: "phone-320", route, scrollWidth: a.scrollWidth, innerWidth: a.innerWidth, hscroll: a.hscroll, wide: a.wide, touch: a.touch, dialog: a.dialog });
    const b = await visit(browser, "desktop", admin, route, { viewport: { width: 720, height: 450 }, deviceScaleFactor: 2 });
    log("reflow", { vp: "zoom200-720x450", route, scrollWidth: b.scrollWidth, innerWidth: b.innerWidth, hscroll: b.hscroll, wide: b.wide, dialog: b.dialog });
  }
}

async function runHyd(browser) {
  const admin = await loginState(browser, "admin");
  const staff = await loginState(browser, "staff");
  for (let i = 0; i < 5; i++) {
    const vp = i % 2 ? "phone" : "desktop";
    const r = await visit(browser, vp, staff, "/my-bookings?series=1");
    log("hyd", { vp, who: "staff", route: "/my-bookings?series=1", run: i + 1, hyd: r.hyd, consoleErrors: r.consoleErrors, sample: r.consoleSample, cls: r.cls });
  }
  const others = [["/dashboard", staff], ["/reserve", staff], ["/bookings", admin], ["/admin", admin], ["/settings?tab=integrations", admin], ["/exams/invigilation", admin], ["/timetable", staff]];
  for (const [route, st] of others) {
    const r = await visit(browser, "desktop", st, route);
    log("hyd", { vp: "desktop", route, hyd: r.hyd, consoleErrors: r.consoleErrors, sample: r.consoleSample });
  }
}

async function runLoaf(browser) {
  for (const vp of ["desktop", "phone"]) {
    for (let run = 1; run <= 3; run++) {
      const { ctx, page } = await T.newFlowPage(browser, vp);
      await page.addInitScript(INIT);
      await page.goto(`${WEB}/login`, { waitUntil: "load" });
      await page.waitForTimeout(1500);
      const before = await page.evaluate(() => window.__loaf.length);
      // idle baseline 2 s
      await page.waitForTimeout(2000);
      const idle = await page.evaluate((b) => window.__loaf.slice(b), before);
      const tStart = await page.evaluate(() => performance.now());
      await page.getByTestId("login-identifier").click();
      await page.keyboard.type("perf.probe@example.org", { delay: 90 }); // 22 chars
      const tEnd = await page.evaluate(() => performance.now());
      await page.waitForTimeout(300);
      const typing = await page.evaluate(([a, b]) => window.__loaf.filter((e) => e.t >= a - 50 && e.t <= b + 100), [tStart, tEnd]);
      const hero = await page.evaluate(() => !!document.querySelector("canvas, [data-testid=signin-hero]"));
      const reduced = await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
      log("loaf", { vp, run, hero, reduced, loadLoaf: before, typingMs: Math.round(tEnd - tStart), idle: { n: idle.length, max: Math.max(0, ...idle.map((e) => e.d)) }, typing: { n: typing.length, over50: typing.filter((e) => e.d > 50).length, max: Math.max(0, ...typing.map((e) => e.d)), maxBlock: Math.max(0, ...typing.map((e) => e.block)) }, worst: typing.sort((a, b) => b.d - a.d).slice(0, 3) });
      await ctx.close();
    }
  }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell" });
try {
  log("setup", { mode: MODE, cores: os.cpus().length, web: WEB });
  if (MODE === "login") { await loginState(browser, "admin"); await loginState(browser, "staff"); }
  if (MODE === "cls" || MODE === "all") await runCls(browser);
  if (MODE === "reflow" || MODE === "all") await runReflow(browser);
  if (MODE === "hyd" || MODE === "all") await runHyd(browser);
  if (MODE === "loaf" || MODE === "all") await runLoaf(browser);
} finally {
  await browser.close();
}
