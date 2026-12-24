"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ChevronRight, LogOut, SlidersHorizontal, UserRound, XIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { clearHelperFileSession } from "@/components/helper/file-session";
import { BareButton, Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { api } from "@/lib/api/endpoints";
import { usePermissions } from "@/lib/api/shell-extra";
import type { MessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/ui";
import { LocaleToggle } from "./locale-toggle";
import type { NavGroup, NavHub, NavItem } from "./nav-config";
import { currentHref, navTestId, useInstructorLinked, useNavBadges, useNavTree } from "./sidebar";
import { tabsFor } from "./tab-bar";
import { TermSwitcher } from "./term-switcher";
import { ThemeToggle } from "./theme-toggle";
import { DrawerWelcomeRows, NewBadge, tourAnchorFor } from "@/components/welcome";
import { AskHelperDrawerRow } from "./ask-helper";

/**
 * One block of the drawer's navigation (ENH R2 #48): `rows` are flat links (a hub without children, or the few
 * children a tab hub leaves over, under the hub's name as a caption); `hub` folds children behind a row. `link`
 * says whether that row is the hub's link (a hub the bar lacks) or the name alone (the hub is a tab: no route twice).
 */
export type DrawerSection = { kind: "rows"; heading?: MessageKey; items: NavItem[] } | { kind: "hub"; hub: NavHub; children: NavItem[]; link: boolean };

/** a tab hub's leftover children up to this many are listed in place; more fold behind the hub's name */
const INLINE_MAX = 3;

/**
 * What the drawer lists: the sidebar tree minus every route that is already a tab of the bar (ENH R2 #48: a staff
 * member saw 13 rows, four of them tabs). A tab hub's remaining children are listed under its caption (≤ 3) or fold
 * behind its name; a hub the bar lacks keeps its link, with its remaining children folded under it.
 */
export function drawerSections(groups: readonly NavGroup[], tabHrefs: ReadonlySet<string>): DrawerSection[] {
  const out: DrawerSection[] = [];
  for (const g of groups) {
    const rest = g.children.filter((c) => c.href !== g.hub.href && !tabHrefs.has(c.href));
    if (tabHrefs.has(g.hub.href)) {
      if (rest.length === 0) continue;
      if (rest.length <= INLINE_MAX) out.push({ kind: "rows", heading: g.hub.labelKey, items: rest });
      else out.push({ kind: "hub", hub: g.hub, children: rest, link: false });
    } else if (rest.length === 0) {
      out.push({ kind: "rows", items: [g.hub] });
    } else {
      out.push({ kind: "hub", hub: g.hub, children: rest, link: true });
    }
  }
  return out;
}

/** 44 px rows (MOBILE.md M-02), the sidebar's grammar: icon, label, count */
const ROW = "flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-[10px] px-2.5 type-callout font-medium text-label-1 transition-colors duration-(--dur-fast) hover:bg-fill-3 aria-[current=page]:font-semibold aria-[current=page]:text-tint-text aria-[current=page]:bg-tint-soft outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-(--focus) [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:stroke-[1.75] [&_svg]:text-label-2";
const CAPTION = "px-2.5 pt-2 pb-1 type-caption font-semibold tracking-[0.02em] text-label-3";
const slug = (href: string) => navTestId(href).replace(/^nav-/, "");

function DrawerNav({ onNavigate }: { onNavigate: () => void }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const { can } = usePermissions();
  const linked = useInstructorLinked();
  const groups = useNavTree();
  const badges = useNavBadges();
  const tabs = new Set(tabsFor(can, { linked }).map((tab) => tab.href));
  const sections = drawerSections(groups, tabs);
  const hrefs = sections.flatMap((s) => (s.kind === "rows" ? s.items.map((i) => i.href) : [s.hub.href, ...s.children.map((c) => c.href)]));
  const current = currentHref(pathname, search, [...hrefs, "/profile", "/settings"]);
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const profileListed = hrefs.includes("/profile") || tabs.has("/profile");
  const count = (item: NavItem) => (item.badge ? badges[item.badge] : 0);
  const badgeName = (item: NavItem) => {
    const n = count(item);
    return item.badge && n > 0 ? `, ${t(item.badge === "needsReview" ? "nav.needsReview" : item.badge === "approvals" ? "wave1.nav.approvalsOpen" : "nav.running", { count: n })}` : "";
  };
  const row = (item: NavItem, child = false) => {
    const n = count(item);
    const label = t(item.labelKey);
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          onClick={onNavigate}
          aria-current={item.href === current ? "page" : undefined}
          aria-label={`${label}${badgeName(item)}`}
          data-testid={`drawer-row-${slug(item.href)}`}
          data-tour={tourAnchorFor(item.href)}
          className={cn(ROW, child && "pl-9 font-normal")}
        >
          {child ? null : <item.icon aria-hidden />}
          <span className="min-w-0 flex-1 truncate">
            {label}
            <NewBadge href={item.href} />
          </span>
          {n > 0 ? <span className="type-footnote font-normal text-label-3 tabular-nums">{n}</span> : null}
        </Link>
      </li>
    );
  };
  return (
    <div className="flex flex-col gap-2" data-testid="drawer-nav">
      {sections.map((s, i) => {
        if (s.kind === "rows") {
          return (
            <ul key={s.heading ?? `rows-${i}`} className="flex flex-col gap-px" aria-label={s.heading ? t(s.heading) : undefined}>
              {s.heading ? (
                <li aria-hidden className={CAPTION}>
                  {t(s.heading)}
                </li>
              ) : null}
              {s.items.map((item) => row(item))}
            </ul>
          );
        }
        const inside = s.hub.href === current || s.children.some((c) => c.href === current);
        const open = opened[s.hub.id] ?? inside;
        const label = t(s.hub.labelKey);
        const listId = `drawer-children-${s.hub.id}`;
        const toggle = () => setOpened((o) => ({ ...o, [s.hub.id]: !open }));
        const chevron = <ChevronRight aria-hidden className={cn("size-4 transition-transform duration-(--dur-fast) motion-reduce:transition-none", open && "rotate-90")} />;
        return (
          <div key={s.hub.id} className="flex flex-col gap-px">
            <div className="flex min-w-0 items-center">
              {s.link ? (
                <>
                  <Link href={s.hub.href} onClick={onNavigate} aria-current={s.hub.href === current ? "page" : undefined} aria-label={`${label}${badgeName(s.hub)}`} data-testid={`drawer-row-${slug(s.hub.href)}`} data-tour={tourAnchorFor(s.hub.href)} className={ROW}>
                    <s.hub.icon aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                    {count(s.hub) > 0 ? <span className="type-footnote font-normal text-label-3 tabular-nums">{count(s.hub)}</span> : null}
                  </Link>
                  <BareButton type="button" aria-expanded={open} aria-controls={listId} aria-label={t("nav.children", { hub: label })} onClick={toggle} data-testid={`drawer-toggle-${s.hub.id}`} className="flex size-11 shrink-0 items-center justify-center rounded-[10px] text-label-3 hover:bg-fill-3 hover:text-label-1 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-(--focus)">
                    {chevron}
                  </BareButton>
                </>
              ) : (
                // the hub is a tab of the bar: its name folds the pages the bar lacks, the route is not repeated
                <BareButton type="button" aria-expanded={open} aria-controls={listId} onClick={toggle} data-testid={`drawer-toggle-${s.hub.id}`} className={cn(ROW, "w-full text-left")}>
                  <s.hub.icon aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{t("nav.children", { hub: label })}</span>
                  {chevron}
                </BareButton>
              )}
            </div>
            {open ? (
              <ul id={listId} className="flex flex-col gap-px" data-testid={listId}>
                {s.children.map((c) => row(c, true))}
              </ul>
            ) : null}
          </div>
        );
      })}
      <ul className="flex flex-col gap-px" aria-label={t("nav.account")}>
        {profileListed ? null : (
          <li>
            <Link href="/profile" onClick={onNavigate} aria-current={current === "/profile" ? "page" : undefined} className={ROW} data-testid="drawer-profile">
              <UserRound aria-hidden />
              {t("crbs.nav.profile")}
            </Link>
          </li>
        )}
        <li>
          <Link href="/settings" onClick={onNavigate} aria-current={current === "/settings" ? "page" : undefined} className={ROW} data-testid="drawer-prefs">
            <SlidersHorizontal aria-hidden />
            {t("nav.prefs")}
          </Link>
        </li>
      </ul>
    </div>
  );
}

/**
 * "Diğer" on phones: a bottom sheet (inset, grabber) with what the tab bar lacks (ENH R2 #48): title + close on one
 * line, the term (planners), the onboarding checklist card while it runs, the nav rows that are not tabs (a tab
 * hub's leftovers under its caption; `drawerSections`), Profil and Tercihler, then Yardım (Yardımcıya sor, the tour,
 * Yenilikler), then language, appearance and Çıkış.
 */
export function MobileDrawer() {
  const open = useUiStore((s) => s.drawerOpen);
  const setOpen = useUiStore((s) => s.setDrawerOpen);
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const { t } = useI18n();
  useEffect(() => setOpen(false), [pathname, setOpen]);
  const close = () => setOpen(false);
  const logout = async () => {
    close();
    // KVKK (HB-23 review, condition 10): the helper's file hand-over and stages go before the session does (user-menu.tsx)
    await clearHelperFileSession().catch(() => undefined);
    await api.auth.logout();
    qc.clear();
    router.push("/login?reason=signed_out");
    router.refresh();
  };
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="bottom" className="gap-0 p-0" aria-label={t("nav.menu")} showCloseButton={false}>
        {/* the close button sits on the title's line (it floated 15 px below the title's centre) */}
        <SheetHeader className="flex-row items-center justify-between gap-2 px-4 pt-1 pb-2">
          <SheetTitle className="type-title-3 text-left">{t("glass.shell.more")}</SheetTitle>
          <SheetDescription className="sr-only">{t("app.tagline")}</SheetDescription>
          <SheetClose render={<Button variant="ghost" size="icon-sm" className="-mr-1.5 text-label-2" />}>
            <XIcon aria-hidden />
            <span className="sr-only">{t("common.close")}</span>
          </SheetClose>
        </SheetHeader>
        <div className="px-3 pb-2">
          <TermSwitcher collapsed={false} />
        </div>
        <div className="scrollbar-thin flex max-h-[55dvh] flex-col overflow-y-auto">
          {/* WG-06: the "Başlarken" card stays the first row while onboarding runs */}
          <DrawerWelcomeRows part="checklist" onNavigate={close} />
          <nav aria-label={t("glass.shell.primary")} className="flex flex-col px-2 pb-1">
            <DrawerNav onNavigate={close} />
          </nav>
          <DrawerWelcomeRows part="help" onNavigate={close} assistant={<AskHelperDrawerRow onNavigate={close} />} />
        </div>
        <div className="flex items-center justify-between gap-2 px-4 py-3 hairline-t">
          <LocaleToggle />
          <div className="flex items-center gap-1">
            <ThemeToggle className="pointer-coarse:size-[50px]" />
            <Button variant="ghost" size="sm" className="min-h-11 text-label-2 hover:text-label-1" onClick={() => void logout()} data-testid="drawer-logout">
              <LogOut aria-hidden />
              {t("nav.logout")}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
