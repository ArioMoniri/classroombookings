/**
 * CRBS parity B-BOOK-29 / S-10 on the REAL backend: the staff "dashboard" is Rezervasyonlarım. My own next bookings, the
 * bookings of others in the rooms I am responsible for, my totals and my limit.
 */
import { expect, test } from "@playwright/test";
import { REAL, SKIP_REASON } from "./helpers";
import { DAY, freeSlots, signIn } from "./hx-helpers";
import { DESKTOP, PHONE, adminApi, makeTeacher, mobileChecks } from "./wg-helpers";

test.skip(!REAL, SKIP_REASON);

test("staff dashboard: my upcoming bookings, others' bookings in my rooms, totals and my limit", async ({ browser }) => {
  const api = await adminApi();
  const ben = await makeTeacher(api, "parity.ben", "Deniz");
  const baska = await makeTeacher(api, "parity.baska", "Ekin");
  await api.json("PUT", `/users/${ben.id}/constraints`, { max_active_bookings: { type: "U", value: 5 } });
  const [mineToken, otherToken] = [await api.tokenFor(ben.username), await api.tokenFor(baska.username)];
  const [mine, theirs] = await freeSlots(api, mineToken, 2);
  const grid = await api.json<{ term: { id: number }; periods: { id: number; time_start: string }[] }>("GET", `/bookings/grid?display=day&date=${DAY}`, undefined, mineToken);
  const book = (s: typeof mine, token: string) =>
    api.json<{ id: number }>("POST", "/bookings", { room_id: s!.roomId, date: DAY, period_id: grid.periods.find((p) => p.time_start.startsWith(s!.time))!.id, term_id: grid.term.id, notes: "Bölüm toplantısı" }, token);
  const made = [await book(mine, mineToken), await book(theirs, otherToken)];
  await api.json("PUT", `/room-admin/rooms/${theirs!.roomId}`, { owner_user_id: ben.id });
  // another spec may have left a booking in the same room: the count is the room's own
  const rooms = await api.json<{ id: number; upcoming: unknown[] }[]>("GET", "/bookings/owned-rooms", undefined, mineToken);
  const upcoming = rooms.find((r) => r.id === theirs!.roomId)!.upcoming.length;
  expect(upcoming).toBeGreaterThan(0);
  try {
    for (const use of [DESKTOP, PHONE]) {
      const { context, page } = await signIn(browser, ben, use);
      await page.goto("/my-bookings");
      const list = page.getByRole("region", { name: "Rezervasyonlarım" });
      await expect(list.getByTestId("booking-list").locator("li")).toHaveCount(1);
      await expect(list.getByTestId("booking-list")).toContainText(mine!.room);
      const owned = page.getByRole("region", { name: "Sorumlu olduğunuz dersliklerdeki rezervasyonlar" });
      await expect(owned).toContainText(theirs!.room);
      // as in CRBS, whose booking it is needs the "see other people's names" permission
      await expect(owned.getByTestId("booking-list")).not.toContainText("Ekin");
      await expect(owned).toContainText(`${upcoming} yaklaşan`);
      await expect(page.getByTestId("my-stat-active")).toContainText("1");
      await expect(page.getByTestId("my-stat-term")).toContainText("1");
      await expect(page.getByTestId("my-stats-quota")).toContainText("1 / 5 aktif rezervasyon hakkı kullanıldı");
      if (use === PHONE) await mobileChecks(page, "main");
      await context.close();
    }
  } finally {
    await api.json("PUT", `/room-admin/rooms/${theirs!.roomId}`, { owner_user_id: null });
    for (const b of made) await api.call("POST", `/bookings/${b.id}/cancel`, { scope: "one" });
    await api.ctx.dispose();
  }
});
