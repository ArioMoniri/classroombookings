"use client";

import { MoreHorizontal, Search } from "lucide-react";
import { motion, useMotionValueEvent, useScroll, useTransform } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useMemo, useRef, useState, type ReactNode } from "react";
import { WhatsNewIndicator } from "@/components/admin/whats-new";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { Button } from "@/components/ui/button";
import "@/components/ui/glisse/material.css";
import { useGlassRefraction } from "@/components/ui/glisse/use-glass-refraction";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress, ProgressIndicator, ProgressTrack } from "@/components/ui/progress";
import { useRuns } from "@/lib/api/hooks";
import { useModerationMe } from "@/lib/api/moderation";
import { usePermissions } from "@/lib/api/shell-extra";
import type { ScheduleRun } from "@/lib/api/schemas";
import { useI18n } from "@/lib/i18n/provider";
import { tween, useReduce, useReducedTransparency } from "@/lib/motion";
import { useHydrated } from "@/lib/use-hydrated";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/ui";
import { useTintOnlyChrome } from "./blur-budget";
import { breadcrumbs, type Crumb } from "./breadcrumbs";
import { hasOwnBottomBar } from "./tab-bar";
import { HelperTrigger } from "@/components/helper/helper-trigger";
import { UserMenu } from "./user-menu";
import { Logo } from "@/components/brand";

export function useBreadcrumbs(): Crumb[] {
  const pathname = usePathname();
  const { t } = useI18n();
  // T-R1-08: /moderation/people/<own instructor> is the academician's "Geçmişim" (the planners' console is not theirs)
  const { can, perms } = usePermissions();
  const mine = useModerationMe(!can("planning.view") && pathname.startsWith("/moderation/people/"));
  // flow-loop R1 #9: both query-fed inputs read as unknown in the hydration pass. TopBar hydrates in its own Suspense
  // boundary after the shell root started GET /auth/me; with the answer already cached, a teacher's trail went from the
  // server's two crumbs (capsule) to one between the HTML and the first client render: React #418 on /moderation/me.
  const hydrated = useHydrated();
  const own = hydrated ? (mine.data?.instructor_id ?? null) : null;
  // T-R2-08: a teacher's /moderation(/me) crumb is "Taleplerim" alone; until the permissions are known, the planner trail
  const planner = hydrated && perms ? can("planning.view") : true;
  return useMemo(() => breadcrumbs(pathname, t, { ownPersonId: own, planner }), [pathname, t, own, planner]);
}

/**
 * Scroll-linked material (motion pattern §15): the backdrop blur is constant (one pass, never animated);
 * a chrome tint layer fades in over the first 48 px so the capsule "thickens" as content slides under it.
 * Reduced motion → a binary state at 8 px with a 180 ms fade. Reduced transparency → opaque at all times.
 */
export function useThickening() {
  const reduce = useReduce();
  const solid = useReducedTransparency();
  const { scrollY } = useScroll();
  const tint = useTransform(scrollY, [0, 48], [0.35, 1]);
  const appear = useTransform(scrollY, [0, 48], [0, 1]);
  const titleOpacity = useTransform(scrollY, [24, 56], [0, 1]);
  const [scrolled, setScrolled] = useState(false);
  useMotionValueEvent(scrollY, "change", (y) => setScrolled(y > 8));
  return { reduce, solid, tint, appear, titleOpacity, scrolled };
}

/** Backdrop pass of a shell bar; tint-only (blur-budget.ts) keeps the edge and ambient but drops the blur. */
const BACKDROP = "[backdrop-filter:var(--mat-chrome-filter)] [-webkit-backdrop-filter:var(--mat-chrome-filter)]";

/**
 * A floating capsule whose material thickens with scroll. Decorative layers are aria-hidden and inert.
 * `tintOnly`: no blur pass; the tint layer is the chrome solid, so content scrolling under it stays hidden.
 * glisse sprint 2026-12 (docs/design/v3/glisse-sprint-2026-12.md):
 * `bare`: a title, not a control group, so it has no glass at rest; the whole capsule fades in as content comes under it.
 * `refract`: its rim bends the page behind it where that is allowed (Chromium, fine pointer, one capsule on screen).
 */
export function ThickeningCapsule({ children, className, label, tintOnly = false, bare = false, refract = false }: { children: ReactNode; className?: string; label?: string; tintOnly?: boolean; bare?: boolean; refract?: boolean }) {
  const { reduce, solid, tint, appear, scrolled } = useThickening();
  const glass = useRef<HTMLSpanElement>(null);
  useGlassRefraction(glass, refract && !tintOnly);
  // each layer fades itself: an opacity on the capsule would strip the blur from inside it (motion_designer §4)
  const fade = (scrollLinked: typeof tint, rest: number) =>
    solid
      ? { style: { opacity: 1 } }
      : reduce
        ? { animate: { opacity: scrolled ? 1 : rest }, initial: false as const, transition: tween.fadeIn }
        : { style: { opacity: scrollLinked } };
  return (
    <div role={label ? "toolbar" : undefined} aria-label={label} data-scrolled={scrolled} data-chrome={tintOnly ? "tint" : "glass"} className={cn("relative isolate flex items-center gap-0.5 rounded-full p-1", className)}>
      <motion.span ref={glass} aria-hidden className={cn("pointer-events-none absolute inset-0 -z-20 rounded-[inherit] shadow-elev-1", !tintOnly && (refract ? "glass-refract" : BACKDROP))} {...(bare ? fade(appear, 0) : null)} />
      <motion.span aria-hidden className={cn("pointer-events-none absolute inset-0 -z-10 rounded-[inherit]", tintOnly ? "bg-(--mat-chrome-solid)" : "bg-(--mat-chrome)")} {...(bare ? fade(appear, 0) : fade(tint, 0.35))} />
      {children}
    </div>
  );
}

function isActive(r: ScheduleRun) {
  return r.status === "RUNNING" || r.status === "QUEUED";
}

/**
 * Run island (motion pattern §19, simplified to a popover that grows from the pill): appears only while a
 * run is queued or solving anywhere, so the planner can leave the studio and still see it.
 */
function RunIsland({ run }: { run: ScheduleRun }) {
  const { t } = useI18n();
  const label = run.status === "QUEUED" ? t("generate.queued") : t("glass.shell.solving", { pct: run.progress });
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="ghost" className="gap-2 bg-tint-soft text-tint-text hover:bg-tint-soft aria-expanded:bg-tint-soft" data-testid="run-island">
            <span className="relative flex size-2" aria-hidden>
              <span className="absolute inset-0 rounded-full bg-(--accent) opacity-60 motion-safe:animate-ping" />
              <span className="relative size-2 rounded-full bg-(--accent)" />
            </span>
            <span className="tabular-nums">
              {t("glass.shell.runShort", { id: run.id })} · {run.status === "QUEUED" ? t("glass.shell.queuedShort") : `${run.progress}%`}
            </span>
          </Button>
        }
      />
      <PopoverContent align="end" className="w-80 p-4">
        <div role="status" aria-live="polite" className="space-y-3">
          <p className="type-headline text-label-1">{t("glass.shell.runTitle", { id: run.id, term: run.term_code })}</p>
          <p className="type-callout text-label-2">{label}</p>
          <Progress value={run.progress} aria-label={label}>
            <ProgressTrack>
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
          <Button size="sm" variant="secondary" nativeButton={false} render={<Link href={`/runs/${run.id}`} />}>
            {t("glass.shell.openRun")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Desktop and tablet: the trail (bare text until content scrolls under it) and one floating action capsule. */
export function TopBar() {
  const { t } = useI18n();
  const crumbs = useBreadcrumbs();
  // the run island is planning data: no GET /runs without planning.view
  const { can } = usePermissions();
  const planner = can("planning.view");
  const runs = useRuns(undefined, { enabled: planner });
  const hydrated = useHydrated();
  const running = hydrated && planner ? runs.data?.find(isActive) : undefined;
  const tintOnly = useTintOnlyChrome();
  // a top-level page's only crumb is its own H1 right below: the pill would say the same word twice
  const trail = crumbs.length > 1;
  return (
    // the bar shares the content's column (max 1600, centred), so the crumbs and the toolbar line up with the page
    <header className="pointer-events-none sticky top-0 z-30 hidden px-4 pt-2 pb-1 sm:px-6 lg:block lg:px-8">
      <div className="mx-auto flex w-full max-w-[1600px] items-center gap-3">
      {trail ? (
      // -ml-3: at rest the first crumb stands on the page column, above the H1; the capsule overhangs it by its padding
      <ThickeningCapsule className="pointer-events-auto -ml-3 min-w-0 px-3" tintOnly={tintOnly} bare>
        <nav aria-label={t("glass.shell.breadcrumb")} className="min-w-0">
          <ol className="flex h-8 items-center gap-1 type-callout">
            {crumbs.map((c, i) => (
              <Fragment key={c.href}>
                {i > 0 ? (
                  <li aria-hidden className="text-label-4">
                    /
                  </li>
                ) : null}
                <li className={cn("truncate", i < crumbs.length - 2 && "hidden xl:block")}>
                  {c.current ? (
                    <span aria-current="page" className="font-semibold text-label-1">
                      {c.label}
                    </span>
                  ) : (
                    // T-R1-08: a visible focus ring on every crumb link (it only underlined)
                    <Link href={c.href} className="rounded-sm text-label-2 outline-hidden hover:text-label-1 focus-visible:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-(--focus)">
                      {c.label}
                    </Link>
                  )}
                </li>
              </Fragment>
            ))}
          </ol>
        </nav>
      </ThickeningCapsule>
      ) : null}
      <div className="flex-1" />
      <ThickeningCapsule className="pointer-events-auto" label={t("glass.shell.toolbar")} tintOnly={tintOnly} refract>
        {running ? <RunIsland run={running} /> : null}
        {/* HX-02: "Ara veya sor… ⌘K" (opens the palette; the helper is a row there) */}
        <HelperTrigger />
        <WhatsNewIndicator />
        <NotificationBell />
      </ThickeningCapsule>
      </div>
    </header>
  );
}

/**
 * Phones: a chrome bar with the page title (large titles live in the content) and the account.
 * mobile-a fixes 4 + 14: on a short landscape screen (≤ 500 px tall) it scrolls away with the page instead of sticking
 * (header + tab bar took 27 % of 390 px); below 360 px wide it carries the search the tab bar has no room for.
 * The width threshold is 22.5rem (360 px at the default size), so at 200 % text on a 390 px phone the search moves up
 * here too (mobile audit B fix 10: the tab bar's search circle was pushed to x 407 and the page scrolled sideways).
 */
export function MobileTopBar() {
  const { t } = useI18n();
  const setPaletteOpen = useUiStore((s) => s.setPaletteOpen);
  const setDrawerOpen = useUiStore((s) => s.setDrawerOpen);
  const ownBottomBar = hasOwnBottomBar(usePathname()); // Studio / wizard: no tab bar, so menu + search live here
  const crumbs = useBreadcrumbs();
  const { solid, tint, titleOpacity, reduce, scrolled } = useThickening();
  const title = crumbs.at(-1)?.label ?? "";
  const tintOnly = useTintOnlyChrome();
  return (
    <header className="sticky top-0 z-30 box-content flex h-12 items-center gap-2 pt-[env(safe-area-inset-top)] [@media(max-height:500px)]:static pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] lg:hidden @container [&_svg]:size-5!" data-scrolled={scrolled} data-chrome={tintOnly ? "tint" : "glass"}>
      <span aria-hidden className={cn("pointer-events-none absolute inset-0 -z-20", !tintOnly && BACKDROP)} />
      <motion.span aria-hidden className={cn("pointer-events-none absolute inset-0 -z-10 edge-hairline-b", tintOnly ? "bg-(--mat-chrome-solid)" : "bg-(--mat-chrome)")} style={{ opacity: solid ? 1 : reduce ? undefined : tint }} animate={reduce && !solid ? { opacity: scrolled ? 1 : 0.35 } : undefined} transition={tween.fadeIn} />
      {/* the left is never empty: the mark always, the page title beside it once the large title has scrolled away.
          One glyph size in the row (tokens §A.5): the mark and every glyph here are 20 px, as in the tab bar */}
      <Logo variant="mark" size={20} decorative className="shrink-0" />
      <motion.p className="type-headline min-w-0 flex-1 truncate text-label-1" style={{ opacity: reduce ? (scrolled ? 1 : 0) : titleOpacity }} aria-hidden>
        {title}
      </motion.p>
      {/* below 22.5rem of viewport the tab bar has no room for its search. The header is its own container and its
          content box is the viewport less 2 × 1rem padding, so the container threshold is 22.5 − 2 = 20.5rem (at
          22.5rem a 390 px phone's 358 px header matched and showed a second search beside the tab bar's) */}
      <Button variant="ghost" size="icon" onClick={() => setPaletteOpen(true)} aria-label={t("helper.trigger.name")} className={ownBottomBar ? "inline-flex" : "hidden max-[22.5rem]:inline-flex @max-[20.5rem]:inline-flex"} data-testid="open-palette-narrow">
        <Search aria-hidden />
      </Button>
      {ownBottomBar ? (
        <Button variant="ghost" size="icon" onClick={() => setDrawerOpen(true)} aria-label={t("glass.shell.more")} data-testid="open-drawer-top">
          <MoreHorizontal aria-hidden />
        </Button>
      ) : null}
      {/* "Yenilikler" on a phone is in the "Diğer" sheet's Yardım group (four icons crowded this bar) */}
      <NotificationBell />
      <UserMenu compact />
    </header>
  );
}
