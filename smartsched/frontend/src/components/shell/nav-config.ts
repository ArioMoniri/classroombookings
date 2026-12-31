import { CalendarDays, FileUp, FolderInput, Inbox, LayoutDashboard, ListChecks, type LucideIcon, PlayCircle, Users, Warehouse } from "lucide-react";
import { BookMarked, CalendarRange, CalendarSearch, ClipboardCheck, ClipboardList, FolderPlus, Settings2, Stamp, UserRound } from "lucide-react";
import { CalendarX2, GitCompareArrows, Grid3x3, UserCheck, Zap } from "lucide-react";
import { Activity } from "lucide-react";
import { Cpu, PieChart } from "lucide-react";
import { CalendarClock, TrendingUp } from "lucide-react";
import { Plug } from "lucide-react";
import { Library } from "lucide-react";
import type { MessageKey } from "@/lib/i18n";
import { SETUP_PERMISSIONS } from "@/lib/permissions";

/**
 * IA simplification (docs/design/v3/ia-simplify-2026-12.md §3, lane A): the sidebar is a tree of at most seven
 * hubs per role; every former row is a hub or a child of one, so no route is lost and the "Daha fazla" fold is gone.
 * The hub opens to its children when it or one of them is the current page (Stripe / Quo pattern).
 */
export interface NavItem {
  href: string;
  labelKey: MessageKey;
  icon: LucideIcon;
  /** vim-style "g <key>" shortcut */
  key?: string;
  badge?: "needsReview" | "running" | "approvals";
  /** the page's own requirement: shown only with any of these permissions (GET /auth/me permissions[]) */
  permission?: string | string[];
  /** hidden for users who hold this permission */
  hideWith?: string;
  /** a role gate on top of `permission`: listed only for holders of this permission (the planners' Rezervasyon hub) */
  only?: string;
  /** a quiet caption printed above this child ("Analiz" before the analytics pages) */
  heading?: MessageKey;
}

export interface NavHub extends NavItem {
  /** the hub's slug (`data-testid="nav-hub-<id>"`) */
  id: string;
  children?: NavItem[];
}

/** A visible hub with its visible children; `items` is the flat list (hub first) for ⌘K, the shortcuts and the tests. */
export interface NavGroup {
  labelKey: MessageKey;
  hub: NavHub;
  children: NavItem[];
  items: NavItem[];
}

type Can = (perm: string | readonly string[] | undefined) => boolean;

const BOOK: string[] = ["book_single.create", "book_recur.create"];

/** W3-SLOT: "Hızlı rezervasyon" (/reserve) for anyone who may book; the academician's hub and home. */
export const QUICK_RESERVE_ITEM: NavItem = { href: "/reserve", labelKey: "quickReserve.title", icon: Zap, permission: "book_single.create" };

// no key of its own: "g b" is the Rezervasyon hub's (the planners' hub is this page)
const CALENDAR_ITEM: NavItem = { href: "/bookings", labelKey: "nav.child.calendar", icon: CalendarRange };
const MY_BOOKINGS_ITEM: NavItem = { href: "/my-bookings", labelKey: "crbs.nav.myBookings", icon: BookMarked, key: "m" };
// T1 (wave 1): POST /rooms/find takes any signed-in user and searches only the rooms they may view: no permission
const FIND_ROOM_ITEM: NavItem = { href: "/find-room", labelKey: "wave1.nav.findRoom", icon: CalendarSearch };
const APPROVALS_ITEM: NavItem = { href: "/approvals", labelKey: "wave1.nav.approvals", icon: Stamp, permission: "approvals.decide", badge: "approvals" };
/** FLT R3 #57: the read-only room catalogue for anyone with room.view (GET /rooms, /buildings take it since PR #53) */
const ROOMS_READ_ITEM: NavItem = { href: "/rooms", labelKey: "nav.rooms", icon: Warehouse, permission: "room.view" };

/** §3.1: the hubs in sidebar order. Role variants of one hub share an `id` and never show together. */
export const NAV_HUBS: NavHub[] = [
  { id: "overview", href: "/dashboard", labelKey: "nav.hub.overview", icon: LayoutDashboard, key: "d", permission: "planning.view" },
  // the planners' Rezervasyon: the bookings grid first, the quick reservation and the approver inbox as children
  {
    id: "bookings",
    href: "/bookings",
    labelKey: "nav.hub.bookings",
    icon: CalendarRange,
    key: "b",
    only: "planning.view",
    badge: "approvals",
    children: [CALENDAR_ITEM, QUICK_RESERVE_ITEM, MY_BOOKINGS_ITEM, FIND_ROOM_ITEM, APPROVALS_ITEM],
  },
  // the academician's Rezervasyon: the quick reservation is the hub and the home (§3.1); someone who cannot book
  // (a users-only admin) gets the hub at its first child, the grid
  {
    id: "bookings",
    href: "/reserve",
    labelKey: "nav.hub.bookings",
    icon: Zap,
    key: "b",
    permission: "book_single.create",
    hideWith: "planning.view",
    children: [CALENDAR_ITEM, MY_BOOKINGS_ITEM, ROOMS_READ_ITEM],
  },
  // HX-10: a faculty's AI quota managers (ai.usage_faculty); administrators have it under /admin/ai › Limitler
  { id: "ai-usage", href: "/ai/faculty", labelKey: "nav.hub.aiUsage", icon: PieChart, permission: "ai.usage_faculty", hideWith: "planning.admin" },
  // T-R1-06: "g t" opens Taleplerim for an academician and Çizelge for a planner (hideWith keeps the two apart)
  { id: "my-requests", href: "/moderation/me", labelKey: "crbs.nav.myRequests", icon: ClipboardList, key: "t", permission: [...BOOK, "planning.department"], hideWith: "planning.view" },
  // PER-F09: the academician's own classes in one week; the shell drops it while GET /me/classes/week says not linked
  { id: "my-classes", href: "/my-classes", labelKey: "myClasses.title", icon: CalendarDays, permission: BOOK, hideWith: "planning.view" },
  // weekly for anyone who books (a users-only admin has the grid; the page itself is open to every signed-in user)
  { id: "find-room", href: "/find-room", labelKey: "wave1.nav.findRoom", icon: CalendarSearch, only: "book_single.create", hideWith: "planning.view" },
  // an approver without planning rights: the inbox is a row of its own (6 rows)
  { id: "approvals", ...APPROVALS_ITEM, hideWith: "planning.view" },
  { id: "requests", href: "/requests", labelKey: "nav.hub.requests", icon: Inbox, key: "r", badge: "needsReview", permission: "planning.view", children: [{ href: "/moderation", labelKey: "moderation.title", icon: ClipboardCheck, permission: "planning.view" }] },
  {
    id: "timetable",
    href: "/timetable",
    labelKey: "nav.hub.timetable",
    icon: CalendarDays,
    key: "t",
    badge: "running",
    permission: "planning.view",
    children: [
      { href: "/runs", labelKey: "nav.runs", icon: ListChecks, badge: "running", permission: "planning.view" },
      { href: "/admin/conflicts", labelKey: "nav.child.conflicts", icon: CalendarX2, permission: "planning.view" },
      // planning analytics (analytics-ui-2026-10-16, AS-16 / AS-17): under one "Analiz" caption
      { href: "/analytics/heatmap", labelKey: "analytics.title", icon: Grid3x3, permission: "planning.view", heading: "nav.child.analysis" },
      { href: "/analytics/forecast", labelKey: "adaptive.forecast.title", icon: TrendingUp, permission: "planning.view" },
      { href: "/exams/invigilation", labelKey: "invigilation.title", icon: UserCheck, permission: "planning.view" },
      { href: "/exams/advisor", labelKey: "adaptive.exams.title", icon: CalendarClock, permission: "planning.view" },
    ],
  },
  { id: "generate", href: "/generate", labelKey: "nav.hub.generate", icon: PlayCircle, key: "g", permission: "planning.edit", children: [{ href: "/runs/compare", labelKey: "compare.title", icon: GitCompareArrows, permission: "planning.view" }] },
  {
    id: "data",
    href: "/import",
    labelKey: "nav.hub.data",
    icon: FileUp,
    key: "i",
    permission: "planning.edit",
    children: [
      { href: "/onboarding", labelKey: "nav.onboarding", icon: FolderInput, key: "o", permission: "planning.edit" },
      { href: "/import", labelKey: "nav.import", icon: FileUp, permission: "planning.edit" },
      { href: "/programs/new", labelKey: "programWizard.nav", icon: FolderPlus, permission: "planning.edit" },
      // RF-05: the imported instructors, courses, programmes, faculties and sections, editable
      { href: "/admin/catalog", labelKey: "catalog.nav", icon: Library, permission: "planning.view" },
      { href: "/rooms", labelKey: "nav.rooms", icon: Warehouse, permission: ["planning.view", "setup.rooms"] },
    ],
  },
  {
    id: "setup",
    href: "/admin",
    labelKey: "nav.hub.setup",
    icon: Settings2,
    key: "s",
    permission: [...SETUP_PERMISSIONS],
    children: [
      // the full CRBS user screen (username, role, department, limits, import)
      { href: "/admin/users", labelKey: "nav.users", icon: Users, permission: "setup.users" },
      // wave 3b W3-HUB: integrations gallery (identity, e-mail, calendar, channels, webhooks / automation, AI)
      { href: "/admin/integrations", labelKey: "integrations.nav", icon: Plug, permission: ["setup.settings", "planning.admin"] },
      // wave 3 W3-AI: AI providers, models per feature, usage, limits, guardrails
      { href: "/admin/ai", labelKey: "aiAdmin.nav", icon: Cpu, permission: ["setup.settings", "planning.admin"] },
      // wave 3 W3-OPS: service status, error groups, Grafana, log tail
      { href: "/admin/ops", labelKey: "ops.nav", icon: Activity, permission: ["setup.settings", "planning.admin"] },
    ],
  },
  // the person's own page is a row for everyone without the planners' tree (planners have it in the user menu)
  { id: "profile", href: "/profile", labelKey: "crbs.nav.profile", icon: UserRound, hideWith: "planning.view" },
];

/** every hub and child once, for the crumbs, the feature-index check and the tour anchors */
export const ALL_NAV_ITEMS: NavItem[] = NAV_HUBS.flatMap((h): NavItem[] => [h, ...(h.children ?? [])]).filter((item, at, all) => all.findIndex((x) => x.href === item.href && x.labelKey === item.labelKey) === at);

export interface NavOptions {
  /** `false` once GET /me/classes/week answered `linked: false`: Derslerim leaves the tree (spec open question 2) */
  linked?: boolean;
}

const allowed = (can: Can, i: NavItem) => can(i.permission) && !(i.hideWith && can(i.hideWith)) && (!i.only || can(i.only));

/**
 * The hubs the user may open, each with its visible children (`can` from usePermissions). A hub whose own page is
 * closed to the user but whose child is open (a rooms-only admin and Derslikler) keeps its row at the first open
 * child, so every route stays reachable. Empty hubs disappear.
 */
export function visibleNavGroups(can: Can, opts: NavOptions = {}): NavGroup[] {
  const out: NavGroup[] = [];
  for (const hub of NAV_HUBS) {
    if (hub.hideWith && can(hub.hideWith)) continue;
    if (hub.only && !can(hub.only)) continue;
    if (opts.linked === false && hub.href === "/my-classes") continue;
    const children = (hub.children ?? []).filter((c) => allowed(can, c));
    const own = can(hub.permission);
    if (!own && children.length === 0) continue;
    const row: NavHub = own ? hub : { ...hub, href: children[0]!.href, permission: children[0]!.permission };
    out.push({ labelKey: hub.labelKey, hub: row, children, items: [row, ...children] });
  }
  return out;
}

/** every visible row in order (hubs and children), for ⌘K and the g-key shortcuts */
export const visibleNavItems = (can: Can, opts?: NavOptions): NavItem[] => visibleNavGroups(can, opts).flatMap((g) => g.items).filter((item, at, all) => all.findIndex((x) => x.href === item.href) === at);

/** The home for a user: planners /dashboard, anyone who may book /reserve, a secretary the department's requests, otherwise the bookings grid (§3.1). */
export function homeHref(can: Can): string {
  if (can("planning.view")) return "/dashboard";
  if (can("book_single.create")) return "/reserve";
  // a department secretary who does not book rooms: the department's requests
  if (can("planning.department")) return "/moderation/me";
  return "/bookings";
}

/**
 * Planning pages and the permission each needs (the backend answers 403 without it). The shell renders the
 * no-access page on them instead of mounting the page (no fake empty states, no stack of 403 toasts);
 * /dashboard sends people without planning.view home. /settings (appearance) and /admin/* (AdminGate) are not listed.
 */
export const PLANNING_ROUTES: readonly { prefix: string; permission: string | string[] }[] = [
  { prefix: "/dashboard", permission: "planning.view" },
  { prefix: "/onboarding", permission: "planning.edit" },
  { prefix: "/import", permission: "planning.edit" },
  { prefix: "/requests", permission: "planning.view" },
  { prefix: "/generate", permission: "planning.edit" },
  { prefix: "/timetable", permission: "planning.view" },
  { prefix: "/runs", permission: "planning.view" },
  { prefix: "/analytics", permission: "planning.view" },
  { prefix: "/exams", permission: "planning.view" },
  // #57: the catalogue is read-only for room.view (rooms.py RoomsPublicReader); editing stays behind planning.edit / setup.rooms in the pages
  { prefix: "/rooms", permission: ["planning.view", "setup.rooms", "room.view"] },
  { prefix: "/classes", permission: "planning.view" },
  // R17 NAI-001: the page's own note spoke of resetting and deleting to someone who only opened an address
  { prefix: "/moderation/learning", permission: "planning.admin" },
];

/**
 * Routes whose query widens the page's permission, matching the server's route (not the feature-index entry):
 * `/import?kind=room-master` is `planning.edit` or `setup.rooms` (imports.py `RoomsEditor`), so the helper's room
 * master card opens it for a rooms-only admin (HB-23d).
 */
const QUERY_ROUTES: readonly { path: string; param: string; value: string; permission: string[] }[] = [
  { path: "/import", param: "kind", value: "room-master", permission: ["planning.edit", "setup.rooms"] },
];

export function planningRequirement(pathname: string, search?: string | URLSearchParams | null): string | string[] | undefined {
  if (search) {
    const q = typeof search === "string" ? new URLSearchParams(search) : search;
    const hit = QUERY_ROUTES.find((r) => pathname === r.path && q.get(r.param) === r.value);
    if (hit) return hit.permission;
  }
  return PLANNING_ROUTES.find((r) => pathname === r.prefix || pathname.startsWith(`${r.prefix}/`))?.permission;
}

/** the paths whose permission depends on the query (the shell reads the search params only there) */
export const queryDependentRoute = (pathname: string): boolean => QUERY_ROUTES.some((r) => r.path === pathname);
