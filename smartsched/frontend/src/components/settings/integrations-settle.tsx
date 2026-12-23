"use client";
/**
 * F-MB-1 (fix-b-2026-10-18): the calendar cards each grow when their own settings answer (the calendar sync card by
 * the whole CAL-09 export block) and pushed the cards below them down (CLS 0.41 at 390, `calendar-push-admin`).
 * One placeholder holds the group until the three answers are in (or SETTLE_CAP_MS), then the cards appear together.
 * IA lane C: the cards live in the integrations hub's calendar sheet (`/admin/integrations?area=calendar&setup=…`).
 */
import { SettleGate } from "@/components/common/settle-gate";
import { useIntegrationSettings } from "@/lib/api/approval-first";
import { useExportAdminSettings } from "@/lib/api/calendar-export";
import { usePublicSettings } from "@/lib/api/public-schedule";

export function CalendarSettle({ children }: { children: React.ReactNode }) {
  const sync = useIntegrationSettings();
  const exportAdmin = useExportAdminSettings();
  const publicSettings = usePublicSettings();
  const ready = [sync, exportAdmin, publicSettings].every((q) => !q.isPending);
  return (
    <SettleGate ready={ready} testId="integrations-loading" placeholderClassName="min-h-[70dvh] rounded-2xl bg-fill-3 animate-pulse motion-reduce:animate-none">
      {children}
    </SettleGate>
  );
}
