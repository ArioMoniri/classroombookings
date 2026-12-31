"use client";
/**
 * /moderation (docs/design/v2/phase19-moderation.md §4–§5.1, motion.md §3.9): one console, five entity tabs
 * over the published plan of the working term: Sınıflar (the /classes table core), Kişiler, Talepler,
 * Tercihler, Eşleşmeler. The inspector opens from every table; "Planı yeniden oluştur" starts a minimal-change
 * re-solve whose preview is /moderation/recreate/[runId]. A user without planning.view sees "Taleplerim"
 * (their own requests, Q11) or a plain explanation when no instructor record is linked to the account.
 */
import { Plus, RefreshCw, Search } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePhone, useTouchList } from "./use-media";
import { PageHeader } from "@/components/common/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { pageActionsCapsule, SectionTitle } from "@/components/admin/kit";
import { MyRequests as RoomRequests } from "@/components/approvals/my-requests";
import { addDays, mondayOf } from "@/components/bookings/date-format";
import { useBookingFormat } from "@/components/bookings/use-booking-format";
import { useBookingContext } from "@/lib/api/crbs";
import { useMyRequests as useMyRoomRequests } from "@/lib/api/wave1";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { todayIso } from "@/components/timetable/model/dates";
import { useTermContext } from "@/components/timetable/use-calendar-data";
import { HttpError } from "@/lib/api/client";
import { useChanges, useHistory, useMatchings, useModerationMe, useMyMatchings, usePeople, usePreferences, type HistoryOut, type Matching, type MeOut, type PersonRow, type Preference } from "@/lib/api/moderation";
import { useMyClassesWeek } from "@/components/my-classes/my-classes-view";
import { SelectField } from "@/components/admin/kit";
import { useI18n } from "@/lib/i18n/provider";
import type { MessageKey } from "@/lib/i18n";
import { pct } from "@/lib/i18n/turkish";
import { springs, tween, useReduce } from "@/lib/motion";
import { usePermissions } from "@/lib/permissions";
import { singleKeysBlocked } from "@/lib/single-keys";
import { focusNextPageHeading, focusPageHeading } from "@/components/welcome/welcome-store";
import { cn } from "@/lib/utils";
import { useHydrated } from "@/lib/use-hydrated";
import { ClassesTab } from "./classes-tab";
import { MatchingInspector } from "./matching-inspector";
import { ModTable, type ModColumn } from "./mod-table";
import {
  MATCH_CHIPS,
  TABS,
  chipCount,
  filterMatchings,
  hiddenByChip,
  filterPeople,
  matchingSentence,
  pairText,
  parseTab,
  placeText,
  prefSource,
  reasonText,
  requestedText,
  sessionTags,
  isRuleKind,
  sortMatchings,
  sortRequests,
  termPreferences,
  unmetOf,
  type MatchChip,
  type ModerationTab,
  type PeopleChip,
} from "./moderation-model";
import { RecreateSheet } from "./recreate-sheet";
import { ChangesLink } from "./changes-list";
import { SuggestionList } from "@/components/learning/suggestion-list";
import { TierLabel, VerdictBadge } from "./verdict-badge";
import { MyWishes, WishStatusBadge } from "./my-wishes";
import { TeacherWishesReview, softRuleKey } from "./teacher-wishes-review";
import { groupWishes } from "./wish-model";
import { Badge } from "@/components/ui/badge";
import { useMyPreferences, useTermTeacherPreferences } from "@/lib/api/teacher-preferences";

type PrefView = "rules" | "suggestions" | "teacher";
const parsePrefView = (v: string | null): PrefView => (v === "suggestions" || v === "teacher" ? v : "rules");
import { WishSheet } from "./wish-sheet";

const typing = (el: EventTarget | null) => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable);

export function ModerationConsole() {
  const { can, loading } = usePermissions();
  const hydrated = useHydrated();
  if (!hydrated || loading) return <ConsoleSkeleton />;
  return can("planning.view") ? <CoordinatorConsole canEdit={can("planning.edit")} /> : <MyRequests />;
}

/** mobile-b phase 2 (CLS 0.31–0.47): the placeholder has the console's shape — title, subtitle, tabs, the chip
 * row and the 560 px list — so the real header and list land where the skeleton stood */
function ConsoleSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-busy data-testid="moderation-skeleton">
      <Skeleton className="h-9 w-56" />
      <Skeleton className="h-4 w-64" />
      <Skeleton className="h-9 w-full max-w-xl" />
      <ListSkeleton />
    </div>
  );
}

/** Taleplerim while it loads: the term switch, the hint and the class cards at their own heights */
function MineSkeleton({ listOnly = false }: { listOnly?: boolean }) {
  return (
    <div className="flex flex-col gap-3" aria-busy data-testid="moderation-skeleton">
      {listOnly ? null : <Skeleton className="h-9 w-full max-w-sm rounded-full pointer-coarse:h-12" />}
      <Skeleton className="h-8 w-full max-w-md" />
      <div className="flex flex-col gap-2 rounded-xl bg-card p-2 edge-hairline">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-28 w-full rounded-xl md:h-12" />
        ))}
      </div>
    </div>
  );
}

/** the chip / search row (44 px on touch) and the list's 560 px frame (ModTable's default height) */
function ListSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-busy data-testid="moderation-list-skeleton">
      <Skeleton className="h-8 w-full max-w-md pointer-coarse:h-11" />
      <div className="flex h-[35rem] flex-col gap-1 overflow-hidden">
        {Array.from({ length: 14 }, (_, i) => (
          <Skeleton key={i} className="h-8 w-full shrink-0" />
        ))}
      </div>
    </div>
  );
}

function CoordinatorConsole({ canEdit }: { canEdit: boolean }) {
  const { t, locale, n } = useI18n();
  const lang = locale === "tr" ? "tr" : "en";
  const router = useRouter();
  const params = useSearchParams();
  const reduce = useReduce();
  const mobile = useTouchList();
  // FL-R19-ADM-001: the row leaves with this page; the person's name takes the focus
  const openPerson = (id: number) => {
    router.push(`/moderation/people/${id}`);
    focusPageHeading(8000, { afterNavigation: true });
  };
  const phone = usePhone();
  const tab = parseTab(params.get("tab"));
  const { term, termId } = useTermContext();
  const matchings = useMatchings(termId);
  const people = usePeople(termId);
  const prefs = usePreferences(termId);
  const changes = useChanges(termId);
  const staged = changes.data?.changed_request_ids ?? [];
  const [query, setQuery] = useState("");
  const [chip, setChip] = useState<MatchChip>("unsatisfied");
  const [peopleChip, setPeopleChip] = useState<PeopleChip>("all");
  const [prefView, setPrefView] = useState<PrefView>(() => parsePrefView(params.get("view")));
  const [inspect, setInspect] = useState<number | null>(null);
  const [inspectPriority, setInspectPriority] = useState(false);
  const [recreate, setRecreate] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  /** the travel direction of the tab switch: content enters from the side of the new tab */
  const [dir, setDir] = useState(1);

  const setTab = useCallback(
    (next: ModerationTab) => {
      setDir(TABS.indexOf(next) >= TABS.indexOf(tab) ? 1 : -1);
      const sp = new URLSearchParams(params.toString());
      sp.set("tab", next);
      router.replace(`/moderation?${sp.toString()}`, { scroll: false });
      // focus lands on the first row, not on the page top (spec §7)
      window.requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid="mod-row"][tabindex="0"]')?.focus());
    },
    [params, router, tab],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey || singleKeysBlocked(e)) return;
      if (/^[1-5]$/.test(e.key)) {
        e.preventDefault();
        setTab(TABS[Number(e.key) - 1]!);
      } else if (e.key === "/") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "R" && e.shiftKey && canEdit) {
        e.preventDefault();
        setRecreate(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setTab, canEdit]);

  const items = useMemo(() => matchings.data?.items ?? [], [matchings.data]);
  const counts = matchings.data?.counts ?? {};
  const runId = matchings.data?.run_id ?? null;
  const prefRows = useMemo(() => termPreferences(prefs.data ?? []), [prefs.data]);
  // P19-T2: academician wishes waiting for review (the header link and the Tercihler view)
  const wishes = useTermTeacherPreferences(termId);
  const pendingWishes = wishes.data ? groupWishes(wishes.data.items).filter((g) => g.status === "pending").length : 0;
  const openWishes = () => {
    setPrefView("teacher");
    const sp = new URLSearchParams(params.toString());
    sp.set("tab", "preferences");
    sp.set("view", "teacher");
    setDir(TABS.indexOf("preferences") >= TABS.indexOf(tab) ? 1 : -1);
    router.replace(`/moderation?${sp.toString()}`, { scroll: false });
  };

  const tabCount = (k: ModerationTab): string => {
    const v = k === "people" ? people.data?.total : k === "preferences" ? (prefs.data ? prefRows.length : undefined) : k === "matchings" ? (matchings.data ? chipCount(counts, "all") : undefined) : matchings.data?.total;
    return v === undefined ? "…" : n(v);
  };

  if (termId === null) {
    return (
      <>
        <PageHeader title={t("moderation.title")} />
        <ConsoleSkeleton />
      </>
    );
  }

  const header = (
    <PageHeader
      title={t("moderation.title")}
      subtitle={
        <>
          {term?.code ?? ""}
          {" · "}
          {matchings.data ? (runId ? t("moderation.publishedRun", { id: runId, rate: matchings.data.match_rate !== null ? pct(Math.round(matchings.data.match_rate * 100), { locale, suffix: "poss" }) : "—" }) : t("moderation.noPublished")) : <Skeleton className="inline-block h-3 w-40 align-middle" />}
        </>
      }
      actions={
        <>
          {pendingWishes ? (
            <Button variant="ghost" onClick={openWishes} data-testid="wishes-pending-link">
              {t("moderation.review.pendingLink", { count: pendingWishes })}
            </Button>
          ) : null}
          <ChangesLink termId={termId} canEdit={canEdit} />
          {canEdit && runId ? (
            // the screen's one primary action: a capsule above the tab bar below lg (MOBILE.md M-05; mobile-b phase 2)
            <div data-slot="page-actions" className={pageActionsCapsule}>
              <Button variant={staged.length ? "default" : "outline"} onClick={() => setRecreate(true)} aria-keyshortcuts="Shift+R" data-testid="recreate-open">
                <RefreshCw aria-hidden />
                {t("moderation.recreate.open")}
              </Button>
            </div>
          ) : null}
        </>
      }
    />
  );

  const errorBanner = (e: unknown, retry: () => void) => (
    <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl border border-status-warning-border bg-status-warning px-3 py-2 type-callout text-status-warning-fg">
      {e instanceof HttpError && e.status === 403 ? t("moderation.forbidden") : t("moderation.loadError")}
      <Button size="sm" variant="ghost" onClick={retry}>
        {t("common.retry")}
      </Button>
    </div>
  );

  const searchBox = (
    <label className="relative block w-full sm:w-72">
      <span className="sr-only">{t("moderation.search")}</span>
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-label-3" aria-hidden />
      <Input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("moderation.searchPh")} className="pl-8" aria-keyshortcuts="/" data-testid="moderation-search" />
    </label>
  );

  const open = (m: Matching) => setInspect(m.request_id);

  // ------------------------------------------------------------------ columns
  /** the course, plus the academician wishes on it (P19-T2): "Tercih: Bekliyor" while one waits for review */
  const courseCell = (m: Matching) => {
    const w = m.teacher_preferences;
    const pending = w.filter((x) => x.status === "pending").length;
    return (
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="truncate">{m.label}</span>
        {w.length ? <WishStatusBadge status={pending ? "pending" : w.some((x) => x.status === "accepted") ? "accepted" : "rejected"} /> : null}
      </span>
    );
  };
  const personCols: ModColumn<PersonRow>[] = [
    { id: "name", header: t("moderation.col.person"), width: "minmax(14rem,2fr)", cell: (p) => (
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate">{[p.title, p.name].filter(Boolean).join(" ")}</span>
        {p.badge ? <span className="shrink-0 rounded-full bg-status-warning px-2 type-caption text-status-warning-fg" data-testid="streak-badge">{pairText(p.badge, lang)}</span> : null}
        {p.pending_preferences ? <Badge tone="tint" data-testid="wish-pending-badge">{t("moderation.review.pendingBadge", { n: n(p.pending_preferences) })}</Badge> : null}
      </span>
    ) },
    { id: "unit", header: t("moderation.col.unit"), width: "minmax(10rem,1.4fr)", cell: (p) => p.unit ?? "—" },
    { id: "classes", header: t("moderation.col.classes"), width: "5rem", align: "end", cell: (p) => n(p.sections) },
    { id: "requests", header: t("moderation.col.requests"), width: "5rem", align: "end", cell: (p) => n(p.requests) },
    { id: "met", header: t("moderation.col.met"), width: "6.5rem", align: "end", cell: (p) => `${n(p.counts.satisfied ?? 0)} / ${n((p.counts.satisfied ?? 0) + unmetOf(p))}` },
    { id: "unmet", header: t("moderation.col.unmet"), width: "7rem", align: "end", cell: (p) => n(unmetOf(p)) },
    { id: "priority", header: t("moderation.col.priority"), width: "8rem", cell: (p) => <TierLabel value={p.priority_max} /> },
    { id: "prefs", header: t("moderation.col.prefs"), width: "6rem", align: "end", cell: (p) => n(p.active_preferences) },
    { id: "learned", header: t("moderation.col.learned"), width: "6.5rem", align: "end", cell: (p) => (p.learned_priors === null ? "—" : n(p.learned_priors)) },
    { id: "access", header: t("moderation.col.access"), width: "7rem", cell: (p) => t(p.accessibility === "yes" ? "common.yes" : "common.no") },
  ];
  const requestCols: ModColumn<Matching>[] = [
    { id: "status", header: t("moderation.col.reqStatus"), width: "9rem", cell: (m) => t(`moderation.reqStatus.${m.requested.status ?? "NEW"}` as MessageKey) },
    { id: "course", header: t("moderation.col.course"), width: "minmax(9rem,1fr)", cell: courseCell },
    { id: "who", header: t("moderation.col.who"), width: "minmax(10rem,1.3fr)", cell: (m) => m.instructors.map((i) => i.name).join(", ") || "—" },
    { id: "asked", header: t("moderation.col.asked"), width: "minmax(14rem,2fr)", cell: (m) => <span title={requestedText(m, lang)}>{requestedText(m, lang)}</span> },
    { id: "students", header: t("moderation.col.students"), width: "5rem", align: "end", cell: (m) => (m.enrolment === null ? "—" : n(m.enrolment)) },
    { id: "priority", header: t("moderation.col.priority"), width: "10rem", cell: (m) => <TierLabel value={m.priority.value} source={m.priority.source} /> },
    { id: "source", header: t("moderation.col.source"), width: "7rem", cell: (m) => (m.provenance.row ? `R${m.provenance.row}` : t("moderation.manual")) },
  ];
  const matchCols: ModColumn<Matching>[] = [
    { id: "course", header: t("moderation.col.course"), width: "minmax(11rem,1.2fr)", cell: courseCell },
    { id: "pair", header: t("moderation.col.pair"), width: "minmax(18rem,2.4fr)", cell: (m) => (
      <span aria-label={matchingSentence(m, lang)} title={matchingSentence(m, lang)}>
        {requestedText(m, lang)} → {m.assigned ? placeText(m.assigned, lang) : "—"}
      </span>
    ) },
    { id: "verdict", header: t("moderation.col.verdict"), width: "11rem", cell: (m) => <VerdictBadge verdict={m.verdict} text={m.verdict_text} planner={m.source === "planner"} /> },
    { id: "reason", header: t("moderation.col.reason"), width: "minmax(12rem,1.6fr)", cell: (m) => <span className="text-label-2" title={reasonText(m.reason, lang)}>{reasonText(m.reason, lang) || "—"}</span> },
    { id: "step", header: t("moderation.col.step"), width: "9rem", cell: (m) => (m.reason?.policy_step ? pairText(m.reason.policy_step.text, lang) : "—") },
    { id: "who", header: t("moderation.col.who"), width: "minmax(9rem,1fr)", cell: (m) => m.instructors.map((i) => i.name).join(", ") || "—" },
  ];
  const kindLabel = (k: string) => (isRuleKind(k) ? t(`moderation.kind.${k}`) : t("moderation.kind.other"));
  const prefCols: ModColumn<Preference>[] = [
    { id: "text", header: t("moderation.col.pref"), width: "minmax(18rem,3fr)", cell: (p) => p.nl_text ?? p.kind },
    // T-R1-20 (R1-S-24): the rule kind in words, never "building_preference"
    { id: "kind", header: t("moderation.col.kind"), width: "10rem", cell: (p) => kindLabel(p.kind) },
    { id: "weight", header: t("moderation.col.weight"), width: "5.5rem", align: "end", cell: (p) => n(p.weight) },
    { id: "source", header: t("moderation.col.source"), width: "minmax(9rem,1.2fr)", cell: (p) => <span title={prefSource(p) === "teacher" ? t(softRuleKey(p.kind)) : undefined}>{t(`moderation.prefSource.${prefSource(p)}`)}{prefSource(p) === "teacher" ? ` · ${t(softRuleKey(p.kind))}` : ""}</span> },
    { id: "enabled", header: t("moderation.col.active"), width: "7rem", cell: (p) => (p.enabled ? `✓ ${t("common.yes")}` : `✕ ${t("common.no")}`) },
  ];

  const matchCard = (m: Matching) => (
    <div className="flex flex-col gap-0.5 rounded-xl border border-hairline bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="type-headline">{m.label}</span>
        <VerdictBadge verdict={m.verdict} text={m.verdict_text} planner={m.source === "planner"} />
      </div>
      {m.teacher_preferences.length ? <span className="flex">{courseCell(m)}</span> : null}
      <span className="type-footnote text-label-2">{requestedText(m, lang)} → {m.assigned ? placeText(m.assigned, lang) : "—"}</span>
      {m.reason ? <span className="type-footnote text-label-2">{reasonText(m.reason, lang)}</span> : null}
    </div>
  );

  // ------------------------------------------------------------------ body per tab
  const loadingRows = <ListSkeleton />;

  let body: React.ReactNode;
  if (tab === "classes") {
    body = <ClassesTab termId={termId} runId={runId} onOpen={(id) => (setInspectPriority(false), setInspect(id))} onPriority={(id) => (setInspectPriority(true), setInspect(id))} />;
  } else if (tab === "people") {
    const rows = filterPeople(people.data?.items ?? [], peopleChip, query);
    body = people.isError ? errorBanner(people.error, () => void people.refetch()) : !people.data ? loadingRows : (
      <>
        {/* touch: wrapped chip rows 44 px apart so their hit areas do not overlap (M-02) */}
        <div className="flex flex-wrap items-center gap-2 pointer-coarse:gap-y-4">
          {(["all", "unmet", "streak"] as const).map((c) => (
            <Chip key={c} selected={peopleChip === c} onSelectedChange={() => setPeopleChip(c)} className="pointer-coarse:min-h-11">
              {t(`moderation.peopleChip.${c}`)}
            </Chip>
          ))}
          <span className="ml-auto">{searchBox}</span>
        </div>
        <ModTable
          rows={rows}
          columns={personCols}
          getId={(p) => p.id}
          caption={t("moderation.caption.people", { shown: n(rows.length), total: n(people.data.total) })}
          onOpen={(p) => openPerson(p.id)}
          mobile={mobile}
          card={(p) => (
            <div className="flex flex-col gap-0.5 rounded-xl border border-hairline bg-card p-3">
              <span className="type-headline">{[p.title, p.name].filter(Boolean).join(" ")}</span>
              <span className="type-footnote text-label-2">{p.unit ?? "—"} · {t("moderation.peopleCard", { met: n(p.counts.satisfied ?? 0), unmet: n(unmetOf(p)) })}</span>
              {p.badge ? <span className="type-footnote text-status-warning-fg">{pairText(p.badge, lang)}</span> : null}
              {p.pending_preferences ? <Badge tone="tint" data-testid="wish-pending-badge">{t("moderation.review.pendingBadge", { n: n(p.pending_preferences) })}</Badge> : null}
            </div>
          )}
          testId="people-table"
          empty={<EmptyState size="sm" title={t("moderation.empty.people")} description={t("moderation.empty.peopleHint")} />}
        />
      </>
    );
  } else if (tab === "preferences") {
    body = (
      <>
        <SegmentedControl<PrefView>
          aria-label={t("moderation.tabs.preferences")}
          value={prefView}
          onValueChange={(v) => {
            setPrefView(v);
            const sp = new URLSearchParams(params.toString());
            sp.set("view", v);
            router.replace(`/moderation?${sp.toString()}`, { scroll: false });
          }}
          size="sm"
          options={[
            { value: "rules", label: t("moderation.prefView.rules") },
            { value: "suggestions", label: t("moderation.prefView.suggestions") },
            { value: "teacher", label: <span className="whitespace-nowrap">{t("moderation.prefView.teacher")}{pendingWishes ? <span className="tabular-nums text-label-3"> {n(pendingWishes)}</span> : null}</span>, text: t("moderation.prefView.teacher"), testId: "prefview-teacher" },
          ]}
        />
        {prefView === "teacher" ? (
          <TeacherWishesReview termId={termId} canEdit={canEdit} />
        ) : prefView === "suggestions" ? (
          <SuggestionList termId={termId} canAct={canEdit} surface="moderation" />
        ) : prefs.isError ? (
          errorBanner(prefs.error, () => void prefs.refetch())
        ) : !prefs.data ? (
          loadingRows
        ) : (
          <ModTable rows={prefRows} columns={prefCols} getId={(p) => p.id} mobile={mobile} card={(p) => (
            <div className="flex flex-col gap-0.5 rounded-xl border border-hairline bg-card p-3">
              <span className="type-callout">{p.nl_text ?? p.kind}</span>
              <span className="type-footnote text-label-2">{t(`moderation.prefSource.${prefSource(p)}`)} · {t("moderation.col.weight")} {n(p.weight)} · {p.enabled ? `✓ ${t("common.yes")}` : `✕ ${t("common.no")}`}</span>
            </div>
          )} caption={t("moderation.caption.prefs", { n: n(prefRows.length) })} testId="prefs-table" empty={<EmptyState size="sm" title={t("moderation.empty.prefs")} description={t("moderation.empty.prefsHint")} actions={<Button size="sm" variant="outline" render={<Link href="/generate?step=rules" />} nativeButton={false}>{t("moderation.empty.prefsAction")}</Button>} />} />
        )}
      </>
    );
  } else {
    const isMatch = tab === "matchings";
    const rows = isMatch ? sortMatchings(filterMatchings(items, chip, query)) : sortRequests(filterMatchings(items, "all", query));
    // T-R2-25 (R2-M-16): a search under "Karşılanmayan" that only matches satisfied rows names them and offers "Tümü"
    const hidden = isMatch ? hiddenByChip(items, chip, query) : 0;
    const emptyMatch = hidden > 0 ? (
      <EmptyState
        size="sm"
        title={t("moderation.empty.matchingsHidden", { chip: t(`moderation.chip.${chip}`), n: n(hidden) })}
        description={t("moderation.empty.filterHint")}
        actions={<Button size="sm" variant="outline" onClick={() => setChip("all")} data-testid="matchings-show-all">{t("moderation.empty.showAll")}</Button>}
        data-testid="matchings-hidden"
      />
    ) : (
      <EmptyState size="sm" title={t(isMatch ? "moderation.empty.matchings" : "moderation.empty.requests")} description={t("moderation.empty.filterHint")} />
    );
    body = matchings.isError ? errorBanner(matchings.error, () => void matchings.refetch()) : !matchings.data ? loadingRows : (
      <>
        <div className="flex flex-wrap items-center gap-2 pointer-coarse:gap-y-4">
          {isMatch
            ? MATCH_CHIPS.map((c) => (
                <Chip key={c} selected={chip === c} onSelectedChange={() => setChip(c)} className="pointer-coarse:min-h-11" data-testid={`chip-${c}`}>
                  {t(`moderation.chip.${c}`)} <span className="tabular-nums">{n(chipCount(counts, c))}</span>
                </Chip>
              ))
            : null}
          <span className="ml-auto">{searchBox}</span>
        </div>
        {isMatch && !runId ? <p className="type-footnote text-label-2">{t("moderation.plannerOnly")}</p> : null}
        <ModTable
          rows={rows}
          columns={isMatch ? matchCols : requestCols}
          getId={(m) => m.request_id}
          activeId={inspect}
          caption={t(isMatch ? "moderation.caption.matchings" : "moderation.caption.requests", { shown: n(rows.length), total: n(items.length) })}
          onOpen={open}
          onKey={(key, m, e) => {
            if (key === "p" || key === "e") {
              open(m);
              return true;
            }
            if (key === "Enter" && e.shiftKey && m.instructors[0]) {
              openPerson(m.instructors[0].id);
              return true;
            }
            return false;
          }}
          mobile={mobile}
          card={matchCard}
          testId={isMatch ? "matchings-table" : "requests-table"}
          empty={emptyMatch}
        />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-3" data-testid="moderation-console">
      {header}
      {!canEdit ? <p className="type-footnote text-label-2">{t("moderation.readOnly")}</p> : null}
      <div className="overflow-x-auto">
        <SegmentedControl<ModerationTab>
          aria-label={t("moderation.tabsLabel")}
          value={tab}
          onValueChange={setTab}
          options={TABS.map((k) => ({ value: k, label: <span className="whitespace-nowrap">{t(`moderation.tabs.${k}`)} <span className="tabular-nums text-label-3">{tabCount(k)}</span></span>, controls: "moderation-panel" }))}
        />
      </div>
      {/* moderation.tab-switch: enter-only content, 8 px toward the tab's side, no stagger (motion.md §3.9) */}
      <motion.div
        key={tab}
        id="moderation-panel"
        role="tabpanel"
        className="flex flex-col gap-3"
        initial={reduce ? { opacity: 0 } : { opacity: 0, x: 8 * dir }}
        animate={{ opacity: 1, x: 0 }}
        transition={reduce ? tween.reduced : springs.smooth}
      >
        {body}
      </motion.div>
      <MatchingInspector termId={termId} requestId={inspect} canEdit={canEdit} onClose={() => setInspect(null)} side={phone ? "bottom" : "right"} focusPriority={inspectPriority} />
      {canEdit && runId ? <RecreateSheet open={recreate} onOpenChange={setRecreate} termId={termId} baseRunId={runId} staged={staged} side={phone ? "bottom" : "right"} /> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ Taleplerim (Q11: own requests only) */

/** the instructor id common to every own request (the scope the backend applied) */
export function ownInstructorId(items: readonly Matching[]): number | null {
  if (!items.length) return null;
  let ids = new Set(items[0]!.instructors.map((i) => i.id));
  for (const it of items.slice(1)) ids = new Set(it.instructors.map((i) => i.id).filter((i) => ids.has(i)));
  return ids.size ? [...ids][0]! : null;
}

/** a term Taleplerim can open on: the active one and every term with the person's classes (#63) */
export interface MyTermChoice {
  id: number;
  code: string;
  name: string | null;
  hasClasses: boolean;
  pending: number;
}

/**
 * #63: the terms of the switcher, newest first, and the one to open on. `me.terms` / `me.default_term_id` (#55) win;
 * until they land the list is the active term plus the person's history terms with classes, and the default is the
 * term covering today **if** the person teaches in it (`/me/classes/week` names it), else the newest term with classes,
 * else the active term.
 */
export function myTermChoices(me: Pick<MeOut, "current_term" | "default_term_id" | "terms"> | undefined, history: HistoryOut | undefined, weekTermId: number | null | undefined): { options: MyTermChoice[]; defaultId: number | null } {
  if (!me) return { options: [], defaultId: null };
  // the fields are optional until #55 is deployed (and absent from older mocks): never trust them to be arrays
  const terms = me.terms ?? [];
  const preferred = me.default_term_id ?? null;
  const byId = new Map<number, MyTermChoice>();
  if (terms.length) {
    for (const x of terms) byId.set(x.id, { id: x.id, code: x.code, name: x.name, hasClasses: x.has_classes, pending: x.pending_wishes });
  } else {
    if (me.current_term) byId.set(me.current_term.id, { id: me.current_term.id, code: me.current_term.code, name: me.current_term.name, hasClasses: false, pending: 0 });
    for (const h of history?.terms ?? []) {
      const has = h.items.length > 0 || (h.counts.total ?? 0) > 0;
      const prev = byId.get(h.term_id);
      byId.set(h.term_id, { id: h.term_id, code: h.term_code, name: h.term_name ?? prev?.name ?? null, hasClasses: has || Boolean(prev?.hasClasses), pending: prev?.pending ?? 0 });
    }
  }
  const options = [...byId.values()].sort((a, b) => b.id - a.id);
  const has = (id: number | null | undefined) => id != null && byId.has(id);
  const defaultId = has(preferred) ? preferred! : has(weekTermId) ? weekTermId! : (options.find((o) => o.hasClasses)?.id ?? me.current_term?.id ?? options[0]?.id ?? null);
  return { options, defaultId };
}

/**
 * #196: the date of the class Derslerim opens on: its next meeting from this week on, else (the term is over) its first
 * one. Weeks count from the Monday of the term's first week, as on the server; a class without weeks meets in all.
 */
export function classDate(place: { day: number; weeks: readonly number[] }, term: { start: string; end: string }, today: string): string | null {
  const first = addDays(mondayOf(term.start), place.day - 1);
  const dates: string[] = [];
  for (let week = 1, d = first; d <= term.end; week++, d = addDays(d, 7)) if (d >= term.start && (!place.weeks.length || place.weeks.includes(week))) dates.push(d);
  const monday = mondayOf(today);
  return dates.find((d) => d >= monday) ?? dates[0] ?? null;
}

/** "Güz 2026-27 · 1 bekliyor": the term's name (never its code, R1-A-12) and its pending wishes */
const termChoiceLabel = (o: MyTermChoice, pendingText: (n: number) => string) => [o.name || o.code, o.pending ? pendingText(o.pending) : null].filter(Boolean).join(" · ");

export function MyRequests() {
  const { t, locale, n } = useI18n();
  const { can } = usePermissions();
  const lang = locale === "tr" ? "tr" : "en";
  // GET /moderation/me: the linked instructor, the visibility and the current term (no 403 probe, no planning reads)
  const me = useModerationMe();
  // PER-F02: "Taleplerim" is where my room requests are too (staff are not linked to an instructor; the page was a
  // dead end "Hesabınız bir öğretim elemanına bağlı değil" while the C 606 request waited in Rezervasyonlarım)
  const fmt = useBookingFormat();
  const roomRequests = useMyRoomRequests();
  const hasRoomRequests = (roomRequests.data?.length ?? 0) > 0;
  // a department secretary has no classes of their own: the page shows the classes of their departments instead
  const dept = me.data?.visibility === "department";
  const linked = me.data ? me.data.instructor_id !== null || dept : null;
  // #63: Taleplerim opens on the person's default term, not the active one (on 23 Dec the active Bahar 2027 had none of
  // her Güz classes and hid her pending wish). The two fallback reads run only while /moderation/me lacks the fields.
  const needFallback = Boolean(linked && me.data && !(me.data.terms ?? []).length);
  const history = useHistory(needFallback ? (me.data?.instructor_id ?? null) : null);
  const week = useMyClassesWeek(null, Boolean(linked && me.data && me.data.default_term_id == null));
  const { options: termOptions, defaultId } = myTermChoices(me.data, history.data, week.data?.term_id);
  // #266: a class found in the search opens the page on its term; the switch below writes it too
  const askedTerm = Number(useSearchParams().get("term")) || null;
  const chosenId = askedTerm !== null && termOptions.some((o) => o.id === askedTerm) ? askedTerm : defaultId;
  // R18 ACA-002: the choice is a step in the history, so Back shows the term before it (Next follows native history)
  const setPickedTerm = (id: number) => {
    const p = new URLSearchParams(window.location.search);
    p.set("term", String(id));
    window.history.pushState(null, "", `${window.location.pathname}?${p.toString()}`);
  };
  const term = termOptions.find((o) => o.id === chosenId) ?? (me.data?.current_term ? { id: me.data.current_term.id, code: me.data.current_term.code, name: me.data.current_term.name, hasClasses: false, pending: 0 } : null);
  // never wait for the fallback reads: the table follows the best term known now and re-points if history names a better one
  const termId = linked ? (term?.id ?? null) : null;
  // T-R1-11 (R1-A-38): only the own rows, from their own endpoint (the term-wide list took 1.3 s for 4 rows)
  const q = useMyMatchings(termId);
  const mobile = usePhone();
  const forbidden = linked === false || (q.error instanceof HttpError && q.error.status === 403);
  const items = sortMatchings(q.data?.items ?? []);
  const sessions = sessionTags(items);
  const sessionText = (m: Matching) => {
    const s = sessions.get(m.request_id);
    return s ? [t(s.kind === "lab" ? "moderation.mine.session.lab" : "moderation.mine.session.theory"), s.n ? t("moderation.mine.session.n", { n: n(s.n) }) : null].filter(Boolean).join(" · ") : null;
  };
  const courseCell = (m: Matching) => {
    const s = sessionText(m);
    return (
      <span className="flex flex-col">
        <span>{m.label}</span>
        {s ? (
          <span className="type-caption text-label-2" data-testid="mine-session">
            <span className="sr-only"> · </span>
            {s}
          </span>
        ) : null}
      </span>
    );
  };
  // the term's name ("Güz 2026-27"), never its code ("2026-GUZ"), R1-A-12
  const termName = term?.name || term?.code || "";
  const pendingText = (k: number) => t("moderation.wish.mine.counts", { pending: n(k), accepted: n(0), rejected: n(0) }).split(" · ")[0]!;
  // the switcher: a segmented control for ≤ 3 terms, a select otherwise; 44 px on touch (MOBILE.md M-02)
  const termSwitch =
    linked && termOptions.length > 1 ? (
      <div className="flex flex-wrap items-center gap-2" data-testid="mine-term">
        <span id="mine-term-label" className="type-footnote text-label-2">{t("moderation.mine.termLabel")}</span>
        {termOptions.length <= 3 ? (
          <SegmentedControl<string>
            aria-labelledby="mine-term-label"
            semantics="radiogroup"
            value={termId !== null ? String(termId) : null}
            onValueChange={(v) => setPickedTerm(Number(v))}
            options={termOptions.map((o) => ({ value: String(o.id), label: termChoiceLabel(o, pendingText), testId: `mine-term-${o.id}` }))}
          />
        ) : (
          <SelectField aria-labelledby="mine-term-label" value={termId ?? ""} onChange={(e) => setPickedTerm(Number(e.target.value))} data-testid="mine-term-select">
            {termOptions.map((o) => (
              <option key={o.id} value={o.id}>{termChoiceLabel(o, pendingText)}</option>
            ))}
          </SelectField>
        )}
      </div>
    ) : null;
  // the dates of a term: the booking context names them for everybody (GET /terms needs planning.view)
  const bookable = useBookingContext().data?.sessions;
  const termSpan = (id: number): { start: string; end: string } | null => {
    const s = bookable?.find((x) => x.id === id);
    if (s) return { start: s.start, end: s.end };
    const cur = me.data?.current_term;
    return cur?.id === id && cur.start_date && cur.end_date ? { start: cur.start_date, end: cur.end_date } : null;
  };
  const own = dept ? null : (me.data?.instructor_id ?? ownInstructorId(items));
  // #127: a placed class opens on the timetable: a planner's calendar on the teacher's own week, or Derslerim for an
  // academician (/timetable needs planning.view). An unplaced class is on neither, so it offers nothing to open.
  const classHref = (m: Matching): string | null => {
    if (!m.assigned) return null;
    // a secretary has neither the board nor classes of their own to open
    if (dept) return null;
    if (!can("planning.view")) {
      // #196: without a date Derslerim opens on today's week, which holds nothing of another term
      const span = termSpan(m.term_id);
      const date = span ? classDate(m.assigned, span, todayIso()) : null;
      return date ? `/my-classes?date=${date}` : "/my-classes";
    }
    const p = new URLSearchParams({ lens: "week", day: String(m.assigned.day) });
    if (own) p.set("subject", `instructor:${own}`);
    if (q.data?.run_id) p.set("run", String(q.data.run_id));
    return `/timetable?${p.toString()}`;
  };
  const openLink = (m: Matching) => {
    const href = classHref(m);
    if (!href) return null;
    return (
      // the row's own click and the grid's Enter open the wish sheet: the link keeps both to itself
      <Link
        href={href}
        className={cn(buttonVariants({ variant: "outline", size: "sm" }), "pointer-coarse:min-w-11")}
        aria-label={`${t("common.open")}: ${[m.label, sessionText(m)].filter(Boolean).join(" · ")}`}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === "Enter" && e.stopPropagation()}
        data-testid="mine-class-open"
      >
        {t("common.open")}
      </Link>
    );
  };
  // FL-R14-ACA-001 (CLS 0.222 on a phone with slow requests): the header, the room requests, the term switch, the classes and
  // the wishes come from separate requests and pushed each other down; until the first ones are all in, one placeholder of
  // the page's shape stands there and everything takes its place at once
  // the wishes at the end of the page are asked for now, not once the placeholder is gone
  useMyPreferences(termId, termId !== null && me.data?.can_add_preference === true);
  const firstLoad = me.isLoading || roomRequests.isLoading || (askedTerm === null && termId !== null && q.isLoading);
  // P19-T2 "Tercih ekle": from the header (any of my classes) or from a class's row (that class preselected)
  const canWish = Boolean(me.data?.can_add_preference) && items.length > 0;
  const [wishFor, setWishFor] = useState<number[] | null>(null);
  const wishCell = (m: Matching) => {
    const w = m.teacher_preferences;
    if (!w.length) return <span className="text-label-3">—</span>;
    const pending = w.filter((x) => x.status === "pending").length;
    const status = pending ? "pending" : w.some((x) => x.status === "accepted") ? "accepted" : "rejected";
    return <WishStatusBadge status={status} />;
  };
  return (
    <div className="flex flex-col gap-3" data-testid="my-requests">
      <PageHeader
        title={t(dept ? "moderation.mine.titleDept" : "moderation.mine.title")}
        subtitle={firstLoad ? <Skeleton className="inline-block h-4 w-56 align-middle" /> : [termName, dept ? me.data?.departments.join(", ") : me.data?.instructor ? [me.data.instructor.title, me.data.instructor.full_name].filter(Boolean).join(" ") : null].filter(Boolean).join(" · ")}
        actions={
          firstLoad ? (
            <>
              <Skeleton className="h-9 w-24 rounded-full pointer-coarse:h-11" />
              <Skeleton className="h-9 w-32 rounded-full pointer-coarse:h-11" />
            </>
          ) : (own || dept) && linked ? (
            <>
              {dept ? null : <Button variant="outline" render={<Link href={`/moderation/people/${own}`} onClick={focusNextPageHeading} />} nativeButton={false} data-testid="mine-history">{t("moderation.mine.history")}</Button>}
              {canWish ? (
                <Button onClick={() => setWishFor([])} data-testid="wish-open">
                  <Plus aria-hidden />
                  {t("moderation.wish.add")}
                </Button>
              ) : null}
            </>
          ) : null
        }
      />
      {firstLoad ? null : <RoomRequests fmt={fmt} testId="my-room-requests" openInBookings />}
      {!firstLoad && hasRoomRequests && linked ? <SectionTitle id="mine-courses">{t(dept ? "moderation.mine.titleDept" : "moderation.mine.courses")}</SectionTitle> : null}
      {firstLoad ? null : termSwitch}
      {firstLoad ? (
        <MineSkeleton />
      ) : me.isError ? (
        <p role="alert" className="type-callout text-label-2">{t("moderation.loadError")}</p>
      ) : forbidden && hasRoomRequests ? (
        <p className="type-footnote text-label-2" data-testid="mine-unlinked-note">{t("moderation.mine.unlinkedNote")}</p>
      ) : forbidden && linked === false ? (
        <EmptyState data-testid="mine-unlinked" title={t("moderation.mine.noneTitle")} description={`${t("moderation.mine.none")} ${t("moderation.mine.unlinkedNote")}`} actions={<Button variant="outline" className="pointer-coarse:min-h-11" render={<Link href="/reserve" />} nativeButton={false} data-testid="mine-empty-reserve">{t("moderation.mine.emptyReserve")}</Button>} />
      ) : forbidden ? (
        <EmptyState data-testid="mine-unlinked" title={t("moderation.mine.unlinkedTitle")} description={t("moderation.mine.unlinked")} />
      ) : q.isError ? (
        <p role="alert" className="type-callout text-label-2">{t("moderation.loadError")}</p>
      ) : termId === null ? (
        <EmptyState title={t("moderation.mine.emptyTitle")} description={t("moderation.mine.noTerm")} />
      ) : !q.data ? (
        <MineSkeleton listOnly />
      ) : items.length === 0 ? (
        <EmptyState data-testid="mine-empty-term" title={termOptions.length > 1 ? t("moderation.mine.noClassesInTerm") : t("moderation.mine.emptyTitle")} description={t(dept ? "moderation.mine.emptyDept" : "moderation.mine.empty", { term: termName })} actions={<Button variant="outline" className="pointer-coarse:min-h-11" render={<Link href="/reserve" />} nativeButton={false} data-testid="mine-empty-reserve">{t("moderation.mine.emptyReserve")}</Button>} />
      ) : (
        <>
          {canWish ? <p className="type-footnote text-label-2">{t("moderation.wish.mine.rowHint")}</p> : null}
          {/* T-R1-11 (R1-A-01): the asked → assigned pair is the answer of this page: it takes the free width and wraps;
              the mostly empty reason and wish columns shrink first. Short table: rows grow, every row is a Tab stop. */}
          <ModTable
            rows={items}
            autoRows
            tabRows
            columns={[
              { id: "course", header: t("moderation.col.course"), width: "minmax(7rem,0.8fr)", cell: courseCell, wrap: true },
              { id: "pair", header: t("moderation.col.pair"), width: "minmax(16rem,3fr)", cell: (m) => <span className="flex items-center justify-between gap-2"><span className="min-w-0" data-testid="mine-pair">{`${requestedText(m, lang)} → ${m.assigned ? placeText(m.assigned, lang) : "—"}`}</span>{openLink(m)}</span>, wrap: true },
              { id: "verdict", header: t("moderation.col.verdict"), width: "10rem", cell: (m) => <VerdictBadge verdict={m.verdict} text={m.verdict_text} planner={m.source === "planner"} /> },
              { id: "reason", header: t("moderation.col.reason"), width: "minmax(6rem,1.2fr)", cell: (m) => reasonText(m.reason, lang) || "—", wrap: true },
              { id: "wish", header: t("moderation.col.wish"), width: "6.5rem", cell: wishCell },
            ]}
            getId={(m) => m.request_id}
            caption={t("moderation.caption.mine", { n: n(items.length) })}
            onOpen={canWish ? (m) => setWishFor([m.request_id]) : undefined}
            mobile={mobile}
            card={(m) => (
              <div className="flex flex-col gap-0.5 rounded-xl border border-hairline bg-card p-3">
                <div className="flex items-center justify-between gap-2"><span className="type-headline">{m.label}{sessionText(m) ? <span className="ml-1 type-caption font-normal text-label-2" data-testid="mine-session"> · {sessionText(m)}</span> : null}</span><VerdictBadge verdict={m.verdict} text={m.verdict_text} /></div>
                <span className="type-footnote text-label-2">{requestedText(m, lang)} → {m.assigned ? placeText(m.assigned, lang) : "—"}</span>
                {m.reason ? <span className="type-footnote text-label-2">{t("moderation.inspector.reason")}: {reasonText(m.reason, lang)}</span> : null}
                {canWish || m.assigned ? (
                  <span className="mt-1 flex min-h-11 flex-wrap items-center justify-between gap-2 type-footnote text-tint-text">
                    {canWish && m.teacher_preferences.length ? wishCell(m) : <span />}
                    <span className="inline-flex items-center gap-3">
                      {canWish ? <span className="inline-flex items-center gap-1 font-semibold"><Plus className="size-3.5" aria-hidden />{t("moderation.wish.add")}</span> : null}
                      {openLink(m)}
                    </span>
                  </span>
                ) : null}
              </div>
            )}
            testId="mine-table"
          />
        </>
      )}
      {!firstLoad && linked && me.data?.can_add_preference ? <MyWishes termId={termId} /> : null}
      {canWish ? <WishSheet open={wishFor !== null} onOpenChange={(o) => !o && setWishFor(null)} classes={items} initial={wishFor ?? []} department={dept} /> : null}
    </div>
  );
}
