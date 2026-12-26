// The key screens of the glisse sprint: route, who sees it, and how to open the overlay on top of it. No step saves anything.
export const SCREENS = [
  { id: "01-login", who: ["anon"], route: "/login" },
  { id: "02-dashboard", who: ["admin"], route: "/dashboard" },
  { id: "02-my-bookings", who: ["academician"], route: "/my-bookings" },
  { id: "03-reserve", who: ["admin", "academician"], route: "/reserve", wait: 14_000 }, // the day picker can keep a skeleton for good (term end)
  { id: "04-bookings", who: ["admin", "academician"], route: "/bookings" },
  { id: "05-timetable", who: ["admin"], route: "/timetable" },
  { id: "05-my-classes", who: ["academician"], route: "/my-classes" },
  { id: "06-moderation-me", who: ["admin", "academician"], route: "/moderation/me" },
  { id: "07-setup", who: ["admin"], route: "/admin" },
  { id: "07-profile", who: ["academician"], route: "/profile" },
  { id: "08-admin-ai", who: ["admin"], route: "/admin/ai" },
  { id: "08-find-room", who: ["academician"], route: "/find-room" },
  { id: "09-catalog-courses", who: ["admin"], route: "/admin/catalog/courses" },
  { id: "09-rooms", who: ["academician"], route: "/rooms" },
  // a dialog: the admin's "new room" form (never submitted), the academician's date popover (their screens have no plain dialog)
  { id: "10-dialog", who: ["admin"], route: "/admin/rooms?tab=rooms", open: "[data-testid=room-new]", overlay: "[data-slot=dialog-content]" },
  { id: "10-date-popover", who: ["academician"], route: "/bookings", open: "[data-testid=date-picker-trigger]", overlay: "[data-slot=popover-content]" },
  // a sheet: from the bottom on the phone, from the right on the desktop
  { id: "11-sheet", who: ["admin"], vp: ["phone"], route: "/bookings", open: "[data-testid=filters-open]", overlay: "[data-slot=sheet-content]" },
  { id: "11-sheet", who: ["admin"], vp: ["desktop"], route: "/admin/catalog/courses", open: "[data-testid=catalog-new]", overlay: "[data-slot=sheet-content]" },
  { id: "11-sheet", who: ["academician"], route: "/moderation/me", open: "[data-testid=wish-open]", overlay: "[data-slot=sheet-content]" },
  { id: "12-palette", who: ["admin", "academician"], route: "/bookings", open: "palette", overlay: "[data-slot=dialog-content]" },
];

export async function openOverlay(page, vp, s) {
  if (!s.open) return true;
  if (s.open === "palette" && vp === "desktop") await page.keyboard.press("Control+k");
  else {
    const l = page.locator(s.open === "palette" ? "[data-testid=open-palette-mobile]" : s.open).first();
    await (vp === "phone" ? l.tap() : l.click());
  }
  const ok = await page.locator(s.overlay).last().waitFor({ state: "visible", timeout: 10_000 }).then(() => true, () => false);
  await page.waitForTimeout(700);
  return ok;
}

/** The first-run welcome sheet covers a screen once per account: "later" closes it for this visit. */
export async function closeWelcome(page) {
  const later = page.getByTestId("welcome-later");
  if (await later.isVisible().catch(() => false)) { await later.click().catch(() => {}); await page.waitForTimeout(600); }
}
