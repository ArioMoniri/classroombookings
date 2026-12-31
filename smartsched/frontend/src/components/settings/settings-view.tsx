"use client";
/**
 * /settings is "Tercihler": the signed-in person's own preferences, two tabs and no permission branches
 * (IA lane C, docs/design/v3/ia-simplify-2026-12.md §3.4). The nine organisation tabs moved under Kurulum
 * (`settings-index.ts` lists every card; `settings-redirects.ts` sends the old `?tab=` links there).
 */
import { Check } from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { DESKTOP_VIEWS, PHONE_VIEWS } from "@/components/bookings/slot-display";
import { DENSITIES, useSlotOverride, type SlotOverride } from "@/components/bookings/slot-override";
import { useIsPhone } from "@/components/bookings/use-is-phone";
import { useOrgSlotDisplay } from "@/components/bookings/use-slot-display";
import { PageHeader } from "@/components/common/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ACCENTS, useAccentPreference, type Accent } from "@/components/shell/appearance";
import { AppearancePreferencesControl } from "@/components/ui/appearance-preferences";
import { NativeSelect } from "@/components/ui/native-select";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useMeFull } from "@/lib/api/shell-extra";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { crbs, crbsKeys, parseThemeChoice, type ThemeChoice } from "@/lib/api/crbs";
import { useHydrated } from "@/lib/use-hydrated";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AccountLocaleToggle } from "@/components/shell/account-locale-toggle";
import { useI18n } from "@/lib/i18n/provider";
import { useUiStore } from "@/stores/ui";

export { modelLabel } from "./ai-settings";

/** FLT R2 #42: Turkish values so the old organisation `?tab=general` can redirect to Kurulum (settings-redirects.ts) */
export const PERSONAL_TABS = ["kisisel", "gorunum"] as const;
export type PersonalTab = (typeof PERSONAL_TABS)[number];

function SettingsRow({ label, hint, htmlFor, children }: { label: string; hint?: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-6 [&:not(:last-child)]:hairline-b">
      <div className="min-w-0">
        <Label htmlFor={htmlFor} className="text-[13px] font-medium text-label-1">{label}</Label>
        {hint ? <p className="text-[12px] leading-4 text-label-2">{hint}</p> : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

const ACCENT_SWATCH: Record<Accent, string> = { blue: "#0a63d1", indigo: "#4f46e5", teal: "#0b7268", graphite: "#3d3d44", orange: "#b9470b" };

function AppearanceCard() {
  const { t } = useI18n();
  const me = useMeFull();
  const { theme, setTheme } = useTheme();
  const { accent, set } = useAccentPreference(me.data?.id);
  const density = useUiStore((st) => st.density);
  const setDensity = useUiStore((st) => st.setDensity);
  const mounted = useHydrated();
  const mode = mounted && (theme === "light" || theme === "dark") ? theme : "system";
  // FLT R3 #58: the choice follows the account (PUT /auth/profile `theme`, backend #54); the local switch stays
  // instant so there is no flash, the toast is the usual "Kaydedildi". An older backend without the field answers
  // without `theme`: the local choice still holds for this browser.
  const qc = useQueryClient();
  const saveTheme = useMutation({
    mutationFn: (choice: ThemeChoice) => crbs.auth.putProfile({ theme: choice }),
    onSuccess: (profile) => {
      qc.setQueryData(crbsKeys.profile, profile);
      toast.success(t("crbs.common.saved"));
    },
  });
  const pickTheme = (v: string) => {
    const choice = parseThemeChoice(v) ?? "system";
    setTheme(choice);
    saveTheme.mutate(choice);
  };
  return (
    <div className="space-y-5" data-testid="appearance">
      <Card id="appearance" className="scroll-mt-16">
        <CardHeader>
          <CardTitle>{t("glass.settings.appearance")}</CardTitle>
          <CardDescription>{t("glass.settings.appearanceHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <SettingsRow label={t("settings.theme")} hint={t("glass.settings.themeHint")}>
            <SegmentedControl size="sm" aria-label={t("settings.theme")} value={mode} onValueChange={pickTheme} data-testid="theme-segments" options={[{ value: "system", label: t("theme.system") }, { value: "light", label: t("theme.light") }, { value: "dark", label: t("theme.dark") }]} />
          </SettingsRow>
          <SettingsRow label={t("glass.settings.accent")} hint={t("glass.settings.accentHint")}>
            <div role="radiogroup" aria-label={t("glass.settings.accent")} className="flex items-center gap-2">
              {ACCENTS.map((a) => (
                <button key={a} type="button" role="radio" aria-checked={accent === a} aria-label={t(`glass.settings.accents.${a}`)} title={t(`glass.settings.accents.${a}`)} onClick={() => set(a)} data-testid={`accent-${a}`} className="relative flex size-7 items-center justify-center rounded-full outline-hidden pointer-coarse:size-11 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-(--focus)">
                  {/* MOBILE M-02: the swatch is 28 px, the button 44 px on touch */}
                  <span className="flex size-7 items-center justify-center rounded-full" style={{ background: ACCENT_SWATCH[a] }}>
                    {accent === a ? <Check className="size-4 text-white" aria-hidden /> : null}
                  </span>
                </button>
              ))}
            </div>
          </SettingsRow>
          <SettingsRow label={t("glass.settings.density")} hint={t("glass.settings.densityHint")}>
            <SegmentedControl size="sm" aria-label={t("glass.settings.density")} value={density} onValueChange={(v) => setDensity(v === "compact" ? "compact" : "comfortable")} options={[{ value: "comfortable", label: t("glass.settings.comfortable") }, { value: "compact", label: t("glass.settings.compact") }]} />
          </SettingsRow>
          <OwnSlotRows userId={me.data?.id} />
        </CardContent>
      </Card>
      <Card id="accessibility" className="scroll-mt-16">
        <CardHeader>
          <CardTitle>{t("glass.settings.accessibility")}</CardTitle>
          <CardDescription>{t("glass.settings.accessibilityHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <AppearancePreferencesControl userId={me.data?.id} labels={{ motion: t("glass.settings.reduceMotion"), motionHint: t("glass.settings.reduceMotionHint"), transparency: t("glass.settings.reduceTransparency"), transparencyHint: t("glass.settings.reduceTransparencyHint") }} />
        </CardContent>
      </Card>
    </div>
  );
}

/** The booking pages' row height and opening view, over the organisation's own (slot-display.md §3); the opening view
 *  is the one for this kind of screen. Absent when the administrator keeps one look for everyone. */
function OwnSlotRows({ userId }: { userId: number | undefined }) {
  const { t } = useI18n();
  const org = useOrgSlotDisplay();
  const phone = useIsPhone();
  const { own, setOwn } = useSlotOverride(userId);
  if (!userId || !org.ready || !org.display.user_override) return null;
  const views = phone ? PHONE_VIEWS : DESKTOP_VIEWS;
  return (
    <>
      <SettingsRow label={t("slotDisplay.own.density")} htmlFor="own-slot-density">
        <NativeSelect id="own-slot-density" value={own.density ?? ""} onChange={(e) => setOwn({ density: (e.target.value || undefined) as SlotOverride["density"] })}>
          <option value="">{t("slotDisplay.defaultView.org")}</option>
          {DENSITIES.map((d) => <option key={d} value={d}>{t(`slotDisplay.density.${d}`)}</option>)}
        </NativeSelect>
      </SettingsRow>
      <SettingsRow label={t("slotDisplay.own.view")} htmlFor="own-slot-view">
        <NativeSelect
          id="own-slot-view"
          value={(phone ? own.phone : own.desktop) ?? ""}
          onChange={(e) => setOwn(phone ? { phone: (e.target.value || undefined) as SlotOverride["phone"] } : { desktop: (e.target.value || undefined) as SlotOverride["desktop"] })}
        >
          <option value="">{t("slotDisplay.defaultView.org")}</option>
          {views.map((v) => <option key={v} value={v}>{t(`slotDisplay.view.${v}`)}</option>)}
        </NativeSelect>
      </SettingsRow>
    </>
  );
}

function GeneralCard() {
  const { t } = useI18n();
  return (
    <div className="space-y-5">
      <Card id="general" className="scroll-mt-16">
        <CardHeader><CardTitle>{t("settings.general")}</CardTitle></CardHeader>
        <CardContent>
          <SettingsRow label={t("settings.language")} hint={t("glass.settings.languageHint")}>
            <AccountLocaleToggle />
          </SettingsRow>
        </CardContent>
      </Card>
      {/* names, password, date format and notification preferences live on the profile (§3.4: one link, no copy) */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 flex-1 type-callout text-label-2">{t("settings.prefs.profileHint")}</p>
          <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" nativeButton={false} render={<Link href="/profile" />} data-testid="settings-profile-link">
            {t("settings.prefs.profileOpen")}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

export function SettingsView() {
  const { t } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const requested = params.get("tab");
  const tab: PersonalTab = (PERSONAL_TABS as readonly string[]).includes(requested ?? "") ? (requested as PersonalTab) : "kisisel";
  return (
    <div className="max-w-[960px]" data-testid="settings">
      <PageHeader title={t("settings.prefs.title")} subtitle={t("settings.prefs.subtitle")} />
      <Tabs value={tab} onValueChange={(v) => router.replace(`/settings?tab=${String(v)}`)}>
        {/* two tabs fit every width (no phone select since the organisation tabs moved to Kurulum); 44 px on touch */}
        <TabsList className="mb-5 pointer-coarse:h-auto">
          <TabsTrigger value="kisisel" className="pointer-coarse:min-h-11" data-testid="tab-kisisel">{t("settings.general")}</TabsTrigger>
          <TabsTrigger value="gorunum" className="pointer-coarse:min-h-11" data-testid="tab-gorunum">{t("glass.settings.appearance")}</TabsTrigger>
        </TabsList>
        <TabsContent value="kisisel"><GeneralCard /></TabsContent>
        <TabsContent value="gorunum"><AppearanceCard /></TabsContent>
      </Tabs>
    </div>
  );
}
