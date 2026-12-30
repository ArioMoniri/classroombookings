"use client";
/**
 * When this session ends (#303). The server says how many seconds are left with every `GET /auth/me`
 * (`session_ends_in`; seconds, not a time, so a wrong clock on the device does not matter). Kept out of the `me` data:
 * a number that changes with every answer would render the whole shell again.
 */
let endsAt: number | null = null;
const listeners = new Set<() => void>();

/** Two answers of one session differ by a second or two: not a new end. */
const SAME_MS = 5_000;

export function noteSessionEnd(seconds: number | null | undefined, now: number = Date.now()): void {
  const next = typeof seconds === "number" && Number.isFinite(seconds) ? now + seconds * 1000 : null;
  if (next === endsAt || (next !== null && endsAt !== null && Math.abs(next - endsAt) < SAME_MS)) return;
  endsAt = next;
  listeners.forEach((l) => l());
}

export const sessionEndsAt = (): number | null => endsAt;

export function subscribeSessionEnd(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
