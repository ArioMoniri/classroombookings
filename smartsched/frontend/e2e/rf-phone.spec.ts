/**
 * Phone checks of 2026-10-18 fixes that unit tests cannot measure (ROADMAP F-RF2-1, RF-M #5, F-CH-3, F-CH-4): where a changed
 * card's "Kaydet" is, that the calendar's lens menu closes, the size of the words in a chart and
 * the columns of its file.
 */
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { REAL, SKIP_REASON, login, pinTermCode, TERM_CODE } from "./helpers";
import { PHONE, m05 } from "./wg-helpers";

test.skip(!REAL, SKIP_REASON);
test.use(PHONE);

for (const [route, field, save] of [
  ["/admin/email", "mail-notices-hours", "mail-notices-save"],
  ["/admin/authentication", "security-contact-contact_url", "security-contact-save"],
] as const) {
  test(`F-RF2-1 ${route}: once a card is changed its Kaydet is in thumb reach`, async ({ page }) => {
    await login(page);
    await page.goto(route);
    await page.waitForLoadState("networkidle").catch(() => undefined); // the page's other cards, one of which covered this save
    const input = page.getByTestId(field);
    await input.scrollIntoViewIfNeeded();
    await input.fill(field === "mail-notices-hours" ? "3" : "https://uni.edu.tr/guvenlik");
    await expect(async () => {
      const reach = await m05(page, `[data-testid="${save}"]`);
      expect(reach.ok, JSON.stringify(reach)).toBe(true);
    }).toPass({ timeout: 8_000 }); // the capsule glides in
    // the same element, so the typing goes on
    await expect(input).toBeFocused();
  });
}

test("F-RF2-1 /admin/authentication: two changed cards stack their saves, both can be pressed", async ({ page }) => {
  await login(page);
  await page.goto("/admin/authentication");
  const row = page.getByTestId("policy-save-row");
  await expect(row).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("signin-security").getByTestId("policy-passkeys").tap();
  await expect(page.getByTestId("policy-save")).toBeEnabled();
  await page.getByTestId("security-contact-contact_url").fill("https://uni.edu.tr/guvenlik");
  await expect(async () => {
    for (const save of ["policy-save", "security-contact-save"]) expect((await m05(page, `[data-testid="${save}"]`)).free, save).toBe(true);
  }).toPass({ timeout: 8_000 });
});

test("RF-M #5 /timetable: a lens closes its menu and the focus is on the menu button", async ({ page }) => {
  await login(page);
  await pinTermCode(page, TERM_CODE);
  await page.goto("/timetable");
  await expect(page.getByTestId("calendar-mobile")).toBeVisible({ timeout: 30_000 });
  const menu = page.getByTestId("calendar-mobile").locator("header button[aria-haspopup=menu]").first();
  await menu.tap();
  await page.getByRole("menuitemradio").nth(1).tap();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(menu).toBeFocused();
});

/** Seven features with use on three days: the stack has no AI key, so its own days are empty. */
async function sevenFeatures(page: Page) {
  const features = { booking_nl: 90, voice_stt: 80, guard: 70, chat: 60, rules: 50, helper: 40, summary: 30 };
  await page.route(/\/api\/v1\/ai\/admin\/usage\?.*group=day/, async (r) => {
    const real = (await (await r.fetch()).json()) as { rows: { calls: number; tokens: number; features: Record<string, number> }[] };
    for (const row of real.rows.slice(-3)) Object.assign(row, { calls: 7, tokens: 420, features });
    await r.fulfill({ json: real });
  });
}

/** The words the charts draw: SVG on a phone (chart-card's renderer), so their size can be read. */
const chartWords = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<SVGTextElement>('[data-testid^="chart-plot-"] svg text')].filter((t) => t.textContent?.trim()).map((t) => ({ text: t.textContent!.trim().slice(0, 20), px: parseFloat(getComputedStyle(t).fontSize) })),
  );

test("F-CH-3: the words of a chart are 12 px or more on the pages that have one", async ({ page }) => {
  await login(page);
  await pinTermCode(page, TERM_CODE);
  await sevenFeatures(page);
  let seen = 0;
  for (const route of ["/dashboard", "/admin/ai?tab=usage", "/admin/ops"]) {
    await page.goto(route);
    await page.waitForLoadState("networkidle").catch(() => undefined);
    if (route === "/admin/ops") await page.waitForTimeout(1_500); // draws one only once there were requests
    else await expect.poll(async () => (await chartWords(page)).length, { timeout: 30_000 }).toBeGreaterThan(0); // a lazy chunk
    const words = await chartWords(page);
    seen += words.length;
    expect(words.filter((w) => w.px < 12), `${route}: ${JSON.stringify(words)}`).toEqual([]);
    console.log(`charts ${route}: ${words.length} words, ${Math.min(...words.map((w) => w.px))} px smallest`);
  }
  expect(seen).toBeGreaterThan(0);
});

test("F-CH-4: the usage file names the five busiest features, the rest and the total", async ({ page }) => {
  await login(page);
  await sevenFeatures(page);
  await page.goto("/admin/ai?tab=usage");
  const download = page.waitForEvent("download");
  await page.locator('[data-testid^="chart-csv-"]').first().click();
  const text = readFileSync(await (await download).path(), "utf8").replace(/^\uFEFF/, "");
  const head = text.split(/\r?\n/)[0]!.split(";");
  expect(head, head.join(" | ")).toHaveLength(8); // the day, five features, Diğer, the total
  expect(head.at(-2)).toContain("Diğer");
  expect(head.at(-1)).toMatch(/Toplam/);
});
