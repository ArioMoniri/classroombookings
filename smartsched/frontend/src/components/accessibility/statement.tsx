"use client";
/**
 * Accessibility statement (W3E-03), open without a session and linked from Yardım. Every line is something the code
 * does today or a known gap; {@link DRAGS} is the list of drags that were checked, each with its way without a drag.
 * A change that adds a drag adds its row here (statement.test.tsx counts the files that listen for one).
 */
import Link from "next/link";
import { useOrgPublic } from "@/lib/api/crbs";
import { useI18n } from "@/lib/i18n/provider";

const WORKS = ["keyboard", "screenReader", "contrast", "motion", "touch", "charts", "language"] as const;
export const DRAGS = ["move", "resize", "create", "select", "weeks", "span", "paint", "sort", "columns", "swipe", "sheet", "file", "voice", "slider"] as const;
const GAPS = ["dayView", "files", "screenReader"] as const;

const H2 = "type-title-3 text-label-1";
const LINK = "inline-flex min-h-11 items-center type-callout text-tint-text underline underline-offset-4 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus)";

export function AccessibilityStatement() {
  const { t } = useI18n();
  const org = useOrgPublic().data;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-8 px-4 py-8 sm:px-6 sm:py-12" data-testid="accessibility-statement">
      <header className="flex flex-col gap-2">
        <Link href="/" className={`${LINK} self-start`}>
          {t("accessibility.back")}
        </Link>
        <h1 className="type-title-1 text-label-1">{t("accessibility.title")}</h1>
        <p className="type-body text-label-2">{t("accessibility.lead")}</p>
        <p className="type-footnote text-label-2">{t("accessibility.reviewed")}</p>
      </header>

      <section aria-labelledby="acc-standard" className="flex flex-col gap-2">
        <h2 id="acc-standard" className={H2}>{t("accessibility.standard.title")}</h2>
        <p className="type-body text-label-1">{t("accessibility.standard.body")}</p>
      </section>

      <section aria-labelledby="acc-works" className="flex flex-col gap-2">
        <h2 id="acc-works" className={H2}>{t("accessibility.works.title")}</h2>
        <ul className="flex list-disc flex-col gap-1.5 pl-5 type-body text-label-1">
          {WORKS.map((k) => (
            <li key={k}>{t(`accessibility.works.${k}`)}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="acc-drag" className="flex flex-col gap-2">
        <h2 id="acc-drag" className={H2}>{t("accessibility.drag.title")}</h2>
        <p className="type-body text-label-1">{t("accessibility.drag.lead")}</p>
        <dl className="flex flex-col">
          {DRAGS.map((k) => (
            <div key={k} className="grid gap-x-6 gap-y-0.5 py-2.5 not-last:edge-hairline-b sm:grid-cols-[14rem_1fr]" data-testid="statement-drag">
              <dt className="type-callout font-semibold text-label-1">
                <span className="sr-only">{t("accessibility.drag.action")}: </span>
                {t(`accessibility.drag.${k}.a`)}
              </dt>
              <dd className="type-callout text-label-2">
                <span className="sr-only">{t("accessibility.drag.other")}: </span>
                {t(`accessibility.drag.${k}.b`)}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="acc-gaps" className="flex flex-col gap-2">
        <h2 id="acc-gaps" className={H2}>{t("accessibility.gaps.title")}</h2>
        <ul className="flex list-disc flex-col gap-1.5 pl-5 type-body text-label-1">
          {GAPS.map((k) => (
            <li key={k}>{t(`accessibility.gaps.${k}`)}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="acc-help" className="flex flex-col gap-2">
        <h2 id="acc-help" className={H2}>{t("accessibility.help.title")}</h2>
        <p className="type-body text-label-1">{t("accessibility.help.body")}</p>
        {org?.website && /^https?:\/\//i.test(org.website) ? (
          <a href={org.website} className={`${LINK} self-start`} rel="noopener noreferrer">
            {t("accessibility.help.website", { org: org.name ?? org.website })}
          </a>
        ) : null}
      </section>
    </main>
  );
}
