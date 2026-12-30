/**
 * HX-06 (helper.md §4.3): decisions that touch others. An approver decides from the list (a rejection needs its
 * reason); publishing and inviting only open the page's own dialog.
 */
import { expect, test } from "@playwright/test";
import { ADMIN_EMAIL, ADMIN_PASSWORD, REAL, SKIP_REASON, TERM_CODE } from "./helpers";
import { DAY, freeSlots, openSheet, runShortcut, sheet, signIn, type Slot } from "./hx-helpers";
import { DESKTOP, PHONE, adminApi, makeAcademician, makeTeacher, mobileChecks, unlink, type Api, type Person } from "./wg-helpers";

test.describe.configure({ mode: "serial", timeout: 240_000 });
test.skip(!REAL, SKIP_REASON);

let api: Api;
let hoca: Person & { instructorId: number | null };
let onay: Person;
let slots: Slot[];
let mode = "rules";
let roleId = 0;
const admin = { username: ADMIN_EMAIL, password: ADMIN_PASSWORD };
type Req = { id: number; status: string; room_id?: number };

test.beforeAll(async () => {
  api = await adminApi();
  mode = (await api.json<{ approval_mode?: string }>("GET", "/org/settings")).approval_mode ?? "rules";
  await api.json("PUT", "/org/settings", { approval_mode: "all" });
  hoca = await makeAcademician(api, "hx.talep");
  onay = await makeTeacher(api, "hx.onay", "Deniz");
  const teacher = (await api.json<{ code: string | null; permissions: string[] }[]>("GET", "/roles")).find((r) => r.code === "TEACHER")!;
  roleId = (await api.json<{ id: number }>("POST", "/roles", { name: `HX onaylayıcı ${Date.now()}`, permissions: [...new Set([...teacher.permissions, "approvals.decide"])] })).id;
  await api.json("PUT", `/users/${onay.id}`, { role_id: roleId });
  const token = await api.tokenFor(hoca.username);
  slots = await freeSlots(api, token, 2);
  // only these two rooms: the helper lists five requests, and other specs may leave theirs waiting
  await api.json("PUT", `/approvals/approvers/${onay.id}`, { scopes: slots.map((x) => ({ type: "room", id: x.roomId })) });
  for (const s of slots) {
    const card = await api.json<{ type: string; token: string }>("POST", "/helper/actions/create_booking/card", { args: { room: String(s.roomId), date: DAY, start: s.time } }, token);
    expect(card.type).toBe("confirm");
    await api.json("POST", "/helper/actions/confirm", { token: card.token }, token);
  }
});
test.afterAll(async () => {
  await api.call("PUT", "/org/settings", { approval_mode: mode });
  await api.call("PUT", `/approvals/approvers/${onay.id}`, { scopes: [] });
  await unlink(api, hoca);
  await api.ctx.dispose();
});

const requests = async () => (await api.json<Req[]>("GET", "/approvals/mine", undefined, await api.tokenFor(hoca.username))).map((r) => r.status).sort();

test("an approver approves one request and rejects one with a reason, on a phone", async ({ browser }) => {
  expect(await requests()).toEqual(["PENDING", "PENDING"]);
  const { context, page } = await signIn(browser, onay, PHONE);
  await openSheet(page);
  await runShortcut(page, "bekleyen talepler");
  const row = (room: string) => page.locator('[data-testid^="helper-row-"]', { hasText: room }).filter({ has: page.getByRole("button") }).last();
  await expect(row(slots[0]!.room)).toBeVisible();
  await mobileChecks(page, '[data-testid="helper-sheet"]');
  await row(slots[0]!.room).getByRole("button", { name: /^Onayla/ }).tap();
  await page.getByTestId("helper-card-confirm").last().tap();
  await expect(page.getByTestId("helper-card-result").last()).toContainText("naylandı");
  expect(await requests()).toEqual(["APPROVED", "PENDING"]);

  await runShortcut(page, "bekleyen talepler");
  await row(slots[1]!.room).getByRole("button", { name: /^Reddet/ }).last().tap();
  // the form asks for the reason and goes no further without it
  await page.getByTestId("helper-form-submit").last().tap();
  await expect(sheet(page).getByRole("alert")).toHaveText("Zorunlu alanları doldurun.");
  expect(await requests()).toEqual(["APPROVED", "PENDING"]);
  const reason = page.locator('select[data-testid^="helper-field-"]').last();
  await reason.selectOption({ index: 1 });
  await page.getByTestId("helper-form-submit").last().tap();
  await page.getByTestId("helper-card-confirm").last().tap();
  await expect(page.getByTestId("helper-card-result").last()).toContainText(/eddedildi/);
  expect(await requests()).toEqual(["APPROVED", "REJECTED"]);
  await context.close();
});

test("'Planı yayınla' only opens the run's own dialog", async ({ browser }) => {
  const active = async () => (await api.json<{ id: number; term_code: string | null; is_active: boolean }[]>("GET", "/runs")).filter((r) => r.is_active).map((r) => r.id).sort();
  const before = await active();
  const { context, page } = await signIn(browser, admin, DESKTOP);
  await openSheet(page);
  await page.getByTestId("helper-guide-input").fill("planı yayınla");
  await page.getByTestId("helper-nav-row-runs.publish").click();
  await expect(page).toHaveURL(/\/runs\/\d+/);
  await expect(page.getByTestId("tour-ring")).toBeVisible({ timeout: 15_000 });
  const run = /\/runs\/(\d+)/.exec(page.url())![1];
  await page.goto(`/runs/${run}?publish=1`);
  const dialog = page.getByRole("dialog").filter({ hasText: /ayınla/ });
  await expect(dialog).toBeVisible();
  expect(await active()).toEqual(before);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(await active()).toEqual(before);
  expect(TERM_CODE).toBeTruthy();
  await context.close();
});

test("an invite opens the page's own form, filled in; an academician gets neither", async ({ browser }) => {
  const one = await signIn(browser, admin, DESKTOP);
  await openSheet(one.page);
  await runShortcut(one.page, "kullanıcı davet et");
  await one.page.getByTestId("helper-card-secondary").click();
  await expect(one.page).toHaveURL(/\/admin\/users/);
  await expect(one.page.getByRole("dialog").last()).toBeVisible();
  await one.page.goto("/admin/users?invite=1&email=pelin.test%40uni.edu.tr&name=Pelin%20Test&role=TEACHER&department=");
  const form = one.page.getByRole("dialog").last();
  await expect(form).toBeVisible();
  const values = await form.locator("input").evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  expect(values).toContain("pelin.test@uni.edu.tr");
  await expect.poll(() => new URL(one.page.url()).search).not.toContain("email");
  await one.context.close();

  const two = await signIn(browser, hoca, DESKTOP);
  await openSheet(two.page);
  for (const q of ["planı yayınla", "kullanıcı davet et"]) {
    await two.page.getByTestId("helper-guide-input").fill(q);
    await two.page.waitForTimeout(700);
    await expect(two.page.locator('[data-testid="helper-nav-row-runs.publish"], [data-testid="helper-nav-row-admin.users.invite"]')).toHaveCount(0);
  }
  await two.context.close();
});
