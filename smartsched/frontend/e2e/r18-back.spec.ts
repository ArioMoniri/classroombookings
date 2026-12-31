/**
 * Flow loop round 18: browser Back with a layer open closes that layer (#403), with the framework's own router in
 * the page. Reads only: the forms are opened, never sent.
 *
 *   E2E_REAL=1 NEXT_PUBLIC_API_URL=http://127.0.0.1:<api> PW_PORT=<web> npx playwright test r18-back
 */
import { expect, test } from "@playwright/test";
import { REAL, SKIP_REASON, login } from "./helpers";

test.skip(!REAL, SKIP_REASON);

test("Back closes the dialog, then leaves the page; a dialog closed by Esc leaves no dead step", async ({ page }) => {
  await login(page);
  await page.goto("/admin/rooms");
  await page.goto("/admin/departments");
  const open = page.getByRole("button", { name: /Yeni bölüm|New department/ }).first();
  const dialog = page.getByRole("dialog").filter({ has: page.locator("#dep-name") });
  await open.click();
  await expect(dialog).toBeVisible();
  await page.goBack();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/admin\/departments$/);
  await open.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.goBack();
  await expect(page).toHaveURL(/\/admin\/rooms/);
});

test("Back from a room's page brings the search and its rooms back (#413)", async ({ page }) => {
  await login(page);
  await page.goto("/find-room");
  await page.getByTestId("fr-headcount").fill("42");
  await page.getByTestId("fr-search").click();
  const room = page.locator('[data-testid^="fr-room-"] a[href^="/rooms/"]').first();
  await room.click();
  await expect(page).toHaveURL(/\/rooms\/\d+/);
  await page.goBack();
  await expect(page.getByTestId("fr-headcount")).toHaveValue("42");
  await expect(room).toBeVisible();
});
