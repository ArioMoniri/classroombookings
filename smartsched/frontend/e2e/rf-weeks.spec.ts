/**
 * #191 on the real backend (E2E_REAL=1): the Güz board has sheets for weeks 1 and 2 only. The term still has its 14
 * weeks, each opens in the timetable on the desktop and on the phone, and a week without a sheet says so.
 */
import { expect, test } from "@playwright/test";
import { REAL, SKIP_REASON, api, login, pinTermCode } from "./helpers";

test.skip(!REAL, SKIP_REASON);

for (const [device, size] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]] as const) {
  test.describe(device, () => {
    test.use({ viewport: size, isMobile: device === "phone", hasTouch: device === "phone", locale: "tr-TR" });
    test(`#191 · week 3 of the two-sheet Güz board opens on the ${device}`, async ({ page }) => {
      test.setTimeout(120_000);
      await login(page);
      const terms = await api<{ id: number; code: string }[]>(page, "/terms");
      const guz = terms.find((x) => x.code === "2026-GUZ");
      test.skip(!guz, "no 2026-GUZ term on this backend");
      await pinTermCode(page, "2026-GUZ");
      const weeks = await api<{ index: number; no_sheet: boolean }[]>(page, `/terms/${guz!.id}/weeks`);
      expect(weeks.map((w) => w.index)).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
      expect(weeks.filter((w) => !w.no_sheet).map((w) => w.index)).toEqual([1, 2]);
      const runs = await api<{ id: number; parent_run_id: number | null; params: { source?: string } }[]>(page, `/runs?term_id=${guz!.id}&kind=COURSE`);
      // the uploaded board itself: a re-solve of it (moderation specs make one) has a parent and classes in every week
      const board = runs.find((r) => r.params?.source === "GRID_IMPORT" && !r.parent_run_id);
      test.skip(!board, "no imported Güz board");

      await page.goto(`/timetable?run=${board!.id}&week=3`);
      const note = page.getByTestId("week-coverage");
      await expect(note).toContainText("Yüklenen panoda 3. haftanın sayfası yok. Sayfası olan haftalar: 1–2.", { timeout: 60_000 });
      await expect(page).toHaveURL(/[?&]week=3(&|$)/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      await note.getByRole("button", { name: "1. haftaya git" }).click();
      await expect(page).toHaveURL(/[?&]week=1(&|$)/);
      await expect(note).toHaveCount(0);
    });
  });
}
