"use client";
/**
 * The day, slot and length chosen on /reserve stand in the address (R18 NAI-003), so Back and a reload bring them back.
 * Replaced, not pushed: a tap on a chip is no step to go back to.
 */
import { useEffect } from "react";

export interface ReserveChoice {
  day: string | null;
  slot: string | null;
  length: number | null;
}

export function readChoice(params: { get(k: string): string | null }): ReserveChoice {
  const length = Number(params.get("length"));
  return { day: params.get("date"), slot: params.get("slot"), length: Number.isInteger(length) && length > 0 ? length : null };
}

/** `day`: the picked day, or the day on screen once a slot was picked (the default day moves on overnight). */
export function useReserveAddress({ day, slot, length }: ReserveChoice): void {
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of [["date", day], ["slot", slot], ["length", length]] as const) {
      if (v) p.set(k, String(v));
      else p.delete(k);
    }
    const search = p.size ? `?${p.toString()}` : "";
    if (search !== window.location.search) window.history.replaceState(null, "", `${window.location.pathname}${search}`);
  }, [day, slot, length]);
}
