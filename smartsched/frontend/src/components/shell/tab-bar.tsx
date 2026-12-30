"use client";

import { BookMarked, CalendarDays, CalendarRange, CalendarSearch, ClipboardList, Inbox, LayoutDashboard, MoreHorizontal, Search, Settings2, Stamp, UserRound, Zap } from "lucide-react";
import { LayoutGroup, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import type { MessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { springs, useReduce } from "@/lib/motion";
import { useHydrated } from "@/lib/use-hydrated";
import { cn } from "@/lib/utils";
import { BareButton } from "./bare-button";
import { TINT_ONLY_OVER_CONTENT, useTintOnlyChrome } from "./blur-budget";
import { useUiStore } from "@/stores/ui";
import { usePermissions } from "@/lib/api/shell-extra";
import { currentHref, navTestId, useInstructorLink, useNavBadges } from "./sidebar";
import { SETUP_PERMISSIONS } from "@/lib/permissions";
import { tourAnchorFor } from "@/components/welcome";

type Tab = { href: string; labelKey: MessageKey; icon: typeof LayoutDashboard; badge?: "needsReview" | "approvals"; permission?: string | string[] };
type Can = (perm: string | readonly string[] | undefined) => boolean;

/**
 * ia-simplify §3.2: five items per role (four tabs + Diğer). Tab-only labels (nav.tab.*): a 390 px phone gives each
 * column 59–74 px, so the words are short or wrap to two centred lines (never an ellipsis, MOBILE.md M-09).
 */
const T = {
  dashboard: { href: "/dashboard", labelKey: "nav.tab.dashboard", icon: LayoutDashboard, permission: "planning.view" },
  bookingsHub: { href: "/bookings", labelKey: "nav.hub.bookings", icon: CalendarRange },
  requests: { href: "/requests", labelKey: "nav.tab.requests", icon: Inbox, badge: "needsReview", permission: "planning.view" },
  timetable: { href: "/timetable", labelKey: "nav.tab.timetable", icon: CalendarDays, permission: "planning.view" },
  reserve: { href: "/reserve", labelKey: "nav.tab.reserve", icon: Zap, permission: "book_single.create" },
  approvals: { href: "/approvals", labelKey: "nav.tab.approvals", icon: Stamp, badge: "approvals", permission: "approvals.decide" },
  myRequests: { href: "/moderation/me", labelKey: "nav.tab.myRequests", icon: ClipboardList, permission: ["book_single.create", "book_recur.create", "planning.department"] },
  myClasses: { href: "/my-classes", labelKey: "nav.tab.myClasses", icon: CalendarDays, permission: ["book_single.create", "book_recur.create"] },
  // a staff account without an instructor link: the bookings grid where Derslerim would be
  calendar: { href: "/bookings", labelKey: "nav.child.calendar", icon: CalendarRange },
  findRoom: { href: "/find-room", labelKey: "nav.tab.findRoom", icon: CalendarSearch },
  bookings: { href: "/bookings", labelKey: "nav.tab.bookings", icon: CalendarRange },
  myBookings: { href: "/my-bookings", labelKey: "nav.tab.myBookings", icon: BookMarked },
  setup: { href: "/admin", labelKey: "crbs.nav.admin", icon: Settings2, permission: [...SETUP_PERMISSIONS] },
  profile: { href: "/profile", labelKey: "crbs.nav.profile", icon: UserRound },
} satisfies Record<string, Tab>;

/**
 * The four tabs for a user (§3.2): planners Özet · Rezervasyon · Talepler · Çizelge; academicians Rezerve et ·
 * Taleplerim · Derslerim (Takvim when not linked) · Derslik bul; approvers without planning rights Rezerve et · Onaylar ·
 * Taleplerim · Derslik bul. Anyone else (a users-only admin) fills from the bookings grid, Rezervasyonlarım, Derslik bul,
 * Kurulum and Profil. Each tab needs its page's permission; one href appears once.
 */
export function tabsFor(can: Can, opts: { linked?: boolean } = {}): Tab[] {
  const planner = can("planning.view");
  const classes = opts.linked === false ? T.calendar : T.myClasses;
  const wanted: Tab[] = planner
    ? [T.dashboard, T.bookingsHub, T.requests, T.timetable]
    : can("approvals.decide")
      ? [T.reserve, T.approvals, T.myRequests, T.findRoom]
      : can("book_single.create")
        ? [T.reserve, T.myRequests, classes, T.findRoom]
        : can("planning.department")
          ? [T.myRequests]
          : [];
  const fill: Tab[] = [T.bookings, T.myBookings, T.findRoom, T.setup, T.profile];
  const out: Tab[] = [];
  for (const tab of [...wanted, ...fill]) {
    if (out.length === 4) break;
    if (can(tab.permission) && !out.some((x) => x.href === tab.href)) out.push(tab);
  }
  return out;
}

/** the one active style of the shell (sidebar row, admin tab, tab): the tint-soft pill with tint text */
const PILL = "pointer-events-none absolute inset-0 -z-10 rounded-full bg-tint-soft";
/** one equal column per tab; 48 px tall (≥ 44 px target) with the label always shown (review §3 "Mobile tab bar") */
/** mobile-a fix 14: below 360 px the items lose their side padding (and the search circle moves to the top bar). The
 * threshold is in rem (22.5rem = 360 px at the default text size), so at 125–200 % text a phone gets the same room.
 * mobile-a fix 4: on a short landscape screen (≤ 500 px tall) an item is one 44 px row, label beside the icon. */
/* F-MA-2 / F-MB-3 (fix-b-2026-10-18): no side padding at any width (the label gets the whole column: 58 px at 390), and
 * the 44 px minimum stays 44 px at a 32 px root (min(2.75rem, 44px)), so five items never push the bar sideways. */
const ITEM = "relative isolate flex min-h-12 w-full min-w-[min(2.75rem,44px)] flex-col items-center justify-center gap-0.5 rounded-full px-0 @min-[18rem]:px-0.5 [@media(max-height:500px)]:min-h-11 [@media(max-height:500px)]:flex-row [@media(max-height:500px)]:gap-1.5";
/** T-R2-04 (R2-A-01, R2-S-07): the label never runs into its neighbour. F-MA-2 (fix-b-2026-10-18): it is never cut
 *  off either (MOBILE.md M-09: no ellipsis at 320 or 390): a two-word label takes two centred lines, a long word breaks
 *  (hyphenated where the browser can) instead of ending in "…"; the tab-only words are ≤ 8 letters.
 *  GLISSE-6: "Rezervasyon" broke into "Rezervasy / on" at 390 px. From a 18 rem bar up (a phone at the default text size) a
 *  column is at least as wide as its label, so no word breaks; larger text keeps the breaking rule above.
 *  Glisse last pass (2026-12): at 200 % text it still read "Rezer / vas…", cut in three with no hyphen. The label grows
 *  only as far as its half fits the column (4.2 % of the bar, about 140 % of the default), and it breaks at a syllable. */
const LABEL = "type-caption @max-[18rem]:text-[min(0.6875rem,4.2cqi)] @max-[18rem]:leading-[1.15] min-w-0 max-w-full text-center line-clamp-2 [overflow-wrap:anywhere] hyphens-auto @min-[18rem]:[overflow-wrap:normal] @min-[18rem]:hyphens-none";
/** Where a long tab word may break: few browsers hyphenate Turkish by themselves. */
const SYLLABLE: Record<string, number> = { Rezervasyon: 5, Talepler: 5 };
function TabLabel({ children }: { children: string }) {
  const at = SYLLABLE[children];
  if (!at) return children;
  return (
    <>
      {children.slice(0, at)}
      {/* a soft hyphen that only exists as style: the label's text stays the plain word */}
      <span className="@max-[18rem]:before:content-['\00AD']" />
      {children.slice(at)}
    </>
  );
}
/** the glyph box: 20 px icons (tokens §A3) on one line for every tab, the detached search included */
const ICON = "relative flex [&_svg]:size-5 @max-[18rem]:[&_svg]:size-[min(1.25rem,30px)] [&_svg]:stroke-[1.75]";
/** glisse last pass 2: at 200 % text a column is 66 px and "99+" lay over the next tab's icon. In a bar that narrow the
 *  badge keeps to its own column (at its end) and grows no further than the label does. */
const BADGE_NARROW = "@max-[18rem]:right-0 @max-[18rem]:h-auto @max-[18rem]:min-w-0 @max-[18rem]:translate-x-0 @max-[18rem]:px-[5px] @max-[18rem]:text-[min(0.6875rem,3.8cqi)] @max-[18rem]:leading-[1.3]";
/** routes whose screen carries its own bottom bar (studio-bottom-bar, the wizard's step capsule) */
const OWN_BOTTOM_BAR = ["/generate", "/programs/new"] as const;
export const hasOwnBottomBar = (pathname: string | null) => !!pathname && OWN_BOTTOM_BAR.some((p) => pathname === p || pathname.startsWith(`${p}/`));

export function TabBar() {
  const { t } = useI18n();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const reduce = useReduce();
  const badges = useNavBadges();
  const setPaletteOpen = useUiStore((s) => s.setPaletteOpen);
  const setDrawerOpen = useUiStore((s) => s.setDrawerOpen);
  const hydrated = useHydrated();
  // FIX-K: with the helper sheet open (or a glass-heavy route) the bar keeps its tint but drops its blur pass
  const tintOnly = useTintOnlyChrome();
  const morph = reduce ? { duration: 0 } : springs.glassMorph;
  const { can, perms } = usePermissions();
  const { linked, asking } = useInstructorLink();
  const tabs = tabsFor(can, { linked });
  // #321: Derslerim or Takvim, whichever the account has: until that is known the column stays empty instead of showing
  // a tab that changes under the finger
  const unknown = (tab: Tab) => asking && tab.href === T.myClasses.href;
  const activeHref = currentHref(pathname, search, tabs.filter((tab) => !unknown(tab)).map((tab) => tab.href));
  // on a page that is not a tab (Profil, Boş derslik bul, Kurulum…) "Diğer" is the current item (MOBILE.md M-09)
  const moreActive = !activeHref && !(tabs.some(unknown) && currentHref(pathname, search, [T.myClasses.href, T.calendar.href]));

  const item = (key: string, label: string, icon: ReactNode, active: boolean, extra: { href?: string; onClick?: () => void; count?: number; badge?: Tab["badge"]; testId?: string }) => {
    // the badge comes after the label in the DOM (MOBILE.md M-09: innerText starts with the label, T-R1-06);
    // it is drawn on the icon's top-right corner, anchored to the item's end so it never leaves the item's box
    // (T-R2-04, R2-M-13: "99+" ran past a 59 px column when it hung off the icon's centre)
    const content = (
      <>
        {active ? <motion.span layoutId="tab-pill" aria-hidden className={PILL} style={{ borderRadius: 999 }} transition={morph} /> : null}
        <span aria-hidden className={cn(ICON, active ? "text-tint-text" : "text-label-2")}>
          {icon}
        </span>
        <span aria-hidden data-slot="tab-label" className={cn(LABEL, active ? "font-semibold text-tint-text" : "text-label-2")}>
          <TabLabel>{label}</TabLabel>
        </span>
        {extra.count ? (
          // after the label in the DOM (innerText starts with the label), drawn from the glyph's right edge outwards: its
          // right edge sits 8 px right of the centre and translate-x-full moves it out, so it touches the 20 px glyph's
          // corner instead of covering it ("99+" hid the inbox), over a ring of the bar's material
          <span aria-hidden className={cn("absolute top-0.5 right-[calc(50%-0.5rem)] h-4 min-w-5 translate-x-full rounded-full bg-status-warning px-1 text-center type-caption leading-4 font-semibold text-status-warning-fg tnum ring-2 ring-(--mat-chrome-solid)", BADGE_NARROW)} data-testid="tab-badge">
            {extra.count > 99 ? "99+" : extra.count}
          </span>
        ) : null}
      </>
    );
    const cls = cn(ITEM, "outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-(--focus)");
    // the same box as the links (BareButton: no control height), so the More label sits on the other labels' baseline
    const buttonCls = cn(cls, "font-normal");
    const aria = extra.count ? `${label}, ${t(extra.badge === "approvals" ? "wave1.nav.approvalsOpen" : "nav.needsReview", { count: extra.count })}` : label;
    return (
      <li key={key} className="flex min-w-0 list-none">
        {extra.href ? (
          <Link href={extra.href} aria-label={aria} aria-current={active ? "page" : undefined} className={cls} data-testid={extra.testId} data-tour={tourAnchorFor(extra.href)}>
            {content}
          </Link>
        ) : (
          <BareButton aria-label={aria} aria-current={active ? "page" : undefined} onClick={extra.onClick} className={buttonCls} data-testid={extra.testId}>
            {content}
          </BareButton>
        )}
      </li>
    );
  };

  // tabs depend on permissions and counts from queries: render after hydration only (no #418 mismatch) and once the
  // user is known (the permission-free rows alone are not anyone's bar)
  if (!hydrated || !perms) return null;
  // mobile audit B (2026-10-17): the Studio and the programme wizard have their own bottom step bar; with the tab bar
  // too, the two bars took about 200 px of a phone. The top bar carries the menu (drawer) and search there.
  if (hasOwnBottomBar(pathname)) return null;
  return (
    // FIX-K: a container, so the search capsule can step aside at a 32 px root text size (root-rem container query)
    <div data-slot="tab-bar" className="@container pointer-events-none fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] [@media(max-height:500px)]:bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-40 flex items-center justify-center gap-2 pr-[max(0.75rem,env(safe-area-inset-right))] pl-[max(0.75rem,env(safe-area-inset-left))] lg:hidden">
      <LayoutGroup id="tab-bar">
        <nav aria-label={t("glass.shell.tabs")} data-glass="chrome" className={cn("glass-chrome [--mat-chrome:var(--mat-thick)] pointer-events-auto min-w-0 flex-1 rounded-full p-1 sm:max-w-md sm:flex-none [@media(max-height:500px)]:p-0", tintOnly && TINT_ONLY_OVER_CONTENT)}>
          <ul className="grid grid-flow-col auto-cols-[minmax(0,1fr)] items-center gap-0.5 @min-[18rem]:auto-cols-[minmax(max-content,1fr)]">
            {tabs.map((tab) => unknown(tab) ? (
              <li key="linked" aria-hidden className="flex min-w-0 list-none" data-testid="tab-pending">
                <span className={ITEM}>
                  <span className="size-5 rounded-full bg-fill-3" />
                  <span className="h-2 w-8 rounded-full bg-fill-3" />
                </span>
              </li>
            ) : item(tab.href, t(tab.labelKey), <tab.icon />, tab.href === activeHref, { href: tab.href, count: tab.badge ? badges[tab.badge] : undefined, badge: tab.badge, testId: `tab-${navTestId(tab.href)}` }))}
            {item("more", t("glass.shell.more"), <MoreHorizontal />, moreActive, { onClick: () => setDrawerOpen(true), testId: "open-drawer" })}
          </ul>
        </nav>
      </LayoutGroup>
      {/* ui-alignment 2026-10-18: the detached search is a tab of its own (same capsule padding, ITEM box, 20 px icon and
          label), so its glyph sits on the tabs' icon line; the 48 px circle centred a 16 px glyph 12 px below them 
          glisse sprint 2026-12: always tint-only, one blurred bar at the bottom is enough (blur-budget.ts) */}
      <BareButton aria-label={t("helper.trigger.name")} onClick={() => setPaletteOpen(true)} data-glass="chrome" className={cn("glass-chrome [--mat-chrome:var(--mat-thick)] pointer-events-auto shrink-0 rounded-full p-1 font-normal max-[22.5rem]:hidden @max-[21rem]:hidden [@media(max-height:500px)]:p-0", TINT_ONLY_OVER_CONTENT)} data-testid="open-palette-mobile">
        <span className={cn(ITEM, "px-[min(0.75rem,12px)]")}>
          <span aria-hidden className={cn(ICON, "text-label-2")}>
            <Search />
          </span>
          <span aria-hidden data-slot="tab-label" className={cn(LABEL, "text-label-2")}>
            {t("common.search")}
          </span>
        </span>
      </BareButton>
    </div>
  );
}
