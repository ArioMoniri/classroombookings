/**
 * HX-08 (helper.md §5.1) Profil › Yardımcı: a note exists only after the person's own click, one note and the whole
 * history can be deleted, and withdrawing the AI consent empties the notes.
 */
import { expect, test } from "@playwright/test";
import { REAL, SKIP_REASON } from "./helpers";
import { openSheet, signIn } from "./hx-helpers";
import { DESKTOP, PHONE, adminApi, makeTeacher, mobileChecks, type Api, type Person } from "./wg-helpers";

test.describe.configure({ mode: "serial", timeout: 180_000 });
test.skip(!REAL, SKIP_REASON);

let api: Api;
let kisi: Person;
let token = "";
const notes = async () => (await api.json<{ text: string }[]>("GET", "/helper/notes", undefined, token)).map((n) => n.text);

test.beforeAll(async () => {
  api = await adminApi();
  kisi = await makeTeacher(api, "hx.not");
  token = await api.tokenFor(kisi.username);
  await api.json("POST", "/me/consents/ai_personal", {}, token);
});
test.afterAll(async () => {
  await api.ctx.dispose();
});

test("'Bunu hatırla' saves only on the card's button; the profile lists and deletes", async ({ browser }) => {
  const { context, page } = await signIn(browser, kisi, DESKTOP);
  await openSheet(page);
  await page.getByTestId("helper-guide-input").fill("bunu hatırla: B blok tercih ederim");
  await page.getByTestId("helper-guide-remember").click();
  await expect(page.getByTestId("helper-card-confirm-remember_note")).toBeVisible();
  expect(await notes()).toEqual([]);
  await page.getByTestId("helper-card-confirm").click();
  await expect(page.getByTestId("helper-card-result")).toBeVisible();
  expect(await notes()).toEqual(["B blok tercih ederim"]);

  await page.goto("/profile#helper");
  const box = page.getByTestId("helper-memory");
  await expect(box).toContainText("B blok tercih ederim");
  await box.getByTestId("helper-note-input").fill("İki ders saati öner");
  await box.getByTestId("helper-note-add").click();
  await expect(box).toContainText("İki ders saati öner");
  await box.getByRole("button", { name: /B blok tercih ederim/ }).click();
  await expect(box).not.toContainText("B blok tercih ederim");
  expect(await notes()).toEqual(["İki ders saati öner"]);
  await box.getByTestId("helper-history-delete").click();
  await page.getByTestId("helper-history-confirm").click();
  await expect(page.getByTestId("helper-history-confirm")).toHaveCount(0);
  expect(await notes()).toEqual(["İki ders saati öner"]);
  await context.close();
});

test("phone: the section fits; withdrawing the consent empties the notes and a new note is refused in words", async ({ browser }) => {
  const { context, page } = await signIn(browser, kisi, PHONE);
  await page.goto("/profile#helper");
  await expect(page.getByTestId("helper-memory")).toContainText("İki ders saati öner");
  await mobileChecks(page, '[data-testid="helper-memory"]');
  await api.json("DELETE", "/me/consents/ai_personal", undefined, token);
  expect(await notes()).toEqual([]);
  await page.reload();
  await expect(page.getByTestId("helper-notes-empty")).toBeVisible();
  await page.getByTestId("helper-note-input").fill("Sabah saatleri");
  await page.getByTestId("helper-note-add").tap();
  await expect(page.getByTestId("helper-note-error")).toContainText("Yardımcı belleğiniz kapalı");
  // the switch is right there; the consent itself is asked for under Gizlilik
  await page.getByTestId("helper-memory").getByRole("switch").tap();
  await page.getByTestId("helper-note-add").tap();
  await expect(page.getByTestId("helper-note-consent-link")).toBeVisible();
  expect(await notes()).toEqual([]);
  await context.close();
});
