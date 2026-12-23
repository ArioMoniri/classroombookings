"use client";
/**
 * /admin — the Kurulum index (docs/design/v3/ia-simplify-2026-12.md §3.3, §4.2): "Ayarlarda ara", the readiness
 * checklist, then the six sections as two-line links (page + what it holds). Rare content (the installer's server
 * checks, the bookings export, the version line) sits under a closed "Gelişmiş" fold, remembered per user.
 */
import { tourAnchorFor } from "@/components/welcome/tour/anchors";
import { CheckCircle2, ChevronRight, Circle, Download, Settings2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useState, useSyncExternalStore, type SyntheticEvent } from "react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAppVersion, useSetupRequirements, useSetupStatus } from "@/lib/api/crbs";
import { usePermissions, type AdminGroupId } from "@/lib/permissions";
import { useI18n } from "@/lib/i18n/provider";
import type { MessageKey } from "@/lib/i18n";
import { PageTitle, SectionTitle } from "./kit";
import { SECTION_ICONS } from "./nav-items";
import { RequirementsList } from "./requirements-list";
import { BookingWeekly } from "./booking-weekly";
import { GROUP_LABEL_KEY } from "./section-rail";
import { filterSetupSections, SetupSearch } from "./setup-search";
import { groupSetupSections, setupSectionsFor } from "./wave1-sections";

/** WG-05: the admin tour's anchors on the setup groups (the three the tour visits keep their names) */
const TOUR_GROUP: Partial<Record<AdminGroupId, string>> = { people: "admin-group-users", rooms: "admin-group-resources", calendar: "admin-group-timetable", organisation: "admin-group-organisation" };

/** localStorage key of the fold's state; `null` userId while the account is unknown */
export const advancedStorageKey = (userId: number | string | null | undefined) => `smartsched.admin.advanced.${userId ?? "anon"}`;

const ADVANCED_EVENT = "smartsched:admin-advanced";

function readAdvanced(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

/**
 * The "Gelişmiş" fold: closed by default, the choice remembered per user. Read through useSyncExternalStore so
 * the server render and the first client render agree (closed); storage failures are ignored.
 */
export function useAdvancedFold(userId: number | string | null | undefined): [boolean, (e: SyntheticEvent<HTMLDetailsElement>) => void] {
  const key = advancedStorageKey(userId);
  const open = useSyncExternalStore(
    useCallback((onChange: () => void) => {
      window.addEventListener("storage", onChange);
      window.addEventListener(ADVANCED_EVENT, onChange);
      return () => {
        window.removeEventListener("storage", onChange);
        window.removeEventListener(ADVANCED_EVENT, onChange);
      };
    }, []),
    () => readAdvanced(key),
    () => false,
  );
  const onToggle = useCallback(
    (e: SyntheticEvent<HTMLDetailsElement>) => {
      const next = e.currentTarget.open;
      try {
        if (next) window.localStorage.setItem(key, "1");
        else window.localStorage.removeItem(key);
      } catch {
        /* storage full or blocked: the fold still works for this visit (the element keeps its own open state) */
      }
      window.dispatchEvent(new Event(ADVANCED_EVENT));
    },
    [key],
  );
  return [open, onToggle];
}

const rowClass = "flex items-center gap-3 px-4 py-3 outline-hidden hover:bg-fill-3 focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-(--focus)";

export function AdminOverview() {
  const { t, n } = useI18n();
  const { perms, can, loading, userId } = usePermissions();
  const status = useSetupStatus();
  const [query, setQuery] = useState("");
  const [advancedOpen, onAdvancedToggle] = useAdvancedFold(userId);
  // the installer's server checks stay reachable after setup (they list versions and paths: setup.settings only);
  // they are fetched once the fold is open
  const showReqs = can("setup.settings");
  const reqs = useSetupRequirements(showReqs && advancedOpen);
  const groups = groupSetupSections(setupSectionsFor(perms));
  const shown = filterSetupSections(groups, query, t);
  const searching = query.trim().length > 0;
  const matchCount = shown.reduce((acc, g) => acc + g.items.length, 0);
  // CRBS Setup menu "Export" (Menu_model.php:149): the CSV export form lives on /my-bookings (UI gap audit #14)
  const canExport = can("system.export_bookings");
  const version = useAppVersion();
  const c = status.data?.checks;
  const checks: { key: MessageKey; done: boolean; value?: number; href: string; optional?: boolean }[] = c
    ? [
        { key: "crbs.setup.check.name", done: c.organisation_name, href: "/admin/settings" },
        { key: "crbs.setup.check.rooms", done: c.bookable_rooms > 0, value: c.bookable_rooms, href: "/rooms" },
        { key: "crbs.setup.check.groups", done: c.room_groups > 0, value: c.room_groups, href: "/admin/rooms" },
        { key: "crbs.setup.check.schedules", done: c.schedules > 0, value: c.schedules, href: "/admin/schedules" },
        { key: "crbs.setup.check.terms", done: c.terms > 0, value: c.terms, href: "/admin/sessions" },
        { key: "crbs.setup.check.holidays", done: c.holidays > 0, value: c.holidays, href: "/admin/holidays" },
        { key: "crbs.setup.check.weeks", done: c.timetable_weeks > 0, value: c.timetable_weeks, href: "/admin/weeks", optional: true },
        { key: "crbs.setup.check.smtp", done: c.smtp_configured, href: "/admin/email", optional: true },
      ]
    : [];
  const done = checks.filter((x) => x.done).length;
  // mobile-b phase 2 (CLS 0.40 at 390): the section list and the server checks depend on the permissions; until
  // they are known, one viewport-tall placeholder stands under the title instead of sections appearing one by one
  if (loading) {
    return (
      <div className="flex flex-col gap-8">
        <PageTitle title={t("crbs.admin.title")} subtitle={t("crbs.admin.lead")} />
        <div className="min-h-[80dvh] space-y-3" aria-busy="true" data-testid="admin-overview-loading">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-[22rem] w-full rounded-2xl" />
        </div>
      </div>
    );
  }
  return (
    <div className="flex max-w-[960px] flex-col gap-8 xl:max-w-none">
      <PageTitle title={t("crbs.admin.title")} subtitle={t("crbs.admin.lead")} className="mb-0" />
      <div className="max-w-[960px]">
        <SetupSearch value={query} onChange={setQuery} count={matchCount} />
      </div>
      {searching ? null : (
        <section aria-labelledby="checklist" className="max-w-[960px]">
          <SectionTitle id="checklist">{t("crbs.setup.checklist", { done, total: checks.length })}</SectionTitle>
          <Card className="py-0">
            {status.isLoading ? (
              // the eight checklist rows, at their own height (the list replaced a one-line spinner)
              <ul aria-busy="true" data-testid="setup-checklist-loading">
                {Array.from({ length: 8 }, (_, i) => (
                  <li key={i} className="flex min-h-11 items-center px-4 py-2.5 not-last:edge-hairline-b pointer-fine:min-h-0">
                    <Skeleton className="h-5 w-full" />
                  </li>
                ))}
              </ul>
            ) : (
              <ul>
                {checks.map((x) => (
                  <li key={x.key} className="not-last:edge-hairline-b">
                    <Link href={x.href} className="flex min-h-11 items-center gap-3 px-4 py-2.5 outline-hidden pointer-fine:min-h-0 hover:bg-fill-3 focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-(--focus)">
                      {x.done ? <CheckCircle2 className="size-4 text-status-feasible-fg" aria-hidden /> : <Circle className="size-4 text-label-3" aria-hidden />}
                      <span className="flex-1 type-callout text-label-1">
                        {t(x.key)}
                        {x.optional ? <span className="ml-2 type-footnote text-label-3">{t("crbs.setup.optional")}</span> : null}
                      </span>
                      <span className="type-callout text-label-2 tabular-nums">{x.value !== undefined ? n(x.value) : x.done ? t("crbs.common.yes") : t("crbs.common.no")}</span>
                      <span className="sr-only">{x.done ? t("crbs.setup.done") : t("crbs.setup.todo")}</span>
                      <ChevronRight className="size-4 text-label-3" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>
      )}
      {shown.length === 0 ? (
        <p className="type-callout text-label-2" role="status" data-testid="setup-search-empty">
          {t("crbs.admin.searchEmpty")}
        </p>
      ) : (
        // ≥ 1280: two columns so the six sections fit one 900 px screen; below, one column
        <div className="flex flex-col gap-6 xl:grid xl:grid-cols-2 xl:items-start" data-testid="setup-sections">
          {shown.map((g) => (
            <section key={g.id} id={`grp-${g.id}`} aria-labelledby={`grp-${g.id}-title`} data-tour={TOUR_GROUP[g.id]} data-testid={`setup-section-${g.id}`} className="scroll-mt-16">
              <h2 id={`grp-${g.id}-title`} className="pb-2 type-headline font-medium text-label-1">
                {t(GROUP_LABEL_KEY[g.id])}
              </h2>
              <Card variant="plain" className="py-0">
                <ul>
                  {g.items.map((s) => {
                    const Icon = SECTION_ICONS[s.href] ?? Settings2;
                    return (
                      <li key={s.href} className="not-last:edge-hairline-b">
                        <Link href={s.href} data-tour={tourAnchorFor(s.href)} data-testid={`setup-row-${s.id}`} className={rowClass}>
                          <Icon className="size-4 shrink-0 text-label-2" aria-hidden />
                          <span className="min-w-0 flex-1">
                            <span className="block type-callout font-medium text-label-1">{t(s.labelKey)}</span>
                            <span className="block type-footnote text-label-2">{t(s.descriptionKey)}</span>
                          </span>
                          <ChevronRight className="size-4 shrink-0 text-label-3" aria-hidden />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </section>
          ))}
        </div>
      )}
      {searching ? null : (
        <>
          {/* CH-07: bookings and request outcomes per week of the current term (self-gated on system.export_bookings) */}
          <BookingWeekly />
          <details open={advancedOpen} onToggle={onAdvancedToggle} data-testid="admin-advanced" className="group/adv max-w-[960px]">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-lg px-2 outline-hidden select-none hover:bg-fill-3 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus) [&::-webkit-details-marker]:hidden">
              <ChevronRight className="size-4 text-label-3 transition-transform duration-(--dur-fast) group-open/adv:rotate-90 motion-reduce:transition-none" aria-hidden />
              <span className="type-headline font-medium text-label-1">{t("crbs.admin.advanced")}</span>
              <span className="type-footnote text-label-3">{t("crbs.admin.advancedHint")}</span>
            </summary>
            <div className="flex flex-col gap-6 pt-4 pl-2">
              {showReqs ? (
                <section aria-labelledby="requirements">
                  <SectionTitle id="requirements">{t("crbs.setup.req.title")}</SectionTitle>
                  {/* the server checks are a dozen rows: keep their place while they load (CLS) */}
                  {reqs.isLoading || !advancedOpen ? <Skeleton className="h-[28rem] w-full rounded-2xl" data-testid="setup-requirements-loading" /> : <RequirementsList query={reqs} compact />}
                </section>
              ) : null}
              {canExport ? (
                <section aria-labelledby="grp-data">
                  <SectionTitle id="grp-data">{t("admingaps.overview.data")}</SectionTitle>
                  <Card variant="plain" className="py-0">
                    <Link href="/my-bookings#export-title" data-testid="admin-export" className={rowClass}>
                      <Download className="size-4 shrink-0 text-label-2" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block type-callout font-medium text-label-1">{t("crbs.export.title")}</span>
                        <span className="block type-footnote text-label-2">{t("admingaps.overview.exportLead")}</span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-label-3" aria-hidden />
                    </Link>
                  </Card>
                </section>
              ) : null}
              {version.data ? (
                <p className="type-footnote text-label-3 tabular-nums" data-testid="admin-version">
                  {t("admingaps.shell.version", { version: version.data })}
                </p>
              ) : null}
            </div>
          </details>
        </>
      )}
    </div>
  );
}
