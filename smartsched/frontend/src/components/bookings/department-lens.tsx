"use client";
/**
 * Department view of the reservation panel (departments = programmes). A department picker (the user's own
 * first and the default), a colour legend of the departments booking on this view (the user's first, with
 * counts; a legend entry selects that department), and the rooms the chosen department uses most
 * (`GET /bookings/departments/{id}/rooms`). The choice is remembered per user in localStorage.
 *
 * Colour is never the only cue (G4): every legend entry carries the name and count, and each booked cell's
 * accessible name says its department.
 */
import { useQuery } from "@tanstack/react-query";
import { Building2 } from "lucide-react";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { Chip } from "@/components/ui/chip";
import { crbs, useCrbsMe, useDepartments, type Grid } from "@/lib/api/crbs";
import { useI18n } from "@/lib/i18n/provider";
import { SelectField } from "@/components/admin/kit";
import { departmentColor, departmentTally, deptStorageKey, parseDepartmentLens, type DepartmentLens } from "./reserve-model";
import { BareButton } from "@/components/shell/bare-button";
import { cn } from "@/lib/utils";

const listeners = new Set<() => void>();

/** FLT R3 #60: a catalogue name folded for grouping: Turkish lower case (İ→i, I→ı), one space, trimmed; "(İÖ)" stays. */
export function foldDepartmentName(name: string): string {
  return name.replace(/\s*\(\s*/g, " (").replace(/\s*\)/g, ")").replace(/\s+/g, " ").trim().toLocaleLowerCase("tr");
}

export interface FoldedDepartment {
  /** the row's department: the own one when the group holds it, else the group's lowest id */
  id: number;
  name: string;
  /** programmes (catalogue rows) behind this name */
  count: number;
  ids: number[];
}

/**
 * One row per distinct folded name (the importer's near-duplicates "Beslenme ve Diyetetik" ×7 become one line with
 * the count, PER-F05 keeps the raw catalogue), the own department first, then by name.
 */
export function foldDepartments(list: readonly { id: number; name: string }[], mine: number | null, collator: Intl.Collator = new Intl.Collator("tr")): FoldedDepartment[] {
  const groups = new Map<string, FoldedDepartment>();
  for (const d of [...list].sort((a, b) => a.id - b.id)) {
    const key = foldDepartmentName(d.name);
    const g = groups.get(key);
    if (g) {
      g.count++;
      g.ids.push(d.id);
      if (d.id === mine) {
        g.id = d.id;
        g.name = d.name;
      }
    } else groups.set(key, { id: d.id, name: d.name.replace(/\s+/g, " ").trim(), count: 1, ids: [d.id] });
  }
  return [...groups.values()].sort((a, b) => Number(b.ids.includes(mine ?? -1)) - Number(a.ids.includes(mine ?? -1)) || collator.compare(a.name, b.name));
}

/** The remembered department lens of the signed-in user; the default is the user's own department. */
export function useDepartmentLens(): [DepartmentLens, (v: DepartmentLens) => void, number | null] {
  const me = useCrbsMe();
  const uid = me.data?.id;
  const mine = me.data?.department_id ?? null;
  const raw = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    () => {
      if (!uid) return null;
      try {
        return window.localStorage.getItem(deptStorageKey(uid));
      } catch {
        return null;
      }
    },
    () => null,
  );
  const value: DepartmentLens = parseDepartmentLens(raw) ?? mine ?? "all";
  const set = useCallback(
    (v: DepartmentLens) => {
      if (!uid) return;
      try {
        window.localStorage.setItem(deptStorageKey(uid), String(v));
      } catch {
        /* storage blocked: the choice lasts until reload */
      }
      for (const l of listeners) l();
    },
    [uid],
  );
  return [value, set, mine];
}

/**
 * `part`: "all" (desktop: picker + legend, then the top-rooms strip), "picker" (the compact toolbar's filter sheet:
 * picker + legend, stacked) or "strip" (the compact page: only the strip, when a department is chosen).
 */
export function DepartmentBar({ grid, value, onChange, mine, termId, onRoomInfo, part = "all" }: { grid: Grid | undefined; value: DepartmentLens; onChange: (v: DepartmentLens) => void; mine: number | null; termId?: number; onRoomInfo: (roomId: number) => void; part?: "all" | "picker" | "strip" }) {
  const { t, locale } = useI18n();
  const departments = useDepartments();
  const collator = useMemo(() => new Intl.Collator(locale), [locale]);
  const tally = useMemo(() => departmentTally(grid, mine, collator), [collator, grid, mine]);
  const chosen = value === "all" ? null : value;
  const top = useQuery({
    queryKey: ["crbs", "department-rooms", chosen, termId],
    queryFn: () => crbs.bookings.departmentRooms(chosen ?? 0, termId, 8),
    enabled: chosen !== null,
    retry: false,
    staleTime: 60_000,
  });
  const list = useMemo(() => departments.data ?? [], [departments.data]);
  const nameOf = (id: number) => list.find((d) => d.id === id)?.name ?? tally.find((d) => d.id === id)?.name ?? `#${id}`;
  const ordered = useMemo(() => foldDepartments(list, mine, collator), [collator, list, mine]);
  // #60: a user without a department sees the picker (and the legend) only when they ask for the department view;
  // a chosen lens keeps it open
  const [asked, setAsked] = useState(false);
  const pickerShown = mine !== null || value !== "all" || asked;

  return (
    <section aria-label={t("reserve.dept.label")} className="flex flex-col gap-2 empty:hidden" data-print-hide data-testid={part === "strip" ? "department-strip" : "department-bar"}>
      {part !== "strip" && !pickerShown ? (
        part === "picker" ? (
          <BareButton onClick={() => setAsked(true)} aria-expanded={false} className="flex min-h-11 w-full items-center gap-2 rounded-xl bg-fill-2 px-3 type-callout font-medium text-label-1" data-testid="department-open">
            <Building2 className="size-4" aria-hidden />
            {t("reserve.dept.openLens")}
          </BareButton>
        ) : (
          <div>
            <Chip size="sm" onClick={() => setAsked(true)} aria-expanded={false} icon={<Building2 aria-hidden />} data-testid="department-open">
              {t("reserve.dept.openLens")}
            </Chip>
          </div>
        )
      ) : null}
      {part !== "strip" && pickerShown ? (
      <div className={cn("flex items-center gap-2", part === "picker" ? "flex-col items-stretch" : "flex-wrap")}>
        <label className={cn("flex gap-2 type-footnote font-medium text-label-2", part === "picker" ? "flex-col" : "items-center")}>
          <span className="flex items-center gap-2">
            <Building2 className="size-4" aria-hidden />
            {t("reserve.dept.label")}
          </span>
          <SelectField value={String(value)} onChange={(e) => onChange(e.target.value === "all" ? "all" : Number(e.target.value))} className={part === "picker" ? "w-full" : "w-auto min-w-48 max-w-72"} data-testid="department-select">
            <option value="all">{t("reserve.dept.all")}</option>
            {ordered.map((d) => (
              <option key={d.id} value={d.id}>
                {d.id === mine ? t("reserve.dept.mine", { name: d.name }) : d.count > 1 ? t("reserve.dept.folded", { name: d.name, n: d.count }) : d.name}
              </option>
            ))}
          </SelectField>
        </label>
        <ul className={cn("-mx-1 flex min-w-0 flex-1 items-center gap-1.5 px-1 py-0.5", part === "picker" ? "flex-wrap" : "overflow-x-auto scrollbar-thin")} aria-label={t("reserve.dept.legend")} data-testid="department-legend">
          {tally.length === 0 ? <li className="type-footnote text-label-3">{t("reserve.dept.legendEmpty")}</li> : null}
          {tally.map((d) => (
            <li key={d.id}>
              <Chip
                size="sm"
                selected={value === d.id}
                onSelectedChange={(on) => onChange(on ? d.id : "all")}
                icon={<span aria-hidden className="inline-block size-2.5 rounded-full" style={{ background: departmentColor(d.id) ?? undefined }} />}
                aria-label={`${value === d.id ? t("reserve.dept.clear") : t("reserve.dept.show", { name: d.name })} (${t("reserve.dept.count", { n: d.count })})`}
                data-department-id={d.id}
              >
                {d.id === mine ? t("reserve.dept.mine", { name: d.name }) : d.name}
                <span className="font-normal text-label-3 tabular-nums">{d.count}</span>
              </Chip>
            </li>
          ))}
        </ul>
      </div>
      ) : null}
      {chosen !== null && part !== "picker" ? (
        // one fixed-height strip (scrolls sideways): the top rooms arrive after the grid and must not push it down
        <div className="-mx-1 flex h-12 items-center gap-2 overflow-x-auto px-1 type-footnote whitespace-nowrap text-label-2 scrollbar-thin pointer-fine:h-7" aria-live="polite">
          <span data-testid="department-filtering">{t("reserve.dept.filtering", { name: nameOf(chosen) })}</span>
          {top.data ? (
            top.data.rooms.length ? (
              <span className="flex items-center gap-1.5" data-testid="department-top-rooms">
                <span className="text-label-3">{t("reserve.dept.topRooms", { name: nameOf(chosen) })}:</span>
                {top.data.rooms.map((r) => (
                  <BareButton
                    key={r.room_id}
                    onClick={() => onRoomInfo(r.room_id)}
                    title={t("reserve.dept.roomUse", { bookings: r.bookings, classes: r.classes })}
                    aria-label={`${t("crbs.roomInfo.open", { name: r.name })} · ${t("reserve.dept.roomUse", { bookings: r.bookings, classes: r.classes })}`}
                    className="h-(--control-h-xs) shrink-0 rounded-full bg-fill-2 px-2.5 font-medium text-label-1 hover:bg-fill-1"
                  >
                    {r.name}
                  </BareButton>
                ))}
              </span>
            ) : (
              <span>{t("reserve.dept.noRooms", { name: nameOf(chosen) })}</span>
            )
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
