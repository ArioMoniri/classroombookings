/**
 * AS-17 on the REAL backend: what adaptive scheduling shows where people already are. "Yoğun saat" on a Wednesday 8th
 * period on Boş derslik bul and Hızlı rezervasyon, the exam advisor for the Final term, a run's profile line, the
 * "sınav saatleri" hold and the learning versions. 1440 and a 390 px phone.
 */
import { expect, test } from "@playwright/test";
import { REAL, SKIP_REASON, TERM_CODE, login, pickSegment, pinTermCode, solverRun } from "./helpers";
import { DESKTOP, PHONE, adminApi, focusNotBody, mobileChecks, type Api } from "./wg-helpers";

test.skip(!REAL, SKIP_REASON);

/** a Wednesday in the term, after the e2e booking clock (Monday 16 Feb 2026) */
const WEDNESDAY = "2026-02-18";
let api: Api;
test.beforeAll(async () => {
  api = await adminApi();
});
test.afterAll(async () => {
  await api.ctx.dispose();
});

for (const [name, use] of [["desktop", DESKTOP], ["phone", PHONE]] as const) {
  test.describe(name, () => {
    test.use(use);

    test(`a busy hour is marked on both booking pages, with a calmer one (${name})`, async ({ page }) => {
      await login(page);
      await page.goto(`/find-room?date=${WEDNESDAY}`);
      await page.getByTestId("fr-start").fill("14:20");
      await page.getByTestId("fr-end").fill("15:00");
      await page.getByTestId("fr-search").click();
      await expect(page.getByTestId("fr-peak")).toContainText("Yoğun saat");
      await expect(page.getByTestId("fr-peak-alt")).toContainText("Daha sakin: Çarşamba");
      if (name === "phone") await mobileChecks(page, '[data-testid="find-room"]');
      // a calm hour has no chip
      await page.getByTestId("fr-start").fill("08:30");
      await page.getByTestId("fr-end").fill("09:10");
      await page.getByTestId("fr-search").click();
      await expect(page.getByTestId("fr-summary")).toBeVisible();
      await expect(page.getByTestId("fr-peak")).toHaveCount(0);

      await page.goto(`/reserve?date=${WEDNESDAY}`);
      await page.getByTestId("qr-slots").getByRole("radio", { name: /14:20/ }).click();
      await expect(page.getByTestId("fr-peak")).toContainText("Yoğun saat");
    });

    test(`the exam advisor names the busiest day of the Final term and moves nothing by itself (${name})`, async ({ page }) => {
      await login(page);
      const final = await pinTermCode(page, "2026-FINAL");
      await page.goto(`/exams/advisor?term=${final}`);
      await expect(page.getByTestId("advisor-card").first()).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("exam-advisor")).toContainText("Hiçbir sınav kendiliğinden taşınmaz.");
      if (name === "phone") await mobileChecks(page, '[data-testid="exam-advisor"]');
    });
  });
}

test("a run says which profile and weights it used", async ({ page }) => {
  await login(page);
  await page.goto(`/runs/${solverRun()}`);
  await expect(page.getByTestId("run-profile")).toContainText(/Profil: .+(ağırlıklar|standart)/);
});

test("the exam hold by exam hours shows what it frees, and is put back", async ({ page }) => {
  const before = (await api.json<{ exam_period: { mode: string } }>("GET", "/booking-policies")).exam_period.mode;
  await login(page);
  await page.goto("/admin/booking-rules");
  const card = page.getByTestId("exam-period");
  try {
    await pickSegment(page, "Sınav saatleri", card);
    await expect(card.getByTestId("exam-freed")).toContainText(/derslik-saat rezervasyona açıldı/);
  } finally {
    await api.json("PUT", "/booking-policies/exam-period", { mode: before });
  }
});

test("a learning version is taken back after a question, and the focus stays on the page", async ({ page }) => {
  await login(page);
  await pinTermCode(page, TERM_CODE);
  await page.goto("/moderation/learning");
  const rows = page.getByTestId("version-row");
  for (const n of [1, 2]) {
    if ((await rows.count()) >= n) continue;
    await page.getByTestId("learning-refresh").click();
    await expect(rows).toHaveCount(n, { timeout: 30_000 });
  }
  await rows.last().getByTestId("version-revert").click();
  await expect(page.getByRole("alertdialog").or(page.getByRole("dialog"))).toContainText("sürüme dönülsün mü?");
  await page.getByRole("alertdialog").or(page.getByRole("dialog")).getByRole("button", { name: "Bu sürüme dön" }).click();
  // the same evidence twice gives equal versions: then the newest one is pinned instead of a third row
  await expect(rows.filter({ hasText: "Bu sürüme dönüldü" })).toHaveCount(1);
  await focusNotBody(page);
});
