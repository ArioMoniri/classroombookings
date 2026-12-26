"use client";
/**
 * Exam dates chosen by the solver (roadmap AS-19), off by default and only in an exam draft's advanced box: exams with a
 * date range, no start or no date at all get a date and slot; an exam with a date and a time never moves
 * (`app/services/exam_windows.py`). The exam period is for the exams that have no date in the list.
 */
import { DateField } from "@/components/ui/date-field";
import { Switch } from "@/components/ui/switch";
import type { DraftParams } from "@/lib/api/studio-schemas";
import { useI18n } from "@/lib/i18n/provider";
import { useStudio } from "./studio-context";

const FIELDS = [
  ["exam_window_start", "from"],
  ["exam_window_end", "to"],
] as const;

export function ExamDates() {
  const { t } = useI18n();
  const { kind, local, dispatch } = useStudio();
  if (kind !== "EXAM") return null;
  const p = local.params;
  const set = (params: Partial<DraftParams>) => dispatch({ type: "setParams", params });
  const on = p.schedule_exam_dates === true;
  const start = p.exam_window_start ?? "";
  // the first day moves the last one along: the draft never holds an end before its start
  const change = (key: "exam_window_start" | "exam_window_end", iso: string) =>
    set(key === "exam_window_start" && p.exam_window_end && iso > p.exam_window_end ? { [key]: iso, exam_window_end: iso } : { [key]: iso || null });
  return (
    <div className="grid gap-3 border-t pt-3" data-testid="exam-dates">
      <label className="flex items-start gap-2.5 text-sm">
        <Switch checked={on} onCheckedChange={(v) => set({ schedule_exam_dates: v ? true : null })} className="mt-0.5" data-testid="schedule-exam-dates" />
        <span>
          {t("studio.examDates.switch")}
          <span className="block text-xs text-label-2">{t("studio.examDates.help")}</span>
        </span>
      </label>
      {on ? (
        <div className="grid gap-1.5">
          <div className="grid gap-3 sm:grid-cols-2">
            {FIELDS.map(([key, label]) => (
              <div key={key} className="grid gap-1">
                <label htmlFor={key} className="type-footnote font-semibold text-label-2">
                  {t(`studio.examDates.${label}`)}
                </label>
                <DateField id={key} value={p[key] ?? ""} min={key === "exam_window_end" && start ? start : undefined} onChange={(iso) => change(key, iso)} aria-describedby="exam-window-help" data-testid={key} />
              </div>
            ))}
          </div>
          <p id="exam-window-help" className="type-footnote text-label-2">
            {t("studio.examDates.periodHelp")}
          </p>
        </div>
      ) : null}
    </div>
  );
}
