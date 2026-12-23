"use client";

import { SlidersHorizontal, UserRound, XIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useI18n } from "@/lib/i18n/provider";
import { useUiStore } from "@/stores/ui";
import { LocaleToggle } from "./locale-toggle";
import { NavList, useNavTree } from "./sidebar";
import { TermSwitcher } from "./term-switcher";
import { ThemeToggle } from "./theme-toggle";
import { DrawerWelcomeRows } from "@/components/welcome";
import { AskHelperDrawerRow } from "./ask-helper";

/**
 * "More" on phones: every destination in a bottom sheet (inset, grabber), the same hub tree as the sidebar
 * (ia-simplify §3.2). Order (login-navbar-2026-10): title + close on one line, the term, the onboarding checklist card
 * while it runs, the tree, then Profil (planners: it is not a hub of theirs) and Tercihler, then Yardım (help rows
 * aligned with the navigation rows), then language and appearance.
 */
export function MobileDrawer() {
  const open = useUiStore((s) => s.drawerOpen);
  const setOpen = useUiStore((s) => s.setDrawerOpen);
  const pathname = usePathname();
  const { t } = useI18n();
  useEffect(() => setOpen(false), [pathname, setOpen]);
  const close = () => setOpen(false);
  const profileIsHub = useNavTree().some((g) => g.hub.href === "/profile");
  const row = "flex h-11 items-center gap-2.5 rounded-[10px] px-2.5 type-callout font-medium text-label-1 transition-colors duration-(--dur-fast) hover:bg-fill-3 aria-[current=page]:font-semibold aria-[current=page]:text-tint-text aria-[current=page]:bg-tint-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--focus) [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:stroke-[1.75] [&_svg]:text-label-2";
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
          <nav aria-label={t("glass.shell.primary")} className="flex flex-col gap-4 px-2 pb-1 [&_a]:h-11">
            <NavList collapsed={false} onNavigate={close} />
            <ul className="flex flex-col gap-px" aria-label={t("nav.account")}>
              {profileIsHub ? null : (
                <li>
                  <Link href="/profile" onClick={close} aria-current={pathname === "/profile" ? "page" : undefined} className={row} data-testid="drawer-profile">
                    <UserRound aria-hidden />
                    {t("crbs.nav.profile")}
                  </Link>
                </li>
              )}
              <li>
                <Link href="/settings" onClick={close} aria-current={pathname.startsWith("/settings") ? "page" : undefined} className={row} data-testid="drawer-prefs">
                  <SlidersHorizontal aria-hidden />
                  {t("nav.prefs")}
                </Link>
              </li>
            </ul>
          </nav>
          <DrawerWelcomeRows part="help" onNavigate={close} assistant={<AskHelperDrawerRow onNavigate={close} />} />
        </div>
        <div className="flex items-center justify-between gap-2 px-4 py-3 hairline-t">
          <LocaleToggle />
          <ThemeToggle className="pointer-coarse:size-[50px]" />
        </div>
      </SheetContent>
    </Sheet>
  );
}
