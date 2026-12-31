/**
 * Where the old Ayarlar tabs went (IA lane C, docs/design/v3/ia-simplify-2026-12.md §3.3 "Redirects"). Every former
 * `/settings?tab=<value>` deep link lands on the page and card (or sheet) that now holds it. The personal tabs of
 * Tercihler are `kisisel` and `gorunum` (settings-view.tsx PERSONAL_TABS, `router.replace` writes them), so the old
 * organisation "Genel" link (`general`: organisation name, approval mode) can redirect to Kurum ayarları (FLT R2 #42).
 * Used by app/(app)/settings/page.tsx; the `#card` anchors match the ids in settings-index.ts.
 *
 * ENH R4 #105: the Kurulum targets need a permission. The server page only asks "is this a legacy tab?"
 * (`settingsRedirect(tab)`); the client (`legacy-tab-redirect.tsx`) asks again with the signed-in person's
 * permissions, and a booker without the right lands on her own page (Tercihler, Profil) instead of the admin
 * refusal page. This module stays free of client-only imports because the server page imports it.
 */
export const SETTINGS_TAB_REDIRECTS = {
  // FLT R2 #42: the old organisation "Genel" tab is the Kurum ayarları page; `#general` is its first card
  general: "/admin/settings#general",
  // UI gap audit 2026-10-08 #8: the full CRBS user screen replaced the old Users tab
  users: "/admin/users",
  // PER-F07 (fix-h-2026-10-18): Rezervasyon kuralları sits next to Onay kuralları
  "booking-rules": "/admin/booking-rules",
  // the key, model and AI-policy cards sit on Yapay zekâ › Genel bakış below the readiness checklist (ai-settings.tsx)
  ai: "/admin/ai#ai-key",
  solver: "/admin/planning#solver",
  import: "/admin/planning#import",
  slots: "/admin/planning#slot-display",
  learning: "/admin/planning#learning",
  // calendar sync, OAuth clients and the public day view open in the hub's calendar sheet
  integrations: "/admin/integrations?area=calendar&setup=calendar.push",
  sso: "/admin/authentication#sso",
  ldap: "/admin/authentication#ldap",
  "signin-security": "/admin/authentication#signin-security",
  channels: "/admin/email#channels",
  // FLT R2 #42: the old E-posta tab is the whole Kurulum › E-posta page (SMTP, notices, channels)
  email: "/admin/email",
} as const satisfies Record<string, string>;

export type LegacySettingsTab = keyof typeof SETTINGS_TAB_REDIRECTS;

/**
 * Where a person without the target's permission goes instead (ENH R4 #105): the old E-posta tab held the
 * notification choices, which live on Profil › Bildirimler; the old Entegrasyonlar tab held calendar sync, which the
 * profile's calendar connections sheet (CAL-08) offers; every other organisation tab falls back to Tercihler.
 */
export const PERSONAL_FALLBACKS: Partial<Record<LegacySettingsTab, string>> = {
  email: "/profile#notifications",
  integrations: "/profile?calendar=1",
};

const PERSONAL_HOME = "/settings";

/**
 * The new address for a former `?tab=` value, or null when the tab is personal (stays) or unknown. With `canOpen`
 * (the client knows the permissions) a target the person may not open becomes her own page instead.
 */
export function settingsRedirect(tab: string | undefined | null, canOpen?: (href: string) => boolean): string | null {
  if (!tab || !Object.prototype.hasOwnProperty.call(SETTINGS_TAB_REDIRECTS, tab)) return null;
  const key = tab as LegacySettingsTab;
  const target = SETTINGS_TAB_REDIRECTS[key];
  if (!canOpen || canOpen(target)) return target;
  return PERSONAL_FALLBACKS[key] ?? PERSONAL_HOME;
}
