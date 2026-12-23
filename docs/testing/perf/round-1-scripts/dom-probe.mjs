// DOM timeline: every 50 ms, the top/height of every element in <main> with a data-testid or id (+ a few class hooks);
// prints what appeared, vanished or moved between snapshots. Also: root 32 px reflow check when ROOT32=1.
import { createRequire } from "node:module";
const require = createRequire("/home/user/classroombookings/smartsched/frontend/package.json");
const { chromium } = require("playwright");
const T = await import("/home/user/classroombookings/scripts/record/lib/touch.mjs");
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell" });
const routes = process.argv.slice(2);
const who = process.env.WHO ?? "admin";
const vps = (process.env.VPS ?? "phone,desktop").split(",");
const POLL = `window.__snap=[]; (function poll(){ const out={}; for (const el of document.querySelectorAll('main [data-testid], main [id], main [role=alert], main [aria-busy]')) { const k=el.getAttribute('data-testid')||el.id||el.tagName+'.'+(el.getAttribute('role')||'busy'); const r=el.getBoundingClientRect(); if (r.height===0&&r.width===0) continue; out[k]=Math.round(r.top)+'/'+Math.round(r.height); } window.__snap.push({t:Math.round(performance.now()),out}); setTimeout(poll,50); })();`;
for (const route of routes) for (const vp of vps) {
  const { ctx, page } = await T.newFlowPage(browser, vp, { storageState: `${process.env.OUT ?? "./out"}/state-${who}.json` });
  await page.addInitScript(POLL);
  await page.goto(`http://127.0.0.1:3610${route}`, { waitUntil: "load" });
  await page.waitForTimeout(4500);
  const snap = await page.evaluate(() => window.__snap);
  console.log(`\n### ${route} @ ${vp}`);
  let prev = {};
  for (const s of snap) {
    const diffs = [];
    for (const k of new Set([...Object.keys(prev), ...Object.keys(s.out)])) {
      if (prev[k] !== s.out[k]) diffs.push(`${k}: ${prev[k] ?? "-"} -> ${s.out[k] ?? "-"}`);
    }
    if (diffs.length) console.log(`  ${s.t} ms  ${diffs.slice(0, 14).join(" ; ")}${diffs.length > 14 ? ` ; +${diffs.length - 14}` : ""}`);
    prev = s.out;
  }
  if (process.env.ROOT32) {
    await page.evaluate(() => { document.documentElement.style.fontSize = "32px"; });
    await page.waitForTimeout(800);
    const r = await page.evaluate(() => {
      const se = document.scrollingElement; const wide = [];
      if (se.scrollWidth > innerWidth) for (const el of document.querySelectorAll("body *")) { const b = el.getBoundingClientRect(); if (b.width > 0 && b.right > innerWidth + 1) { wide.push(`${el.tagName}#${el.getAttribute("data-testid") || el.id || ""}.${(typeof el.className === "string" ? el.className : "").split(" ").slice(0, 3).join(".")} right=${Math.round(b.right)}`); if (wide.length > 5) break; } }
      return { scrollWidth: se.scrollWidth, innerWidth, wide };
    });
    console.log(`  ROOT32 ${vp} ${route}: scrollWidth ${r.scrollWidth} / ${r.innerWidth} ${r.scrollWidth > r.innerWidth ? "FAIL" : "ok"} ${r.wide.join(" | ")}`);
  }
  await ctx.close();
}
await browser.close();
