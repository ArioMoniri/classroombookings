"use client";
/**
 * Permission helpers over `GET /auth/me` → `permissions[]` (CRBS 2.15 model, docs/CRBS_PARITY.md §1).
 *
 * Never branch on the role code: roles are permission sets an administrator edits (custom roles exist, and
 * `users.role` is `CUSTOM` / `NONE` for them). Room-specific rights (ACL entries on a room or room group)
 * are only known per slot from the booking grid (`allow_single` / `allow_recur`), so the helpers here
 * answer the role-level question, exactly like CRBS `has_permission(p)` without a room id.
 */
import { useCrbsMe } from "@/lib/api/crbs";
import type { MessageKey } from "@/lib/i18n";

export type PermissionName = string;
/** one permission, an any-of list, or `null` = any signed-in user */
export type PermissionRequirement = PermissionName | readonly PermissionName[] | null | undefined;

export const SETUP_PERMISSIONS = [
  "setup.authentication",
  "setup.departments",
  "setup.roles",
  "setup.rooms",
  "setup.rooms_acl",
  "setup.schedules",
  "setup.sessions",
  "setup.settings",
  "setup.timetable_weeks",
  "setup.users",
] as const;

export const PLANNING_PERMISSIONS = ["planning.view", "planning.edit", "planning.admin"] as const;

/** `true` when `perms` satisfies the requirement (any-of; `null` / `undefined` = no requirement). */
export function hasPermission(perms: readonly string[] | undefined | null, need: PermissionRequirement): boolean {
  if (need === null || need === undefined) return true;
  if (!perms) return false;
  const list = typeof need === "string" ? [need] : need;
  if (list.length === 0) return true;
  return list.some((p) => perms.includes(p));
}

/** `true` when every listed permission is held. */
export function hasAllPermissions(perms: readonly string[] | undefined | null, need: readonly string[]): boolean {
  if (!perms) return need.length === 0;
  return need.every((p) => perms.includes(p));
}

export function hasAnySetup(perms: readonly string[] | undefined | null): boolean {
  return hasPermission(perms, SETUP_PERMISSIONS);
}

export function hasPlanning(perms: readonly string[] | undefined | null): boolean {
  return hasPermission(perms, PLANNING_PERMISSIONS);
}

/** Role-level booking capabilities (CRBS checks without a room). Per-room rights come from the grid. */
export interface BookingCapabilities {
  single: boolean;
  recurring: boolean;
  setUser: { single: boolean; recurring: boolean };
  setDepartment: { single: boolean; recurring: boolean };
  editOthers: boolean;
  cancelOthers: boolean;
  exportBookings: boolean;
  bypassMaintenance: boolean;
  viewAllSessions: boolean;
}

export function bookingCapabilities(perms: readonly string[] | undefined | null): BookingCapabilities {
  const p = (name: string) => hasPermission(perms, name);
  return {
    single: p("book_single.create"),
    recurring: p("book_recur.create"),
    setUser: { single: p("book_single.set_user"), recurring: p("book_recur.set_user") },
    setDepartment: { single: p("book_single.set_department"), recurring: p("book_recur.set_department") },
    editOthers: hasPermission(perms, ["book_single.edit_other_booking", "book_recur.edit_other_booking"]),
    cancelOthers: hasPermission(perms, ["book_single.cancel_other_booking", "book_recur.cancel_other_booking"]),
    exportBookings: p("system.export_bookings"),
    bypassMaintenance: p("system.bypass_maintenance_mode"),
    viewAllSessions: p("system.view_all_sessions"),
  };
}

/* ------------------------------------------------------------------ no escalation (role grants) */

/**
 * Mirrors the backend (`bookings_perms.may_grant_role` / `may_manage_user`, `roles._no_escalation`; user
 * decision 2026-10-08): nobody grants a role, manages an account, or creates, edits or deletes a role unless
 * they hold every permission involved; a privileged role (Administrator, or any role holding setup.roles)
 * also needs setup.roles. Administrator holds everything and is unaffected. The backend decides; this only
 * disables what would be refused and names what is missing.
 */
export const GRANT_GUARD = "setup.roles";

export interface RoleLike {
  code?: string | null;
  /** known to people who can list roles (setup.roles); otherwise only the seeded code is known */
  permissions?: readonly string[] | null;
}

export function isPrivilegedRole(role: RoleLike | null | undefined): boolean {
  if (!role) return false;
  return role.code === "ADMIN" || !!role.permissions?.includes(GRANT_GUARD);
}

/** Names in `need` that `perms` does not hold, sorted (the backend lists them in the same order). */
export function missingPermissions(perms: readonly string[] | undefined | null, need: readonly string[] | Iterable<string>): string[] {
  const held = new Set(perms ?? []);
  return [...new Set(need)].filter((p) => !held.has(p)).sort();
}

export interface GrantCheck {
  allowed: boolean;
  missing: string[];
}

/** May `perms` give `role` to someone? Unknown permission sets are only checked for the privileged guard. */
export function roleGrantCheck(perms: readonly string[] | undefined | null, role: RoleLike | null | undefined): GrantCheck {
  if (!role) return { allowed: true, missing: [] };
  const need = [...(role.permissions ?? [])];
  if (isPrivilegedRole(role)) need.push(GRANT_GUARD);
  const missing = missingPermissions(perms, need);
  return { allowed: missing.length === 0, missing };
}

export function canGrantRole(perms: readonly string[] | undefined | null, role: RoleLike | null | undefined): boolean {
  return roleGrantCheck(perms, role).allowed;
}

/** Edit, reset, delete or change the limits of `target` (own account always; `target.role` is the user row's code). */
export function canManageAccount(
  perms: readonly string[] | undefined | null,
  meId: number | undefined,
  target: { id: number; role?: string | null; role_permissions?: readonly string[] | null },
): boolean {
  if (meId !== undefined && target.id === meId) return true;
  return canGrantRole(perms, { code: target.role, permissions: target.role_permissions });
}

/** Role editor: a role whose permissions exceed the editor's own is read-only and cannot be deleted. */
export function roleEditCheck(perms: readonly string[] | undefined | null, role: RoleLike | null | undefined): GrantCheck {
  const missing = missingPermissions(perms, role?.permissions ?? []);
  return { allowed: missing.length === 0, missing };
}

/* --------------------------------------------------------------------------------- admin sections */

export type AdminSectionId =
  | "users"
  | "roles"
  | "departments"
  | "rooms"
  | "access"
  | "sessions"
  | "holidays"
  | "schedules"
  | "weeks"
  | "conflicts"
  | "settings"
  | "authentication"
  | "email"
  | "ai"
  | "ops"
  | "catalog"
  | "welcome"
  | "planning"
  | "integrations";

/**
 * The six Kurulum sections (docs/design/v3/ia-simplify-2026-12.md §3.3): the /admin index lists the pages under
 * them, the section rail on every /admin page lists its siblings. Order = the order on the index.
 */
export type AdminGroupId = "people" | "rooms" | "calendar" | "planning" | "organisation" | "system";
export const ADMIN_GROUPS: readonly AdminGroupId[] = ["people", "rooms", "calendar", "planning", "organisation", "system"];

/** A card on a setup page reachable as `href#id` (the setup search and ⌘K list them; lane C fills them). */
export interface AdminCardAnchor {
  id: string;
  labelKey: MessageKey;
}

export interface AdminSection {
  id: AdminSectionId;
  href: `/admin/${string}`;
  labelKey: MessageKey;
  descriptionKey: MessageKey;
  permission: readonly PermissionName[];
  /** the Kurulum section on the /admin index and in the section rail */
  group: AdminGroupId;
  /** search words beyond the title and the description (TR and EN, matched diacritics-insensitively) */
  keywords?: readonly string[];
  cardAnchors?: readonly AdminCardAnchor[];
}

/** The CRBS setup menu (`Menu_model::setup_menu`), one entry per screen, with the permission that guards it. */
export const ADMIN_SECTIONS: readonly AdminSection[] = [
  { id: "users", href: "/admin/users", labelKey: "crbs.admin.users.title", descriptionKey: "crbs.admin.users.lead", permission: ["setup.users"], group: "people", keywords: ["kullanıcı", "hesap", "davet", "şifre", "parola", "user", "account", "invite", "password", "2fa"] },
  { id: "roles", href: "/admin/roles", labelKey: "crbs.admin.roles.title", descriptionKey: "crbs.admin.roles.lead", permission: ["setup.roles"], group: "people", keywords: ["rol", "izin", "yetki", "role", "permission"] },
  { id: "departments", href: "/admin/departments", labelKey: "crbs.admin.departments.title", descriptionKey: "crbs.admin.departments.lead", permission: ["setup.departments"], group: "people", keywords: ["bölüm", "fakülte", "birim", "department", "faculty"] },
  { id: "access", href: "/admin/access", labelKey: "crbs.admin.access.title", descriptionKey: "crbs.admin.access.lead", permission: ["setup.rooms_acl", "setup.users"], group: "people", keywords: ["erişim", "acl", "kim rezerve edebilir", "access", "who can book"] },
  { id: "authentication", href: "/admin/authentication", labelKey: "crbs.admin.ldap.title", descriptionKey: "crbs.admin.ldap.lead", permission: ["setup.authentication"], group: "people", keywords: ["ldap", "oturum", "giriş", "microsoft", "sso", "entra", "2fa", "passkey", "sign-in", "login"] },
  { id: "rooms", href: "/admin/rooms", labelKey: "crbs.admin.rooms.title", descriptionKey: "crbs.admin.rooms.lead", permission: ["setup.rooms", "setup.rooms_acl"], group: "rooms", keywords: ["salon", "derslik", "oda", "grup", "bina", "room", "building", "group"] },
  // planners: bookings the newly published timetable overlaps (GET /bookings/conflicts, planning.view)
  { id: "conflicts", href: "/admin/conflicts", labelKey: "crbs.admin.conflicts.title", descriptionKey: "crbs.admin.conflicts.lead", permission: ["planning.view"], group: "rooms", keywords: ["çakışma", "çatışma", "conflict", "overlap"] },
  { id: "sessions", href: "/admin/sessions", labelKey: "crbs.admin.sessions.title", descriptionKey: "crbs.admin.sessions.lead", permission: ["setup.sessions"], group: "calendar", keywords: ["dönem", "yarıyıl", "akademik yıl", "session", "term", "semester"] },
  { id: "holidays", href: "/admin/holidays", labelKey: "crbs.admin.holidays.title", descriptionKey: "crbs.admin.holidays.lead", permission: ["setup.sessions"], group: "calendar", keywords: ["tatil", "bayram", "resmi", "kapalı", "holiday", "closure"] },
  { id: "schedules", href: "/admin/schedules", labelKey: "crbs.admin.schedules.title", descriptionKey: "crbs.admin.schedules.lead", permission: ["setup.schedules"], group: "calendar", keywords: ["ders saati", "periyot", "zil", "gösterim", "period", "slot", "bell", "schedule"] },
  // AS20-F09: planners reach the page for the season profile drafts; the week editors stay behind setup.timetable_weeks
  { id: "weeks", href: "/admin/weeks", labelKey: "crbs.admin.weeks.title", descriptionKey: "crbs.admin.weeks.lead", permission: ["setup.timetable_weeks", "planning.edit"], group: "calendar", keywords: ["hafta", "sezon", "week", "season"] },
  // IA lane C (docs/design/v3/ia-simplify-2026-12.md §3.3): Planlama ayarları hosts the former Ayarlar › Çözücü, Ders
  // saatleri (görünüm), Öğrenme belleği and İçe aktarma cards; the backend guards (PUT /settings) take planning.admin
  // or setup.settings. Lane B's "planning" section; the card anchors are the ids in components/settings/settings-index.ts.
  { id: "planning", href: "/admin/planning", labelKey: "admin.planning.title", descriptionKey: "admin.planning.lead", permission: ["planning.admin", "setup.settings"], group: "planning", keywords: ["planlama", "çözücü", "ders saati", "öğrenme", "içe aktarma", "sığmayan", "planning", "solver", "slot display", "learning", "import", "relaxation"], cardAnchors: [{ id: "solver", labelKey: "settings.solver" }, { id: "relaxation", labelKey: "admin.planning.relaxation" }, { id: "slot-display", labelKey: "slotDisplay.title" }, { id: "learning", labelKey: "learning.memory.title" }, { id: "import", labelKey: "settings.importHosts.title" }] },
  // RF-05: Katalog (instructors, courses, programmes, faculties, sections of the imported workbooks); planning.view
  // reads, planning.edit writes (backend catalog_admin.py)
  { id: "catalog", href: "/admin/catalog", labelKey: "catalog.title", descriptionKey: "catalog.lead", permission: ["planning.view"], group: "planning", keywords: ["katalog", "ders", "öğretim üyesi", "program", "catalogue", "course", "instructor", "programme"] },
  { id: "settings", href: "/admin/settings", labelKey: "crbs.admin.settings.title", descriptionKey: "crbs.admin.settings.lead", permission: ["setup.settings"], group: "organisation", keywords: ["kurum", "ad", "logo", "bakım", "dil", "saat dilimi", "organisation", "name", "maintenance", "language", "timezone"] },
  { id: "email", href: "/admin/email", labelKey: "crbs.admin.email.title", descriptionKey: "crbs.admin.email.lead", permission: ["setup.settings"], group: "organisation", keywords: ["e-posta", "eposta", "smtp", "bildirim", "kanal", "hatırlatma", "mail", "notification", "channel", "reminder"] },
  // WG-08: Yönetim › Karşılama rehberi (the welcome guide's switches, texts and completion rates)
  { id: "welcome", href: "/admin/welcome", labelKey: "welcome.admin.nav", descriptionKey: "welcome.admin.lead", permission: ["setup.settings", "planning.admin"], group: "organisation", keywords: ["karşılama", "rehber", "tur", "welcome", "guide", "tour"] },
  // wave 3: the backend guards (ai_admin.AIAdmin, ops.OpsAdmin) take planning.admin or setup.settings, so a planning
  // administrator without setup rights reaches these two screens and no other setup section
  { id: "ai", href: "/admin/ai", labelKey: "aiAdmin.title", descriptionKey: "aiAdmin.lead", permission: ["planning.admin", "setup.settings"], group: "system", keywords: ["yapay zekâ", "yapay zeka", "ai", "anahtar", "model", "limit", "sohbet", "key", "chat", "policy"], cardAnchors: [{ id: "ai-key", labelKey: "settings.apiKey" }, { id: "ai-model", labelKey: "settings.model" }, { id: "ai-policy", labelKey: "settings.aiPolicy.title" }] },
  // wave 3b W3-HUB: the integrations gallery (identity, e-mail, calendar, channels, webhooks, AI); same guard as the sidebar row
  { id: "integrations", href: "/admin/integrations", labelKey: "integrations.nav", descriptionKey: "integrations.lead", permission: ["setup.settings", "planning.admin"], group: "system", keywords: ["entegrasyon", "takvim", "webhook", "ics", "google", "outlook", "integration", "calendar sync"] },
  { id: "ops", href: "/admin/ops", labelKey: "ops.title", descriptionKey: "ops.lead", permission: ["planning.admin", "setup.settings"], group: "system", keywords: ["operasyon", "kuyruk", "iş", "yedek", "sağlık", "operations", "queue", "job", "backup", "health"] },
];

/** Who may open the /admin index: anyone with at least one setup page (the index shows only theirs). */
export const ADMIN_INDEX_PERMISSIONS: readonly PermissionName[] = [...new Set<PermissionName>([...SETUP_PERMISSIONS, ...ADMIN_SECTIONS.flatMap((s) => s.permission), "audit.view"])];

export function adminSectionsFor(perms: readonly string[] | undefined | null): AdminSection[] {
  return ADMIN_SECTIONS.filter((s) => hasPermission(perms, s.permission));
}

/** Route → requirement for the pages this module owns (`null` = any signed-in user). */
export function routeRequirement(pathname: string): PermissionRequirement {
  if (pathname === "/bookings" || pathname.startsWith("/bookings/") || pathname === "/my-bookings") return null;
  if (pathname === "/admin") return ADMIN_INDEX_PERMISSIONS;
  const section = ADMIN_SECTIONS.find((s) => pathname === s.href || pathname.startsWith(`${s.href}/`));
  if (section) return section.permission;
  if (pathname.startsWith("/admin/")) return SETUP_PERMISSIONS;
  return null;
}

export function canAccessRoute(perms: readonly string[] | undefined | null, pathname: string): boolean {
  return hasPermission(perms, routeRequirement(pathname));
}

/* -------------------------------------------------------------------------------------------- hook */

export interface PermissionsState {
  loading: boolean;
  perms: readonly string[] | undefined;
  can: (need: PermissionRequirement) => boolean;
  canAll: (need: readonly string[]) => boolean;
  userId: number | undefined;
  departmentId: number | null | undefined;
}

export function usePermissions(): PermissionsState {
  const me = useCrbsMe();
  const perms = me.data?.permissions;
  return {
    loading: me.isLoading,
    perms,
    can: (need) => hasPermission(perms, need),
    canAll: (need) => hasAllPermissions(perms, need),
    userId: me.data?.id,
    departmentId: me.data?.department_id,
  };
}
