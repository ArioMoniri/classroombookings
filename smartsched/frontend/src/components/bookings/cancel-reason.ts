/**
 * The cancel reason of a booking as the reader should see it: a person's words as typed, or a *code* the backend
 * writes (`replaced_by_series:<id>`, T-R2-17 / R2-M-18; `undo_of:<audit id>`, T-R2-31) rendered in the UI language.
 * #317: a sentence the system wrote ("Aynı saat başka bir talebe verildi / the slot was given to another request") is
 * stored in both languages or in English; it reads in the UI language too, also on rows written earlier.
 */
import type { MessageKey } from "@/lib/i18n";

type T = (key: MessageKey, values?: Record<string, string | number>) => string;

/** English half of the system's sentences → message. Known sentences only: a person's "a / b" stays as typed. */
const SYSTEM: Record<string, MessageKey> = {
  "the slot was given to another request": "approvals.reasons.slot_taken",
  "room unavailable": "approvals.reasons.room_unavailable",
  "room closed": "approvals.reasons.room_closed",
  "not enough seats": "approvals.reasons.capacity",
  "against the booking policy": "approvals.reasons.policy",
  "not among the approved dates": "approvals.system.notAmong",
  "the slot was taken before approval": "approvals.system.takenBefore",
  "started before it was approved": "approvals.system.started",
  "not approved before the start": "approvals.system.notApproved",
  "approval expired": "approvals.system.notApproved",
  "withdrawn by the requester": "approvals.system.withdrawn",
  "rejected by the approver": "approvals.system.rejected",
};

/** A sentence of the system in the UI language; null for anything else. */
export function systemReasonText(reason: string, t: T): string | null {
  const key = SYSTEM[(reason.split(" / ").at(-1) ?? "").trim().toLowerCase()];
  if (key) return t(key);
  const closed = /^closed: (?:holiday|no_week|date_range|closed_day|None)\s*(.*)$/.exec(reason);
  if (closed) return closed[1] ? t("approvals.system.closedHoliday", { name: closed[1] }) : t("approvals.system.closedDay");
  const term = /^outside the dates of term .+ \((.+)\)$/.exec(reason);
  if (term) return t("approvals.system.outsideTerm", { span: term[1]! });
  return null;
}

export function cancelReasonText(reason: string | null | undefined, t: T): string | null {
  if (!reason) return null;
  const series = /^replaced_by_series:(\d+)$/.exec(reason);
  if (series) return t("crbs.cancel.replacedBySeries", { id: Number(series[1]) });
  const undo = /^undo_of:(\d+)$/.exec(reason);
  if (undo) return t("wave1.audit.reasonUndoOf", { id: Number(undo[1]) });
  return systemReasonText(reason, t) ?? reason;
}
