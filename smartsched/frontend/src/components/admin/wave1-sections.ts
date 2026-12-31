/**
 * Wave-1 setup screens (docs/product/wave1-api.md): approval rules (P1, `setup.rooms_acl`) and the audit log
 * (P7, `audit.view`). They sit beside the CRBS setup menu (`ADMIN_SECTIONS` in lib/permissions.ts) and are
 * merged into it by the admin gate, the /admin index, the breadcrumbs and ⌘K.
 *
 * `setupSectionsFor` is the one merged, ordered list the /admin index and the section rail read
 * (docs/design/v3/ia-simplify-2026-12.md §3.3): six sections, every page once, in the order of the spec table.
 */
import type { MessageKey } from "@/lib/i18n";
import { ADMIN_GROUPS, ADMIN_SECTIONS, adminSectionsFor, hasPermission, type AdminCardAnchor, type AdminGroupId, type AdminSection, type PermissionRequirement } from "@/lib/permissions";

export interface Wave1Section {
  id: "approval-rules" | "booking-rules" | "audit" | "kvkk";
  href: `/admin/${string}`;
  labelKey: MessageKey;
  descriptionKey: MessageKey;
  permission: readonly string[];
  group: AdminGroupId;
  keywords?: readonly string[];
  cardAnchors?: readonly AdminCardAnchor[];
}

export const WAVE1_SECTIONS: readonly Wave1Section[] = [
  { id: "approval-rules", href: "/admin/approval-rules", labelKey: "wave1.rules.title", descriptionKey: "wave1.rules.lead", permission: ["setup.rooms_acl"], group: "rooms", keywords: ["onay", "kural", "onaylayıcı", "approval", "rule", "approver"] },
  // PER-F07 (fix-h-2026-10-18): booking policies (P8) next to the approval rules; GET/PUT /booking-policies needs setup.settings
  { id: "booking-rules", href: "/admin/booking-rules", labelKey: "policies.title", descriptionKey: "policies.pageSubtitle", permission: ["setup.settings"], group: "rooms", keywords: ["rezervasyon", "kural", "politika", "süre", "kota", "booking", "policy", "quota"] },
  { id: "audit", href: "/admin/audit", labelKey: "wave1.audit.title", descriptionKey: "wave1.audit.lead", permission: ["audit.view"], group: "system", keywords: ["denetim", "kayıt", "günlük", "kim ne yaptı", "audit", "log", "history"] },
  // wave 2 (A4): KVKK requests (setup.users), notice, retention and inventory (setup.settings)
  { id: "kvkk", href: "/admin/kvkk", labelKey: "kvkk.title", descriptionKey: "kvkk.lead", permission: ["setup.users", "setup.settings"], group: "organisation", keywords: ["kvkk", "kişisel veri", "gizlilik", "saklama", "aydınlatma", "gdpr", "privacy", "retention", "personal data"] },
];

/** The six sections' labels (the /admin index headings, the section rail crumb and the breadcrumbs). */
export const GROUP_LABEL_KEY = {
  people: "crbs.admin.group.people",
  rooms: "crbs.admin.group.rooms",
  calendar: "crbs.admin.group.calendar",
  planning: "crbs.admin.group.planning",
  organisation: "crbs.admin.group.organisation",
  system: "crbs.admin.group.system",
} as const satisfies Record<AdminGroupId, MessageKey>;

export function wave1SectionsFor(perms: readonly string[] | undefined | null): Wave1Section[] {
  return WAVE1_SECTIONS.filter((s) => hasPermission(perms, s.permission));
}

/** The permission a wave-1 setup route needs, or `undefined` when the path is not one of them. */
export function wave1Requirement(pathname: string): PermissionRequirement | undefined {
  return WAVE1_SECTIONS.find((s) => pathname === s.href || pathname.startsWith(`${s.href}/`))?.permission;
}

/* ------------------------------------------------------------------------- the merged Kurulum pages */

/** A control inside a setup page that "Ayarlarda ara" lists on its own: the row opens `href` and names the card. */
export interface SetupCard {
  id: string;
  href: `/admin/${string}`;
  labelKey: MessageKey;
  /** TR + EN words beyond the card title (synonyms the admin types: "onay modu", "approval mode") */
  keywords?: readonly string[];
}

/** One setup page, from either list, with the cards the search can land on. */
export type SetupSection = Pick<AdminSection, "href" | "labelKey" | "descriptionKey" | "group" | "keywords" | "cardAnchors"> & {
  id: AdminSection["id"] | Wave1Section["id"];
  permission: readonly string[];
  cards?: readonly SetupCard[];
};

/**
 * FLT R2 #41: controls the index did not name. The approval mode is a card of Kurum ayarları (the label's id is the
 * page's only anchor there) and the room-feature catalogue is the Özellikler tab of Salonlar; "onay modu" and
 * "özellik" found nothing or the wrong page. The lists in lib/permissions.ts (`cardAnchors`) join these.
 */
const EXTRA_CARDS: Partial<Record<SetupSection["id"], readonly SetupCard[]>> = {
  settings: [
    { id: "approval-mode", href: "/admin/settings#approval-mode", labelKey: "approvals.mode.title", keywords: ["onay modu", "onay", "rezervasyon onayı", "talep", "approval mode", "approval", "approve first", "request"] },
    { id: "maintenance", href: "/admin/settings#org-login", labelKey: "crbs.org.loginAndMaintenance", keywords: ["bakım modu", "giriş mesajı", "maintenance mode", "login message"] },
  ],
  rooms: [{ id: "features", href: "/admin/rooms?tab=features", labelKey: "wave1.features.tab", keywords: ["özellik", "derslik özellikleri", "salon özellikleri", "özellik kataloğu", "etiket", "donanım", "kapasite", "room features", "feature", "tag", "equipment", "capacity"] }],
  email: [{ id: "smtp", href: "/admin/email#smtp", labelKey: "admin.email.smtp", keywords: ["smtp", "sunucu", "server"] }],
};

/** The page's `cardAnchors` (as `href#id`) and the extra cards, once each. */
function withCards<S extends SetupSection>(s: S): S {
  const anchors: SetupCard[] = (s.cardAnchors ?? []).map((a) => ({ id: a.id, href: `${s.href}#${a.id}`, labelKey: a.labelKey }));
  const extra = EXTRA_CARDS[s.id] ?? [];
  const cards = [...anchors.filter((a) => !extra.some((e) => e.id === a.id)), ...extra];
  return cards.length ? { ...s, cards } : s;
}

/** The order of the pages inside each section (spec §3.3 table); a page not listed here goes last. */
export const SETUP_PAGE_ORDER: readonly string[] = [
  "/admin/users",
  "/admin/roles",
  "/admin/departments",
  "/admin/access",
  "/admin/authentication",
  "/admin/rooms",
  "/admin/approval-rules",
  "/admin/booking-rules",
  "/admin/conflicts",
  "/admin/sessions",
  "/admin/holidays",
  "/admin/schedules",
  "/admin/weeks",
  "/admin/planning",
  "/admin/catalog",
  "/admin/settings",
  "/admin/email",
  "/admin/welcome",
  "/admin/kvkk",
  "/admin/ai",
  "/admin/integrations",
  "/admin/ops",
  "/admin/audit",
];

const rank = (s: SetupSection) => {
  const g = ADMIN_GROUPS.indexOf(s.group);
  const i = SETUP_PAGE_ORDER.indexOf(s.href);
  return g * 100 + (i === -1 ? 99 : i);
};

/** Every setup page, grouped order (section, then page), with or without a permission filter. */
export const ALL_SETUP_SECTIONS: readonly SetupSection[] = [...ADMIN_SECTIONS, ...WAVE1_SECTIONS].map(withCards).sort((a, b) => rank(a) - rank(b));

export function setupSectionsFor(perms: readonly string[] | undefined | null): SetupSection[] {
  return [...adminSectionsFor(perms), ...wave1SectionsFor(perms)].map(withCards).sort((a, b) => rank(a) - rank(b));
}

/** The setup page `pathname` belongs to (`/admin/users/12` → Kullanıcılar), or `undefined` off the setup pages. */
export function setupSectionFor(pathname: string): SetupSection | undefined {
  return ALL_SETUP_SECTIONS.find((s) => pathname === s.href || pathname.startsWith(`${s.href}/`));
}

/** Pages grouped under the six section ids, empty sections dropped. */
export function groupSetupSections(sections: readonly SetupSection[]): { id: AdminGroupId; items: SetupSection[] }[] {
  return ADMIN_GROUPS.map((id) => ({ id, items: sections.filter((s) => s.group === id) })).filter((g) => g.items.length > 0);
}
