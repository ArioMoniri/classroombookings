/**
 * Every settings card the product has, with where it lives now (IA lane C, docs/design/v3/ia-simplify-2026-12.md
 * §3.3–3.4, §5 lane C). ⌘K lists these under "Ayarlar" ("E-posta ve bildirimler › SMTP"), the redirect map
 * (settings-redirects.ts) sends the former `/settings?tab=` links to them, and the tests keep the count: no card of
 * the eleven old tabs is lost. Permissions are any-of, as everywhere (`hasPermission`): `permission` is what the
 * route's gate checks, `cardPermission` the card's own `can` when it is narrower.
 */
import type { MessageKey } from "@/lib/i18n";
import type { LegacySettingsTab } from "./settings-redirects";

export interface SettingsCard {
  id: string;
  /** the former `/settings?tab=` value this card came from; null for the personal cards and pre-existing pages */
  legacyTab: LegacySettingsTab | null;
  /** personal (Tercihler) or organisation (Kurulum) */
  scope: "personal" | "org";
  /** route under app/(app) */
  route: string;
  /** query without the "?", for pages that open a tab or a sheet (`area=calendar&setup=calendar.push`) */
  query?: string;
  /** the element id on the page (`scroll-margin-top: 64px`); null for a card in a sheet: its element id is the card's own `id` */
  anchor: string | null;
  labelKey: MessageKey;
  pageKey: MessageKey;
  permission: readonly string[] | null;
  cardPermission?: readonly string[];
  /** TR + EN search words beyond the two titles */
  keywords: string;
}

const PLANNING = ["planning.admin", "setup.settings"] as const;

export const SETTINGS_INDEX: readonly SettingsCard[] = [
  // Tercihler (personal)
  { id: "general", legacyTab: null, scope: "personal", route: "/settings", query: "tab=kisisel", anchor: "general", labelKey: "settings.general", pageKey: "settings.prefs.title", permission: null, keywords: "dil language türkçe english genel tercih preferences" },
  { id: "appearance", legacyTab: null, scope: "personal", route: "/settings", query: "tab=gorunum", anchor: "appearance", labelKey: "glass.settings.appearance", pageKey: "settings.prefs.title", permission: null, keywords: "tema theme koyu açık dark light vurgu accent yoğunluk density görünüm" },
  { id: "accessibility", legacyTab: null, scope: "personal", route: "/settings", query: "tab=gorunum", anchor: "accessibility", labelKey: "glass.settings.accessibility", pageKey: "settings.prefs.title", permission: null, keywords: "erişilebilirlik hareket azalt reduce motion saydamlık transparency" },
  // Kurulum › Yapay zekâ › Genel bakış (the AI cards below the readiness checklist)
  { id: "ai-key", legacyTab: "ai", scope: "org", route: "/admin/ai", anchor: "ai-key", labelKey: "settings.apiKey", pageKey: "aiAdmin.title", permission: PLANNING, keywords: "anthropic api key anahtar claude yapay zekâ ai" },
  { id: "ai-model", legacyTab: "ai", scope: "org", route: "/admin/ai", anchor: "ai-model", labelKey: "settings.model", pageKey: "aiAdmin.title", permission: PLANNING, keywords: "model claude opus sonnet haiku yapay zekâ ai" },
  { id: "ai-policy", legacyTab: "ai", scope: "org", route: "/admin/ai", anchor: "ai-policy", labelKey: "settings.aiPolicy.title", pageKey: "aiAdmin.title", permission: PLANNING, cardPermission: ["planning.admin"], keywords: "kvkk politika policy kişisel veri personal data yapay zekâ ai" },
  // Kurulum › Planlama ayarları
  { id: "solver", legacyTab: "solver", scope: "org", route: "/admin/planning", anchor: "solver", labelKey: "settings.solver", pageKey: "admin.planning.title", permission: PLANNING, keywords: "çözücü solver süre sınırı time limit ağırlık weights tohum seed iş parçacığı workers cp-sat" },
  { id: "relaxation", legacyTab: "solver", scope: "org", route: "/admin/planning", anchor: "relaxation", labelKey: "admin.planning.relaxation", pageKey: "admin.planning.title", permission: PLANNING, cardPermission: ["planning.admin"], keywords: "sığmayan dersler relaxation gevşetme dönem term policy" },
  { id: "slot-display", legacyTab: "slots", scope: "org", route: "/admin/planning", anchor: "slot-display", labelKey: "slotDisplay.title", pageKey: "admin.planning.title", permission: PLANNING, cardPermission: ["planning.admin"], keywords: "ders saati görünümü slot display period gösterim saat time label yoğunluk density" },
  { id: "learning", legacyTab: "learning", scope: "org", route: "/admin/planning", anchor: "learning", labelKey: "learning.memory.title", pageKey: "admin.planning.title", permission: PLANNING, cardPermission: ["planning.admin"], keywords: "öğrenme belleği learning memory öneri suggestions sıfırla reset" },
  { id: "import-hosts", legacyTab: "import", scope: "org", route: "/admin/planning", anchor: "import", labelKey: "settings.importHosts.title", pageKey: "admin.planning.title", permission: PLANNING, keywords: "içe aktarma import mysql veritabanı database sunucu host classroombookings dsn gelişmiş advanced" },
  // Kurulum › Oturum açma
  { id: "ldap", legacyTab: "ldap", scope: "org", route: "/admin/authentication", anchor: "ldap", labelKey: "admin.authentication.ldap", pageKey: "admin.authentication.title", permission: ["setup.authentication"], keywords: "ldap dizin directory active directory oturum açma sign-in bind" },
  { id: "sso", legacyTab: "sso", scope: "org", route: "/admin/authentication", anchor: "sso", labelKey: "sso.admin.tab", pageKey: "admin.authentication.title", permission: ["setup.authentication"], cardPermission: ["planning.admin"], keywords: "microsoft entra sso oidc kimlik sağlayıcı identity provider tenant giriş" },
  { id: "signin-security", legacyTab: "signin-security", scope: "org", route: "/admin/authentication", anchor: "signin-security", labelKey: "auth.policy.title", pageKey: "admin.authentication.title", permission: ["setup.authentication"], keywords: "giriş güvenliği 2fa iki aşamalı doğrulama mfa geçiş anahtarı passkey sign-in security policy" },
  { id: "security-contact", legacyTab: null, scope: "org", route: "/admin/authentication", anchor: "security-contact", labelKey: "settings.securityContact.title", pageKey: "admin.authentication.title", permission: ["setup.authentication"], keywords: "güvenlik iletişimi security contact security.txt rfc 9116" },
  // Kurulum › E-posta ve bildirimler
  { id: "smtp", legacyTab: null, scope: "org", route: "/admin/email", anchor: "smtp", labelKey: "admin.email.smtp", pageKey: "admin.email.title", permission: ["setup.settings"], keywords: "smtp e-posta mail sunucu server şablon template giden kutusu outbox" },
  { id: "mail-notices", legacyTab: null, scope: "org", route: "/admin/email", anchor: "mail-notices", labelKey: "settings.mailNotices.title", pageKey: "admin.email.title", permission: ["setup.settings"], keywords: "hatırlatma reminder yeni cihaz new device e-posta bildirimleri mail notices" },
  { id: "channels", legacyTab: "channels", scope: "org", route: "/admin/email", anchor: "channels", labelKey: "channels.admin.tab", pageKey: "admin.email.title", permission: ["setup.settings"], keywords: "bildirim kanalları channels telegram whatsapp teslimat deliveries" },
  // Kurulum › Entegrasyonlar (the hub's calendar and automation sheets)
  { id: "calendar-sync", legacyTab: "integrations", scope: "org", route: "/admin/integrations", query: "area=calendar&setup=calendar.push", anchor: null, labelKey: "notifications.admin.calendar.title", pageKey: "integrations.title", permission: ["setup.settings"], keywords: "takvim eşitleme calendar sync ics feed kvkk export dışa aktar" },
  { id: "calendar-push", legacyTab: "integrations", scope: "org", route: "/admin/integrations", query: "area=calendar&setup=calendar.push", anchor: null, labelKey: "calendarPush.admin.title", pageKey: "integrations.title", permission: ["setup.settings"], keywords: "google microsoft 365 oauth takvime gönder calendar push client id secret" },
  { id: "public-schedule", legacyTab: "integrations", scope: "org", route: "/admin/integrations", query: "area=calendar&setup=calendar.public", anchor: null, labelKey: "publicSchedule.admin.title", pageKey: "integrations.title", permission: ["setup.settings"], keywords: "herkese açık günlük görünüm public day view kvkk" },
  { id: "webhooks", legacyTab: "integrations", scope: "org", route: "/admin/integrations", query: "area=automation&setup=automation.webhooks", anchor: null, labelKey: "notifications.admin.webhooks.title", pageKey: "integrations.title", permission: ["setup.settings"], keywords: "webhook otomasyon automation n8n zapier gizli anahtar secret" },
];

/** The element a link to the card ends at (settings-landing.tsx scrolls to it, focuses it and marks it). */
export function landingIdOf(card: Pick<SettingsCard, "id" | "anchor">): string {
  return card.anchor ?? card.id;
}

export function settingsHref(card: Pick<SettingsCard, "id" | "route" | "query" | "anchor">): string {
  return `${card.route}${card.query ? `?${card.query}` : ""}#${landingIdOf(card)}`;
}

/** Turkish-aware, diacritic-insensitive fold ("Şube" ~ "sube", "İLAÇ" ~ "ilac"), the palette's rule. */
function fold(text: string): string {
  return text
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "");
}

export type Can = (need: string | readonly string[] | undefined) => boolean;

/** Cards the person may open (route gate and the card's own gate; null = everyone). */
export function allowedSettingsCards(can: Can): SettingsCard[] {
  return SETTINGS_INDEX.filter((c) => (c.permission === null || can(c.permission)) && (!c.cardPermission || can(c.cardPermission)));
}

/** The ⌘K rows for a query: title, page title and keywords, folded; an empty query lists nothing (the palette's
 *  "Git" group already names the pages). */
export function searchSettingsCards(query: string, can: Can, t: (key: MessageKey) => string): (SettingsCard & { label: string; page: string })[] {
  const q = fold(query);
  if (!q) return [];
  return allowedSettingsCards(can)
    .map((c) => ({ ...c, label: t(c.labelKey), page: t(c.pageKey) }))
    .filter((c) => [c.label, c.page, c.keywords].some((h) => fold(h).includes(q)));
}
