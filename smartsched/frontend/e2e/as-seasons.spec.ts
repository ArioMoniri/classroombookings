/**
 * AS-15 on the REAL backend: a period profile on /admin/weeks goes draft → activated → new version → back, at 1440 and
 * on a 390 px phone, with the mobile checks M-01/02/03/05. The profile it makes is retired at the end.
 */
import { expect, test, type Page } from "@playwright/test";
import { REAL, SKIP_REASON, login } from "./helpers";
import { DESKTOP, PHONE, adminApi, focusNotBody, mobileChecks, type Api } from "./wg-helpers";

test.skip(!REAL, SKIP_REASON);

interface Profile {
  id: number | null;
  key: string;
  version: number;
  status: string;
  name: { tr: string };
}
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
    test(`a draft changes nothing until it is activated, and the version before it comes back (${name})`, async ({ page }) => {
      const title = `Final haftası ${name} ${Date.now().toString(36)}`;
      const versions = async () => (await api.json<{ profiles: Profile[] }>("GET", "/seasons/profiles")).profiles.filter((p) => p.name.tr === title).map((p) => `v${p.version} ${p.status}`).sort();
      const press = async (id: "profile-activate" | "profile-revert" | "profile-retire") => {
        await row(page, title).getByTestId(id).click();
        const go = { "profile-activate": "Etkinleştir", "profile-revert": "Geri al", "profile-retire": "Kaldır" }[id];
        await page.getByRole("alertdialog").getByRole("button", { name: go, exact: true }).click();
      };
      await login(page);
      await page.goto("/admin/weeks");
      await page.getByTestId("profile-new").click();
      const form = page.getByTestId("profile-form");
      await form.getByTestId("pf-save").click();
      await expect(form.getByTestId("pf-error")).toHaveText("Türkçe adı yazın.");
      await form.getByTestId("pf-name-tr").fill(title);
      await form.getByTestId("pf-kind-0").selectOption("EXAM");
      if (name === "phone") await mobileChecks(page, '[data-testid="profile-form"]');
      await form.getByTestId("pf-save").click();
      await expect(form).toHaveCount(0);
      await expect(row(page, title)).toContainText("Taslak · v1");
      expect(await versions()).toEqual(["v1 draft"]);

      await press("profile-activate");
      await expect(row(page, title)).toContainText("Etkin · v1");
      await focusNotBody(page);

      // an active profile is edited as a new draft; the active one stays in force
      await row(page, title).getByTestId("profile-edit").click();
      await form.getByTestId("pf-advanced").locator("summary").click();
      await form.locator("#pf-threshold").fill("90");
      await form.getByTestId("pf-save").click();
      await expect(row(page, title)).toContainText("Taslak · v2");
      expect(await versions()).toEqual(["v1 active", "v2 draft"]);
      await press("profile-activate");
      await expect(row(page, title)).toContainText("Etkin · v2");
      await press("profile-revert");
      await expect(row(page, title)).toContainText("Etkin · v1");
      await focusNotBody(page);
      expect(await versions()).toContain("v1 active");

      if (name === "phone") await mobileChecks(page, "main");
      await press("profile-retire");
      await expect.poll(async () => (await versions()).some((v) => v.endsWith(" active"))).toBe(false);
    });
  });
}

const row = (page: Page, title: string) => page.getByTestId("profile-list").locator("li[data-row-key]", { hasText: title });
