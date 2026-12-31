/**
 * Audit log (P7, docs/product/wave1-api.md §3): the before/after diff of an event as rows, the filter
 * vocabulary and the undo refusal reasons. Pure functions, unit-tested in audit-model.test.ts.
 */
import type { AuditEvent } from "@/lib/api/wave1";
import type { MessageKey } from "@/lib/i18n";
import { systemReasonText } from "@/components/bookings/cancel-reason";

export const ENTITY_TYPES = [
  "booking",
  "approval_request",
  "approval_rule",
  "approver",
  "room",
  "room_feature",
  "room_group",
  "room_acl",
  "room_field",
  "user",
  "role",
  "settings",
  "schedule",
  "period",
  "session",
  "timetable_week",
  "holiday",
  "department",
  "translation",
  "building",
  "term",
  "user_constraints",
  // T-R1-32 (R1-M-18): the records other screens write, so their rows and the filter read as domain words
  "program",
  "course",
  "section",
  "exam",
  "meeting",
  "faculty",
  "instructor",
  "run",
  "booking_policy",
  "webhook",
  "sso_provider",
  "sso_role_mapping",
  "notify_channel",
  "user_channel",
  "dsr_request",
  "privacy_notice",
  "consent",
  "retention_policy",
  "preset",
  "constraint",
  "invigilation_plan",
  "invigilation_duty",
  "invigilator_pool",
  // R3-S-03 / R3-M-07 (loop-r3-laneF): series, intake jobs, learning and suggestions are filterable by their Turkish name
  "booking_series",
  "council_job",
  "exam_request",
  "assignment",
  "learning",
  "learning_reset",
  "program_draft",
  "suggestion",
  // HB18-F06: what the helper did ("Yardımcı işlemi") and its chat history
  "helper_action",
  "helper_thread",
  "helper_note",
] as const;

/** A row's label is the same for the two spellings the backend uses for one record kind. */
export const ENTITY_ALIASES: Record<string, string> = { setting: "settings", schedule_run: "run", term_week: "timetable_week", session_schedule: "schedule", room_field_option: "room_field", booking_conflict: "booking", studio_draft: "run", meeting_request: "meeting", channel_department_target: "notify_channel" };

/**
 * Actions whose sentence is not "<entity> <verb>" (the KVKK, sign-in, channel and policy steps of F-11 S11):
 * action → `wave1.audit.act.<key>` message key suffix. Anything else reads `wave1.audit.verb.<verb>` with the entity.
 */
export const ACTION_SENTENCES: Record<string, string> = {
  // HB18-F06: the helper's writes (`helper.action.<name>`), its refusals and the chat-history deletion
  "helper.action.create_booking": "helper_create_booking",
  "helper.action.cancel_my_booking": "helper_cancel_my_booking",
  "helper.action.withdraw_my_request": "helper_withdraw_my_request",
  "helper.action.decide_approval": "helper_decide_approval",
  "helper.action.undo_last_helper_action": "helper_undo",
  "helper.action.remember_note": "helper_note",
  "helper.action.remember_note.undo": "helper_note_undo",
  "helper.confirm_rejected": "helper_rejected",
  "helper.threads_deleted": "helper_threads_deleted",
  "helper.notes_deleted": "helper_notes_deleted",
  "kvkk.dsr_refuse": "kvkk_dsr_refuse",
  "kvkk.dsr_complete": "kvkk_dsr_complete",
  "kvkk.dsr_download": "kvkk_dsr_download",
  "kvkk.erase": "kvkk_erase",
  "kvkk.consent_grant": "kvkk_consent_grant",
  "kvkk.consent_withdraw": "kvkk_consent_withdraw",
  "kvkk.notice_ack": "kvkk_notice_ack",
  "kvkk.notice_create": "kvkk_notice_create",
  "kvkk.notice_update": "kvkk_notice_update",
  "kvkk.notice_publish": "kvkk_notice_publish",
  "kvkk.notice_delete": "kvkk_notice_delete",
  "kvkk.retention": "kvkk_retention",
  "kvkk.retention_policy": "kvkk_retention",
  "kvkk.ai_personal_default": "kvkk_ai_default",
  "ai.policy": "ai_policy",
  "ai.key_status": "ai_key",
  "channels.config": "channels_config",
  "channels.kvkk_signoff": "channels_signoff",
  "channels.telegram_setup": "channels_telegram",
  "channels.vapid": "channels_vapid",
  "channels.bridge_connect": "channels_bridge_connect",
  "channels.bridge_logout": "channels_bridge_logout",
  "department.merge": "department_merge",
  "channels.department_target": "channels_target",
  "channels.department_target_delete": "channels_target_delete",
  "channel.link": "channel_link",
  "channel.unlink": "channel_unlink",
  "booking_policy.exam_period": "policy_exam_period",
  "public_schedule.settings": "public_settings",
  "integrations.calendar_sync": "calendar_sync",
  "sso.config_update": "sso_config",
  "sso.mapping_create": "sso_mapping_create",
  "sso.mapping_delete": "sso_mapping_delete",
  "sso.mapping_skipped": "sso_mapping_skipped",
  "sso.role_change": "sso_role_change",
  "sso.demotion_blocked": "sso_demotion_blocked",
  "auth.login": "auth_login",
  "auth.login_refused": "auth_login_refused",
  "auth.self_signup": "auth_self_signup",
  "auth.identity_bound": "auth_identity_bound",
  "auth.identity_unbound": "auth_identity_unbound",
  "user.invited": "user_invited",
  "user.invite_renewed": "user_invite_renewed",
  "user.invite_revoked": "user_invite_revoked",
  "user.invite_accepted": "user_invite_accepted",
  "user.reset_code": "user_reset_code",
  "user.instructor_link": "user_instructor_link",
  "user.logged_in": "auth_login",
  "approver.update": "approver_update",
  "webhook.secret": "webhook_secret",
  "webhook.disabled": "webhook_disabled",
  "room.features": "room_features",
  "run.hard_score": "run_hard_score",
  "booking_conflict.detect": "conflict_detect",
  "booking_conflict.resolve": "conflict_resolve",
  "constraint.waive": "constraint_waive",
  "preset.apply": "preset_apply",
  "program_draft.commit": "program_commit",
  "term.relaxation_policy": "term_relaxation",
  "settings.update": "settings_update",
  "studio.draft.update": "studio_draft",
  "studio.meetings.bulk": "studio_meetings_bulk",
  "studio.meetings.revert": "studio_meetings_revert",
  "studio.precheck.fix": "studio_precheck_fix",
  "studio.proposals.accept": "studio_proposals_accept",
  "studio.rules.copy": "studio_rules_copy",
  "invigilation.add_duty": "invigilation_add_duty",
  "invigilation.reassign": "invigilation_reassign",
};

/** The fields a snapshot names a record by, in the order a reader expects (a room by its code, a person by name). */
const SUBJECT_FIELDS = ["display_name", "displayname", "full_name", "name", "display_code", "code", "title", "email", "username", "key", "url", "kind"] as const;

/** "TST 101", "D. S.", "booking_policy.exam_period": the record's own name from the event's snapshots, else null. */
export function auditSubject(e: Pick<AuditEvent, "after" | "before" | "entity_id" | "entity_type">): string | null {
  for (const snap of [e.after, e.before]) {
    if (!snap) continue;
    for (const f of SUBJECT_FIELDS) {
      const v = snap[f];
      if (typeof v === "string" && v.trim() && v !== "***") return v.trim();
    }
  }
  return null;
}

/** "name · #id" / "#id" / "" for the row's tail; the id alone when the snapshot already names the record. */
/** `undo_of:<audit id>`: the coded cancel reason an undo writes on the booking and its audit row
 * (`bookings_undo.undo_reason`); null for a reason a person typed. */
export function undoReasonId(reason: string | null | undefined): number | null {
  const m = /^undo_of:(\d+)$/.exec(reason ?? "");
  return m ? Number(m[1]) : null;
}

/** The reason line of a row: a coded reason in the UI language ("Geri alma: #164"), free text as typed, else null. */
/** The cancel reason as the reader should see it: the backend's *codes* (`undo_of:<audit id>`, `replaced_by_series:<id>`,
 *  round 2 sweeper 3) in the UI language with the wording of components/bookings/cancel-reason.ts; typed words as they are. */
export function auditReason(reason: string | null | undefined, t: (key: MessageKey, vars?: Record<string, string | number>) => string): string | null {
  if (!reason) return null;
  const id = undoReasonId(reason);
  if (id !== null) return t("wave1.audit.reasonUndoOf", { id });
  const series = /^replaced_by_series:(\d+)$/.exec(reason);
  if (series) return t("crbs.cancel.replacedBySeries", { id: Number(series[1]) });
  return systemReasonText(reason, t) ?? reason;
}

/** #317: the state of a booking or request as people read it, never its code (`BOOKED` → "Rezerve"). */
const STATE_KEYS: Record<string, MessageKey> = {
  BOOKED: "crbs.status.booked",
  CANCELLED: "crbs.status.cancelled",
  PENDING: "wave1.approvals.status.PENDING",
  APPROVED: "wave1.approvals.status.APPROVED",
  REJECTED: "wave1.approvals.status.REJECTED",
  EXPIRED: "wave1.approvals.status.EXPIRED",
  WITHDRAWN: "wave1.approvals.status.WITHDRAWN",
};
const REASON_KEYS: Record<string, MessageKey> = {
  room_unavailable: "approvals.reasons.room_unavailable",
  room_closed: "approvals.reasons.room_closed",
  capacity: "approvals.reasons.capacity",
  policy: "approvals.reasons.policy",
  other: "approvals.reasons.other",
  slot_taken: "approvals.reasons.slot_taken",
};

/** A coded value of the before/after table in the UI language; null when the field holds no code we know. */
export function codedValue(field: string, v: unknown, t: (key: MessageKey, vars?: Record<string, string | number>) => string): string | null {
  if (typeof v !== "string") return null;
  if (field === "status" && STATE_KEYS[v]) return t(STATE_KEYS[v]);
  if (field === "reason_code" && REASON_KEYS[v]) return t(REASON_KEYS[v]);
  if (field === "cancel_reason" || field === "note" || field === "reason") {
    const text = auditReason(v, t);
    return text === v ? null : text;
  }
  return null;
}

/** #318: a booking's row names its room, day and period ("A 102 · 19.02.2026 · P1 · #7"); null without them. */
export function bookingTail(e: Pick<AuditEvent, "after" | "before" | "entity_id" | "entity_type" | "refs">, day: (iso: string) => string): string | null {
  if (e.entity_type !== "booking") return null;
  const snap = { ...e.before, ...e.after };
  const room = e.refs?.room_id?.[String(snap.room_id)];
  if (!room || typeof snap.date !== "string") return null;
  return [room, day(snap.date), e.refs?.period_id?.[String(snap.period_id)], e.entity_id ? `#${e.entity_id}` : null].filter(Boolean).join(" · ");
}

/** FL-R19-ADM-005: a request's row names its room, day and period ("A 102 · 19.02.2026 · P1 · #17"), not only "#17". */
export function requestTail(e: Pick<AuditEvent, "entity_id" | "entity_type" | "refs">, day: (iso: string) => string): string | null {
  const slot = e.entity_type === "approval_request" ? e.refs?.request : undefined;
  if (!slot?.room) return null;
  return [slot.room, slot.date ? day(slot.date) : null, slot.period, e.entity_id ? `#${e.entity_id}` : null].filter(Boolean).join(" · ");
}

export function auditTail(e: Pick<AuditEvent, "after" | "before" | "entity_id" | "entity_type">): string {
  const subject = auditSubject(e);
  const id = e.entity_id ? `#${e.entity_id}` : "";
  if (subject && id && subject !== e.entity_id) return `${subject} · ${id}`;
  return subject || id;
}

/** Options without repeated labels: a second person with the same display name gets the username / e-mail added. */
export function dedupeOptions<T extends { value: string; label: string; hint?: string | null }>(items: readonly T[]): T[] {
  const counts = new Map<string, number>();
  for (const it of items) counts.set(it.label, (counts.get(it.label) ?? 0) + 1);
  const seen = new Set<string>();
  const out: T[] = [];
  for (const it of items) {
    if (seen.has(it.value)) continue;
    seen.add(it.value);
    out.push((counts.get(it.label) ?? 0) > 1 && it.hint ? { ...it, label: `${it.label} (${it.hint})` } : it);
  }
  return out;
}

/** Action prefixes the filter offers (`action` is a prefix on the backend: `booking.` matches all). */
export const ACTION_PREFIXES = ["booking.", "series.", "approval.", "approval_rule.", "approver.", "room.", "room_feature.", "user.", "role.", "room_acl.", "settings.", "helper."] as const;

/** #236: the record a prefix is about, so the filter reads "Rezervasyon", not `booking.*` */
export const ACTION_PREFIX_ENTITY: Record<(typeof ACTION_PREFIXES)[number], string> = {
  "booking.": "booking",
  "series.": "booking_series",
  "approval.": "approval_request",
  "approval_rule.": "approval_rule",
  "approver.": "approver",
  "room.": "room",
  "room_feature.": "room_feature",
  "user.": "user",
  "role.": "role",
  "room_acl.": "room_acl",
  "settings.": "settings",
  "helper.": "helper_action",
};

/** An account emptied by a KVKK erasure (`kvkk.erase_user` leaves only this made-up user name). */
export const isErasedAccount = (username: string | null | undefined): boolean => /^silinmis-[0-9a-f]+$/.test(username ?? "");

/** Actions the backend can undo (`POST /audit/{id}/undo`). */
export const UNDOABLE = new Set(["booking.create", "series.create", "booking.move", "booking.cancel"]);

/** A wizard programme (`program.create` / `program.restore`, `undo_via: "program_draft"`) is undone by the drafts undo. */
export const isProgramUndo = (e: Pick<AuditEvent, "undo_via">) => e.undo_via === "program_draft";

export const canUndo = (e: Pick<AuditEvent, "reversible" | "undone" | "action" | "undo_of" | "undo_via">) =>
  e.reversible && !e.undone && !e.undo_of && (UNDOABLE.has(e.action) || isProgramUndo(e));

/** Archived kinds in the order the success message lists them. */
export const ARCHIVED_KINDS = ["program", "faculty", "courses", "sections", "requests", "people", "rules"] as const;

/** `{sections: [ids], …}` → [["sections", 3], …] for the kinds with something archived, in ARCHIVED_KINDS order. */
export function archivedCounts(archived: Record<string, readonly number[]> | null | undefined): [string, number][] {
  if (!archived) return [];
  const known = ARCHIVED_KINDS.filter((k) => (archived[k]?.length ?? 0) > 0).map((k) => [k, archived[k]!.length] as [string, number]);
  const other = Object.entries(archived).filter(([k, v]) => !(ARCHIVED_KINDS as readonly string[]).includes(k) && v.length > 0).map(([k, v]) => [k, v.length] as [string, number]);
  return [...known, ...other];
}

/** 409 `blocked` on a programme undo: the blockers in the UI language. */
export function undoBlockers(data: Record<string, unknown>, locale: string): string[] {
  if (!Array.isArray(data.blockers)) return [];
  return data.blockers
    .map((b) => {
      if (!b || typeof b !== "object") return null;
      const text = (b as Record<string, unknown>).text;
      if (text && typeof text === "object") {
        const tx = text as Record<string, unknown>;
        const v = (locale === "tr" ? [tx.tr, tx.en] : [tx.en, tx.tr]).find((x): x is string => typeof x === "string" && !!x.trim());
        if (v) return v;
      }
      const code = (b as Record<string, unknown>).code;
      return typeof code === "string" ? code : null;
    })
    .filter((x): x is string => !!x);
}

export interface DiffRow {
  field: string;
  before: unknown;
  after: unknown;
  changed: boolean;
}

/**
 * Rows for the diff table: `diff` ({field: [old, new]}) when the backend computed one, else the union of
 * `before` and `after` keys (a create has only after, a delete only before). Secrets arrive as "***".
 */
export function diffRows(e: Pick<AuditEvent, "before" | "after" | "diff">): DiffRow[] {
  const diff = e.diff ?? null;
  if (diff && Object.keys(diff).length) {
    return Object.entries(diff).map(([field, v]) => {
      const pair = Array.isArray(v) && v.length === 2 ? v : [undefined, v];
      return { field, before: pair[0], after: pair[1], changed: true };
    });
  }
  const before = e.before ?? {};
  const after = e.after ?? {};
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  return keys.map((field) => ({ field, before: before[field], after: after[field], changed: JSON.stringify(before[field]) !== JSON.stringify(after[field]) }));
}

/** BUG-02: the field column of the diff table in the UI language ("room_id" → "Derslik" / "Room"). */
export const AUDIT_FIELD_KEYS: Record<string, MessageKey> = {
  id: "wave1.audit.f.id",
  room_id: "wave1.audit.f.room_id",
  new_room_id: "wave1.audit.f.new_room_id",
  user_id: "wave1.audit.f.user_id",
  owner_user_id: "wave1.audit.f.owner_user_id",
  created_by: "wave1.audit.f.created_by",
  cancelled_by: "wave1.audit.f.cancelled_by",
  decided_by: "wave1.audit.f.decided_by",
  approver_id: "wave1.audit.f.approver_id",
  department_id: "wave1.audit.f.department_id",
  period_id: "wave1.audit.f.period_id",
  term_id: "wave1.audit.f.term_id",
  series_id: "wave1.audit.f.series_id",
  room_group_id: "wave1.audit.f.room_group_id",
  building_id: "wave1.audit.f.building_id",
  schedule_id: "wave1.audit.f.schedule_id",
  default_schedule_id: "wave1.audit.f.default_schedule_id",
  role_id: "wave1.audit.f.role_id",
  date: "wave1.audit.f.date",
  start_period: "wave1.audit.f.start_period",
  end_period: "wave1.audit.f.end_period",
  status: "wave1.audit.f.status",
  notes: "wave1.audit.f.notes",
  headcount: "wave1.audit.f.headcount",
  cancel_reason: "wave1.audit.f.cancel_reason",
  name: "wave1.audit.f.name",
  code: "wave1.audit.f.code",
  display_name: "wave1.audit.f.display_name",
  description: "wave1.audit.f.description",
  capacity: "wave1.audit.f.capacity",
  exam_capacity: "wave1.audit.f.exam_capacity",
  is_bookable: "wave1.audit.f.is_bookable",
  bookable: "wave1.audit.f.bookable",
  location: "wave1.audit.f.location",
  tags: "wave1.audit.f.tags",
  pos: "wave1.audit.f.pos",
  email: "wave1.audit.f.email",
  username: "wave1.audit.f.username",
  firstname: "wave1.audit.f.firstname",
  lastname: "wave1.audit.f.lastname",
  full_name: "wave1.audit.f.full_name",
  enabled: "wave1.audit.f.enabled",
  permissions: "wave1.audit.f.permissions",
  days: "wave1.audit.f.days",
  time_start: "wave1.audit.f.time_start",
  time_end: "wave1.audit.f.time_end",
  date_start: "wave1.audit.f.date_start",
  date_end: "wave1.audit.f.date_end",
  start_date: "wave1.audit.f.start_date",
  end_date: "wave1.audit.f.end_date",
  key: "wave1.audit.f.key",
  value: "wave1.audit.f.value",
  is_selectable: "wave1.audit.f.is_selectable",
  // #236: every other field the backend writes into an event (approvals, imports, runs, accounts, sign-in, KVKK…)
  account_disabled: "wave1.audit.f.account_disabled",
  account_verified: "wave1.audit.f.account_verified",
  action: "wave1.audit.f.action",
  active: "wave1.audit.f.active",
  active_plan_id: "wave1.audit.f.active_plan_id",
  active_plan_ids: "wave1.audit.f.active_plan_ids",
  active_run_id: "wave1.audit.f.active_run_id",
  actor_id: "wave1.audit.f.actor_id",
  ai_excluded: "wave1.audit.f.ai_excluded",
  all: "wave1.audit.f.all",
  allow_self_approve: "wave1.audit.f.allow_self_approve",
  alternative: "wave1.audit.f.alternative",
  applied: "wave1.audit.f.applied",
  approvals: "wave1.audit.f.approvals",
  approves_for: "wave1.audit.f.approves_for",
  archived: "wave1.audit.f.archived",
  args: "wave1.audit.f.args",
  assignments: "wave1.audit.f.assignments",
  auth_method: "wave1.audit.f.auth_method",
  auth_source: "wave1.audit.f.auth_source",
  backed_up: "wave1.audit.f.backed_up",
  base_run_id: "wave1.audit.f.base_run_id",
  booked: "wave1.audit.f.booked",
  booking_id: "wave1.audit.f.booking_id",
  booking_ids: "wave1.audit.f.booking_ids",
  booking_periods_updated: "wave1.audit.f.booking_periods_updated",
  bot: "wave1.audit.f.bot",
  broken: "wave1.audit.f.broken",
  by: "wave1.audit.f.by",
  calendar: "wave1.audit.f.calendar",
  calendar_deleted: "wave1.audit.f.calendar_deleted",
  category: "wave1.audit.f.category",
  changed: "wave1.audit.f.changed",
  changed_request_ids: "wave1.audit.f.changed_request_ids",
  channel: "wave1.audit.f.channel",
  checksum: "wave1.audit.f.checksum",
  claim: "wave1.audit.f.claim",
  compare_to_run_id: "wave1.audit.f.compare_to_run_id",
  competing_with: "wave1.audit.f.competing_with",
  config: "wave1.audit.f.config",
  confirmed_bulk: "wave1.audit.f.confirmed_bulk",
  conflicts: "wave1.audit.f.conflicts",
  consent_id: "wave1.audit.f.consent_id",
  constraint_id: "wave1.audit.f.constraint_id",
  constraint_ids: "wave1.audit.f.constraint_ids",
  constraints: "wave1.audit.f.constraints",
  content_version: "wave1.audit.f.content_version",
  count: "wave1.audit.f.count",
  counts: "wave1.audit.f.counts",
  course_id: "wave1.audit.f.course_id",
  created: "wave1.audit.f.created",
  created_at: "wave1.audit.f.created_at",
  day: "wave1.audit.f.day",
  decisions: "wave1.audit.f.decisions",
  deleted_constraint_id: "wave1.audit.f.deleted_constraint_id",
  departments: "wave1.audit.f.departments",
  details: "wave1.audit.f.details",
  device: "wave1.audit.f.device",
  devices_revoked: "wave1.audit.f.devices_revoked",
  diagnosis: "wave1.audit.f.diagnosis",
  disabled: "wave1.audit.f.disabled",
  domain: "wave1.audit.f.domain",
  draft_id: "wave1.audit.f.draft_id",
  draft_run_id: "wave1.audit.f.draft_run_id",
  email_at_login: "wave1.audit.f.email_at_login",
  emailed: "wave1.audit.f.emailed",
  enforced: "wave1.audit.f.enforced",
  enrolment: "wave1.audit.f.enrolment",
  entity: "wave1.audit.f.entity",
  entity_id: "wave1.audit.f.entity_id",
  entity_type: "wave1.audit.f.entity_type",
  error: "wave1.audit.f.error",
  event: "wave1.audit.f.event",
  event_ids: "wave1.audit.f.event_ids",
  exam_run_id: "wave1.audit.f.exam_run_id",
  expires_at: "wave1.audit.f.expires_at",
  expires_before_start_minutes: "wave1.audit.f.expires_before_start_minutes",
  export_scopes: "wave1.audit.f.export_scopes",
  ext: "wave1.audit.f.ext",
  faculty_id: "wave1.audit.f.faculty_id",
  failed_count: "wave1.audit.f.failed_count",
  failures: "wave1.audit.f.failures",
  feature_id: "wave1.audit.f.feature_id",
  features: "wave1.audit.f.features",
  feedback: "wave1.audit.f.feedback",
  feedback_id: "wave1.audit.f.feedback_id",
  fields: "wave1.audit.f.fields",
  filename: "wave1.audit.f.filename",
  files: "wave1.audit.f.files",
  filterable: "wave1.audit.f.filterable",
  force_change: "wave1.audit.f.force_change",
  force_password_reset: "wave1.audit.f.force_password_reset",
  forced: "wave1.audit.f.forced",
  group_id: "wave1.audit.f.group_id",
  hard_score: "wave1.audit.f.hard_score",
  hardness: "wave1.audit.f.hardness",
  held_until: "wave1.audit.f.held_until",
  hint: "wave1.audit.f.hint",
  hold_minutes: "wave1.audit.f.hold_minutes",
  host: "wave1.audit.f.host",
  icon: "wave1.audit.f.icon",
  identity_check: "wave1.audit.f.identity_check",
  ids: "wave1.audit.f.ids",
  instructor_id: "wave1.audit.f.instructor_id",
  instructor_ids: "wave1.audit.f.instructor_ids",
  intake_enabled: "wave1.audit.f.intake_enabled",
  invite_id: "wave1.audit.f.invite_id",
  invocation_id: "wave1.audit.f.invocation_id",
  is_active: "wave1.audit.f.is_active",
  is_secret: "wave1.audit.f.is_secret",
  item: "wave1.audit.f.item",
  joint_with: "wave1.audit.f.joint_with",
  keep_passkeys: "wave1.audit.f.keep_passkeys",
  keys_set: "wave1.audit.f.keys_set",
  kind: "wave1.audit.f.kind",
  label: "wave1.audit.f.label",
  language: "wave1.audit.f.language",
  lead_time_workdays: "wave1.audit.f.lead_time_workdays",
  legacy_crbs_id: "wave1.audit.f.legacy_crbs_id",
  legacy_crbs_room_id: "wave1.audit.f.legacy_crbs_room_id",
  legacy_crbs_session_id: "wave1.audit.f.legacy_crbs_session_id",
  legacy_crbs_user_id: "wave1.audit.f.legacy_crbs_user_id",
  legal_basis: "wave1.audit.f.legal_basis",
  legal_hold: "wave1.audit.f.legal_hold",
  legal_hold_reason: "wave1.audit.f.legal_hold_reason",
  live_run_id: "wave1.audit.f.live_run_id",
  locale: "wave1.audit.f.locale",
  locked: "wave1.audit.f.locked",
  logged_in: "wave1.audit.f.logged_in",
  mapped_role: "wave1.audit.f.mapped_role",
  max_active_bookings: "wave1.audit.f.max_active_bookings",
  message: "wave1.audit.f.message",
  messages: "wave1.audit.f.messages",
  method: "wave1.audit.f.method",
  mfa_lock_cleared: "wave1.audit.f.mfa_lock_cleared",
  minutes: "wave1.audit.f.minutes",
  missing: "wave1.audit.f.missing",
  mode: "wave1.audit.f.mode",
  model: "wave1.audit.f.model",
  models: "wave1.audit.f.models",
  nightly_refresh: "wave1.audit.f.nightly_refresh",
  not_booked: "wave1.audit.f.not_booked",
  note: "wave1.audit.f.note",
  observations: "wave1.audit.f.observations",
  ok: "wave1.audit.f.ok",
  on_behalf_of: "wave1.audit.f.on_behalf_of",
  option: "wave1.audit.f.option",
  options: "wave1.audit.f.options",
  others: "wave1.audit.f.others",
  override: "wave1.audit.f.override",
  owned_calendar: "wave1.audit.f.owned_calendar",
  params: "wave1.audit.f.params",
  parent_plan_id: "wave1.audit.f.parent_plan_id",
  password_change: "wave1.audit.f.password_change",
  password_hash: "wave1.audit.f.password_hash",
  periods: "wave1.audit.f.periods",
  periods_json: "wave1.audit.f.periods_json",
  plan_id: "wave1.audit.f.plan_id",
  policy: "wave1.audit.f.policy",
  preview_of: "wave1.audit.f.preview_of",
  priority: "wave1.audit.f.priority",
  program_audit_id: "wave1.audit.f.program_audit_id",
  program_id: "wave1.audit.f.program_id",
  provider: "wave1.audit.f.provider",
  public: "wave1.audit.f.public",
  radius: "wave1.audit.f.radius",
  re_solve: "wave1.audit.f.re_solve",
  reason: "wave1.audit.f.reason",
  reason_code: "wave1.audit.f.reason_code",
  refused: "wave1.audit.f.refused",
  refused_dates: "wave1.audit.f.refused_dates",
  remaining: "wave1.audit.f.remaining",
  removed: "wave1.audit.f.removed",
  request: "wave1.audit.f.request",
  request_ids: "wave1.audit.f.request_ids",
  require_idp_mfa: "wave1.audit.f.require_idp_mfa",
  restored: "wave1.audit.f.restored",
  restored_from: "wave1.audit.f.restored_from",
  result: "wave1.audit.f.result",
  retain_days: "wave1.audit.f.retain_days",
  review: "wave1.audit.f.review",
  revoke: "wave1.audit.f.revoke",
  role: "wave1.audit.f.role",
  room: "wave1.audit.f.room",
  room_ids: "wave1.audit.f.room_ids",
  rotated: "wave1.audit.f.rotated",
  rows: "wave1.audit.f.rows",
  rows_imported: "wave1.audit.f.rows_imported",
  rule: "wave1.audit.f.rule",
  rule_id: "wave1.audit.f.rule_id",
  rules: "wave1.audit.f.rules",
  run_id: "wave1.audit.f.run_id",
  scenario: "wave1.audit.f.scenario",
  scope: "wave1.audit.f.scope",
  scope_id: "wave1.audit.f.scope_id",
  scope_kind: "wave1.audit.f.scope_kind",
  secret: "wave1.audit.f.secret",
  section_id: "wave1.audit.f.section_id",
  sections: "wave1.audit.f.sections",
  self_service: "wave1.audit.f.self_service",
  server_kind: "wave1.audit.f.server_kind",
  session_id: "wave1.audit.f.session_id",
  sessions_epoch: "wave1.audit.f.sessions_epoch",
  sessions_revoked: "wave1.audit.f.sessions_revoked",
  setup: "wave1.audit.f.setup",
  sha12: "wave1.audit.f.sha12",
  show_bookings: "wave1.audit.f.show_bookings",
  signed: "wave1.audit.f.signed",
  size: "wave1.audit.f.size",
  solver_tag: "wave1.audit.f.solver_tag",
  source: "wave1.audit.f.source",
  state: "wave1.audit.f.state",
  step: "wave1.audit.f.step",
  steps: "wave1.audit.f.steps",
  stored: "wave1.audit.f.stored",
  subject: "wave1.audit.f.subject",
  submission: "wave1.audit.f.submission",
  suggestion: "wave1.audit.f.suggestion",
  tag: "wave1.audit.f.tag",
  term_code: "wave1.audit.f.term_code",
  theme: "wave1.audit.f.theme",
  threads: "wave1.audit.f.threads",
  to: "wave1.audit.f.to",
  to_domain: "wave1.audit.f.to_domain",
  transfer: "wave1.audit.f.transfer",
  trusted_devices: "wave1.audit.f.trusted_devices",
  type: "wave1.audit.f.type",
  undo_of: "wave1.audit.f.undo_of",
  undo_until: "wave1.audit.f.undo_until",
  unit: "wave1.audit.f.unit",
  until: "wave1.audit.f.until",
  updated: "wave1.audit.f.updated",
  vapid_public_key: "wave1.audit.f.vapid_public_key",
  verified_only: "wave1.audit.f.verified_only",
  version: "wave1.audit.f.version",
  via: "wave1.audit.f.via",
  vision_enabled: "wave1.audit.f.vision_enabled",
  warnings_count: "wave1.audit.f.warnings_count",
  webhook_set: "wave1.audit.f.webhook_set",
  week_count: "wave1.audit.f.week_count",
  weeks: "wave1.audit.f.weeks",
  weight: "wave1.audit.f.weight",
  wish: "wave1.audit.f.wish",
  write_through: "wave1.audit.f.write_through",
  merged_name: "wave1.audit.f.merged_name",
  merged_id: "wave1.audit.f.merged_id",
  moved_records: "wave1.audit.f.moved_records",
  moved_classes: "wave1.audit.f.moved_classes",
  moved_requests: "wave1.audit.f.moved_requests",
  moved_exams: "wave1.audit.f.moved_exams",
  moved_people: "wave1.audit.f.moved_people",
  moved_memberships: "wave1.audit.f.moved_memberships",
  moved_bookings: "wave1.audit.f.moved_bookings",
  moved_series: "wave1.audit.f.moved_series",
  moved_room_permissions: "wave1.audit.f.moved_room_permissions",
  moved_channels: "wave1.audit.f.moved_channels",
  moved_priorities: "wave1.audit.f.moved_priorities",
  moved_calendar_links: "wave1.audit.f.moved_calendar_links",
  moved_habits: "wave1.audit.f.moved_habits",
  moved_rules: "wave1.audit.f.moved_rules",
  moved_wishes: "wave1.audit.f.moved_wishes",
  moved_settings: "wave1.audit.f.moved_settings",
};

/** A field's label; a field without one reads as plain words ("max_active_bookings" → "Max active bookings"), never a key. */
export function fieldLabel(field: string, t: (key: MessageKey, vars?: Record<string, string | number>) => string): string {
  const key = AUDIT_FIELD_KEYS[field];
  if (key) return t(key);
  const words = field.replace(/_id$/, "").replace(/[._]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : field;
}

/** `refs` of an audit event (app/services/audit_refs.py): {field: {id: name}}, only names this viewer may see. */
export type AuditRefs = Record<string, Record<string, string>>;

/** the page's date patterns (DateFormatter) */
export type AuditDates = { wallTime: (iso: string) => string; dateTime: (iso: string) => string; short: (day: string) => string };

/** A diff cell: the name the backend resolved for an id field ("A 101" for room_id 14), else {@link valueText}. */
export function diffValueText(field: string, v: unknown, refs?: AuditRefs | null, words?: { yes: string; no: string }, dates?: AuditDates): string {
  if ((typeof v === "number" || typeof v === "string") && v !== "") {
    const name = refs?.[field]?.[String(v)];
    if (name) return name;
  }
  // R15 ADM-007: "2027-02-09T11:50:00+03:00" is a deadline on the booking clock, a stamp without an offset is UTC
  if (dates && typeof v === "string") {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) return /[+-]\d{2}:?\d{2}$/.test(v) ? dates.wallTime(v) : dates.dateTime(v);
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return dates.short(v);
  }
  return valueText(v, words);
}

/** A value as one line: null / empty → "—", objects as compact JSON, booleans as ✓ / ✗ words by the caller. */
export function valueText(v: unknown, words: { yes: string; no: string } = { yes: "true", no: "false" }): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? words.yes : words.no;
  if (typeof v === "string" || typeof v === "number") return String(v);
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

/** Filter state → `GET /audit` query (empty fields dropped; dates as ISO days). */
export interface AuditFilterForm {
  entityType: string;
  entityId: string;
  action: string;
  actorId: string;
  from: string;
  to: string;
}

export const emptyAuditFilters: AuditFilterForm = { entityType: "", entityId: "", action: "", actorId: "", from: "", to: "" };

export function auditQuery(f: AuditFilterForm): { entity_type?: string; entity_id?: string; action?: string; actor_id?: number; from?: string; to?: string } {
  const out: ReturnType<typeof auditQuery> = {};
  if (f.entityType) out.entity_type = f.entityType;
  if (f.entityId.trim()) out.entity_id = f.entityId.trim();
  if (f.action) out.action = f.action;
  if (f.actorId && Number(f.actorId) > 0) out.actor_id = Number(f.actorId);
  if (/^\d{4}-\d{2}-\d{2}$/.test(f.from)) out.from = f.from;
  if (/^\d{4}-\d{2}-\d{2}$/.test(f.to)) out.to = f.to;
  return out;
}

/** 409 on undo: `changed_since` (later edits) or `conflict` with T1 alternatives for a taken slot. */
export function undoReasons(data: Record<string, unknown>): { later: number | null; alternatives: string[] } {
  // changed_since: `later` = ids of the events after this one
  const later = Array.isArray(data.later) ? data.later.length : typeof data.later === "number" ? data.later : null;
  const alts = Array.isArray(data.alternatives)
    ? data.alternatives
        .map((a) => (a && typeof a === "object" ? ((a as Record<string, unknown>).name ?? (a as Record<string, unknown>).room_name ?? (a as Record<string, unknown>).code) : null))
        .filter((x): x is string => typeof x === "string")
    : [];
  return { later, alternatives: alts };
}
