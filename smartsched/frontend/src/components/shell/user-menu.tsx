"use client";

import { Keyboard, Languages, LogOut, Monitor, SlidersHorizontal, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAppVersion } from "@/lib/api/crbs";
import { useMeFull } from "@/lib/api/shell-extra";
import type { MessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { COARSE_POINTER, useMediaQuery } from "@/components/ui/use-media-query";
import { useHydrated } from "@/lib/use-hydrated";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/ui";
import { HelpMenuGroup } from "@/components/welcome";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useNextLanguage } from "./account-locale-toggle";
import { AskHelperMenuItem } from "./ask-helper";
import { useCycleTheme } from "./theme-toggle";
import { useSignOut } from "./use-sign-out";

export function initials(name: string | null | undefined, email: string): string {
  const src = name?.trim() || email;
  return src
    .split(/[\s@._]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toLocaleUpperCase("tr-TR") ?? "")
    .join("");
}

export function UserMenu({ collapsed, compact }: { collapsed?: boolean; compact?: boolean }) {
  const me = useMeFull();
  const { t } = useI18n();
  const router = useRouter();
  const cycleTheme = useCycleTheme();
  const language = useNextLanguage();
  const setShortcutsOpen = useUiStore((s) => s.setShortcutsOpen);
  const hydrated = useHydrated();
  const user = hydrated ? me.data : undefined;
  // T-R1-06 (R1-A-37): no keyboard-shortcut entry on a touch screen (the menu opens on the client only)
  const touch = useMediaQuery(COARSE_POINTER);
  // CRBS layout footer: the running version (backend GET /health), so a bug report can name it
  const version = useAppVersion();
  const logout = useSignOut();
  const trigger = (
    <Button
      variant="ghost"
      aria-label={t("nav.account")}
      data-testid="user-menu"
      data-tour="user-menu"
      className={cn("gap-2 p-0 text-left font-normal", compact ? "size-(--control-h-md)" : collapsed ? "size-10 rounded-full" : "h-auto w-full justify-start rounded-xl px-2 py-1.5 pointer-coarse:min-h-11")}
    >
      <Avatar className="size-7">
        <AvatarFallback className="type-caption">{user ? initials(user.full_name, user.email ?? user.username ?? "?") : "…"}</AvatarFallback>
      </Avatar>
      {!collapsed && !compact ? (
        <span className="min-w-0 flex-1">
          <span className="block truncate type-callout font-medium text-label-1">{user?.full_name ?? user?.email ?? user?.username ?? "…"}</span>
          <span className="block truncate type-caption text-label-3">{user ? t(`glass.role.${user.role}` as MessageKey) : ""}</span>
        </span>
      ) : null}
    </Button>
  );
  return (
    <DropdownMenu>
      {collapsed ? (
        // the rail: the avatar's name and role are its tooltip
        <Tooltip>
          <DropdownMenuTrigger render={<TooltipTrigger render={trigger} />} />
          <TooltipContent side="right">{user ? `${user.full_name ?? user.email ?? user.username ?? ""} · ${t(`glass.role.${user.role}` as MessageKey)}` : t("nav.account")}</TooltipContent>
        </Tooltip>
      ) : (
        <DropdownMenuTrigger render={trigger} />
      )}
      {/* opaque (the thick material let the checklist card read through "Çıkış yap"); wide enough for an e-mail */}
      <DropdownMenuContent align="end" side={collapsed ? "right" : undefined} className="w-64 [--mat-thick:var(--mat-thick-solid)]">
        {/* Base UI: a group label must sit inside Menu.Group (error #31 otherwise, the menu crashed on open) */}
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center gap-2.5 py-2" data-testid="user-menu-header">
            <Avatar className="size-9 shrink-0">
              <AvatarFallback className="type-footnote">{user ? initials(user.full_name, user.email ?? user.username ?? "?") : "…"}</AvatarFallback>
            </Avatar>
            <span className="min-w-0 flex-1">
              <span className="block truncate type-callout font-semibold text-label-1">{user?.full_name ?? user?.username ?? ""}</span>
              <span className="block truncate type-footnote font-normal text-label-2">{user ? t(`glass.role.${user.role}` as MessageKey) : ""}</span>
              <span className="block truncate type-footnote font-normal text-label-3">{user?.email ?? ""}</span>
            </span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {/* ia-simplify §3.1: Ayarlar left the sidebar; the person's own settings (Genel, Görünüm) are "Tercihler" here */}
          <DropdownMenuItem onClick={() => router.push("/settings")} data-testid="user-menu-prefs">
            <SlidersHorizontal /> {t("nav.prefs")}
          </DropdownMenuItem>
          {/* CRBS header "Display name" -> profile/edit: names, e-mail, language, password (UI gap audit #1) */}
          <DropdownMenuItem onClick={() => router.push("/profile")} data-testid="user-menu-profile">
            <UserRound /> {t("crbs.nav.profile")}
          </DropdownMenuItem>
          {/* the menu keeps what is about the person only; "g s" opens Kurulum */}
          {touch ? null : (
            <DropdownMenuItem onClick={() => setShortcutsOpen(true)} data-testid="user-menu-shortcuts">
              <Keyboard /> {t("shortcuts.title")}
            </DropdownMenuItem>
          )}
          {/* FL-R19-NAI-001: theme and language have no key of their own any more */}
          <DropdownMenuItem onClick={cycleTheme} data-testid="user-menu-theme">
            <Monitor /> {t("palette.toggleTheme")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={language.change} data-testid="user-menu-language">
            <Languages /> <span className="min-w-0 flex-1 truncate">{t("palette.toggleLang")}</span> <span className="text-label-3">{language.name}</span>
          </DropdownMenuItem>
        </DropdownMenuGroup>
        {/* WG-06: Yardım (Turu yeniden başlat, Başlarken listesi, Yenilikler); HX-03: "Yardımcıya sor" first */}
        {/* "Yenilikler" is the header's own button (with the unread dot), so the menu does not list it twice */}
        <HelpMenuGroup assistant={<AskHelperMenuItem />} whatsNew={false} />
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => void logout()} data-testid="logout">
          <LogOut /> {t("nav.logout")}
        </DropdownMenuItem>
        {version.data ? (
          <p className="px-2 pt-1.5 pb-1 type-caption text-label-3 tabular-nums" data-testid="app-version">
            {t("admingaps.shell.version", { version: version.data })}
          </p>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
