/**
 * CRBS parity B-SETUP-02 on a REAL, EMPTY backend (migrations only, no user): the installer's requirements step. The
 * second web server (playwright.config.ts) serves the same build in front of it. The administrator the wizard makes
 * then sees Yoğun saatler and Tahmin on an install with no data (AS-16): words, never a blank chart.
 */
import { expect, test } from "@playwright/test";
import { REAL, SKIP_REASON } from "./helpers";
import { PHONE, mobileChecks } from "./wg-helpers";

const WEB = process.env.E2E_EMPTY_WEB;
test.skip(!REAL, SKIP_REASON);
test.skip(!WEB, "needs a second, empty backend: E2E_EMPTY_API_URL and a finished build (E2E_PREBUILT=1)");
test.use({ baseURL: WEB, locale: "tr-TR", timezoneId: "Europe/Istanbul" });

// made for this throwaway database only
const ADMIN = { email: "kurulum@uni.edu.tr", password: ["Kurulum", "2026", "deneme"].join("-") };

test("setup 1. the requirements step lists the server's checks and an error blocks the install", async ({ page }) => {
  const status = (await (await page.request.get("/api/v1/org/setup-status")).json()) as { setup_required: boolean };
  test.skip(!status.setup_required, "the empty backend was already set up by an earlier try");
  // the server's own answer with one check in error: the way on is closed
  await page.route("**/api/v1/org/setup/requirements", async (r) => {
    const real = (await (await r.fetch()).json()) as { ok: boolean; requirements: Record<string, { status: string; message: string }> };
    real.ok = false;
    real.requirements.folder_uploads = { status: "err", message: "not writable" };
    await r.fulfill({ json: real });
  });
  await page.goto("/setup");
  const list = page.getByTestId("setup-requirements");
  await expect(list.locator("li").filter({ hasText: "Yükleme klasörü" })).toContainText("Hata");
  await expect(list).toContainText("Kurulumu engelleyenler: Yükleme klasörü.");
  await expect(page.getByTestId("setup-requirements-next")).toBeDisabled();

  await page.unroute("**/api/v1/org/setup/requirements");
  await page.getByTestId("requirements-recheck").click();
  for (const check of ["Python sürümü", "Görüntü kitaplığı", "LDAP modülü", "Yükleme klasörü", "Veritabanı bağlantısı", "Veritabanı şeması"]) await expect(list.locator("li").filter({ hasText: check })).toContainText("Tamam");
  await expect(page.getByTestId("setup-requirements-next")).toBeEnabled();
});

test("setup 2. the wizard makes the organisation and its administrator, who can sign in", async ({ page }) => {
  await page.goto("/setup");
  const next = page.getByTestId("setup-requirements-next");
  await expect(next.or(page.getByText("Bu kurulum zaten tamamlanmış."))).toBeVisible();
  test.skip(!(await next.isVisible()), "the empty backend was already set up by an earlier try");
  await next.click();
  await page.locator("#su-org").fill("Deneme Üniversitesi");
  await page.getByRole("button", { name: "Devam" }).click();
  await page.locator("#su-email").fill(ADMIN.email);
  await page.locator("#su-pw").fill(ADMIN.password);
  await page.locator("#su-pw2").fill(`${ADMIN.password}x`);
  await page.getByRole("button", { name: "Yöneticiyi oluştur" }).click();
  await expect(page.locator("#su-pw2")).toBeFocused(); // the reason, and the field to fix
  await page.locator("#su-pw2").fill(ADMIN.password);
  await page.getByRole("button", { name: "Yöneticiyi oluştur" }).click();
  await expect(page.getByText("SmartSched hazır")).toBeVisible();
  const me = await page.request.post("/api/v1/auth/login", { data: { email: ADMIN.email, password: ADMIN.password } });
  expect(me.ok(), await me.text()).toBe(true);
});

test.describe("phone", () => {
  test.use(PHONE);
  test("setup 3. an install without data says what is missing on Yoğun saatler and Tahmin", async ({ page }) => {
    const signed = await page.request.post("/api/v1/auth/login", { data: { email: ADMIN.email, password: ADMIN.password } });
    expect(signed.ok(), await signed.text()).toBe(true);
    for (const [route, root] of [["/analytics/heatmap?tab=peaks", "peaks-view"], ["/analytics/forecast", "forecast-page"]] as const) {
      await page.goto(route);
      const view = page.getByTestId(root);
      await expect(view.locator('[data-testid="adaptive-no-terms"], [data-testid="peaks-needs"], [data-testid="forecast-needs"]').first()).toContainText(/\p{L}{4,}/u);
      await expect(view.locator("canvas, [data-testid^=chart-plot-] svg")).toHaveCount(0);
      await mobileChecks(page, `[data-testid="${root}"]`);
    }
  });
});
