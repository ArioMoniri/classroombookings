import type { Session } from "@/lib/api/crbs";

/** The term an admin page opens on, the rule of the backend's `services/terms.py`: the current one (`is_current`: it
 * contains today by the server's clock, or the one set by hand), else the next to start, else the most recently started,
 * else the first of the list. Whether a term is open for booking plays no part: a new installation has none open. */
export function defaultTerm<T extends Pick<Session, "is_current" | "date_start">>(terms: readonly T[] | undefined, today: string): T | undefined {
  if (!terms?.length) return undefined;
  const current = terms.find((s) => s.is_current);
  if (current) return current;
  const dated = terms.filter((s): s is T & { date_start: string } => !!s.date_start).sort((a, b) => a.date_start.localeCompare(b.date_start));
  return dated.find((s) => s.date_start > today) ?? dated.at(-1) ?? terms[0];
}
