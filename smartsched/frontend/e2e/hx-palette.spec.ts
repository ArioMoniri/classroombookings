/**
 * HX-02 (helper.md §2.2, §2.3) "Ara veya sor": the palette answers "where is it" with no model. Real backend in index
 * mode: pages first, then "Nerede?", no ask row, 0 model calls; an academician never sees an administrator's page.
 */
import { expect, test } from "@playwright/test";
import { REAL, SKIP_REASON, settled } from "./helpers";
import { fakeModel, modelCalls, openPalette, signIn } from "./hx-helpers";
import { DESKTOP, PHONE, adminApi, focusNotBody, makeAcademician, mobileChecks, unlink, type Api, type Person } from "./wg-helpers";
import { ADMIN_EMAIL, ADMIN_PASSWORD } from "./helpers";

test.describe.configure({ mode: "serial", timeout: 180_000 });
test.skip(!REAL, SKIP_REASON);

let api: Api;
let hoca: Person & { instructorId: number | null };
const admin = { username: ADMIN_EMAIL, password: ADMIN_PASSWORD };

test.beforeAll(async () => {
  api = await adminApi();
  hoca = await makeAcademician(api, "hx.ara");
});
test.afterAll(async () => {
  await unlink(api, hoca);
  await api.ctx.dispose();
});

test("admin desktop: a CRBS word finds the page, Shift+Enter rings the control, no model is asked", async ({ browser }) => {
  const before = await modelCalls(api);
  const { context, page } = await signIn(browser, admin, DESKTOP);
  await expect(page.getByTestId("helper-trigger")).toHaveAccessibleName("Ara veya sor (Ctrl+K)");
  // empty: the starters of the role, no ask row
  const input = await openPalette(page);
  await expect(page.getByTestId("palette-group-starters").getByRole("option")).toHaveCount(3);
  await page.keyboard.press("Escape");
  await openPalette(page, "periods");
  await expect(page.getByTestId("palette-page-admin.schedules")).toBeVisible();
  await expect(page.getByTestId("palette-ask")).toHaveCount(0);
  // the pages group comes before "Nerede?", at most 6 rows in a group and 24 in all
  await page.keyboard.press("Escape");
  await openPalette(page, "kullanıcı davet");
  const groups = await page.locator("[cmdk-group]").evaluateAll((els) => els.map((g) => ({ id: g.getAttribute("data-testid"), rows: g.querySelectorAll("[cmdk-item]").length })));
  expect(groups.slice(0, 2).map((g) => g.id)).toEqual(["palette-group-pages", "palette-group-where"]);
  for (const g of groups) expect(g.rows, JSON.stringify(groups)).toBeLessThanOrEqual(6);
  expect(groups.reduce((n, g) => n + g.rows, 0), JSON.stringify(groups)).toBeLessThanOrEqual(24);
  await page.keyboard.press("Escape");
  // a question: still no ask row while there is no model; Shift+Enter = Göster
  await openPalette(page, "Tatil nasıl eklenir?");
  await expect(page.getByTestId("palette-ask")).toHaveCount(0);
  await expect(page.getByTestId("palette-page-admin.holidays")).toHaveAttribute("data-selected", "true");
  await input.press("Shift+Enter");
  await expect(page.getByTestId("tour-ring")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("helper-step")).toContainText("Tatil");
  await page.keyboard.press("Escape");
  await focusNotBody(page);
  expect(await modelCalls(api)).toBe(before);
  await context.close();
});

test("with a model the ask row is last, and first and preselected for a question", async ({ browser }) => {
  const { context, page } = await signIn(browser, admin, DESKTOP);
  const asked = await fakeModel(page);
  await page.reload();
  await settled(page);
  await openPalette(page, "tatil");
  const rows = page.locator("[cmdk-item]");
  await expect(page.getByTestId("palette-ask")).toBeVisible();
  await expect(rows.first()).not.toHaveAttribute("data-testid", "palette-ask");
  await page.keyboard.press("Escape");
  await openPalette(page, "Tatil nasıl eklenir?");
  await expect(rows.first()).toHaveAttribute("data-testid", "palette-ask");
  await expect(rows.first()).toHaveAttribute("data-selected", "true");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("helper-log")).toContainText("Tatil nasıl eklenir?");
  expect(asked.map((a) => a.text)).toEqual(["Tatil nasıl eklenir?"]);
  await context.close();
});

test("academician phone: no administrator page for 'kullanıcı davet'; the open palette fits the phone", async ({ browser }) => {
  const { context, page } = await signIn(browser, hoca, PHONE);
  await expect(page.getByTestId("open-palette-mobile")).toHaveAccessibleName(/^Ara veya sor/);
  await openPalette(page, "kullanıcı davet", "open-palette-mobile");
  await expect(page.locator('[data-testid^="palette-page-admin"], [data-testid^="palette-where-admin"]')).toHaveCount(0);
  await expect(page.getByTestId("palette-ask")).toHaveCount(0);
  await mobileChecks(page, "[role=dialog]");
  await context.close();
});
