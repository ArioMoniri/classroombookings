import { HydrationGate } from "@/components/common/hydration-gate";
import { Suspense } from "react";
import { LegacyTabRedirect } from "@/components/settings/legacy-tab-redirect";
import { settingsRedirect } from "@/components/settings/settings-redirects";
import { SettingsView } from "@/components/settings/settings-view";
import { localizedTitle } from "@/lib/i18n/server";

export const generateMetadata = localizedTitle("titles.settings");

/**
 * Tercihler (IA lane C, docs/design/v3/ia-simplify-2026-12.md §3.4): the personal tabs only. Every former
 * organisation tab (`?tab=general|email|ai|solver|import|integrations|slots|sso|channels|signin-security|learning`,
 * the older `users` and `booking-rules`) redirects to its Kurulum page and `#card` (settings-redirects.ts), so old links,
 * bookmarks and the in-app links that still point here keep working. ENH R4 #105: the redirect runs on the client
 * (legacy-tab-redirect.tsx) because the target needs a permission: a booker lands on her own page, not a refusal.
 */
export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const tab = (await searchParams).tab;
  const first = Array.isArray(tab) ? tab[0] : tab;
  if (settingsRedirect(first)) return <LegacyTabRedirect tab={first as string} />;
  return (
    <Suspense fallback={null}>
      <HydrationGate>
        <SettingsView />
      </HydrationGate>
    </Suspense>
  );
}
