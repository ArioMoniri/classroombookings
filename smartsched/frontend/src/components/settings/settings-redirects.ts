/**
 * Where the old Ayarlar tabs went (IA lane C, docs/design/v3/ia-simplify-2026-12.md §3.3 "Redirects"). Every former
 * `/settings?tab=<value>` deep link lands on the page and card (or sheet) that now holds it; `general` and
 * `appearance` stay on /settings (Tercihler) and need no redirect. Used by app/(app)/settings/page.tsx; the
 * `#card` anchors match the ids in settings-index.ts.
 */
export const SETTINGS_TAB_REDIRECTS = {
  // UI gap audit 2026-10-08 #8: the full CRBS user screen replaced the old Users tab
  users: "/admin/users",
  // PER-F07 (fix-h-2026-10-18): Rezervasyon kuralları sits next to Onay kuralları
  "booking-rules": "/admin/booking-rules",
  // interim home of the key, model and AI-policy cards (target: /admin/ai, AI lane); see ai-settings.tsx
  ai: "/admin/integrations?area=ai#ai-key",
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
} as const satisfies Record<string, string>;

export type LegacySettingsTab = keyof typeof SETTINGS_TAB_REDIRECTS;

/** The new address for a former `?tab=` value, or null when the tab is personal (stays) or unknown. */
export function settingsRedirect(tab: string | undefined | null): string | null {
  if (!tab) return null;
  return Object.prototype.hasOwnProperty.call(SETTINGS_TAB_REDIRECTS, tab) ? SETTINGS_TAB_REDIRECTS[tab as LegacySettingsTab] : null;
}
