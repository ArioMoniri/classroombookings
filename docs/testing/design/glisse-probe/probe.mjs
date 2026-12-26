// Glisse sprint probe. Run:  nice -n 10 node probe.mjs --base http://127.0.0.1:3620 --out before/probe [--part static|style|timing|all]
//   --part static  surfaces, glass on glass, focus ring, touch targets, contrast on glass, CLS, first-load JS (parallel; load-proof)
//   --part style   distinct corner radii, outlined shapes and controls in the first viewport (load-proof)
//   --part timing  interaction settle time, frames, long tasks (one page at a time, --repeat 3; needs a quiet host: load1 < 2)
// Writes <out>/static.json, <out>/timing.json and prints Markdown tables. Nothing is saved in the app.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { args, launch, load1, open, ready, signIn } from "./lib.mjs";
import { SCREENS, closeWelcome, openOverlay } from "./screens.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const a = args({ base: process.env.WEB ?? "http://127.0.0.1:3620", out: resolve(here, "before/probe"), state: resolve(here, ".state"), part: "all", jobs: "3", repeat: "3" });
mkdirSync(a.out, { recursive: true });
const browser = await launch();
const state = { admin: await signIn(browser, a.base, a.state, "admin"), academician: await signIn(browser, a.base, a.state, "academician") };
const T0 = Date.now();

/* ------------------------------------------------------------------ static */

const CLS_INIT = `window.__cls=[];new PerformanceObserver(l=>{for(const e of l.getEntries())window.__cls.push({v:e.value,recent:e.hadRecentInput,t:e.startTime,src:(e.sources||[]).slice(0,2).map(s=>s.node&&s.node.nodeType===1?(s.node.dataset.testid||s.node.dataset.slot||s.node.tagName):"?")})}).observe({type:"layout-shift",buffered:true});`;

/** In the page: visible backdrop-filter surfaces (elements and pseudo-elements) and which of them lie on another one. */
function surfacesIn() {
  const out = [];
  for (const e of document.querySelectorAll("body, body *")) {
    for (const pseudo of [null, "::before", "::after"]) {
      const c = getComputedStyle(e, pseudo);
      const f = c.backdropFilter || "none";
      if (f === "none" || (pseudo && c.content === "none")) continue;
      const r = e.getBoundingClientRect();
      if (r.width < 4 || r.height < 4 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;
      if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      out.push({ e, r, name: (e.dataset.testid || e.dataset.slot || e.getAttribute("aria-label") || e.tagName.toLowerCase()) + (pseudo ?? ""), f: f.slice(0, 60) });
    }
  }
  const onGlass = out.filter((x) => out.some((y) => y.e !== x.e && y.e.contains(x.e))).map((x) => x.name);
  return { n: out.length, names: out.map((x) => `${x.name} ${Math.round(x.r.width)}x${Math.round(x.r.height)}`), nested: onGlass, url: out.filter((x) => x.f.includes("url(")).length };
}

/** In the page: the effective tap area of every visible control, walked with elementFromPoint (so ::after hit areas count). */
function targetsIn() {
  const sel = "button,a[href],input:not([type=hidden]),select,textarea,[role=tab],[role=switch],[role=checkbox],[role=menuitem],[role=radio],[role=option]";
  const modal = [...document.querySelectorAll("[aria-modal=true]")].pop();
  const rows = [];
  for (const e of (modal ?? document).querySelectorAll(sel)) {
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || e.disabled || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
    if (cx < 0 || cy < 0 || cx > innerWidth || cy > innerHeight) continue;
    const label = e.closest("label") ?? (e.id ? document.querySelector(`label[for="${CSS.escape(e.id)}"]`) : null);
    const hit = (x, y) => { const h = document.elementFromPoint(x, y); return !!h && (e === h || e.contains(h) || (label && label.contains(h))); };
    if (!hit(cx, cy)) continue;
    const walk = (dx, dy) => { let i = 0; while (i < 30 && hit(cx + dx * (i + 1), cy + dy * (i + 1))) i += 1; return i; };
    const w = walk(-1, 0) + walk(1, 0) + 1, h = walk(0, -1) + walk(0, 1) + 1;
    // clipped by the viewport edge or by a scroller: not a design size
    const inline = e.tagName === "A" && getComputedStyle(e).display === "inline";
    const p = e.parentElement?.closest("[class*=overflow]")?.getBoundingClientRect();
    if (p && (r.top < p.top || r.bottom > p.bottom || r.left < p.left || r.right > p.right)) continue;
    rows.push({ name: e.dataset.testid || e.getAttribute("aria-label") || e.innerText?.trim().slice(0, 24) || e.dataset.slot || e.tagName, w, h, min: Math.min(w, h), inline });
  }
  return rows;
}

/** In the page: text runs that sit on a translucent / blurred surface, with their colour. */
function glassTextIn() {
  const alpha = (c) => { const m = /[,/]\s*([\d.]+)(%?)\s*\)$/.exec(c); return /^rgba|\//.test(c) && m ? +m[1] / (m[2] ? 100 : 1) : c === "transparent" ? 0 : 1; };
  const modal = [...document.querySelectorAll("[aria-modal=true]")].pop();
  const out = [];
  const walker = document.createTreeWalker(modal ?? document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.data.trim()) continue;
    const e = n.parentElement;
    if (!e || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest("[disabled],[aria-disabled=true],.sr-only")) continue;
    let g = e;
    for (; g; g = g.parentElement) {
      const c = getComputedStyle(g);
      if (g.hasAttribute("data-glass") || c.backdropFilter !== "none") break;
      if (alpha(c.backgroundColor) === 1) { g = null; break; }
    }
    if (!g) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (r.width < 3 || r.height < 5 || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) continue;
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    if (!top || !(e.contains(top) || top.contains(e))) continue;
    let op = 1; for (let p = e; p; p = p.parentElement) op *= +getComputedStyle(p).opacity;
    const c = getComputedStyle(e);
    out.push({ text: n.data.trim().replace(/\d{5,}/g, "#").slice(0, 28), color: e instanceof SVGElement ? c.fill : c.color, op, size: parseFloat(c.fontSize), bold: +c.fontWeight >= 700, on: g.dataset.testid || g.dataset.slot || g.dataset.glass || g.tagName.toLowerCase(), x: r.x, y: r.y, w: r.width, h: r.height });
  }
  return out;
}

/** In a blank page: contrast of each run against the real pixels behind it (5th / 95th luminance percentile, the worse one). */
async function contrastIn([png, runs, dsf]) {
  const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
  const cv = new OffscreenCanvas(img.width, img.height), g = cv.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const one = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const lum = (p) => 0.2126 * lin(p[0]) + 0.7152 * lin(p[1]) + 0.0722 * lin(p[2]);
  return runs.map((t) => {
    const d = g.getImageData(Math.round(t.x * dsf), Math.round(t.y * dsf), Math.max(1, Math.round(t.w * dsf)), Math.max(1, Math.round(t.h * dsf))).data;
    const px = [];
    for (let i = 0; i < d.length; i += 4 * 7) px.push([d[i], d[i + 1], d[i + 2]]);
    px.sort((x, y) => lum(x) - lum(y));
    const ratio = (bg) => {
      one.globalAlpha = 1; one.fillStyle = `rgb(${bg.join(" ")})`; one.fillRect(0, 0, 1, 1);
      one.globalAlpha = t.op; one.fillStyle = t.color; one.fillRect(0, 0, 1, 1);
      const f = lum([...one.getImageData(0, 0, 1, 1).data]), b = lum(bg);
      return (Math.max(f, b) + 0.05) / (Math.min(f, b) + 0.05);
    };
    const c = Math.min(ratio(px[Math.floor(px.length * 0.05)]), ratio(px[Math.floor(px.length * 0.95)]));
    const need = t.size >= 24 || (t.size >= 18.66 && t.bold) ? 3 : 4.5;
    return { text: t.text, on: t.on, size: t.size, c: +c.toFixed(2), need, ok: c >= need };
  });
}

/** Text on glass of one page as it is now: the colours, then the pixels behind them with every glyph hidden. */
async function contrast(page, blank) {
  const runs = await page.evaluate(glassTextIn);
  const hide = await page.addStyleTag({ content: "*,*::before,*::after{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important;transition:none!important}svg text,svg tspan{fill:transparent!important}" });
  const png = (await page.screenshot({ animations: "disabled" })).toString("base64");
  await hide.evaluate((e) => e.remove());
  const c = await blank.evaluate(contrastIn, [png, runs, 1]);
  c.sort((x, y) => x.c / x.need - y.c / y.need);
  return { n: c.length, fail: c.filter((x) => !x.ok).length, worst: c.slice(0, 4) };
}

/** Tab through the page: is there a visible change of outline / ring on each stop? */
async function focusRing(page, stops) {
  await page.evaluate(() => { document.activeElement?.blur?.(); });
  const res = { stops: 0, visible: 0, missing: [] };
  const seen = new Set();
  for (let i = 0; i < stops; i += 1) {
    await page.keyboard.press("Tab");
    await page.waitForTimeout(30);
    const r = await page.evaluate(() => {
      const e = document.activeElement;
      if (!e || e === document.body) return null;
      e.dataset.probeId ??= String((window.__pid = (window.__pid ?? 0) + 1));
      const ring = (x) => { const c = getComputedStyle(x); return { o: c.outlineStyle !== "none" && parseFloat(c.outlineWidth) >= 1 && !/(,\s*0\)|\/\s*0\)|transparent)$/.test(c.outlineColor), s: c.boxShadow, b: c.borderColor }; };
      // the ring may be drawn by a wrapper (input groups): compare the element and three ancestors with and without focus
      const chain = [e, e.parentElement, e.parentElement?.parentElement, e.parentElement?.parentElement?.parentElement].filter(Boolean);
      const on = chain.map(ring);
      const name = e.dataset.testid || e.getAttribute("aria-label") || e.innerText?.trim().slice(0, 24) || e.tagName;
      const fv = e.matches(":focus-visible");
      e.blur(); const off = chain.map(ring); e.focus({ focusVisible: true, preventScroll: true });
      return { id: e.dataset.probeId, name, fv, vis: on.some((x, k) => (x.o && !off[k].o) || x.s !== off[k].s || x.b !== off[k].b) || on[0].o };
    });
    if (!r) continue;
    if (seen.has(r.id)) break;
    seen.add(r.id);
    res.stops += 1;
    if (r.vis) res.visible += 1; else res.missing.push(r.name);
  }
  return res;
}

/** With --only, the rows of the last full run that this one did not measure again. */
function previous(file, rows) {
  const f = `${a.out}/${file}`;
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")).rows.filter((o) => !rows.some((r) => r.screen === o.screen && r.who === o.who && r.vp === o.vp)) : [];
}

async function staticPart() {
  const queue = [];
  for (const s of SCREENS) for (const who of s.who) for (const vp of s.vp ?? ["desktop", "phone"]) if (!a.only || a.only.split(",").some((o) => s.id.includes(o))) queue.push({ s, who, vp });
  const rows = [];
  const worker = async () => {
    const blankCtx = await browser.newContext(); const blank = await blankCtx.newPage();
    for (let job = queue.shift(); job; job = queue.shift()) {
      const { s, who, vp } = job;
      const { ctx, page } = await open(browser, { vp, state: state[who], initScripts: [CLS_INIT], dsf: 1 });
      const row = { screen: s.id, who, vp };
      try {
        const res = await page.goto(a.base + s.route, { waitUntil: "load", timeout: 60_000 });
        const html = await res.text();
        const first = new Set([...html.matchAll(/<script[^>]+src="([^"]+\.js[^"]*)"/g)].map((m) => new URL(m[1].replace(/&amp;/g, "&"), a.base).href));
        row.settled = await ready(page, { ms: s.wait });
        await closeWelcome(page);
        row.js = await page.evaluate((f) => {
          const js = performance.getEntriesByType("resource").filter((r) => /\.js(\?|$)/.test(r.name)), kb = (l) => Math.round(l.reduce((n, r) => n + (r.encodedBodySize || r.transferSize), 0) / 1024);
          return { first: kb(js.filter((r) => f.includes(r.name))), all: kb(js), n: js.length };
        }, [...first]);
        row.cls = await page.evaluate(() => ({ total: +window.__cls.filter((x) => !x.recent).reduce((n, x) => n + x.v, 0).toFixed(4), top: window.__cls.sort((x, y) => y.v - x.v).slice(0, 2).map((x) => `${x.v.toFixed(3)} ${x.src.join("+")}`) }));
        if (s.open) row.overlay = await openOverlay(page, vp, s);
        row.surfaces = await page.evaluate(surfacesIn);
        if (vp === "phone") { const t = await page.evaluate(targetsIn); const own = t.filter((x) => !x.inline).sort((x, y) => x.min - y.min); row.targets = { n: own.length, min: own[0], under44: own.filter((x) => x.min < 44).length, worst: own.slice(0, 5).map((x) => `${x.name} ${x.w}x${x.h}`) }; }
        row.contrast = { light: await contrast(page, blank) };
        // dark is a real dark page load: flipping the class on a live page reads colours in the middle of their change
        const d = await open(browser, { vp, theme: "dark", state: state[who], dsf: 1 });
        try {
          await d.page.goto(a.base + s.route, { waitUntil: "load", timeout: 60_000 });
          await ready(d.page, { ms: s.wait }); await closeWelcome(d.page);
          if (s.open) await openOverlay(d.page, vp, s);
          row.darkApplied = await d.page.evaluate(() => document.documentElement.classList.contains("dark"));
          row.contrast.dark = await contrast(d.page, blank);
        } finally { await d.ctx.close(); }
        if (vp === "desktop") row.focus = await focusRing(page, 24);
        // reduced transparency: the OS media feature through CDP, then the in-app attribute
        const cdp = await ctx.newCDPSession(page);
        await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-transparency", value: "reduce" }] });
        await page.waitForTimeout(150);
        const os = await page.evaluate(surfacesIn);
        const osOn = await page.evaluate(() => matchMedia("(prefers-reduced-transparency: reduce)").matches);
        await cdp.send("Emulation.setEmulatedMedia", { features: [] });
        await page.evaluate(() => { document.documentElement.dataset.transparency = "reduced"; });
        await page.waitForTimeout(150);
        row.reducedTransparency = { osEmulated: osOn, os: os.n, osNames: os.names, app: (await page.evaluate(surfacesIn)).n };
      } catch (e) { row.error = String(e.message).split("\n")[0]; }
      row.load = load1();
      rows.push(row);
      await ctx.close();
    }
    await blankCtx.close();
  };
  await Promise.all(Array.from({ length: +a.jobs }, worker));
  if (a.only) rows.push(...previous("static.json", rows));
  rows.sort((x, y) => (x.screen + x.who + x.vp).localeCompare(y.screen + y.who + y.vp));
  writeFileSync(`${a.out}/static.json`, JSON.stringify({ base: a.base, at: new Date().toISOString(), rows }, null, 1));
  console.log("| Screen | Role | View | Glass surfaces | Nested | Min target px (under 44) | Contrast fails light / dark | Focus ring | CLS | First-load JS kB (all) | Load |\n|---|---|---|---|---|---|---|---|---|---|---|");
  for (const r of rows) console.log(r.error ? `| ${r.screen} | ${r.who} | ${r.vp} | ERROR ${r.error} |` : `| ${r.screen} | ${r.who} | ${r.vp} | ${r.surfaces.n} | ${r.surfaces.nested.length} | ${r.targets ? `${r.targets.min?.min ?? "-"} (${r.targets.under44}/${r.targets.n})` : "-"} | ${r.contrast.light.fail}/${r.contrast.light.n} · ${r.contrast.dark.fail}/${r.contrast.dark.n} | ${r.focus ? `${r.focus.visible}/${r.focus.stops}` : "-"} | ${r.cls.total} | ${r.js.first} (${r.js.all}) | ${r.load} |`);
}

/* ------------------------------------------------------------------- style */

/** In the page: distinct corner radii and outlined shapes in the first viewport (pills count as one radius). */
function styleIn() {
  const radii = {}; let outlined = 0, controls = 0;
  for (const e of document.querySelectorAll("body *")) {
    const r = e.getBoundingClientRect();
    if (e instanceof SVGElement || r.width < 16 || r.height < 16 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const c = getComputedStyle(e);
    if (e.matches("button,a[href],input,select,textarea,[role=tab],[role=switch]")) controls += 1;
    const edges = ["Top", "Right", "Bottom", "Left"].filter((k) => parseFloat(c[`border${k}Width`]) > 0 && c[`border${k}Style`] !== "none" && !/(,\s*0\)|\/\s*0\)|transparent)$/.test(c[`border${k}Color`])).length;
    const line = edges === 4 || /0px 0px 0px (0\.5|1|1\.5|2)px/.test(c.boxShadow);
    if (line) outlined += 1;
    const painted = line || !/(,\s*0\)|\/\s*0\)|transparent)$/.test(c.backgroundColor) || c.boxShadow !== "none";
    const rad = parseFloat(c.borderTopLeftRadius);
    if (painted && rad > 0) { const k = rad * 2 >= Math.min(r.width, r.height) - 1 ? "pill" : `${Math.round(rad)}`; radii[k] = (radii[k] ?? 0) + 1; }
  }
  return { radii, distinct: Object.keys(radii).length, outlined, controls };
}

async function stylePart() {
  const rows = [];
  console.log("| Screen | Role | View | Distinct radii | Radii (px: count) | Outlined shapes | Controls in view |\n|---|---|---|---|---|---|---|");
  for (const s of SCREENS) for (const who of s.who) for (const vp of s.vp ?? ["desktop", "phone"]) {
    if (a.only && !a.only.split(",").some((o) => s.id.includes(o))) continue;
    const { ctx, page } = await open(browser, { vp, state: state[who], dsf: 1 });
    await page.goto(a.base + s.route, { waitUntil: "load", timeout: 60_000 });
    await ready(page, { ms: s.wait }); await closeWelcome(page);
    if (s.open) await openOverlay(page, vp, s);
    const r = await page.evaluate(styleIn);
    rows.push({ screen: s.id, who, vp, ...r });
    console.log(`| ${s.id} | ${who} | ${vp} | ${r.distinct} | ${Object.entries(r.radii).map((x) => x.join(": ")).join(", ")} | ${r.outlined} | ${r.controls} |`);
    await ctx.close();
  }
  if (a.only) rows.push(...previous("style.json", rows));
  writeFileSync(`${a.out}/style.json`, JSON.stringify({ base: a.base, at: new Date().toISOString(), rows }, null, 1));
}

/* ------------------------------------------------------------------ timing */

const TIMING_INIT = `(()=>{window.__lt=[];new PerformanceObserver(l=>{for(const e of l.getEntries())window.__lt.push([e.startTime,e.duration])}).observe({type:"longtask",buffered:true});
window.__sh=[];new PerformanceObserver(l=>{for(const e of l.getEntries())window.__sh.push([e.startTime,e.value,e.hadRecentInput])}).observe({type:"layout-shift",buffered:true});
// watch(selectors): from the next input event on, sample the last match of each selector once per frame
window.__watch=(sels,types,ms)=>{const S={t0:null,f:[],decl:0};window.__S=S;let done;S.p=new Promise(r=>done=r);
 const snap=()=>sels.map(s=>{const l=document.querySelectorAll(s);const e=l[l.length-1];if(!e)return null;const r=e.getBoundingClientRect(),c=getComputedStyle(e);return[r.x,r.y,r.width,r.height,+c.opacity*100]});
 // the resting picture is taken now: :active already applies when the pointerdown handler runs
 const base=snap();
 const loop=t=>{S.f.push([t,snap()]);for(const x of document.getAnimations()){const k=x.effect&&x.effect.getComputedTiming();if(k&&isFinite(k.endTime)&&k.endTime<2000){const n=x.effect.target;if(n&&sels.some(s=>n.closest&&n.closest(s)))S.decl=Math.max(S.decl,k.endTime)}}
  if(performance.now()-S.t0<ms)requestAnimationFrame(loop);else done()};
 const on=e=>{if(S.t0!==null)return;S.t0=e.timeStamp;S.f.push([e.timeStamp,base]);for(const y of types)removeEventListener(y,on,true);requestAnimationFrame(loop)};
 for(const y of types)addEventListener(y,on,{capture:true,passive:true})};
window.__read=async()=>{const S=window.__S;await S.p;let first=null,last=null,moves=0;const diff=(p,q)=>{if(!p&&!q)return false;if(!p||!q)return true;return p.some((v,i)=>Math.abs(v-q[i])>(i===4?1:.4))};
 for(let i=1;i<S.f.length;i++){if(S.f[i][1].some((v,k)=>diff(v,S.f[i-1][1][k]))){moves++;first??=S.f[i][0];last=S.f[i][0]}}
 const end=(last??S.t0)+50,g=[];for(let i=2;i<S.f.length&&S.f[i-1][0]<=end;i++)g.push(S.f[i][0]-S.f[i-1][0]);
 const lt=window.__lt.filter(x=>x[0]+x[1]>=S.t0&&x[0]<=end),sh=window.__sh.filter(x=>x[0]>=S.t0&&x[0]<=S.t0+1500);
 return{first:first===null?null:Math.max(0,Math.round(first-S.t0)),settle:last===null?0:Math.max(0,Math.round(last-S.t0)),moves,declared:Math.round(S.decl),over20:g.filter(x=>x>20).length,frames:g.length,worst:Math.round(Math.max(0,...g)),long:lt.length,longMs:Math.round(lt.reduce((n,x)=>n+x[1],0)),shift:+sh.reduce((n,x)=>n+x[1],0).toFixed(4)}}})();`;

const CLICK = ["pointerdown"], KEY = ["keydown"], UP = ["pointerup"];
const tid = (x) => `[data-testid=${x}]`;
/** the visible one: the shell renders some controls twice (phone and desktop) */
const vis = (p, x) => p.locator(tid(x)).filter({ visible: true }).first();
/** Each interaction: the page it needs, what to watch, the input, and how to undo it for the next repeat. */
const INTERACTIONS = [
  // pressed, then released outside the button, so it never fires
  { id: "press in", vp: "desktop", route: "/bookings", watch: [tid("bookings-quick-reserve")], on: CLICK, prep: (p) => vis(p, "bookings-quick-reserve").hover(), act: (p) => p.mouse.down(), undo: async (p) => { await p.mouse.move(700, 850); await p.mouse.up(); } },
  { id: "tabs", vp: "desktop", route: "/settings", watch: ["[data-slot=tabs-indicator]", "[data-slot=tabs-content]"], on: CLICK, act: (p) => vis(p, "tab-gorunum").click(), undo: (p) => p.locator("[role=tab]").first().click() },
  { id: "menu", vp: "desktop", route: "/settings", watch: ["[data-slot=dropdown-menu-content]"], on: CLICK, act: (p) => vis(p, "user-menu").click(), undo: (p) => p.keyboard.press("Escape") },
  { id: "popover", vp: "desktop", route: "/bookings", watch: ["[data-slot=popover-content]"], on: CLICK, act: (p) => vis(p, "date-picker-trigger").click(), undo: (p) => p.keyboard.press("Escape") },
  { id: "palette", vp: "desktop", route: "/settings", warm: true, watch: ["[data-slot=dialog-content]"], on: KEY, act: (p) => p.keyboard.press("Control+k"), undo: (p) => p.keyboard.press("Escape") },
  { id: "dialog", vp: "desktop", route: "/admin/rooms?tab=rooms", warm: true, watch: ["[data-slot=dialog-content]", "[data-slot=dialog-overlay]"], on: CLICK, act: (p) => vis(p, "room-new").click(), undo: (p) => p.keyboard.press("Escape") },
  { id: "dialog close", vp: "desktop", route: "/admin/rooms?tab=rooms", watch: ["[data-slot=dialog-content]"], on: KEY, prep: (p) => vis(p, "room-new").click(), act: (p) => p.keyboard.press("Escape") },
  { id: "switch", vp: "desktop", route: "/admin/rooms?tab=rooms", watch: ["[data-slot=dialog-content] [data-slot=switch-thumb]"], on: CLICK, prep: async (p) => { if (!(await p.locator("[data-slot=dialog-content]").count())) await vis(p, "room-new").click(); }, act: (p) => p.locator("[data-slot=dialog-content] [data-slot=switch]").click() },
  { id: "route change", vp: "desktop", route: "/settings", watch: ["main h1"], on: CLICK, ms: 2500, act: (p) => vis(p, "nav-hub-overview").click(), undo: (p) => p.goto(a.base + "/settings").then(() => ready(p)) },
  { id: "bottom sheet", vp: "phone", route: "/bookings", warm: true, watch: ["[data-slot=sheet-content]", "[data-slot=sheet-overlay]"], on: CLICK, act: (p) => vis(p, "filters-open").tap(), undo: (p) => p.keyboard.press("Escape") },
  { id: "segmented", vp: "phone", route: "/dashboard", watch: ["[data-slot=segmented-control] [data-slot=segmented-thumb]"], on: CLICK, prep: (p) => p.locator("[data-slot=segmented-control]").last().scrollIntoViewIfNeeded(), act: async (p) => { const l = p.locator("[data-slot=segmented-control]").last().locator("[role=tab],[role=radio],button"); const n = await l.count(); for (let i = 0; i < n; i += 1) if ((await l.nth(i).getAttribute("aria-selected")) !== "true" && (await l.nth(i).getAttribute("aria-checked")) !== "true") return l.nth(i).tap(); } },
  { id: "sheet drag, snap back", vp: "phone", route: "/bookings", watch: ["[data-slot=sheet-content]"], on: UP, prep: openSheet, act: (p, c) => drag(p, c, 0.15) },
  { id: "sheet drag, dismiss", vp: "phone", route: "/bookings", watch: ["[data-slot=sheet-content]"], on: UP, prep: openSheet, act: (p, c) => drag(p, c, 0.45) },
];
async function openSheet(p) { if (!(await p.locator("[data-slot=sheet-content]").count())) { await vis(p, "filters-open").tap(); await p.waitForTimeout(700); } }
/** A finger on the grabber, moved `part` of the sheet height in 16 steps, then lifted. The samples start at the lift. */
async function drag(p, c, part) {
  const g = await p.locator("[data-slot=sheet-grabber]").boundingBox(), h = (await p.locator("[data-slot=sheet-content]").boundingBox()).height;
  const x = g.x + g.width / 2, y = g.y + g.height / 2;
  const send = (type, dy) => c.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: y + dy }] });
  await send("touchStart", 0);
  for (let i = 1; i <= 16; i += 1) { await send("touchMove", (h * part * i) / 16); await p.waitForTimeout(16); }
  await p.waitForTimeout(250); // a rest before the lift, so the dismissal is decided by distance and not by a flick
  await send("touchEnd", 0);
}

async function timingPart() {
  const rows = [];
  for (const motion of ["normal", "reduced"]) {
    let cur = null;
    for (const it of INTERACTIONS.filter((x) => !a.only || a.only.split(",").some((o) => x.id.includes(o)))) {
      const key = it.vp + it.route;
      if (cur?.key !== key) {
        await cur?.ctx.close();
        cur = { key, ...(await open(browser, { vp: it.vp, state: state.admin, motion, initScripts: [TIMING_INIT], dsf: 1 })) };
        cur.cdp = await cur.ctx.newCDPSession(cur.page);
        await cur.page.goto(a.base + it.route); await ready(cur.page); await closeWelcome(cur.page);
      }
      const { page, cdp } = cur, runs = [];
      try {
        // the first open of a lazy part also fetches its chunk: do it once before the repeats
        if (it.warm) { await it.act(page, cdp); await page.waitForTimeout(1200); await it.undo(page); await page.waitForTimeout(500); }
        for (let i = 0; i < +a.repeat; i += 1) {
          await it.prep?.(page); await page.waitForTimeout(450);
          await page.evaluate(([w, on, ms]) => window.__watch(w, on, ms), [it.watch, it.on, it.ms ?? 900]);
          const load = load1();
          await it.act(page, cdp);
          runs.push({ ...(await page.evaluate(() => window.__read())), load });
          await it.undo?.(page); await page.waitForTimeout(350);
        }
        rows.push({ id: it.id, vp: it.vp, motion, runs });
      } catch (e) { rows.push({ id: it.id, vp: it.vp, motion, runs, error: String(e.message).split("\n")[0] }); await cur.ctx.close(); cur = null; }
    }
    await cur?.ctx.close();
  }
  writeFileSync(`${a.out}/timing.json`, JSON.stringify({ base: a.base, at: new Date().toISOString(), rows }, null, 1));
  const med = (l) => [...l].sort((x, y) => x - y)[Math.floor(l.length / 2)];
  console.log("| Interaction | View | Motion | First change ms | Settle ms (median; all) | Moving frames | Frames > 20 ms / all | Worst frame ms | Long tasks (ms) | Shift | Load |\n|---|---|---|---|---|---|---|---|---|---|---|");
  for (const r of rows) {
    if (r.error) { console.log(`| ${r.id} | ${r.vp} | ${r.motion} | ERROR ${r.error} |`); continue; }
    const m = (k) => med(r.runs.map((x) => x[k] ?? -1));
    console.log(`| ${r.id} | ${r.vp} | ${r.motion} | ${m("first")} | ${m("settle")} (${r.runs.map((x) => x.settle).join(", ")}) | ${m("moves")} | ${m("over20")} / ${m("frames")} | ${m("worst")} | ${m("long")} (${m("longMs")}) | ${m("shift")} | ${r.runs.map((x) => x.load).join(", ")} |`);
  }
}

// timing first and alone (nothing else runs in this browser), then the parallel static part
const want = (p) => a.part === "all" || a.part.split(",").includes(p);
if (want("timing")) { if (load1() > 2) console.log(`WARNING: load ${load1()} > 2, the timings below are not reliable`); await timingPart(); }
if (want("static")) await staticPart();
if (want("style")) await stylePart();
await browser.close();
console.log(`done in ${Math.round((Date.now() - T0) / 1000)} s, load ${load1()}`);
