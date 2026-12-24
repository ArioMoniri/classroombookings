"use client";
/**
 * ENH R4 #105: `/settings?tab=<old organisation tab>` once the permissions are known. An admin goes to the Kurulum
 * page and card (as before, FLT R2 #42); a booker who follows an old bookmark or mail lands on her own Tercihler /
 * Profil page instead of "Bu sayfaya erişiminiz yok". The server page (`app/(app)/settings/page.tsx`) only decides
 * that the tab is a legacy one; the permission check needs the client's `GET /auth/me`.
 */
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Loading } from "@/components/admin/kit";
import { wave1Requirement } from "@/components/admin/wave1-sections";
import { hasPermission, routeRequirement } from "@/lib/permissions";
import { usePermissions } from "@/lib/permissions";
import { settingsRedirect } from "./settings-redirects";

/** May `perms` open the setup page behind `href` (query and anchor ignored)? Same rule as the AdminGate. */
export function canOpenSetupPage(perms: readonly string[] | undefined | null, href: string): boolean {
  const path = href.split(/[?#]/)[0] ?? href;
  return hasPermission(perms, wave1Requirement(path) ?? routeRequirement(path));
}

export function LegacyTabRedirect({ tab }: { tab: string }) {
  const router = useRouter();
  const { perms, loading } = usePermissions();
  useEffect(() => {
    if (loading) return;
    router.replace(settingsRedirect(tab, (href) => canOpenSetupPage(perms, href)) ?? "/settings");
  }, [loading, perms, router, tab]);
  return <Loading />;
}
