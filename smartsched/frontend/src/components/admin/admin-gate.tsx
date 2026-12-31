"use client";
/**
 * Permission gate + section navigation for /admin/* (CRBS `MY_Controller::require_permission`). The
 * backend enforces every permission again; this only keeps people out of screens that would 403.
 *
 * IA simplification (docs/design/v3/ia-simplify-2026-12.md §3.3, lane B): the strip of 20 pills is gone. A setup
 * page gets the crumb "Kurulum › <section>" and the section rail (its sibling pages, a list at ≥ 1280 px and a
 * select below); the /admin index is the one place that lists every page.
 */
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { crbsError } from "@/lib/api/crbs";
import { canAccessRoute, hasPermission, usePermissions } from "@/lib/permissions";
import { useI18n } from "@/lib/i18n/provider";
import { bookingErrorMessage } from "@/components/bookings/booking-errors";
import { useProfileLanguage } from "@/components/bookings/use-booking-format";
import { Loading } from "./kit";
import { NoAccess } from "@/components/common/no-access";
import { SectionRail } from "./section-rail";
import { setupSectionFor, setupSectionsFor, wave1Requirement } from "./wave1-sections";

export function AdminGate({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const { perms, loading } = usePermissions();
  useProfileLanguage();
  if (loading) return <Loading />;
  // wave-1 screens carry their own permission (audit.view need not come with a setup.* right)
  const w1 = wave1Requirement(pathname);
  if (!(w1 !== undefined ? hasPermission(perms, w1) : canAccessRoute(perms, pathname))) return <NoAccess title={t("crbs.admin.noAccessTitle")} body={t("crbs.admin.noAccessBody")} />;
  const current = pathname === "/admin" ? undefined : setupSectionFor(pathname);
  if (!current) return <>{children}</>;
  const pages = setupSectionsFor(perms).filter((s) => s.group === current.group);
  return (
    <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:gap-8">
      <SectionRail current={current} pages={pages} pathname={pathname} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Toast for admin mutations: the backend's reason in the user's language where a code exists. */
export function useErrorToast() {
  const { t } = useI18n();
  return (e: unknown) => toast.error(bookingErrorMessage(crbsError(e), t));
}
