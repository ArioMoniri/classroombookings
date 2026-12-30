/**
 * HX-03 (helper.md §2.4, §2.5, §5.2, §5.3): the helper sheet. Index mode ("Rehber modu") is the real server; the
 * streamed turn and the limit use the wire fixtures in the browser (no AI key on the stack, hx-helpers.ts).
 */
import { expect, test } from "@playwright/test";
import { ADMIN_EMAIL, ADMIN_PASSWORD, REAL, SKIP_REASON, solverRun } from "./helpers";
import { CARDS, fakeModel, openPalette, openSheet, sheet, signIn } from "./hx-helpers";
import { DESKTOP, PHONE, adminApi, makeAcademician, mobileChecks, unlink, type Api, type Person } from "./wg-helpers";

test.describe.configure({ mode: "serial", timeout: 180_000 });
test.skip(!REAL, SKIP_REASON);

let api: Api;
let hoca: Person & { instructorId: number | null };
const admin = { username: ADMIN_EMAIL, password: ADMIN_PASSWORD };

test.beforeAll(async () => {
  api = await adminApi();
  hoca = await makeAcademician(api, "hx.panel");
});
test.afterAll(async () => {
  await unlink(api, hoca);
  await api.ctx.dispose();
});

test("desktop, no model: Rehber modu beside a usable page; F6, Esc and the focus", async ({ browser }) => {
  const { context, page } = await signIn(browser, admin, DESKTOP);
  await page.goto("/reserve");
  await openSheet(page);
  await expect(sheet(page)).toHaveAttribute("role", "complementary");
  await expect(page.getByTestId("helper-composer")).toHaveCount(0);
  await expect(page.getByTestId("helper-guide-input")).toBeFocused();
  await expect(page.getByTestId("helper-status")).toHaveText("Yapay zekâ kapalı");
  await page.getByTestId("helper-guide-input").fill("tatil");
  await expect(page.getByTestId("helper-nav-row-admin.holidays")).toContainText("Tatil");
  // non-modal: the page behind stays usable, F6 goes there and back
  await page.keyboard.press("F6");
  await expect(page.locator("#main")).toBeFocused();
  await page.keyboard.press("F6");
  await expect(page.getByTestId("helper-guide-input")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe("BODY");
  // the page behind keeps ≤ 3 blurred surfaces with the sheet open
  await openSheet(page);
  expect(await page.evaluate(() => [...document.querySelectorAll("*")].filter((el) => ![undefined, "", "none"].includes(getComputedStyle(el).backdropFilter)).length)).toBeLessThanOrEqual(3);
  await context.close();
});

test("desktop, with a model: asked from the palette, the answer streams, the focus returns to the trigger", async ({ browser }) => {
  const { context, page } = await signIn(browser, admin, DESKTOP);
  const soon = new Date(Date.now() + 600_000).toISOString();
  const asked = await fakeModel(page, [["text", { text: "A 204 yarın…" }], ["card", { card: CARDS.answer }], ["card", { card: { ...CARDS.confirm, expires_at: soon } }]]);
  await page.goto("/reserve");
  await openPalette(page, "Sınav haftasında dersler ne olur?");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("helper-log")).toContainText("A 204 yarın 10:00–10:50 boş.");
  await expect(page.getByTestId("helper-status")).toHaveText("Yerel model");
  // "Bu sayfa: …" goes with the question
  expect(asked[0]).toMatchObject({ text: "Sınav haftasında dersler ne olur?", context: { route: "/reserve" } });
  // typed consent confirms nothing and asks nothing while a card waits for its button
  await page.getByTestId("helper-composer").locator("textarea").fill("evet");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("helper-log")).toContainText("Onaylamak için karttaki düğmeye basın.");
  expect(asked).toHaveLength(1);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("helper-trigger")).toBeFocused();
  await context.close();
});

test("at the limit the composer is off with the reason; search and shortcuts go on", async ({ browser }) => {
  const { context, page } = await signIn(browser, admin, DESKTOP);
  await fakeModel(page);
  await page.route("**/api/v1/ai/me/usage", async (r) => {
    const real = (await (await r.fetch()).json()) as Record<string, unknown>;
    await r.fulfill({ json: { ...real, state: "hard" } });
  });
  await page.goto("/reserve");
  await openSheet(page);
  await expect(page.getByTestId("helper-status")).toHaveText("Sınıra ulaşıldı");
  await expect(page.getByTestId("helper-composer").locator("textarea")).toBeDisabled();
  await expect(page.getByTestId("helper-blocked")).toBeVisible();
  await page.getByTestId("helper-guide-input").fill("rezervasyonlarım");
  await expect(page.getByTestId("helper-guide").getByRole("button", { name: /^Kısayollar/ })).toBeVisible();
  await context.close();
});

test("on a run page Ctrl+J goes to the run chat, not to the helper", async ({ browser }) => {
  const { context, page } = await signIn(browser, admin, DESKTOP);
  await page.goto(`/runs/${solverRun()}`);
  await expect(page.locator("main h1")).toBeVisible();
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.keyboard.press("Control+j");
  await page.waitForTimeout(500);
  await expect(sheet(page)).toHaveCount(0);
  await context.close();
});

test("academician phone: full screen with a focus trap; the sheet on /reserve fits the phone", async ({ browser }) => {
  const { context, page } = await signIn(browser, hoca, PHONE);
  await page.goto("/reserve");
  await openSheet(page);
  await expect(sheet(page)).toHaveAttribute("aria-modal", "true");
  const box = (await sheet(page).boundingBox())!;
  expect([Math.round(box.x), Math.round(box.width), Math.round(box.height)]).toEqual([0, 390, 844]);
  for (let i = 0; i < 12; i++) await page.keyboard.press("Tab");
  expect(await sheet(page).evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.getByTestId("helper-guide-input").fill("rezervasyon");
  await expect(page.locator('[data-testid^="helper-nav-row-"]').first()).toBeVisible();
  await mobileChecks(page, '[data-testid="helper-sheet"]');
  await page.getByTestId("helper-close").tap();
  await expect(sheet(page)).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe("BODY");
  await context.close();
});
