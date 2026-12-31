"use client";
/**
 * Kurulum › Planlama ayarları (`/admin/planning`; IA lane C, docs/design/v3/ia-simplify-2026-12.md §3.3, §4.3).
 * One column of cards with `#card` anchors: Çözücü (#solver), the active term's Sığmayan dersler policy
 * (#relaxation), Ders saati görünümü (#slot-display), Öğrenme belleği (#learning) and, under "Gelişmiş" (closed
 * `<details>`, Fresha pattern), the live classroombookings import hosts (#import). Every card keeps its own `can`
 * (PUT /settings: planning.admin or setup.settings; slot display, learning and the term policy: planning.admin).
 */
import { ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { PageTitle } from "@/components/admin/kit";
import { SettleStack } from "@/components/common/settle-stack";
import { LearningMemoryPanel } from "@/components/learning/learning-memory-panel";
import { RelaxationTermCard } from "@/components/runs/relaxation-term-card";
import { ImportCard } from "@/components/settings/import-hosts-card";
import { SlotDisplaySettings } from "@/components/settings/slot-display";
import { SolverCard } from "@/components/settings/solver-card";
import { useI18n } from "@/lib/i18n/provider";
import { usePermissions } from "@/lib/permissions";

export function PlanningSettings() {
  const { t } = useI18n();
  const { can } = usePermissions();
  const settingsAdmin = can(["planning.admin", "setup.settings"]);
  const planningAdmin = can("planning.admin");
  return (
    <SettleStack className="flex max-w-[960px] flex-col gap-5" data-testid="planning-settings">
      <PageTitle title={t("admin.planning.title")} subtitle={t("admin.planning.lead")} className="mb-0" />
      {settingsAdmin ? (
        <section id="solver" aria-label={t("settings.solver")} className="scroll-mt-16" data-testid="planning-solver">
          <SolverCard />
        </section>
      ) : null}
      {planningAdmin ? (
        <section id="relaxation" aria-label={t("admin.planning.relaxation")} className="scroll-mt-16 empty:hidden">
          {/* the active term's relaxation policy (term.<id>.relaxation_policy); nothing without an active term */}
          <RelaxationTermCard />
        </section>
      ) : null}
      {planningAdmin ? (
        <section id="slot-display" aria-label={t("slotDisplay.title")} className="scroll-mt-16">
          <SlotDisplaySettings />
        </section>
      ) : null}
      {planningAdmin ? (
        <section id="learning" aria-label={t("learning.memory.title")} className="scroll-mt-16">
          <LearningMemoryPanel />
        </section>
      ) : null}
      {settingsAdmin ? (
        <AdvancedFold id="import">
          <ImportCard />
        </AdvancedFold>
      ) : null}
    </SettleStack>
  );
}

/** "Gelişmiş": a native `<details>` with a 44 px summary; a `#id` deep link opens it so the card is in view. */
function AdvancedFold({ id, children }: { id: string; children: React.ReactNode }) {
  const { t } = useI18n();
  // the page renders behind HydrationGate (client only), so the hash is known at the first render; a later
  // in-page jump (⌘K row for #import while already here) opens it through the hashchange subscription
  const [open, setOpen] = useState(() => typeof window !== "undefined" && window.location.hash === `#${id}`);
  useEffect(() => {
    const onHash = () => {
      if (window.location.hash === `#${id}`) setOpen(true);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [id]);
  return (
    <details id={id} open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)} className="group scroll-mt-16 rounded-2xl bg-fill-3/40 edge-hairline" data-testid="planning-advanced">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 py-2 outline-hidden marker:hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus) [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden className="size-4 text-label-3 transition-transform duration-(--dur-fast) group-open:rotate-90 motion-reduce:transition-none" />
        <span className="type-headline text-label-1">{t("admin.advanced")}</span>
        <span className="type-footnote text-label-2">{t("admin.advancedHint")}</span>
      </summary>
      <div className="px-4 pb-4">{children}</div>
    </details>
  );
}
