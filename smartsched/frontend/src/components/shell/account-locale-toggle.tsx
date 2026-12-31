"use client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { crbs, crbsKeys } from "@/lib/api/crbs";
import { useRouter } from "next/navigation";
import { LOCALE_INFO, translate, type Locale } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { LocaleToggle } from "./locale-toggle";

/**
 * The language of a signed-in person: the screen changes at once and the choice is saved in the profile, the same field
 * /profile shows, so e-mails and other devices follow it (FL-R14-ACA-003: only a cookie changed). The sign-in page and the
 * public pages keep the plain `LocaleToggle`.
 */
export function AccountLocaleToggle({ className }: { className?: string }) {
  return <LocaleToggle className={className} onPick={useSaveLanguage()} />;
}

function useSaveLanguage() {
  const qc = useQueryClient();
  return (language: Locale) =>
    void crbs.auth.putProfile({ language }).then(
      (profile) => qc.setQueryData(crbsKeys.profile, profile),
      () => toast.error(translate(language, "settings.languageNotSaved")),
    );
}

/** The next language of the organisation, for one row of a menu (the account menu, the command palette). */
export function useNextLanguage(): { name: string; change: () => void } {
  const { locale, setLocale, languages } = useI18n();
  const router = useRouter();
  const save = useSaveLanguage();
  const next = languages[(languages.indexOf(locale) + 1) % languages.length]!;
  return {
    name: LOCALE_INFO[next].name,
    change: () => {
      setLocale(next);
      router.refresh();
      save(next);
    },
  };
}
