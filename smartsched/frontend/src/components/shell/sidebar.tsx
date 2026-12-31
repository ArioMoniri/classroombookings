"use client";

import { ChevronRight, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { motion } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { z } from "zod";
import { Logo } from "@/components/brand";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { BareButton, IconButton } from "@/components/ui/button";
import { KbdHint } from "@/components/ui/kbd-hint";
import { SPRING_MORPH, useMotionSafe } from "@/components/ui/motion-presets";
import { SidebarGlass, SidebarGlassContent, SidebarGlassFooter, SidebarGlassHeader } from "@/components/ui/sidebar-glass";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { request } from "@/lib/api/client";
import { useMeetings, useRuns } from "@/lib/api/hooks";
import { useApprovalInbox } from "@/lib/api/wave1";
import { usePermissions } from "@/lib/api/shell-extra";
import { useI18n } from "@/lib/i18n/provider";
import { tween, useReduce } from "@/lib/motion";
import { useHydrated } from "@/lib/use-hydrated";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/ui";
import { homeHref, visibleNavGroups, type NavGroup, type NavHub, type NavItem } from "./nav-config";
import { TermSwitcher, useActiveTerm } from "./term-switcher";
import { ThemeToggle } from "./theme-toggle";
import { UserMenu } from "./user-menu";
import { ChecklistPill, NewBadge, tourAnchorFor } from "@/components/welcome";

/** Counts are scoped to the selected term (usability M14: the FINAL term showed Bahar's 231). */
export function useNavBadges(): Record<NonNullable<NavItem["badge"]>, number> {
  // planning counts only for planning.view (teachers would get a 403 toast on every page); the approvals
  // count only for designated approvers (approvals.decide)
  const { can } = usePermissions();
  const planner = can("planning.view");
  const { term } = useActiveTerm({ enabled: planner });
  const meetings = useMeetings(term ? { status: "NEEDS_REVIEW", term_id: term.id, page_size: 1 } : { status: "NEEDS_REVIEW", page_size: 1 }, { enabled: planner });
  const runs = useRuns(undefined, { enabled: planner });
  const inbox = useApprovalInbox("open", can("approvals.decide"));
  return {
    needsReview: meetings.data?.total ?? 0,
    running: runs.data?.filter((r) => r.status === "RUNNING" || r.status === "QUEUED").length ?? 0,
    approvals: inbox.data?.length ?? 0,
  };
}

const LinkedOnly = z.object({ linked: z.boolean() });

/**
 * Whether the signed-in academician is linked to an instructor (GET /me/classes/week `linked`): `false` drops
 * Derslerim from the tree and the tab bar (spec §3.1, open question 2); `undefined` while unknown keeps it.
 * Asked only for someone who may book and has no planning rights (the planners' shell never calls it).
 */
export function useInstructorLinked(): boolean | undefined {
  return useInstructorLink().linked;
}

/** #321: with `asking` while the answer is on its way (an error is an answer: Derslerim stays). */
export function useInstructorLink(): { linked: boolean | undefined; asking: boolean } {
  const { can, perms } = usePermissions();
  const ask = !!perms && can(["book_single.create", "book_recur.create"]) && !can("planning.view");
  const q = useQuery({
    queryKey: ["me", "classes", "linked"],
    queryFn: () => request("/me/classes/week", { schema: LinkedOnly, silent: true }),
    enabled: ask,
    staleTime: 5 * 60_000,
  });
  return { linked: ask ? q.data?.linked : undefined, asking: ask && q.isPending };
}

/**
 * The visible hub tree for the signed-in user: empty until hydrated (the server and the client agree) and until
 * GET /auth/me answered (no flash of the permission-free rows before the user's own tree).
 */
export function useNavTree(): NavGroup[] {
  const hydrated = useHydrated();
  const { can, perms } = usePermissions();
  const linked = useInstructorLinked();
  return hydrated && perms ? visibleNavGroups(can, { linked }) : [];
}

export function isActive(pathname: string, search: string, href: string): boolean {
  const [path, query] = href.split("?");
  if (query) return pathname === path && search.includes(query);
  if (path === "/settings") return pathname.startsWith(path);
  // Talepler opens All classes (app/(app)/requests redirects there), so that page is this row's page
  if (path === "/requests" && isActive(pathname, search, "/classes")) return true;
  return pathname === path || pathname.startsWith(`${path}/`);
}

/**
 * The one current row: among the rows whose href matches the page, the longest (`/runs/compare` beats `/runs`,
 * a child beats its hub with the same href), so `aria-current="page"` appears once.
 */
export function currentHref(pathname: string, search: string, hrefs: readonly string[]): string | undefined {
  let best: string | undefined;
  for (const href of hrefs) if (isActive(pathname, search, href) && (!best || href.length > best.length)) best = href;
  return best;
}

export const navTestId = (href: string) => `nav-${href.replace(/[/?=]/g, "-").replace(/^-/, "")}`;
const childSlug = (href: string) => href.replace(/[/?=]/g, "-").replace(/^-/, "");

/** localStorage: the hubs the person opened or closed by hand (`{ bookings: false }`), kept across visits. */
export const NAV_OPENED_KEY = "smartsched.nav.opened";
function readOpened(): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(NAV_OPENED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== "object") return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, v]) => typeof v === "boolean")) as Record<string, boolean>;
  } catch {
    return {};
  }
}
function writeOpened(next: Record<string, boolean>) {
  try {
    window.localStorage.setItem(NAV_OPENED_KEY, JSON.stringify(next));
  } catch {
    // private mode or a full store: the session keeps the state in memory
  }
}
/**
 * ENH R2 #47: for people whose home is /reserve (staff, academicians: the Rezervasyon hub is the quick reservation)
 * the hub starts open, so Rezervasyonlarım is one click from every page; planners' hub (/bookings) keeps the
 * current-page rule. A manual collapse wins (readOpened).
 */
const openByDefault = (hub: NavHub) => hub.id === "bookings" && hub.href === "/reserve";

/** one row (hub or child): the item grammar of SidebarGlassItem, with the hub's chevron as a sibling control */
const ROW = "group/nav-row relative flex h-8 min-w-0 flex-1 items-center gap-2.5 rounded-md px-2.5 type-callout text-label-1 transition-colors duration-(--dur-fast) hover:bg-fill-3 pointer-coarse:min-h-11 aria-[current=page]:font-semibold aria-[current=page]:text-tint-text aria-[current=page]:hover:bg-transparent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--focus) [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:stroke-[1.75]";

function ActivePill() {
  const transition = useMotionSafe(SPRING_MORPH);
  // one active style across the shell (sidebar, admin tabs, tab bar): the tint-soft pill, tint text, semibold; in dark the
  // pill is lighter here, because the sidebar lets the bright corner of the scene through (GLISSE-6: the label was 4.39:1; in the colour, since motion writes the opacity of a layoutId element inline)
  return <motion.span layoutId="sidebar-glass-active" transition={transition} aria-hidden className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit] bg-tint-soft dark:bg-tint-soft/65" />;
}

/**
 * The hub tree (ia-simplify §3.1, §4.1): at most seven hubs, 4 px between them and 12 px after an open one, 28 px children (GLISSE-6: hubs stood 48 px apart while a
 * child collapsed to 19 px, `flex-1` in a column), indented under the open
 * hub with no icon. A hub opens when it or a child is the current page, or by its chevron (Right opens, Left closes,
 * Enter follows the hub link); the bookers' Rezervasyon hub starts open (#47) and a hand-made open or close is
 * remembered in localStorage. The icon rail shows the hubs only; the tooltip names the hub and its children.
 */
export function NavList({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const { t } = useI18n();
  const liveBadges = useNavBadges();
  const hydrated = useHydrated();
  const badges = hydrated ? liveBadges : { needsReview: 0, running: 0, approvals: 0 };
  const groups = useNavTree();
  const reduce = useReduce();
  const [opened, setOpenedState] = useState<Record<string, boolean>>(readOpened);
  const setOpened = (update: (o: Record<string, boolean>) => Record<string, boolean>) =>
    setOpenedState((o) => {
      const next = update(o);
      writeOpened(next);
      return next;
    });
  const current = currentHref(pathname, search, groups.flatMap((g) => g.items.map((i) => i.href)));
  const badgeName = (item: NavItem, count: number) => (item.badge && count > 0 ? `, ${t(item.badge === "needsReview" ? "nav.needsReview" : item.badge === "approvals" ? "wave1.nav.approvalsOpen" : "nav.running", { count })}` : "");

  const onHubKey = (id: string, hasChildren: boolean) => (e: ReactKeyboardEvent) => {
    if (!hasChildren) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setOpened((o) => ({ ...o, [id]: true }));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setOpened((o) => ({ ...o, [id]: false }));
    }
  };

  return (
    <ul className={cn("flex flex-col", collapsed ? "items-center gap-1" : "gap-1")} data-testid="nav-tree">
      {groups.map(({ hub, children }) => {
        const key = `${hub.id}:${hub.href}`;
        // a child with the hub's own href (Takvim under the planners' Rezervasyon, İçe aktar under Veri) is the
        // current row on that page; the hub label only opens (one aria-current, one pill)
        const hubCurrent = current === hub.href && !children.some((c) => c.href === hub.href);
        const childCurrent = !hubCurrent && children.some((c) => c.href === current);
        const inside = hubCurrent || childCurrent;
        const hasChildren = !collapsed && children.length > 0;
        const open = hasChildren && (inside || opened[hub.id] === true || (opened[hub.id] === undefined && openByDefault(hub))) && opened[hub.id] !== false;
        const count = hub.badge ? badges[hub.badge] : 0;
        const label = t(hub.labelKey);
        const aria = `${label}${badgeName(hub, count)}`;
        const listId = `nav-children-${hub.id}`;
        const link = (
          <Link
            href={hub.href}
            aria-current={hubCurrent ? "page" : undefined}
            aria-label={aria}
            data-testid={`nav-hub-${hub.id}`}
            data-tour={tourAnchorFor(hub.href)}
            data-open={hasChildren ? open : undefined}
            onClick={onNavigate}
            onKeyDown={onHubKey(hub.id, hasChildren)}
            className={cn(ROW, "font-medium", inside && !hubCurrent && "text-label-1", collapsed && "size-10 flex-none justify-center px-0")}
          >
            {hubCurrent ? <ActivePill /> : null}
            <span className={cn("relative flex text-label-2", hubCurrent && "text-tint-text")}>
              <hub.icon aria-hidden />
              {collapsed && count > 0 ? <span aria-hidden data-testid="nav-dot" className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-tint ring-2 ring-(--mat-chrome-solid)" /> : null}
            </span>
            {collapsed ? (
              <span className="sr-only">{label}</span>
            ) : (
              <>
                <span className="min-w-0 flex-1 truncate">{label}</span>
                {count > 0 ? <span className="type-footnote font-normal text-label-3 tabular-nums">{count}</span> : null}
                {hub.key ? (
                  <span className="hidden text-label-3 group-hover/nav-row:inline-flex group-focus-visible/nav-row:inline-flex pointer-coarse:!hidden">
                    <KbdHint keys={["G", hub.key.toUpperCase()]} sequence thenLabel={t("glass.shell.then")} />
                  </span>
                ) : null}
              </>
            )}
          </Link>
        );
        return (
          <li key={key} className={cn("relative isolate flex min-w-0 flex-col gap-px", open && "pb-2")}>
            <div className="flex min-w-0 items-center">
              {collapsed ? (
                <Tooltip>
                  <TooltipTrigger render={link} />
                  <TooltipContent side="right">
                    <span className="block font-medium">{aria}</span>
                    {children.filter((c) => c.href !== hub.href).map((c) => (
                      <span key={c.href} className="block text-label-2">{t(c.labelKey)}</span>
                    ))}
                  </TooltipContent>
                </Tooltip>
              ) : (
                link
              )}
              {hasChildren ? (
                <BareButton
                  type="button"
                  aria-expanded={open}
                  aria-controls={listId}
                  aria-label={t("nav.children", { hub: label })}
                  onClick={() => setOpened((o) => ({ ...o, [hub.id]: !open }))}
                  data-testid={`nav-toggle-${hub.id}`}
                  className="flex size-8 shrink-0 items-center justify-center rounded-md text-label-3 transition-colors duration-(--dur-fast) hover:bg-fill-3 hover:text-label-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--focus) pointer-coarse:size-11"
                >
                  <ChevronRight aria-hidden className={cn("size-4 transition-transform duration-(--dur-fast) motion-reduce:transition-none", open && "rotate-90")} />
                </BareButton>
              ) : null}
            </div>
            {open ? (
              // §4.1 motion: a 120 ms fade says where the rows came from; no height animation, reduced motion: end state
              <motion.ul
                id={listId}
                initial={reduce ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={reduce ? { duration: 0 } : { ...tween.fadeOut, duration: 0.12 }}
                className="flex flex-col gap-px"
                data-testid={listId}
              >
                {children.map((child) => {
                  const active = child.href === current && !hubCurrent;
                  const childCount = child.badge ? badges[child.badge] : 0;
                  const childLabel = t(child.labelKey);
                  return (
                    <li key={child.href} className="relative isolate flex min-w-0 flex-col gap-px">
                      {child.heading ? <span className="px-2.5 pt-2 pb-1 pl-9 type-caption font-semibold tracking-[0.02em] text-label-3">{t(child.heading)}</span> : null}
                      <Link
                        href={child.href}
                        aria-current={active ? "page" : undefined}
                        aria-label={`${childLabel}${badgeName(child, childCount)}`}
                        data-testid={`nav-child-${childSlug(child.href)}`}
                        data-tour={tourAnchorFor(child.href)}
                        onClick={onNavigate}
                        className={cn(ROW, "h-7 flex-none pl-9 font-normal text-label-2")}
                      >
                        {active ? <ActivePill /> : null}
                        <span className="min-w-0 flex-1 truncate">
                          {childLabel}
                          <NewBadge href={child.href} />
                        </span>
                        {childCount > 0 ? <span className="type-footnote text-label-3 tabular-nums">{childCount}</span> : null}
                        {child.key ? (
                          <span className="hidden text-label-3 group-hover/nav-row:inline-flex group-focus-visible/nav-row:inline-flex pointer-coarse:!hidden">
                            <KbdHint keys={["G", child.key.toUpperCase()]} sequence thenLabel={t("glass.shell.then")} />
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </motion.ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Desktop sidebar: a tinted panel inset 8 px from the window (liquid-glass.md §16.1; no blur, glisse-sprint-2026-12.md §1). */
const watch = (query: string) => ({
  subscribe: (onChange: () => void) => {
    if (typeof window === "undefined" || !window.matchMedia) return () => undefined;
    const mql = window.matchMedia(query);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  },
  read: () => window.matchMedia?.(query).matches ?? false,
});
/** 1024-1279 px: the sidebar is an icon rail (UI/UX review §3: 264 px left too little room for the grids). */
const NARROW = watch("(max-width: 1279.98px)");
/** 1280-1439 px: the same on the Studio only, whose three columns need the width (navigation-shell §3.1). */
const STUDIO = watch("(max-width: 1439.98px)");
const useMedia = (m: typeof NARROW): boolean => useSyncExternalStore(m.subscribe, m.read, () => false);

/** Collapsed or open. On the Studio below 1440 px the rail is the start; opening it there (button or Ctrl/⌘ B) lasts for
 * the visit and never becomes the person's stored choice. */
function useCollapsed(pathname: string): { narrow: boolean; collapsed: boolean } {
  const narrow = useMedia(NARROW);
  const tight = useMedia(STUDIO) && !narrow && (pathname === "/generate" || pathname.startsWith("/generate/"));
  const stored = useUiStore((s) => s.sidebarCollapsed);
  const visit = useUiStore((s) => s.sidebarVisit);
  const setVisit = useUiStore((s) => s.setSidebarVisit);
  useEffect(() => {
    setVisit(tight ? "closed" : null);
    return () => setVisit(null);
  }, [tight, setVisit]);
  return { narrow, collapsed: narrow || (tight ? visit !== "open" : stored) };
}

export function Sidebar() {
  const pathname = usePathname();
  const { narrow, collapsed } = useCollapsed(pathname);
  const toggle = useUiStore((s) => s.toggleSidebar);
  const { t } = useI18n();
  const toggleLabel = collapsed ? t("nav.expand") : t("nav.collapse");
  // the home: planners /dashboard, anyone who may book /reserve, otherwise the bookings grid (§3.1)
  const { can, me } = usePermissions();
  const hydrated = useHydrated();
  const home = hydrated && me ? homeHref(can) : "/dashboard";
  // the current page's row is always in view (on /admin at 900 px tall it sat below the fold of the nav list);
  // centred, so the checklist card that mounts in the footer afterwards cannot cover it again
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!hydrated) return;
    // the nav list scrolls itself (never the page): the row is brought to the list's middle, again when the list
    // changes size in the first two seconds (the checklist card and the open hub's children mount after the first frame)
    const list = content.current;
    if (!list) return;
    const centre = () => {
      const row = list.querySelector<HTMLElement>('[aria-current="page"]');
      if (!row) return;
      const top = row.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
      list.scrollTop = Math.max(0, top - (list.clientHeight - row.offsetHeight) / 2);
    };
    const id = window.requestAnimationFrame(centre);
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(centre);
    ro?.observe(list);
    for (const group of list.children) ro?.observe(group);
    const stop = window.setTimeout(() => ro?.disconnect(), 2000);
    return () => {
      window.cancelAnimationFrame(id);
      window.clearTimeout(stop);
      ro?.disconnect();
    };
  }, [pathname, hydrated, collapsed, me]);
  return (
    <aside aria-label={t("glass.shell.sidebar")} data-collapsed={collapsed} data-chrome="tint" className={cn("sticky top-0 hidden h-dvh shrink-0 flex-col lg:flex", collapsed ? "w-[72px]" : "w-[264px]")}>
      <SidebarGlass aria-label={t("glass.shell.primary")} className="flex-1">
        <SidebarGlassHeader className={cn(collapsed && "flex-col px-2")}>
          <Link href={home} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus)" aria-label={t("app.name")}>
            <Logo variant="mark" size={28} decorative />
            {!collapsed ? <span className="type-headline truncate text-label-1">{t("app.name")}</span> : null}
          </Link>
          {/* the rail cannot open below 1280 px, so the toggle only shows where it does something */}
          {narrow ? null : (
            <Tooltip>
              <TooltipTrigger
                render={
                  <IconButton size="sm" label={toggleLabel} title="" onClick={toggle} aria-expanded={!collapsed} className="text-label-2 hover:text-label-1" data-testid="sidebar-toggle">
                    {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
                  </IconButton>
                }
              />
              <TooltipContent side="right">
                {toggleLabel} <KbdHint keys={["mod", "B"]} className="ml-1" />
              </TooltipContent>
            </Tooltip>
          )}
        </SidebarGlassHeader>
        <div className={cn("px-2 pb-2", collapsed && "px-1.5")}>
          <TermSwitcher collapsed={collapsed} />
        </div>
        <SidebarGlassContent ref={content}>
          <NavList collapsed={collapsed} />
        </SidebarGlassContent>
        <SidebarGlassFooter className={cn(collapsed && "items-center gap-2")}>
          <ChecklistPill collapsed={collapsed} />
          {/* the account and its appearance switch are one group; in the rail both are 40 px circles with tooltips */}
          <div role="group" aria-label={t("nav.account")} className={cn("flex items-center gap-1", collapsed && "flex-col rounded-2xl bg-fill-3 p-1")}>
            <div className={cn("min-w-0", !collapsed && "flex-1")}>
              <UserMenu collapsed={collapsed} />
            </div>
            <ThemeToggle tooltipSide={collapsed ? "right" : "top"} className={cn(collapsed && "size-10")} />
          </div>
        </SidebarGlassFooter>
      </SidebarGlass>
    </aside>
  );
}
