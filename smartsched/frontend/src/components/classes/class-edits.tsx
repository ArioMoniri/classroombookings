"use client";
/**
 * The people's changes in the inspector's history (calendar.md §5.3 "moves and locks with who/when and per-entry
 * Geri al"): `GET /terms/{id}/classes/{id}` `edits`. An entry can be undone while nothing changed after it; the undo
 * is an ordinary edit (restore / request update), so it is checked, scored and audited again.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { spanText } from "@/components/timetable/model/check";
import { calendarApi, calKeys } from "@/lib/api/calendar";
import type { ClassEdit } from "@/lib/api/classes";
import { api } from "@/lib/api/endpoints";
import { serverMessage } from "@/lib/api/error-text";
import { qk } from "@/lib/api/hooks";
import { intlLocale } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { dayName } from "@/lib/time";
import { serverDate } from "@/lib/server-time";

const FIELDS = new Set(["enrolment", "requested_room_ids", "requested_building", "day", "start_period", "end_period", "weeks", "notes", "definitive_room_ids"]);

export function ClassEdits({ edits, runId, requestId, readOnly = false }: { edits: ClassEdit[]; runId: number | null; requestId: number | null; readOnly?: boolean }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<number | null>(null);
  const cell = (c: ClassEdit["to"]) => (c ? `${c.room_codes.join(" + ") || "—"} ${dayName(c.day, locale, "short")} ${spanText(c.start_period, c.end_period)}` : "");
  const what = (e: ClassEdit): string => {
    if (e.kind === "request") {
      const field = t(`classes.history.field.${(FIELDS.has(e.field ?? "") ? e.field : "other") as "enrolment"}`);
      return `${field}: ${e.from_text ?? "—"} → ${e.to_text ?? "—"}`;
    }
    if (e.to && e.from) {
      const weeks = e.to.weeks.length && e.to.weeks.length < e.from.weeks.length ? ` · ${t("calendar.insp.weeks", { weeks: e.to.weeks.join(", ") })}` : "";
      return `${e.kind === "undo" ? `${t("classes.history.undo")} · ` : ""}${cell(e.from)} → ${cell(e.to)}${weeks}`;
    }
    return t(`classes.history.${e.kind}`);
  };
  const undo = async (e: ClassEdit) => {
    if (busy !== null) return;
    setBusy(e.event_id);
    try {
      if (e.undo && runId !== null) await calendarApi.restore(runId, e.undo);
      else if (e.undo_request && requestId !== null) await api.requests.updateMeeting(requestId, e.undo_request);
      toast.success(t("calendar.toast.undone", { label: what(e) }));
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["class-detail"] }),
        qc.invalidateQueries({ queryKey: ["classes"] }),
        ...(runId !== null ? [qc.invalidateQueries({ queryKey: calKeys.index(runId) }), qc.invalidateQueries({ queryKey: qk.run(runId) })] : []),
      ]);
    } catch (err) {
      toast.error(t("calendar.toast.undoFailed", { reason: serverMessage(err, locale) ?? (err instanceof Error ? err.message : String(err)) }));
    } finally {
      setBusy(null);
    }
  };
  return (
    <ul className="flex flex-col gap-2 type-footnote" data-testid="class-edits">
      {edits.map((e) => (
        <li key={e.event_id} className="flex items-start gap-2">
          <span className="min-w-0 flex-1">
            <span className="block break-words tabular-nums">{what(e)}</span>
            <span className="block type-caption text-label-3">
              {[e.by, new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" }).format(serverDate(e.at))].filter(Boolean).join(" · ")}
            </span>
          </span>
          {!readOnly && (e.undo || e.undo_request) ? (
            <Button size="xs" variant="ghost" className="shrink-0 pointer-coarse:min-h-11" busy={busy === e.event_id} onClick={() => void undo(e)} aria-label={t("classes.history.undoThis", { what: what(e) })}>
              {t("calendar.toast.undo")}
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
