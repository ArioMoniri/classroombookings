import { Suspense } from "react";
import { HydrationGate } from "@/components/common/hydration-gate";
import { PlanningSettings } from "@/components/admin/planning-settings";
import { localizedTitle } from "@/lib/i18n/server";

export const generateMetadata = localizedTitle("titles.adminPlanning");

/** Kurulum › Planlama ayarları (IA lane C): solver, relaxation, slot display, learning memory, import sources. */
export default function PlanningSettingsPage() {
  return (
    <Suspense fallback={null}>
      <HydrationGate>
        <PlanningSettings />
      </HydrationGate>
    </Suspense>
  );
}
