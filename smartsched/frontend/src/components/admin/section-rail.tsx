"use client";
/**
 * The section rail of a /admin page (docs/design/v3/ia-simplify-2026-12.md §3.3, §4.3; Productboard pattern): the
 * crumb "Kurulum › Takvim" and, at ≥ 1280 px, the section's pages as a vertical list left of the content; below
 * that one select names the page (the `settings-section-select` pattern, 16 px text and 44 px on touch). It
 * replaces the strip of 20 pills. The split is CSS only, so the server render and the first client render agree.
 */
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId } from "react";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { SelectField } from "./kit";
import { GROUP_LABEL_KEY, type SetupSection } from "./wave1-sections";

export { GROUP_LABEL_KEY };

export function SectionRail({ current, pages, pathname }: { current: SetupSection; pages: readonly SetupSection[]; pathname: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const selectId = useId();
  const isCurrent = (s: SetupSection) => pathname === s.href || pathname.startsWith(`${s.href}/`);
  const groupLabel = t(GROUP_LABEL_KEY[current.group]);
  // #292: 44 px links on touch; the negative margin takes the extra height back, so the page does not move down
  const crumb = (
    <nav aria-label={t("crbs.admin.crumb")} data-testid="admin-crumb" className="min-w-0 pointer-coarse:-mt-3 pointer-coarse:-mb-2">
      <ol className="flex min-w-0 items-center gap-1 type-footnote text-label-2">
        <li className="min-w-0 pointer-coarse:min-w-11">
          <Link href="/admin" className="flex min-w-0 items-center rounded-sm outline-hidden pointer-coarse:min-h-11 pointer-coarse:min-w-11 hover:text-label-1 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus)">
            <span className="truncate">{t("crbs.admin.title")}</span>
          </Link>
        </li>
        <li aria-hidden>
          <ChevronRight className="size-3.5 text-label-3" />
        </li>
        <li className="min-w-0 pointer-coarse:min-w-11">
          <Link href={`/admin#grp-${current.group}`} className="flex min-w-0 items-center rounded-sm outline-hidden pointer-coarse:min-h-11 pointer-coarse:min-w-11 hover:text-label-1 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus)">
            <span className="truncate">{groupLabel}</span>
          </Link>
        </li>
      </ol>
    </nav>
  );
  return (
    <>
      {/* ≥ 1280: the crumb above the section's pages, 200 px wide, sticky under the top bar */}
      <aside className="hidden w-[200px] shrink-0 xl:block" data-testid="section-rail">
        <div className="sticky top-16 flex flex-col gap-3">
          {crumb}
          <nav aria-label={t("crbs.admin.sectionPages")}>
            <ul className="flex flex-col gap-px">
              {pages.map((s) => {
                const active = isCurrent(s);
                return (
                  <li key={s.href}>
                    <Link
                      href={s.href}
                      aria-current={active ? "page" : undefined}
                      data-testid={`rail-${s.id}`}
                      className={cn(
                        "flex h-8 items-center rounded-lg px-2.5 type-callout outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus) pointer-coarse:min-h-11",
                        active ? "bg-tint-soft font-semibold text-tint-text" : "text-label-2 hover:bg-fill-2 hover:text-label-1",
                      )}
                    >
                      <span className="truncate">{t(s.labelKey)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </aside>
      {/* < 1280: the crumb and one select naming the page (HX12B-F14 pattern) */}
      <div className="flex flex-col gap-2 xl:hidden" data-testid="section-select">
        {crumb}
        {pages.length > 1 ? (
          <>
            <label htmlFor={selectId} className="sr-only">
              {t("crbs.admin.page")}
            </label>
            <SelectField id={selectId} value={current.href} onChange={(e) => router.push(e.target.value)} className="w-full sm:max-w-xs" data-testid="admin-section-select">
              {pages.map((s) => (
                <option key={s.href} value={s.href}>
                  {t(s.labelKey)}
                </option>
              ))}
            </SelectField>
          </>
        ) : null}
      </div>
    </>
  );
}
