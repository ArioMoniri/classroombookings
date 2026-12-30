"use client";
import { CalendarOff } from "lucide-react";
import { holidayLine } from "@/lib/holiday";
import { useI18n } from "@/lib/i18n/provider";

/** ADM-002: the shown day is closed. The classes stay on the board, to plan their make-ups from, and the line says that
 * none of them meets. */
export function HolidayNote({ name }: { name: string }) {
  const { t } = useI18n();
  return (
    <p className="flex items-start gap-2 rounded-xl bg-fill-3 px-3 py-2 type-callout text-label-1" role="status" data-testid="holiday-note">
      <CalendarOff className="mt-0.5 size-4 shrink-0 text-label-2" aria-hidden />
      <span>
        <span className="font-semibold">{holidayLine(name, t)}</span> {t("closedDays.noClasses")}
      </span>
    </p>
  );
}
