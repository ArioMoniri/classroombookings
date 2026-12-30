"use client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { crbs, crbsKeys } from "@/lib/api/crbs";
import { translate, type Locale } from "@/lib/i18n";
import { LocaleToggle } from "./locale-toggle";

/**
 * The language of a signed-in person: the screen changes at once and the choice is saved in the profile, the same field
 * /profile shows, so e-mails and other devices follow it (FL-R14-ACA-003: only a cookie changed). The sign-in page and the
 * public pages keep the plain `LocaleToggle`.
 */
export function AccountLocaleToggle({ className }: { className?: string }) {
  const qc = useQueryClient();
  const save = (language: Locale) =>
    void crbs.auth.putProfile({ language }).then(
      (profile) => qc.setQueryData(crbsKeys.profile, profile),
      () => toast.error(translate(language, "settings.languageNotSaved")),
    );
  return <LocaleToggle className={className} onPick={save} />;
}
