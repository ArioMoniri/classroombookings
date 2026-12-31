"use client";
/**
 * /privacy-notice (#220): the institution's published privacy notice, open without a session; the sign-in pages link
 * here unless the institution names its own page (`GET /org/public` `kvkk_notice_url`). The backend answers the latest
 * PUBLISHED text in the reader's language, else the Turkish one (`GET /public/privacy-notice?lang=`), never a draft;
 * when the text is not in the reader's language the page says so. No notice text ships with SmartSched.
 */
import Link from "next/link";
import { LocaleToggle } from "@/components/shell/locale-toggle";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { HttpError } from "@/lib/api/client";
import { usePublicNotice } from "@/lib/api/kvkk";
import { intlLocale } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { serverDate } from "@/lib/server-time";
import { Markdown } from "./markdown";

export function PrivacyNoticePage() {
  const { t, locale } = useI18n();
  const q = usePublicNotice(locale);
  const n = q.data;
  const none = q.error instanceof HttpError && q.error.status === 404;
  const published = n?.published_at ? new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: "long", timeZone: "Europe/Istanbul" }).format(serverDate(n.published_at)) : "";
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12" data-testid="privacy-notice-page">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link href="/" className="inline-flex min-h-11 items-center type-callout text-tint-text underline underline-offset-4 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus)">
          {t("accessibility.back")}
        </Link>
        <LocaleToggle />
      </div>
      <header className="flex flex-col gap-2">
        <h1 className="type-title-1 text-label-1" lang={n?.language}>
          {n?.title ?? t("privacy.notice.title")}
        </h1>
        {n ? (
          <p className="type-footnote text-label-2" data-testid="notice-version">
            {t("privacy.notice.version", { v: n.version, date: published })}
          </p>
        ) : null}
      </header>
      {n && n.language !== locale ? (
        <Alert tone="neutral" live="off" data-testid="notice-fallback">
          {t(n.language === "tr" ? "privacy.page.fallback" : "privacy.page.fallbackOther")}
        </Alert>
      ) : null}
      {q.isPending ? <Skeleton className="h-64 rounded-xl" /> : null}
      {none ? (
        <p className="type-body text-label-1" data-testid="notice-none">
          {t("privacy.page.none")}
        </p>
      ) : q.isError ? (
        <Alert tone="error">{t("privacy.page.error")}</Alert>
      ) : null}
      {n ? (
        <article lang={n.language} data-testid="notice-text">
          <Markdown source={n.body_md} className="type-body text-label-1" />
        </article>
      ) : null}
    </main>
  );
}
