// Root 32 px at 390 in a NON-mobile context (layout viewport fixed at 390): elements wider than the viewport that are
// not clipped by an overflow ancestor. Plus a dashboard hero column probe.
import { createRequire } from "node:module";
const require = createRequire("/home/user/classroombookings/smartsched/frontend/package.json");
const { chromium } = require("playwright");
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell" });
const state = `${process.env.OUT ?? "./out"}/state-admin.json`;
const WIDE = `(() => { const W = innerWidth; const clipped = (el) => { for (let p = el.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === "auto" || o === "scroll" || o === "hidden" || o === "clip") return true; } return false; };
  const all = [...document.querySelectorAll("body *")].filter((el) => { const b = el.getBoundingClientRect(); const cs = getComputedStyle(el); return b.width > 0 && b.right > W + 1 && cs.position !== "fixed" && !clipped(el); });
  const out = []; for (const el of all) { if (all.some((o) => o !== el && o.contains(el) && Math.round(o.getBoundingClientRect().right) >= Math.round(el.getBoundingClientRect().right))) continue; const b = el.getBoundingClientRect(); out.push(el.tagName + "#" + (el.getAttribute("data-testid") || el.id || "") + "." + (typeof el.className === "string" ? el.className : "").split(" ").slice(0, 5).join(".") + " left=" + Math.round(b.left) + " right=" + Math.round(b.right)); if (out.length > 8) break; }
  // the chain from the widest leaf up: which ancestor first exceeds the viewport
  return { sw: document.scrollingElement.scrollWidth, iw: W, out }; })()`;
for (const route of ["/analytics/heatmap", "/my-bookings", "/find-room", "/generate"]) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, locale: "tr-TR", timezoneId: "Europe/Istanbul", storageState: state });
  const page = await ctx.newPage();
  await page.goto(`http://127.0.0.1:3610${route}`, { waitUntil: "load" });
  await page.waitForTimeout(3000);
  const b = await page.evaluate(WIDE);
  await page.evaluate(() => { document.documentElement.style.fontSize = "32px"; });
  await page.waitForTimeout(1200);
  const r = await page.evaluate(WIDE);
  console.log(`\n${route} (desktop ctx 390): before sw ${b.sw}/${b.iw} ${b.out.join(" | ")}\n   root32: sw ${r.sw}/${r.iw} ${r.sw > r.iw ? "FAIL" : "ok"}`);
  for (const w of r.out) console.log("     ", w);
  await ctx.close();
}
// dashboard hero column heights, phone, loading vs loaded
{
  const T = await import("/home/user/classroombookings/scripts/record/lib/touch.mjs");
  const { ctx, page } = await T.newFlowPage(browser, "phone", { storageState: state });
  await page.addInitScript(`window.__h=[]; (function poll(){ const hero=document.querySelector('[data-testid=dashboard-hero]'); if(hero){ const left=hero.querySelector(':scope > div > div'); const right=left && left.nextElementSibling; const desc=(el)=>[...el.children].map(c=>(c.tagName+(c.getAttribute('data-testid')?'#'+c.getAttribute('data-testid'):'')+(c.className?'.'+String(c.className).split(' ').slice(0,2).join('.'):''))+'='+Math.round(c.getBoundingClientRect().height)).join(' '); const s='L['+ (left?desc(left):'') +'] R['+(right?desc(right):'')+'] hero='+Math.round(hero.getBoundingClientRect().height); if(!window.__h.length||window.__h[window.__h.length-1].s!==s) window.__h.push({t:Math.round(performance.now()),s}); } setTimeout(poll,50); })();`);
  await page.goto(`http://127.0.0.1:3610/dashboard`, { waitUntil: "load" });
  await page.waitForTimeout(6000);
  const h = await page.evaluate(() => window.__h);
  console.log("\n/dashboard phone hero columns:"); for (const s of h) console.log("  ", s.t, s.s);
  // the DL rows in detail (final state) + the loading markup heights of each dd child
  const dl = await page.evaluate(() => [...document.querySelectorAll("[data-testid=dashboard-hero] dl > div")].map((d) => [...d.children].map((c) => c.tagName + "=" + Math.round(c.getBoundingClientRect().height) + (c.tagName === "DD" ? "(" + [...c.children].map((k) => k.tagName + "." + String(k.className).split(" ").slice(0, 2).join(".") + "=" + Math.round(k.getBoundingClientRect().height)).join(",") + ")" : "")).join(" ")));
  console.log("  DL final:", JSON.stringify(dl));
  await ctx.close();
}
await browser.close();
