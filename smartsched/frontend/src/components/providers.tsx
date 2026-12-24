"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";
import { ThemeProvider, useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { AppearanceMotionConfig } from "@/components/ui/appearance-preferences";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { HttpError, onApiError } from "@/lib/api/client";
import { crbs, crbsKeys, parseThemeChoice } from "@/lib/api/crbs";
import { isStaleConflict, serverMessage } from "@/lib/api/error-text";
import { I18nProvider, useI18n } from "@/lib/i18n/provider";
import type { Locale } from "@/lib/i18n";

/** Planner-facing error toasts: the backend's English detail is shown only in English (usability m1, M3). */
function ApiErrorBridge() {
  const router = useRouter();
  const { t, locale } = useI18n();
  useEffect(
    () =>
      onApiError((err: HttpError) => {
        if (err.status === 401) {
          router.push(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
          return;
        }
        // round-1 R1-M-02 / R1-S-06: only a stale-record 409 reads "someone else changed it"; every other refusal
        // is shown in the server's own words (message_tr in Turkish)
        const said = err.status > 0 && err.status < 500 ? serverMessage(err, locale, true) : null;
        const title =
          err.status === 0 ? t("glass.errors.offline") : err.status === 403 ? t("glass.errors.forbidden") : err.status === 404 ? t("glass.errors.notFound") : err.status === 409 && isStaleConflict(err) ? t("glass.errors.conflict") : err.status >= 500 ? t("glass.errors.server") : t("glass.errors.rejected");
        const detail = said ?? (locale === "en" && err.status > 0 && err.status < 500 ? err.message : undefined);
        const id = err.errorId ? t("glass.errors.errorId", { id: err.errorId }) : undefined;
        toast.error(title, { description: [detail, id].filter(Boolean).join(" · ") || undefined, duration: err.status >= 500 ? Infinity : 8000 });
      }),
    [router, t, locale],
  );
  return null;
}

/**
 * FLT R3 #58: the account's appearance (`GET /auth/profile` → `theme`, backend #54) is applied once per page load,
 * after the shell's GET /auth/me has answered (the `["me", "full"]` cache entry: this observer never fetches it, so the
 * sign-in pages make no request). "system" follows the OS; a profile without the field leaves the browser's choice.
 */
function ProfileThemeSync() {
  const me = useQuery({ queryKey: ["me", "full"], queryFn: () => null, enabled: false, staleTime: Infinity });
  const signedIn = me.data !== undefined && me.data !== null;
  const profile = useQuery({ queryKey: crbsKeys.profile, queryFn: crbs.auth.profile, enabled: signedIn, retry: false, staleTime: 60_000 });
  const { theme, setTheme } = useTheme();
  const applied = useRef(false);
  const account = parseThemeChoice(profile.data?.theme);
  useEffect(() => {
    if (applied.current || !profile.data) return;
    applied.current = true;
    if (account && account !== (theme ?? "system")) setTheme(account);
  }, [account, profile.data, setTheme, theme]);
  return null;
}

export function Providers({ locale, nonce, children }: { locale: Locale; nonce?: string; children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 15_000, retry: (count, error) => !(error instanceof HttpError && error.status < 500) && count < 2, refetchOnWindowFocus: false },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange nonce={nonce}>
        <I18nProvider initialLocale={locale}>
          {/* motion/react follows the OS and the in-app Reduce motion switch (motion.md §2, pattern §0) */}
          <AppearanceMotionConfig>
            <TooltipProvider delay={300}>
              {children}
              <LocalToaster />
              <ApiErrorBridge />
              <ProfileThemeSync />
            </TooltipProvider>
          </AppearanceMotionConfig>
        </I18nProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

/** PER-F16: the toast region's accessible name in the reader's language (sonner's default is "Notifications alt+T"). */
function LocalToaster() {
  const { t } = useI18n();
  return <Toaster position="bottom-right" closeButton visibleToasts={3} containerAriaLabel={t("nav.notifications")} />;
}
