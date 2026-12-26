// Key-screen screenshots for the glisse sprint. Run:  nice -n 10 node shots.mjs --base http://127.0.0.1:3620 --out before
// --retake 1 repeats only the shots that shots.json marks as failed or not settled. Options: --only 05-timetable,07-setup  --who admin  --vp phone  --theme dark  --jobs 3. Viewport shots at deviceScaleFactor 2, webp-free PNG.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { args, launch, load1, open, ready, signIn } from "./lib.mjs";
import { SCREENS, closeWelcome, openOverlay } from "./screens.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const a = args({ base: process.env.WEB ?? "http://127.0.0.1:3620", out: resolve(here, "before"), state: resolve(here, ".state"), jobs: "3" });
mkdirSync(a.out, { recursive: true });
const browser = await launch();
const state = {};
for (const w of ["admin", "academician"]) if (!a.who || a.who === w) state[w] = await signIn(browser, a.base, a.state, w);

const queue = [];
for (const s of SCREENS) for (const who of s.who) for (const vp of s.vp ?? ["desktop", "phone"]) for (const theme of ["light", "dark"]) {
  if ((a.only && !a.only.split(",").some((o) => s.id.includes(o))) || (a.who && a.who !== who) || (a.vp && a.vp !== vp) || (a.theme && a.theme !== theme)) continue;
  queue.push({ s, who, vp, theme });
}
const old = existsSync(`${a.out}/shots.json`) ? JSON.parse(readFileSync(`${a.out}/shots.json`, "utf8")) : [];
if (a.retake) {
  const bad = new Set(old.filter((r) => (r.error || r.settled === false || r.overlay === false) && !r.route.startsWith("/reserve")).map((r) => r.name));
  queue.splice(0, queue.length, ...queue.filter((j) => bad.has(`${j.s.id}-${j.who}-${j.vp}-${j.theme}.png`)));
}
const rows = [];
const t0 = Date.now();
async function worker() {
  for (let job = queue.shift(); job; job = queue.shift()) {
    const { s, who, vp, theme } = job;
    const name = `${s.id}-${who}-${vp}-${theme}.png`;
    const { ctx, page } = await open(browser, { vp, theme, state: state[who] });
    const row = { name, route: s.route };
    try {
      await page.goto(a.base + s.route, { waitUntil: "load", timeout: 60_000 });
      row.settled = await ready(page, { ms: s.wait });
      await closeWelcome(page);
      row.overlay = s.open ? await openOverlay(page, vp, s) : undefined;
      row.path = new URL(page.url()).pathname;
      row.dark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
      await page.screenshot({ path: `${a.out}/${name}` });
    } catch (e) { row.error = String(e.message).split("\n")[0]; }
    row.load = load1();
    rows.push(row);
    if (row.error || row.settled === false || row.overlay === false || row.dark !== (theme === "dark")) console.log("CHECK", JSON.stringify(row));
    await ctx.close();
  }
}
await Promise.all(Array.from({ length: +a.jobs }, worker));
await browser.close();
writeFileSync(`${a.out}/shots.json`, JSON.stringify([...old.filter((o) => !rows.some((r) => r.name === o.name)), ...rows].sort((x, y) => x.name.localeCompare(y.name)), null, 1));
console.log(`${rows.length} shots, ${rows.filter((r) => r.error).length} errors, ${Math.round((Date.now() - t0) / 1000)} s, load ${load1()}`);
