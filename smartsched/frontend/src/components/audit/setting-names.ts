import type { MessageKey } from "@/lib/i18n";
import type { AuditEvent } from "@/lib/api/wave1";

type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

const GROUPS = new Set(["org", "smtp", "ldap", "bookings", "booking", "policies", "public", "integrations", "security", "kvkk", "ai", "learning", "calendar"]);
const NAMES = new Set(["org.name", "org.website", "org.logo_url", "org.default_language", "org.languages", "org.maintenance_mode", "org.maintenance_mode_message", "org.login_message_enabled", "org.login_message_text", "org.kvkk_notice_url", "org.use_room_groups", "org.displaytype", "org.d_columns", "org.new_device_sign_in_mail", "smtp.host", "smtp.port", "smtp.security", "smtp.username", "smtp.password", "smtp.from_address", "smtp.from_name", "smtp.timeout_s", "smtp.provider", "smtp.auth_mode", "smtp.reply_to", "smtp.dkim_selector", "smtp.abroad_ack", "bookings.approval_mode", "bookings.reminder_lead_hours", "bookings.audit_undo_hours", "bookings.show_ungrouped_rooms", "bookings.enforce_max_active_on_create", "bookings.manual_current_term", "bookings.term_date_change", "bookings.cancel_all_includes_past", "policies.exam_period_mode", "policies.exam_period_rooms", "public.schedule_enabled", "public.show_bookings", "integrations.calendar_sync_enabled", "integrations.webhooks_enabled"]);

/**
 * "smtp.port" → "E-posta sunucusu: bağlantı noktası" (FL-R19-ADM-005: the row showed the key). A key without its own
 * words reads as its section ("Yapay zekâ"); the key itself stays in the details for a support request.
 */
export function settingName(key: string, t: T): string {
  const group = key.split(".")[0];
  const section = t(`auditSettings.group.${GROUPS.has(group) ? group : "other"}` as MessageKey);
  if (key === "org.name") return t("auditSettings.name.org__name" as MessageKey);
  return NAMES.has(key) ? `${section}: ${t(`auditSettings.name.${key.replace(".", "__")}` as MessageKey)}` : section;
}

/** The settings key an audit row is about, else null. */
export function settingKeyOf(e: Pick<AuditEvent, "entity_type" | "entity_id">): string | null {
  return (e.entity_type === "settings" || e.entity_type === "setting") && e.entity_id && !/^\d+$/.test(e.entity_id) ? e.entity_id : null;
}
