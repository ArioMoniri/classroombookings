/**
 * HX-04, HX-05 (helper.md §4): cards that act. Rehber modu's shortcuts ask the real server for the card, so no model
 * is needed: one click books, "Geri al" cancels, a taken hour offers another, a room that needs approval gets a
 * request, and nothing is written without the click.
 */
import { expect, test } from "@playwright/test";
import { REAL, SKIP_REASON } from "./helpers";
import { DAY, DAY_TR, freeSlots, helperWrites, openSheet, runShortcut, sheet, type Slot, signIn } from "./hx-helpers";
import { DESKTOP, PHONE, adminApi, focusNotBody, makeAcademician, makeTeacher, mobileChecks, unlink, type Api, type Person } from "./wg-helpers";

test.describe.configure({ mode: "serial", timeout: 240_000 });
test.skip(!REAL, SKIP_REASON);

let api: Api;
let hoca: Person & { instructorId: number | null };
let memur: Person;
let slots: Slot[];
let mode = "rules";
type Booking = { id: number; date: string; status: string; room_id: number };

const ask = (s: Slot) => `${s.room} ${DAY_TR} ${s.time} ayır`;
const onDay = async (p: Person, s: Slot) => {
  return (await api.json<Booking[]>("GET", `/bookings/mine?from=${DAY}&to=${DAY}`, undefined, await api.tokenFor(p.username))).filter((b) => b.room_id === s.roomId && b.date === DAY && b.status === "BOOKED");
};

test.beforeAll(async () => {
  api = await adminApi();
  mode = (await api.json<{ approval_mode?: string }>("GET", "/org/settings")).approval_mode ?? "rules";
  await api.json("PUT", "/org/settings", { approval_mode: "rules" });
  hoca = await makeAcademician(api, "hx.kart");
  memur = await makeTeacher(api, "hx.memur");
  slots = await freeSlots(api, await api.tokenFor(hoca.username), 4);
});
test.afterAll(async () => {
  await api.call("PUT", "/org/settings", { approval_mode: mode });
  await unlink(api, hoca);
  await api.ctx.dispose();
});

test("academician desktop: one click books, Geri al cancels; the card alone writes nothing", async ({ browser }) => {
  const s = slots[0]!;
  const before = (await helperWrites(api)).length;
  const { context, page } = await signIn(browser, hoca, DESKTOP);
  await openSheet(page);
  await runShortcut(page, ask(s));
  const card = page.getByTestId("helper-card-confirm-create_booking");
  await expect(card).toContainText(s.room);
  await expect(card.getByTestId("helper-card-confirm")).toHaveText(/^Rezerve et: /);
  // a script's click is no consent; neither is the card itself
  await card.getByTestId("helper-card-confirm").evaluate((b: HTMLElement) => b.click());
  await page.waitForTimeout(500);
  expect(await onDay(hoca, s)).toHaveLength(0);
  expect((await helperWrites(api)).length).toBe(before);
  await card.getByTestId("helper-card-confirm").click();
  await expect(page.getByTestId("helper-card-result")).toBeFocused();
  await expect(page.getByTestId("helper-card-result")).toContainText("rezerve edildi");
  expect(await onDay(hoca, s)).toHaveLength(1);
  await page.getByTestId("helper-card-undo").click();
  await expect(page.getByTestId("helper-card-undone")).toHaveText("Geri alındı.");
  await focusNotBody(page);
  expect(await onDay(hoca, s)).toHaveLength(0);
  expect((await helperWrites(api)).map((x) => x.action)).toContain("helper.action.create_booking");
  await context.close();
});

test("a taken hour: 'Bu saat az önce doldu.' and another time", async ({ browser }) => {
  const s = slots[1]!;
  const { context, page } = await signIn(browser, hoca, DESKTOP);
  await openSheet(page);
  await runShortcut(page, ask(s));
  const card = page.getByTestId("helper-card-confirm-create_booking");
  await expect(card.getByTestId("helper-card-confirm")).toBeVisible();
  // somebody else takes the hour while the card is open
  const token = await api.tokenFor(memur.username);
  const other = await api.json<{ type: string; token?: string }>("POST", "/helper/actions/create_booking/card", { args: { room: String(s.roomId), date: DAY, start: s.time } }, token);
  expect(other.type).toBe("confirm");
  await api.json("POST", "/helper/actions/confirm", { token: other.token }, token);
  await card.getByTestId("helper-card-confirm").click();
  await expect(sheet(page)).toContainText("Bu saat az önce doldu.");
  await expect(page.getByTestId("helper-card-other-time")).toHaveText("Başka saat öner");
  await expect(page.getByTestId("helper-card-confirm")).toHaveCount(0);
  await page.getByTestId("helper-card-other-time").click();
  // the search for that day: the lost hour is not offered again, the person picks another
  const form = page.getByTestId("helper-log");
  await expect(form.getByLabel(/^Tarih/)).toHaveValue(DAY);
  await form.getByLabel(/^Başlangıç/).fill("16:00");
  await page.getByTestId("helper-form-submit").click();
  await expect(page.locator('[data-testid^="helper-row-"]').first()).toBeVisible();
  await context.close();
});

test("staff phone: my booking cancelled from its row, then taken back while the hour is free", async ({ browser }) => {
  const s = slots[2]!;
  const { context, page } = await signIn(browser, hoca, PHONE);
  await openSheet(page);
  await runShortcut(page, ask(s));
  await mobileChecks(page, '[data-testid="helper-sheet"]');
  await page.getByTestId("helper-card-confirm").tap();
  await expect(page.getByTestId("helper-card-result")).toContainText("rezerve edildi");
  await runShortcut(page, "rezervasyonlarım");
  await page.getByTestId("helper-row-action-cancel_my_booking").last().tap();
  const cancel = page.getByTestId("helper-card-confirm-cancel_my_booking");
  await cancel.getByTestId("helper-card-confirm").tap();
  await expect(page.getByTestId("helper-card-result").last()).toContainText("iptal edildi");
  expect(await onDay(hoca, s)).toHaveLength(0);
  await page.getByTestId("helper-card-undo").last().tap();
  await expect(page.getByTestId("helper-card-undone")).toBeVisible();
  expect(await onDay(hoca, s)).toHaveLength(1);
  await context.close();
});

test("a room that needs approval: 'Talep et' makes a request, not a booking", async ({ browser }) => {
  const s = slots[3]!;
  await api.json("PUT", "/org/settings", { approval_mode: "all" });
  const { context, page } = await signIn(browser, memur, DESKTOP);
  await openSheet(page);
  await runShortcut(page, ask(s));
  await expect(page.getByTestId("helper-card-confirm")).toHaveText(/^Talep et: /);
  await page.getByTestId("helper-card-confirm").click();
  await expect(page.getByTestId("helper-card-result")).toContainText("gönderildi");
  expect(await onDay(memur, s)).toHaveLength(0);
  const mine = await api.json<{ status: string; room_id?: number }[]>("GET", "/approvals/mine", undefined, await api.tokenFor(memur.username));
  expect(mine.filter((r) => r.status === "PENDING")).toHaveLength(1);
  await context.close();
});
