/**
 * AS-16 on the REAL backend: "Yoğun saatler" (/analytics/heatmap?tab=peaks) and "Tahmin ve senaryo"
 * (/analytics/forecast) on the published Bahar 2026 board, and the same pages for a term with no plan: words that say
 * what is missing, never a blank chart. 1440 and a 390 px phone with M-01/02/03/05.
 */
import { expect, test } from "@playwright/test";
import { REAL, SKIP_REASON, TERM_CODE, login, pinTermCode } from "./helpers";
import { DESKTOP, PHONE, adminApi, focusNotBody, mobileChecks, type Api } from "./wg-helpers";

test.skip(!REAL, SKIP_REASON);

/** A term nobody planned yet; its code is what the pickers show. */
const EMPTY = `AS16-${Date.now().toString(36)}`.toUpperCase();
let api: Api;
let emptyId = 0;
test.beforeAll(async () => {
  api = await adminApi();
  emptyId = (await api.json<{ id: number }>("POST", "/terms", { code: EMPTY, start_date: "2027-02-01", end_date: "2027-05-30" })).id;
});
test.afterAll(async () => {
  await api.call("DELETE", `/terms/${emptyId}`);
  await api.ctx.dispose();
});

for (const [name, use] of [["desktop", DESKTOP], ["phone", PHONE]] as const) {
  test.describe(name, () => {
    test.use(use);

    test(`peaks: Wednesday afternoon is the busiest, every row has its range; a term without a plan says so (${name})`, async ({ page }) => {
      await login(page);
      await pinTermCode(page, TERM_CODE);
      await page.goto("/analytics/heatmap?tab=peaks");
      await expect(page.getByTestId("peaks-summary")).toContainText("Çarşamba 8. ders");
      const rows = page.getByTestId("peak-row");
      await expect(rows.filter({ hasText: "8. ders" }).first()).toBeVisible();
      for (const r of await rows.all()) await expect(r).toContainText("aralık");
      if (name === "phone") await mobileChecks(page, '[data-testid="peaks-view"]');
      const view = page.getByTestId("peaks-view");
      await view.locator("select").first().selectOption(String(emptyId));
      await expect(page.getByTestId("peaks-needs")).toContainText(/\p{L}{4,}/u);
      await expect(view.locator("canvas, [data-testid^=chart-plot-] svg")).toHaveCount(0);
    });

    test(`forecast: demand, short hours and a what-if that changes nothing; an empty term asks for data (${name})`, async ({ page }) => {
      await login(page);
      await pinTermCode(page, TERM_CODE);
      await page.goto("/analytics/forecast");
      await expect(page.getByTestId("forecast-cells").locator("li").first()).toBeVisible();
      await expect(page.getByTestId("shortfall-list").locator("li").first()).toContainText("eksik");
      await page.getByTestId("wi-pct").fill("999");
      await page.getByTestId("wi-submit").click();
      await expect(page.getByTestId("wi-error")).toHaveText("−90 ile 200 arasında bir yüzde yazın.");
      await page.getByTestId("wi-pct").fill("20");
      await page.getByTestId("wi-submit").click();
      await expect(page.getByTestId("wi-scenario")).toContainText("dersliğe sığmıyor", { timeout: 30_000 });
      await focusNotBody(page);
      if (name === "phone") await mobileChecks(page, '[data-testid="forecast-page"]');
      await page.getByTestId("forecast-term").selectOption(String(emptyId));
      await expect(page.getByTestId("forecast-needs")).toContainText(/\p{L}{4,}/u);
    });
  });
}
