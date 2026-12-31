/**
 * HX-07 (helper.md §3.3) "Göster": the helper opens the page and rings the control itself; the control stays usable.
 */
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_EMAIL, ADMIN_PASSWORD, REAL, SKIP_REASON } from "./helpers";
import { openSheet, sheet, signIn } from "./hx-helpers";
import { DESKTOP, PHONE, m01, m02 } from "./wg-helpers";

test.describe.configure({ mode: "serial", timeout: 180_000 });
test.skip(!REAL, SKIP_REASON);

const admin = { username: ADMIN_EMAIL, password: ADMIN_PASSWORD };

/** The ring is around the anchor (± its own padding) and the anchor can be pressed. */
async function ringed(page: Page, anchor: string) {
  await expect(page.getByTestId("tour-ring")).toBeVisible({ timeout: 10_000 });
  const target = page.locator(`[data-tour="${anchor}"]`).first();
  await expect(async () => {
    const [r, t] = [(await page.getByTestId("tour-ring").boundingBox())!, (await target.boundingBox())!];
    expect(Math.abs(r.x + r.width / 2 - (t.x + t.width / 2))).toBeLessThan(6);
    expect(Math.abs(r.y + r.height / 2 - (t.y + t.height / 2))).toBeLessThan(6);
  }).toPass({ timeout: 8_000 });
  await target.click({ trial: true });
  return target;
}

test("desktop: 'Davet et' and 'Tatil ekle' are ringed; Esc leaves the focus on the control; the thread comes back", async ({ browser }) => {
  const { context, page } = await signIn(browser, admin, DESKTOP);
  await openSheet(page);
  await page.getByTestId("helper-guide-input").fill("davet et");
  await page.getByTestId("helper-nav-row-admin.users.invite").click();
  await expect(page).toHaveURL(/\/admin\/users/);
  const invite = await ringed(page, "admin-users-invite");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("tour-ring")).toHaveCount(0);
  expect(await invite.evaluate((el) => el === document.activeElement || el.contains(document.activeElement))).toBe(true);

  await openSheet(page);
  await page.getByTestId("helper-guide-input").fill("tatil");
  await page.getByTestId("helper-nav-row-admin.holidays").click();
  await ringed(page, "admin-holidays-add");
  await page.getByTestId("helper-step-back").click();
  await expect(sheet(page)).toBeVisible();
  await expect(page.getByTestId("helper-guide-input")).toHaveValue("tatil");
  await context.close();
});

test("phone, reduced motion: the sheet makes room, the step is docked, the ring does not move", async ({ browser }) => {
  const { context, page } = await signIn(browser, admin, { ...PHONE, reducedMotion: "reduce" });
  await openSheet(page);
  await page.getByTestId("helper-guide-input").fill("tatil");
  await page.getByTestId("helper-nav-row-admin.holidays").tap();
  await expect(sheet(page)).toHaveCount(0);
  await ringed(page, "admin-holidays-add");
  const step = (await page.getByTestId("helper-step").boundingBox())!;
  expect(step.y + step.height).toBeGreaterThan(844 - 24);
  expect(await page.evaluate(() => document.getAnimations().filter((a) => Number(a.effect?.getComputedTiming().duration) > 100).length)).toBe(0);
  const one = await m01(page);
  expect(one.scrollWidth, JSON.stringify(one)).toBeLessThanOrEqual(one.vw);
  expect(await m02(page, '[data-testid="helper-step"]')).toEqual([]);
  await page.getByTestId("helper-step-back").tap();
  await expect(sheet(page)).toBeVisible();
  await expect(page.getByTestId("helper-guide-input")).toHaveValue("tatil");
  await context.close();
});
