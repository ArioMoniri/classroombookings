/**
 * Shared by the helper specs (e2e/hx-*.spec.ts; docs/design/v3/helper.md) on the REAL backend. No AI key exists on the
 * stack, so the helper is in index mode ("Rehber modu") and every card comes from the real server. The two things that
 * need a model (a streamed turn, the limit) answer `/helper/status` and `/helper/turn` in the browser with the wire
 * fixtures of the unit tests (`components/helper/__fixtures__/cards.json`).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { API_BASE, clientAddressFor, login, settled } from "./helpers";
import { DESKTOP, type Api } from "./wg-helpers";

export const CARDS = JSON.parse(readFileSync(path.resolve(process.cwd(), "src/components/helper/__fixtures__/cards.json"), "utf8")) as Record<string, { type: string } & Record<string, unknown>>;
/** a Tuesday after the e2e booking clock (Monday 16 Feb 2026, 08:00) */
export const DAY = "2026-02-17";
export const DAY_TR = "17.02.2026";

export const sheet = (page: Page) => page.getByTestId("helper-sheet");

/** A browser context signed in as `p`, the welcome sheet of a new account closed. */
export async function signIn(browser: Browser, p: { username: string; password: string }, opts: Record<string, unknown> = DESKTOP): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext(opts);
  const page = await context.newPage();
  // closed before the first page, so it cannot race the sheet this spec opens
  const headers = { "x-forwarded-for": clientAddressFor(`hx|${p.username}`) };
  const who = p.username.includes("@") ? { email: p.username } : { username: p.username };
  const signed = await context.request.post(`${API_BASE}/auth/login`, { data: { ...who, password: p.password }, headers });
  expect(signed.ok(), await signed.text()).toBe(true);
  const { access_token } = (await signed.json()) as { access_token: string };
  await context.request.post(`${API_BASE}/welcome/events`, { data: { guide_key: "sheet", event: "dismissed" }, headers: { ...headers, authorization: `Bearer ${access_token}` } });
  await context.clearCookies();
  await login(page, p.username, p.password);
  return { context, page };
}

/** Ctrl+J once the shell listens (the shortcut is wired after the session loads) */
export async function openSheet(page: Page) {
  await expect(async () => {
    if (!(await sheet(page).isVisible())) await page.keyboard.press("Control+j");
    await expect(sheet(page)).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 20_000 });
}

/** The palette ("Ara veya sor") from its visible trigger, with a text typed and the index answered. */
export async function openPalette(page: Page, text = "", trigger = "helper-trigger") {
  await page.getByTestId(trigger).click();
  const input = page.getByRole("combobox").last();
  await expect(input).toBeFocused();
  if (text) {
    const answered = page.waitForResponse((r) => r.url().includes("/helper/search?") && new URL(r.url()).searchParams.get("q") === text);
    await input.fill(text);
    await answered;
    await settled(page);
  }
  return input;
}

/** Types into Rehber modu's field and runs the shortcut it offers. */
export async function runShortcut(page: Page, text: string) {
  const field = page.getByTestId("helper-guide-input");
  if ((await field.inputValue()) !== text) {
    // the list under the field is the previous text's until this one's answer is in
    const answered = page.waitForResponse((r) => r.url().includes("/helper/search?") && new URL(r.url()).searchParams.get("q") === text);
    await field.fill(text);
    await answered;
  }
  await settled(page);
  await page.getByTestId("helper-guide").getByRole("button", { name: /^Kısayollar/ }).click();
}

const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

/** The helper as with a local model: status and the turn's stream are the fixtures; everything else is the server. */
export async function fakeModel(page: Page, events: [string, unknown][] = [["text", { text: "A 204 yarın…" }], ["card", { card: CARDS.answer }], ["card", { card: CARDS.nav }]]): Promise<Record<string, unknown>[]> {
  const asked: Record<string, unknown>[] = [];
  await page.route("**/api/v1/helper/status", (r) =>
    r.fulfill({ json: { mode: "ai", enabled: true, reason: null, provider_kind: "local", provider_label: null, fallback_active: false, message: { tr: "Yardımcı yapay zekâ ile yanıtlar.", en: "The helper answers with AI." } } }),
  );
  await page.route("**/api/v1/helper/turn", (r) => {
    asked.push(r.request().postDataJSON() as Record<string, unknown>);
    const body = [frame("run_started", { turn_id: "abcd1234abcd1234" }), ...events.map(([e, d]) => frame(e, d)), frame("run_finished", { mode: "ai", outcome: "answer" })].join("");
    return r.fulfill({ status: 200, contentType: "text/event-stream", body });
  });
  return asked;
}

export interface Slot {
  room: string;
  roomId: number;
  /** first period of the pair, "10:00" */
  time: string;
}

/** Rooms with one free lesson hour on DAY that this account may book itself; `n` different rooms. */
export async function freeSlots(api: Api, token: string, n = 1): Promise<Slot[]> {
  type Grid = { periods: { id: number; time_start: string }[]; rooms: { id: number; code: string; name: string }[]; slots: { period_id: number; room_id: number; status: string; allow_single?: boolean }[] };
  const groups = await api.json<{ id: number }[]>("GET", "/room-admin/groups");
  const out: Slot[] = [];
  for (const g of groups) {
    const grid = await api.json<Grid>("GET", `/bookings/grid?display=day&date=${DAY}&room_group_id=${g.id}`, undefined, token);
    for (const room of grid.rooms) {
      if (!/^[A-Z] ?\d{3}$/.test(room.name) || out.length >= n) continue;
      const s = grid.slots.find((x) => x.room_id === room.id && x.status === "available" && x.allow_single);
      const p = s && grid.periods.find((x) => x.id === s.period_id);
      if (p) out.push({ room: room.name, roomId: room.id, time: p.time_start.slice(0, 5) });
    }
    if (out.length >= n) return out;
  }
  throw new Error(`only ${out.length} of ${n} free slots on ${DAY}`);
}

/** The helper's audited writes so far (nothing is written without a click on the card). */
export async function helperWrites(api: Api): Promise<{ action: string }[]> {
  return (await api.json<{ items: { action: string }[] }>("GET", "/audit?action=helper.action.&limit=100")).items;
}

/** Calls to a model so far, all features. */
export async function modelCalls(api: Api): Promise<number> {
  return (await api.json<{ rows: { calls: number }[] }>("GET", "/ai/admin/usage")).rows.reduce((n, r) => n + r.calls, 0);
}
