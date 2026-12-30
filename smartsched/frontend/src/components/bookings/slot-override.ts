"use client";
/**
 * A person's own row height and opening view for the booking pages (slot-display.md §3 `user_override`), over the
 * administrator's slot display. Kept per person in this browser, like the other choices of Tercihler › Görünüm; no
 * choice means the organisation's setting, also when that changes later.
 */
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { DESKTOP_VIEWS, PHONE_VIEWS, type DesktopView, type PhoneView, type SlotDensity, type SlotDisplay } from "./slot-display";

export interface SlotOverride {
  density?: SlotDensity;
  desktop?: DesktopView;
  phone?: PhoneView;
}

export const DENSITIES: readonly SlotDensity[] = ["compact", "standard", "comfortable"];
const EVENT = "smartsched:slots";
const keyFor = (userId: number) => `smartsched.slots.${userId}`;

export function parseOverride(raw: string | null): SlotOverride {
  try {
    const v = (raw ? JSON.parse(raw) : {}) as Record<string, unknown>;
    const pick = <T extends string>(x: unknown, all: readonly T[]) => all.find((a) => a === x);
    return { density: pick(v.density, DENSITIES), desktop: pick(v.desktop, DESKTOP_VIEWS), phone: pick(v.phone, PHONE_VIEWS) };
  } catch {
    return {};
  }
}

/** The display one person sees: their choices, unless the administrator keeps one look for everyone. */
export function resolveSlotDisplay(org: SlotDisplay, own: SlotOverride): SlotDisplay {
  if (!org.user_override || !(own.density || own.desktop || own.phone)) return org;
  return { ...org, density: own.density ?? org.density, default_view_desktop: own.desktop ?? org.default_view_desktop, default_view_phone: own.phone ?? org.default_view_phone };
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function useSlotOverride(userId: number | undefined): { own: SlotOverride; setOwn: (patch: SlotOverride) => void } {
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return userId ? window.localStorage.getItem(keyFor(userId)) : null;
      } catch {
        return null;
      }
    },
    () => null,
  );
  const own = useMemo(() => parseOverride(raw), [raw]);
  const setOwn = useCallback(
    (patch: SlotOverride) => {
      if (!userId) return;
      try {
        window.localStorage.setItem(keyFor(userId), JSON.stringify({ ...parseOverride(window.localStorage.getItem(keyFor(userId))), ...patch }));
      } catch {
        /* storage blocked: the organisation's setting stays */
      }
      window.dispatchEvent(new Event(EVENT));
    },
    [userId],
  );
  return { own, setOwn };
}
