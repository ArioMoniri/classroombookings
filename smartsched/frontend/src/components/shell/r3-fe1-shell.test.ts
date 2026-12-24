/**
 * FLT R3 #57: Derslikler for `room.view` holders. The backend lets a staff user read GET /rooms, /rooms/{id} and
 * /buildings (PR #53, RoomsPublicReader); the nav gate and PLANNING_ROUTES still wanted planning.view, so /rooms
 * rendered "Bu sayfaya erişiminiz yok" and no row listed it. Recommended option: a read-only Derslikler under the
 * academician's Rezervasyon hub (desktop) and in the phone drawer; planners keep it under Veri.
 */
import { describe, expect, it } from "vitest";
import { translate } from "@/lib/i18n";
import { planningRequirement, visibleNavGroups, visibleNavItems } from "./nav-config";
import { tabsFor } from "./tab-bar";

const can = (perms: readonly string[]) => (p: string | readonly string[] | undefined) => !p || (typeof p === "string" ? [p] : p).some((x) => perms.includes(x));
const STAFF = ["room.view", "book_single.create"];
const ACADEMICIAN = ["book_single.create", "book_recur.create", "room.view"];
const USERS_ADMIN = ["setup.users"];
const PLANNER = ["planning.view", "planning.edit", "book_single.create", "room.view"];

describe("#57 Derslikler for room.view", () => {
  it("a staff user with room.view gets /rooms under Rezervasyon; a role without room.view does not", () => {
    const groups = visibleNavGroups(can(STAFF));
    const bookings = groups.find((g) => g.hub.id === "bookings");
    expect(bookings?.children.map((c) => c.href)).toContain("/rooms");
    expect(visibleNavItems(can(ACADEMICIAN)).map((i) => i.href)).toContain("/rooms");
    expect(visibleNavItems(can(USERS_ADMIN)).map((i) => i.href)).not.toContain("/rooms");
  });
  it("planners keep Derslikler under Veri, once", () => {
    const items = visibleNavItems(can(PLANNER));
    expect(items.filter((i) => i.href === "/rooms")).toHaveLength(1);
    expect(visibleNavGroups(can(PLANNER)).find((g) => g.hub.id === "data")?.children.map((c) => c.href)).toContain("/rooms");
  });
  it("the shell's route gate accepts room.view for /rooms and /rooms/{id}", () => {
    for (const path of ["/rooms", "/rooms/12"]) {
      const need = planningRequirement(path);
      expect(can(STAFF)(need), path).toBe(true);
      expect(can(USERS_ADMIN)(need), path).toBe(false);
    }
  });
  it("phone: the 5-tab bar is unchanged (#48); Derslikler is a drawer row, labelled in both languages", () => {
    expect(tabsFor(can(ACADEMICIAN)).map((t) => t.href)).toEqual(["/reserve", "/moderation/me", "/my-classes", "/find-room"]);
    const row = visibleNavItems(can(ACADEMICIAN)).find((i) => i.href === "/rooms")!;
    expect(translate("tr", row.labelKey)).toBe("Derslikler");
    expect(translate("en", row.labelKey)).toBe("Rooms");
    // no role sees one label twice
    const labels = visibleNavItems(can(ACADEMICIAN)).map((i) => translate("tr", i.labelKey));
    expect(new Set(labels).size).toBe(labels.length);
  });
});
