/**
 * Admin and shell rows of the CRBS UI gap audit (docs/review/2026-10-08-crbs-ui-gap-audit.md) against the REAL
 * backend (no mock API), gated E2E_REAL=1. Each step names the audit item it proves; the parity inventory
 * (smartsched/backend/tests/parity/inventory.py) maps the titles to the S-xx screen rows.
 *
 *   E2E_REAL=1 NEXT_PUBLIC_API_URL=http://127.0.0.1:8000 npx playwright test e2e/admin-gaps.spec.ts
 *
 * Everything the steps create carries a per-run stamp and is deleted again (sessions, holiday, room,
 * department, week, translation override); settings the steps change (maintenance mode, LDAP port) are put
 * back in `finally`, so the spec can run repeatedly next to bookings.spec.ts on the same database.
 */
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_EMAIL, ADMIN_PASSWORD, REAL, SKIP_REASON, fillDate, login, pickSegment } from "./helpers";
import { pinLanguage } from "./language";

const STAMP = Date.now().toString(36);
/** this spec's own administrator (English profile language), created through the real API by the seeded admin */
const ME = { username: `e2e.admingaps.${STAMP}`, email: `e2e.admingaps.${STAMP}@uni.edu.tr`, password: "Mavi-Kapi-2026!" };
/** the sorting fixtures: a = disabled, no department; b = enabled, with a department */
const SA = `e2e.a.srt${STAMP}`;
const SB = `e2e.b.srt${STAMP}`;
const SESSION = { name: `E2E Yaz ${STAMP}`, code: `E2E-YAZ-${STAMP}`.toUpperCase().slice(0, 32), start: "2026-07-06", end: "2026-08-28" };
const ROOM_NO = 100 + (Date.now() % 900);
const ROOM = { code: `Z ${ROOM_NO}`, canonical: `Z${ROOM_NO}`, name: `E2E Seminer ${STAMP}` };
// 1×1 transparent PNG: a real image the backend's check_image accepts
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

test.describe.configure({ mode: "serial" });
test.skip(!REAL, SKIP_REASON);
// the assertions read English (this spec's own administrator has the English profile language): pin it
pinLanguage("en");

/** Same-origin call through the Next proxy (the httpOnly cookie carries the JWT). */
async function call<T = unknown>(page: Page, method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
  const res = await page.evaluate(
    async ({ url, method, body }) => {
      const r = await fetch(url, { method, headers: { Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: r.status, body: r.status === 204 ? null : ((await r.json().catch(() => null)) as unknown) };
    },
    { url: `/api/v1${path}`, method, body },
  );
  expect(res.status, `${method} ${path} → ${res.status} ${JSON.stringify(res.body)}`).toBeLessThan(300);
  return res.body as T;
}

let ready = false;
async function signIn(page: Page) {
  const ctx = page.context();
  const english = () => ctx.addCookies([{ name: "NEXT_LOCALE", value: "en", url: test.info().project.use.baseURL ?? "http://127.0.0.1:3100" }]);
  if (!ready) {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await call(page, "POST", "/users", { username: ME.username, email: ME.email, displayname: "E2E Kurulum Yöneticisi", role: "ADMIN", password: ME.password });
    await ctx.clearCookies();
    await login(page, ME.username, ME.password);
    await call(page, "PUT", "/auth/profile", { language: "en" });
    await ctx.clearCookies();
    ready = true;
  }
  await english();
  await login(page, ME.username, ME.password);
}

async function openPalette(page: Page) {
  await page.keyboard.press("ControlOrMeta+k");
  await expect(page.getByRole("dialog").getByRole("combobox")).toBeVisible();
}

async function openUserMenu(page: Page) {
  await page.getByTestId("user-menu").filter({ visible: true }).first().click();
}

const shots = process.env.E2E_SHOTS_DIR;
async function shot(page: Page, name: string) {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: false });
}

type Role = { id: number; code: string | null; name: string };
type UserPage = { total: number; items: { id: number; username: string | null }[] };
type SessionRow = { term_id: number; name: string };

test.beforeEach(async ({ page }) => {
  await signIn(page);
});

test("admin gaps 1. the user menu and ⌘K open the profile; the menu names the backend version (#1, #24)", async ({ page }) => {
  const health = await call<{ version: string }>(page, "GET", "/health");
  await page.goto("/admin");
  await openUserMenu(page);
  await expect(page.getByTestId("app-version")).toHaveText(`Version ${health.version}`);
  await shot(page, "01-user-menu-profile-version");
  await page.getByTestId("user-menu-profile").click();
  await page.waitForURL("**/profile");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId("admin-version")).toHaveCount(0);

  await page.goto("/admin");
  // IA lane B: the version line sits under the closed "Advanced" fold
  await page.getByTestId("admin-advanced").locator("summary").click();
  await expect(page.getByTestId("admin-version")).toHaveText(`Version ${health.version}`);
  await openPalette(page);
  await page.getByRole("dialog").getByRole("combobox").fill("Profile");
  await page.getByRole("option", { name: /^Profile/ }).click();
  await page.waitForURL("**/profile");
});

test("admin gaps 2. the sidebar Users entry and the old settings tab open /admin/users; sort by enabled and department; the password is asked twice (#8, #22)", async ({ page }) => {
  const roles = await call<Role[]>(page, "GET", "/roles");
  const teacher = roles.find((r) => r.code === "TEACHER") ?? roles[0]!;
  const deps = await call<{ id: number; name: string }[]>(page, "GET", "/departments");
  // a: disabled, no department; b: enabled, with a department
  await call(page, "POST", "/users", { username: SA, email: `${SA}@uni.edu.tr`, displayname: "E2E A", role_id: teacher.id, is_active: false, password: "Parola-2026!" });
  await call(page, "POST", "/users", { username: SB, email: `${SB}@uni.edu.tr`, displayname: "E2E B", role_id: teacher.id, department_id: deps[0]?.id ?? null, password: "Parola-2026!" });

  await page.goto("/bookings");
  // ia-simplify §3.1: Kullanıcılar is a child of the Kurulum hub (open once the hub or a child is the page)
  await page.getByTestId("nav-hub-setup").filter({ visible: true }).first().click();
  await page.getByTestId("nav-child-admin-users").filter({ visible: true }).first().click();
  await page.waitForURL("**/admin/users");
  await page.goto("/settings?tab=users");
  await page.waitForURL("**/admin/users");

  await page.getByTestId("users-search").fill(`srt${STAMP}`);
  const order = () => page.locator("[data-testid=users-table] tbody tr[data-username]").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-username")));
  await expect.poll(order).toEqual([SA, SB]);
  await page.getByTestId("users-sort").selectOption("-enabled,username");
  await expect.poll(order).toEqual([SB, SA]);
  if (deps[0]) {
    await page.getByTestId("users-sort").selectOption("department,username");
    await expect.poll(order).toEqual([SA, SB]);
  }

  await page.getByTestId("users-new").click();
  const dialog = page.getByTestId("user-dialog");
  // HX12B-F09: user name and local password sit behind "Gelişmiş"
  await dialog.getByTestId("user-advanced").locator("summary").click();
  await dialog.locator("#u-username").fill(`e2e.c.${STAMP}`);
  await dialog.locator("#u-role").selectOption(`id:${teacher.id}`);
  await dialog.locator("#u-password").fill("Parola-2026!");
  await dialog.getByTestId("user-password-confirm").fill("Parola-2027!");
  await expect(dialog.getByText("The two passwords do not match.").first()).toBeVisible();
  await shot(page, "02-user-password-confirm");
  await dialog.getByTestId("user-save").click();
  await expect(dialog).toBeVisible();
  await dialog.getByTestId("user-password-confirm").fill("Parola-2026!");
  await dialog.getByTestId("user-save").click();
  await expect(dialog).toBeHidden();
  const found = await call<UserPage>(page, "GET", `/users/search?q=e2e.c.${STAMP}`);
  expect(found.items.map((u) => u.username)).toContain(`e2e.c.${STAMP}`);
});

test("admin gaps 3. a session is created and edited in Admin → Sessions (#3)", async ({ page }) => {
  await page.goto("/admin/sessions");
  await page.getByTestId("session-new").click();
  const dialog = page.getByTestId("session-dialog");
  await dialog.getByTestId("session-name").fill(SESSION.name);
  await dialog.getByTestId("session-code").fill(SESSION.code);
  await fillDate(dialog.getByTestId("session-start"), SESSION.start);
  await fillDate(dialog.getByTestId("session-end"), SESSION.end);
  await shot(page, "03-session-create");
  await dialog.getByTestId("session-save").click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#sess-settings")).toHaveText(SESSION.name);

  await page.getByTestId("session-edit").click();
  await dialog.getByTestId("session-name").fill(`${SESSION.name} (düzenlendi)`);
  await fillDate(dialog.getByTestId("session-end"), "2026-08-21");
  await dialog.getByTestId("session-save").click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#sess-settings")).toHaveText(`${SESSION.name} (düzenlendi)`);
  const terms = await call<{ code: string; name: string; end_date: string }[]>(page, "GET", "/terms");
  const mine = terms.find((x) => x.code === SESSION.code);
  expect(mine?.end_date).toBe("2026-08-21");
  expect(mine?.name).toBe(`${SESSION.name} (düzenlendi)`);
});

test("admin gaps 4. a holiday is edited and shows its duration (#6, #23)", async ({ page }) => {
  await page.goto("/admin/holidays");
  await page.locator("#hol-term").selectOption({ label: `${SESSION.name} (düzenlendi)` });
  await page.locator("#hol-name").fill(`E2E Tatil ${STAMP}`);
  await fillDate(page.locator("#hol-start"), "2026-07-15");
  await fillDate(page.locator("#hol-end"), "2026-07-15");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const row = page.getByTestId("holiday-list").locator("li", { hasText: `E2E Tatil ${STAMP}` });
  await expect(row.getByTestId("holiday-duration")).toHaveText("1 day");
  await row.getByTestId("holiday-edit").click();
  const dialog = page.getByTestId("holiday-dialog");
  await fillDate(dialog.getByTestId("holiday-edit-end"), "2026-07-17");
  await expect(dialog.getByText("3 days")).toBeVisible();
  await dialog.getByTestId("holiday-save").click();
  await expect(dialog).toBeHidden();
  await expect(row.getByTestId("holiday-duration")).toHaveText("3 days");
  await shot(page, "04-holiday-duration");
});

test("admin gaps 5. deleting a session names what goes with it, then deletes it (#3)", async ({ page }) => {
  const sessions = await call<SessionRow[]>(page, "GET", "/booking-admin/sessions");
  const bahar = sessions.find((s) => s.term_id !== undefined && s.name !== `${SESSION.name} (düzenlendi)`)!;
  const usage = await call<{ bookings: number; active_bookings: number; sections: number; runs: number }>(page, "GET", `/terms/${bahar.term_id}/usage`);
  await page.goto("/admin/sessions");
  // a session with timetable data: the counts first, and the confirm stays off until acknowledged (then cancel)
  await page.getByRole("button", { name: new RegExp(`^${bahar.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).first().click();
  await page.getByTestId("session-delete").click();
  const dialog = page.getByTestId("session-delete-dialog");
  await expect(dialog.getByTestId("session-usage-bookings")).toContainText(`${usage.bookings} (${usage.active_bookings} active)`);
  if (usage.bookings + usage.sections + usage.runs > 0) {
    await expect(dialog.getByTestId("session-delete-confirm")).toBeDisabled();
    await expect(dialog.getByTestId("session-delete-ack")).toBeVisible();
  }
  await shot(page, "05-session-delete-counts");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();

  // the e2e session: one holiday, no bookings
  await page.getByRole("button", { name: new RegExp(`^${SESSION.name}`) }).click();
  await page.getByTestId("session-delete").click();
  await expect(dialog.getByTestId("session-usage-bookings")).toContainText("0 (0 active)");
  await expect(dialog.getByTestId("session-usage")).toContainText("Holidays1");
  await dialog.getByTestId("session-delete-confirm").click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: new RegExp(`^${SESSION.name}`) })).toHaveCount(0);
  const terms = await call<{ code: string }[]>(page, "GET", "/terms");
  expect(terms.some((x) => x.code === SESSION.code)).toBe(false);
});

test("admin gaps 6. ⌘K New room creates a room in Admin → Rooms; photo lightbox, access checker link, delete (#4, #15, #25)", async ({ page }) => {
  await page.goto("/admin");
  await openPalette(page);
  await page.getByRole("dialog").getByRole("combobox").fill("New room");
  await page.getByRole("option", { name: /New room/ }).click();
  await page.waitForURL(/\/admin\/rooms\?tab=rooms&new=1/);
  const create = page.getByTestId("room-create-dialog");
  await expect(create).toBeVisible();
  await create.getByTestId("room-new-code").fill(ROOM.code);
  await create.getByTestId("room-new-name").fill(ROOM.name);
  await create.getByTestId("room-new-capacity").fill("24");
  const groups = await create.getByTestId("room-new-group").locator("option").count();
  if (groups > 1) await create.getByTestId("room-new-group").selectOption({ index: 1 });
  await shot(page, "06-room-create");
  // the first room of an unknown block asks before it adds the block (M-46)
  const answered = page.waitForResponse((r) => r.url().endsWith("/rooms") && r.request().method() === "POST");
  await create.getByTestId("room-create").click();
  if ((await answered).status() === 409) {
    await expect(create.getByTestId("room-new-block")).toBeVisible();
    await create.getByTestId("room-create").click();
  }
  await expect(create).toBeHidden();
  await page.getByRole("searchbox", { name: "Search rooms" }).fill(STAMP);
  await expect(page.getByTestId(`room-edit-${ROOM.canonical}`)).toBeVisible();

  const rooms = await call<{ id: number; code: string }[]>(page, "GET", "/room-admin/rooms");
  const room = rooms.find((r) => r.code === ROOM.canonical)!;
  expect(room).toBeTruthy();

  // photo: upload in the edit sheet, then enlarge it
  await page.getByTestId(`room-edit-${ROOM.canonical}`).click();
  await page.locator('input[type=file][accept^="image/"]').setInputFiles({ name: "seminer.png", mimeType: "image/png", buffer: PNG });
  await page.getByTestId("room-photo-enlarge").click();
  await expect(page.getByTestId("room-photo-lightbox")).toBeVisible();
  await expect(page.getByTestId("room-photo-lightbox").locator("img")).toHaveAttribute("src", new RegExp(`/uploads/rooms/${room.id}\\.png`));
  await shot(page, "06-room-photo-lightbox");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("room-photo-lightbox")).toBeHidden();
  await page.keyboard.press("Escape");

  // access checker for this room
  await page.getByTestId(`room-check-access-${ROOM.canonical}`).click();
  await page.waitForURL(`**/admin/access?room=${room.id}`);
  await expect(page.getByTestId("access-room")).toHaveValue(String(room.id));

  // delete
  await page.goto("/admin/rooms?tab=rooms");
  await page.getByRole("searchbox", { name: "Search rooms" }).fill(STAMP);
  await page.getByTestId(`room-delete-${ROOM.canonical}`).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByTestId(`room-edit-${ROOM.canonical}`)).toHaveCount(0);
  const after = await call<{ code: string }[]>(page, "GET", "/room-admin/rooms");
  expect(after.some((r) => r.code === ROOM.canonical)).toBe(false);
});

test("admin gaps 7. the access checker opens from a user row with ?user= (#15)", async ({ page }) => {
  const found = await call<UserPage>(page, "GET", `/users/search?q=${SB}`);
  const id = found.items[0]!.id;
  await page.goto("/admin/users");
  await page.getByTestId("users-search").fill(SB);
  await page.getByRole("button", { name: `Actions for ${SB}` }).click();
  await page.getByTestId(`user-check-access-${id}`).click();
  await page.waitForURL(`**/admin/access?user=${id}`);
  await expect(page.getByTestId("access-user")).toHaveValue(String(id));
  await page.getByTestId("access-room").selectOption({ index: 1 });
  await expect(page.getByTestId("access-result")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/admin/access\\?user=${id}&room=\\d+`));
  await shot(page, "07-access-from-user");
});

test("admin gaps 8. the role editor lists the role's users and links to them (#16)", async ({ page }) => {
  const roles = await call<Role[]>(page, "GET", "/roles");
  const teacher = roles.find((r) => r.code === "TEACHER") ?? roles[0]!;
  await page.goto("/admin/roles");
  await page.getByRole("button", { name: new RegExp(`^${teacher.name}`) }).click();
  const box = page.getByTestId("role-users");
  await expect(box).toBeVisible();
  await expect(box.getByRole("heading")).toHaveText(/^Users \(\d+\)$/);
  await shot(page, "08-role-users");
  await box.getByTestId("role-users-all").click();
  await page.waitForURL(`**/admin/users?role=${teacher.id}`);
  await expect(page.getByTestId("users-role-filter")).toHaveValue(String(teacher.id));
  await page.getByTestId("users-search").fill(SB);
  await expect(page.locator(`[data-username="${SB}"]`)).toBeVisible();
});

test("admin gaps 9. a schedule description is saved; a period is added and removed (#19, S-19)", async ({ page }) => {
  // its own schedule, so the step never depends on (or changes) the schedules other specs use
  const name = `E2E ${STAMP}`.slice(0, 32);
  await page.goto("/admin/schedules");
  await expect(async () => {
    await page.getByPlaceholder("New schedule name").fill(name);
    await expect(page.getByRole("button", { name: "Create schedule" })).toBeEnabled({ timeout: 1_000 });
  }).toPass();
  await page.getByRole("button", { name: "Create schedule" }).click();
  await expect(page.locator("#sch-name")).toHaveValue(name);
  const desc = page.getByTestId("schedule-description");
  // a fill before hydration is reset by React; retry until the form holds it (Save enables)
  await expect(async () => {
    await desc.fill(`E2E açıklama ${STAMP}`);
    await expect(page.getByTestId("schedule-save")).toBeEnabled({ timeout: 1_000 });
  }).toPass();
  await page.getByTestId("schedule-save").click();
  await expect(page.getByRole("button", { name: new RegExp(`^${name}`) })).toContainText(`E2E açıklama ${STAMP}`);
  await page.reload();
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByTestId("schedule-description")).toHaveValue(`E2E açıklama ${STAMP}`);
  // a period (CRBS Periods: name, start/end time, days, bookable), then remove it again
  const per = `E${STAMP.slice(-5)}`;
  await page.locator("#per-name").fill(per);
  await page.locator("#per-start").fill("21.00");
  await page.locator("#per-end").fill("21.40");
  await page.locator("section[aria-labelledby=per-add]").getByRole("button").last().click();
  await expect(page.getByRole("switch", { name: new RegExp(per) })).toBeVisible();
  await page.getByRole("button", { name: `Delete ${per}` }).click();
  await expect(page.getByRole("switch", { name: new RegExp(per) })).toHaveCount(0);
  await page.getByRole("button", { name: "Delete", exact: true }).first().click();
  // the confirmation is an alertdialog (T-R2-02, admin/kit.tsx ConfirmDialog)
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("button", { name: new RegExp(`^${name}`) })).toHaveCount(0);
});

test("admin gaps 10. maintenance mode shows a banner on every page; Admin links the CSV export (#13, #14)", async ({ page }) => {
  try {
    await page.goto("/admin/settings");
    const toggle = page.getByTestId("org-maintenance");
    if ((await toggle.getAttribute("aria-checked")) !== "true") await toggle.click();
    await page.getByRole("textbox", { name: "Maintenance message" }).fill(`E2E bakım ${STAMP}`);
    await page.getByTestId("org-save").click();
    await expect.poll(async () => (await call<{ maintenance_mode: boolean }>(page, "GET", "/org/public")).maintenance_mode).toBe(true);
    for (const path of ["/admin", "/my-bookings", "/profile"]) {
      await page.goto(path);
      await expect(page.getByTestId("shell-maintenance")).toContainText(`E2E bakım ${STAMP}`);
    }
    await shot(page, "10-maintenance-banner");
    await page.goto("/bookings");
    await expect(page.getByTestId("shell-maintenance")).toHaveCount(0);
  } finally {
    await call(page, "PUT", "/org/settings", { maintenance_mode: false });
  }
  await page.goto("/admin");
  await expect(page.getByTestId("shell-maintenance")).toHaveCount(0);
  await page.getByTestId("admin-advanced").locator("summary").click();
  await page.getByTestId("admin-export").click();
  await page.waitForURL("**/my-bookings#export-title");
  await expect(page.locator("#export-title")).toBeVisible();
});

test("admin gaps 11. departments: create, edit and delete (S-16)", async ({ page }) => {
  const name = `E2E Bölüm ${STAMP}`;
  await page.goto("/admin/departments");
  await page.getByRole("button", { name: "New department" }).click();
  await page.locator("#dep-name").fill(name);
  await page.getByRole("button", { name: "Save" }).click();
  const row = page.getByRole("row", { name: new RegExp(name) });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: `Edit ${name}` }).click();
  await page.locator("#dep-desc").fill("Uçtan uca test");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(row).toContainText("Uçtan uca test");
  await row.getByRole("button", { name: `Actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(row).toHaveCount(0);
});

test("admin gaps 12. timetable weeks: add one with a colour and delete it (S-20)", async ({ page }) => {
  const name = `E2E ${STAMP}`.slice(0, 20);
  await page.goto("/admin/weeks");
  await page.getByPlaceholder("e.g. A Haftası").last().fill(name);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText(name, { exact: true })).toBeVisible();
  const weeks = await call<{ id: number; name: string; bgcol: string }[]>(page, "GET", "/booking-admin/weeks");
  expect(weeks.find((w) => w.name === name)?.bgcol).toMatch(/^#?[0-9a-fA-F]{6}$/);
  await page.getByRole("button", { name: `Delete ${name}` }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText(name, { exact: true })).toHaveCount(0);
});

test("admin gaps 13. organisation settings: a translation override reaches the shell, then is removed (S-21, S-24)", async ({ page }) => {
  const text = `Hesabım ${STAMP}`;
  await page.goto("/admin/settings");
  await expect(page.getByTestId("org-name")).toBeVisible();
  const section = page.locator("section[aria-labelledby=org-tr]");
  await section.getByRole("combobox", { name: "Language" }).selectOption("en");
  await section.getByRole("textbox", { name: "Set" }).fill("crbs");
  await section.getByRole("textbox", { name: "Key" }).fill("nav.profile");
  await section.getByRole("textbox", { name: "Text" }).fill(text);
  await section.getByRole("button", { name: "Add" }).click();
  await expect(section.getByRole("textbox", { name: "crbs.nav.profile" })).toHaveValue(text);
  try {
    await page.reload();
    await openUserMenu(page);
    await expect(page.getByTestId("user-menu-profile")).toHaveText(text);
    await page.keyboard.press("Escape");
  } finally {
    await page.goto("/admin/settings");
    const s2 = page.locator("section[aria-labelledby=org-tr]");
    await s2.getByRole("combobox", { name: "Language" }).selectOption("en");
    await s2.locator("li", { hasText: "crbs.nav.profile" }).getByRole("button", { name: "Delete" }).click();
    await expect(s2.getByRole("textbox", { name: "crbs.nav.profile" })).toHaveCount(0);
  }
});

test("admin gaps 14. LDAP settings save and read back; e-mail settings show the outbox (S-22, S-23)", async ({ page }) => {
  const before = await call<{ port: number | null }>(page, "GET", "/org/auth/ldap");
  try {
    await page.goto("/admin/authentication");
    await page.locator("#ldap-port").fill("3389");
    await page.getByRole("button", { name: "Save" }).first().click();
    await expect.poll(async () => (await call<{ port: number | null }>(page, "GET", "/org/auth/ldap")).port).toBe(3389);
  } finally {
    await call(page, "PUT", "/org/auth/ldap", { port: before.port ?? 389 });
  }
  // the connection test answers in words (no directory in the e2e stack: refused or unreachable, never silence)
  await page.locator("#ldap-tu").fill("e2e.ldap");
  await page.locator("#ldap-tp").fill("Parola-2026!");
  await page.locator("section[aria-labelledby=ldap-test]").getByRole("button", { name: "Test" }).click();
  await expect(page.locator("section[aria-labelledby=ldap-test]").getByRole("alert")).toBeVisible({ timeout: 45_000 });
  // e-mail settings (W3-MAIL): the guided SMTP setup opens first (its Connection step holds the server), the
  // outbox is the panel's third section
  await page.goto("/admin/email");
  await expect(page.getByTestId("mail-status")).toBeVisible();
  await page.getByTestId("mail-step-connection").click();
  await expect(page.getByLabel("Server", { exact: true })).toBeVisible();
  await pickSegment(page, "Outbox", page.getByTestId("email-settings-panel"));
  await expect(page.locator("#outbox")).toBeVisible();
});

test("admin gaps 15. the login page shows the organisation's logo, name and login message; What's new opens from the header (S-02)", async ({ page }) => {
  test.setTimeout(150_000); // settings round trips, a sign-out and a sign-in
  const before = await call<{ name: string | null; login_message_enabled: boolean; login_message_text: string | null; logo_url: string | null }>(page, "GET", "/org/settings");
  const name = `Acıbadem E2E ${STAMP}`;
  try {
    await page.goto("/admin/settings");
    // the logo upload refreshes the settings (and the form), so it goes first, then the name
    await page.locator('input[type=file][accept^="image/png"]').setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
    await expect.poll(async () => (await call<{ logo_url: string | null }>(page, "GET", "/org/settings")).logo_url).toBeTruthy();
    await page.reload();
    await page.getByTestId("org-name").fill(name);
    await page.getByTestId("org-save").click();
    await expect.poll(async () => (await call<{ name: string | null }>(page, "GET", "/org/settings")).name).toBe(name);
    await call(page, "PUT", "/org/settings", { login_message_enabled: true, login_message_text: `Personel hesabınızla girin (${STAMP}).` });

    // What's new (CRBS Dashboard::changelog_status) from the header
    await page.goto("/admin");
    await page.getByTestId("whats-new").filter({ visible: true }).first().click();
    await expect(page.getByRole("dialog").getByText("What's new", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");

    await openUserMenu(page);
    await page.getByTestId("logout").click();
    // sign-in.md §6.2: signing out lands on /login?reason=signed_out ("Çıkış yaptınız.")
    await page.waitForURL(/\/login(\?|$)/);
    // §4.1: the university's logo leads the brand row; its name moves into the subtitle
    await expect(page.getByTestId("signin-subtitle")).toContainText(name);
    // the e2e stack has no nginx in front, so /uploads/rooms/* (backend StaticFiles in production) is not served here
    await expect(page.getByTestId("signin-org-logo")).toHaveAttribute("src", /\/uploads\/rooms\/org-logo\./);
    await expect(page.getByTestId("login-message")).toContainText(`Personel hesabınızla girin (${STAMP}).`);
    await expect(page.getByTestId("forgot-password")).toHaveAttribute("href", "/reset-password");
    // login-navbar-2026-10: the running version is not on the public sign-in screen any more; the signed-in account
    // menu names it (test 1 above: "Version <health.version>")
    await expect(page.getByTestId("app-version")).toHaveCount(0);
    await shot(page, "15-login-brand");
  } finally {
    await signIn(page);
    await call(page, "PUT", "/org/settings", { name: before.name, login_message_enabled: before.login_message_enabled, login_message_text: before.login_message_text });
    if (!before.logo_url) await call(page, "DELETE", "/org/logo");
  }
});

test("admin gaps 16. room groups with members, a custom field and a room access entry (S-17)", async ({ page }) => {
  test.setTimeout(150_000);
  const code = `Z ${100 + ((ROOM_NO + 7) % 900)}`;
  const room = await call<{ id: number; code: string; display_name: string }>(page, "POST", "/rooms", { create_building: true, code, display_name: `E2E Grup Odası ${STAMP}`, capacity: 12 });
  const group = `E2E Grup ${STAMP}`.slice(0, 32);
  const field = `E2E Alan ${STAMP}`;
  try {
    await page.goto("/admin/rooms?tab=groups");
    await page.getByRole("button", { name: "New group" }).click();
    await page.locator("#grp-name").fill(group);
    await page.locator("#grp-q").fill(`Grup Odası ${STAMP}`);
    await page.getByRole("dialog").getByRole("checkbox").first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(group, { exact: true })).toBeVisible();
    const groups = await call<{ id: number; name: string; room_ids: number[] }[]>(page, "GET", "/room-admin/groups");
    expect(groups.find((g) => g.name === group)?.room_ids).toEqual([room.id]);

    await page.getByRole("tab", { name: "Custom fields" }).click();
    await page.getByRole("button", { name: "New field" }).click();
    await page.locator("#fld-name").fill(field);
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("row", { name: new RegExp(field) })).toBeVisible();

    await page.getByRole("tab", { name: "Access" }).click();
    await page.locator("#acl-entity").selectOption(`room:${room.id}`);
    await page.locator("#acl-ctx").selectOption("role");
    await expect(page.locator("select#acl-ctx-id")).toBeVisible();
    await page.locator("select#acl-ctx-id").selectOption({ index: 1 });
    await page.locator("section[aria-labelledby=acl-add]").getByRole("checkbox").first().click();
    await page.getByTestId("acl-add").click();
    await expect(page.getByTestId("acl-list").locator("li")).toHaveCount(1);
    await shot(page, "16-room-acl");
    await page.getByTestId("acl-list").getByRole("button", { name: "Remove entry" }).first().click();
    await expect(page.getByTestId("acl-list").locator("li")).toHaveCount(0);

    await page.getByRole("tab", { name: "Custom fields" }).click();
    await page.getByRole("button", { name: `Delete ${field}` }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByRole("row", { name: new RegExp(field) })).toHaveCount(0);
  } finally {
    const groups = await call<{ id: number; name: string }[]>(page, "GET", "/room-admin/groups");
    for (const g of groups.filter((x) => x.name === group)) await call(page, "DELETE", `/room-admin/groups/${g.id}`);
    await call(page, "DELETE", `/rooms/${room.id}`);
  }
});

test("admin gaps 17. a session's booking settings, schedule per room group and timetable-week calendar (S-18)", async ({ page }) => {
  test.setTimeout(150_000);
  const term = await call<{ id: number; name: string }>(page, "POST", "/terms", { code: `E2E-CAL-${STAMP}`.toUpperCase().slice(0, 32), name: `E2E Takvim ${STAMP}`, start_date: "2026-07-06", end_date: "2026-07-17", week_count: 2 });
  const week = await call<{ id: number; name: string }>(page, "POST", "/booking-admin/weeks", { name: `E2E H ${STAMP}`.slice(0, 20), bgcol: "#2563eb" });
  const room = await call<{ id: number }>(page, "POST", "/rooms", { create_building: true, code: `Z ${100 + ((ROOM_NO + 13) % 900)}`, display_name: `E2E Takvim Odası ${STAMP}`, capacity: 10 });
  const group = await call<{ id: number; name: string }>(page, "POST", "/room-admin/groups", { name: `E2E Takvim ${STAMP}`.slice(0, 32), room_ids: [room.id] });
  const schedules = await call<{ id: number; name: string }[]>(page, "GET", "/booking-admin/schedules");
  const ownSchedule = !schedules[0];
  const schedule = schedules[0] ?? (await call<{ id: number; name: string }>(page, "POST", "/booking-admin/schedules", { name: `E2E T ${STAMP}`.slice(0, 32) }));
  try {
    await page.goto("/admin/sessions");
    await page.getByRole("button", { name: new RegExp(`^${term.name}`) }).click();
    await expect(page.locator("#sess-settings")).toHaveText(term.name);
    const selectable = page.getByTestId("session-selectable");
    const wasOn = (await selectable.getAttribute("aria-checked")) === "true";
    await selectable.click();
    await expect(selectable).toHaveAttribute("aria-checked", wasOn ? "false" : "true");
    await page.locator(`#ts-${group.id}`).selectOption(String(schedule.id));
    await expect.poll(async () => (await call<{ room_group_id: number; schedule_id: number | null }[]>(page, "GET", `/booking-admin/sessions/${term.id}/schedules`)).find((g) => g.room_group_id === group.id)?.schedule_id).toBe(schedule.id);

    await page.getByRole("radio", { name: week.name }).click();
    await page.locator('[data-paint-day="2026-07-08"]').click();
    await page.getByTestId("painter-save").click();
    await expect
      .poll(async () => (await call<{ dates: { date: string; timetable_week_id: number | null }[] }>(page, "GET", `/booking-admin/sessions/${term.id}/dates`)).dates.find((d) => d.date === "2026-07-08")?.timetable_week_id)
      .toBe(week.id);
    await shot(page, "17-session-calendar");
  } finally {
    await call(page, "DELETE", `/terms/${term.id}`);
    await call(page, "DELETE", `/room-admin/groups/${group.id}`);
    await call(page, "DELETE", `/rooms/${room.id}`);
    await call(page, "DELETE", `/booking-admin/weeks/${week.id}`);
    if (ownSchedule) await call(page, "DELETE", `/booking-admin/schedules/${schedule.id}`);
  }
});
