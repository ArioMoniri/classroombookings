/**
 * HX-09, HX-10 (helper.md §5.3; ROADMAP HX-09/HX-10): Yönetim › Yapay zekâ › Yardımcı, and the faculty shares with
 * their manager's own page.
 */
import { expect, test } from "@playwright/test";
import { ADMIN_EMAIL, ADMIN_PASSWORD, REAL, SKIP_REASON } from "./helpers";
import { DAY_TR, openSheet, signIn } from "./hx-helpers";
import { DESKTOP, PHONE, adminApi, makeTeacher, mobileChecks, type Api, type Person } from "./wg-helpers";

test.describe.configure({ mode: "serial", timeout: 180_000 });
test.skip(!REAL, SKIP_REASON);

let api: Api;
let memur: Person;
let yonetici: Person;
let faculties: { id: number; name: string }[];
const admin = { username: ADMIN_EMAIL, password: ADMIN_PASSWORD };
type Settings = { settings: { mode: string; actions: Record<string, { enabled: boolean }> } & Record<string, unknown>; version?: string };
const saved = async () => (await api.json<Settings>("GET", "/ai/admin/helper")).settings;

test.beforeAll(async () => {
  api = await adminApi();
  memur = await makeTeacher(api, "hx.uye");
  yonetici = await makeTeacher(api, "hx.fakulte", "Deniz");
  faculties = (await api.json<{ items: { id: number; name: string }[] }>("GET", "/faculties?limit=500")).items;
  const teacher = (await api.json<{ code: string | null; permissions: string[] }[]>("GET", "/roles")).find((r) => r.code === "TEACHER")!;
  const role = await api.json<{ id: number }>("POST", "/roles", { name: `HX fakülte ${Date.now()}`, permissions: [...new Set([...teacher.permissions, "ai.usage_faculty"])] });
  await api.json("PUT", `/users/${yonetici.id}`, { role_id: role.id });
});
test.afterAll(async () => {
  const s = await api.json<Settings>("GET", "/ai/admin/helper");
  await api.call("PUT", "/ai/admin/helper", { version: s.version, mode: "ai", actions: { create_booking: { enabled: true, audiences: null } } });
  await api.call("PUT", "/ai/admin/limits", { faculties: {}, departments: {} });
  await api.ctx.dispose();
});

test("booking from the helper switched off: no shortcut and no card for a teacher", async ({ browser }) => {
  const one = await signIn(browser, admin, DESKTOP);
  await one.page.goto("/admin/ai?tab=helper");
  const tab = one.page.getByTestId("helper-admin");
  await expect(tab.getByTestId("helper-summary")).toBeVisible();
  expect(await tab.locator('[data-testid^="helper-summary-tile-"]').count()).toBeLessThanOrEqual(4);
  await tab.getByTestId("helper-admin-action-create_booking").getByRole("switch").click();
  await tab.getByTestId("helper-admin-mode-index").click();
  await tab.getByTestId("helper-admin-save").click();
  await expect.poll(async () => { const s = await saved(); return [s.mode, s.actions.create_booking!.enabled]; }).toEqual(["index", false]);
  await one.context.close();

  const two = await signIn(browser, memur, DESKTOP);
  await openSheet(two.page);
  await two.page.getByTestId("helper-guide-input").fill(`A 204 ${DAY_TR} 10:00 ayır`);
  await two.page.waitForTimeout(700);
  await expect(two.page.getByTestId("helper-guide").getByRole("button", { name: /^Kısayollar/ })).toHaveCount(0);
  // a teacher has no such page
  await two.page.goto("/admin/ai?tab=helper");
  await expect(two.page.getByTestId("helper-admin")).toHaveCount(0);
  await two.context.close();
});

test("phone: the Yardımcı tab fits", async ({ browser }) => {
  const { context, page } = await signIn(browser, admin, PHONE);
  await page.goto("/admin/ai?tab=helper");
  await expect(page.getByTestId("helper-admin-save")).toBeVisible();
  await mobileChecks(page, '[data-testid="helper-admin"]');
  await context.close();
});

test("a faculty manager sees only their own faculty and cannot split more than its share", async ({ browser }) => {
  const mine = faculties[0]!;
  await api.json("PUT", "/ai/admin/limits", { faculties: { [mine.id]: { monthly_tokens: 1000, managers: [yonetici.id], show_people: false } } });
  const one = await signIn(browser, admin, DESKTOP);
  await one.page.goto("/admin/ai?tab=limits");
  await expect(one.page.getByTestId(`faculty-limit-${mine.id}`)).toContainText("1.000");
  await one.context.close();

  const { context, page } = await signIn(browser, yonetici, PHONE);
  await page.goto("/ai/faculty");
  await expect(page.getByTestId("faculty-usage")).toContainText(mine.name);
  for (const f of faculties.slice(1)) await expect(page.getByTestId("faculty-usage")).not.toContainText(f.name);
  await mobileChecks(page, "main");
  const share = page.getByTestId("faculty-share").locator("input").first();
  await share.fill("1500");
  await expect(page.getByTestId("faculty-share-sum")).toHaveAttribute("role", "alert");
  await expect(page.getByTestId("faculty-share-save")).toBeDisabled();
  await context.close();

  const two = await signIn(browser, memur, DESKTOP);
  await two.page.goto("/ai/faculty");
  await expect(two.page.getByTestId("faculty-usage")).toHaveCount(0);
  await two.context.close();
});
