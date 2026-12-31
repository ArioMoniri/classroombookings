"use client";

import { type ColumnDef, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { AlertTriangle, MoreHorizontal, Search, SlidersHorizontal, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { NativeSelect } from "@/components/common/native-select";
import { StatusBadge } from "@/components/common/status-badge";
import { Button, IconButton } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import type { ClassRow, MeetingPatch, Pin } from "@/lib/api/studio-schemas";
import { useRoomNeeds, type RoomNeed } from "@/lib/api/wave1";
import type { MessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { springs, tween, useReduce } from "@/lib/motion";
import { dayName } from "@/lib/time";
import { singleKeysBlocked } from "@/lib/single-keys";
import { cn } from "@/lib/utils";
import { coarseHitArea } from "@/components/ui/hit-area";
import { ChangedMark, DayTimeCell, ModeCell, PinCell, RoomsCell, StudentsCell, WeeksCell, dayTimeLabel } from "./class-cells";
import { downloadClasses } from "./classes-csv";
import { formatPattern } from "@/components/bookings/date-format";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { BulkEdit } from "./bulk-edit";
import { isPlacementPin } from "./studio-reducer";
import { EMPTY_FILTERS, QUICK_FILTERS, activeFilterCount, filterClasses, filterOptions, quickCounts, type ClassFilters, type QuickFilter } from "./class-filters";
import { ConfirmDialog } from "./confirm-dialog";
import { focusSoon } from "./focus-after";
import { plainRuleText } from "./rule-helpers";
import { useStudio } from "./studio-context";
import { useClassEdit } from "./use-class-edit";
import { BareButton } from "@/components/shell/bare-button";

const QUICK_KEY: Record<QuickFilter, MessageKey> = {
  needsRoom: "studio.classes.quick.needsRoom",
  changed: "studio.classes.quick.changed",
  pinned: "studio.classes.quick.pinned",
  leftOut: "studio.classes.quick.leftOut",
  needsReview: "studio.classes.quick.needsReview",
  evening: "studio.classes.quick.evening",
  noDayTime: "studio.classes.quick.noDayTime",
};
const STATUS_KIND = { NEW: "preoccupied", PARSED: "feasible", NEEDS_REVIEW: "warning", LOCKED: "locked" } as const;
const ROW_H = 44;

/** mobile-b phase 2: touch tablets below lg get the cards too (the 768 table was clipped, 22 px icons) */
export const NARROW_QUERY = "(max-width: 767px), (pointer: coarse) and (max-width: 1023px)";
const subscribeNarrow = (on: () => void) => {
  const mq = window.matchMedia(NARROW_QUERY);
  mq.addEventListener("change", on);
  return () => mq.removeEventListener("change", on);
};

/** Mobile B fix 15: read on the first client render. It started `false` and flipped in an effect, so on phones the
 *  Studio step 1 → 2 tap mounted the desktop table (cells, pin popovers) and then replaced it with the cards in a
 *  second render: the 1,153 ms long frame. The server snapshot stays `false` (no hydration mismatch). */
export function useIsNarrow(): boolean {
  return useSyncExternalStore(subscribeNarrow, () => window.matchMedia(NARROW_QUERY).matches, () => false);
}

const NO_NEEDS: RoomNeed[] = [];
/** Columns of one kind only. An exam's date, time and seats come from the exam list and are not edited here (a changed one can go back to it): the cell
 *  editors write course meetings, whose ids are other rows. */
const COURSE_ONLY = new Set(["year", "dayTime", "weeks", "students", "mode", "rooms", "changed"]);
const EXAM_ONLY = new Set(["examDate", "examTime", "examStudents", "roomsNeeded", "venue"]);

/**
 * A column's header or cell as elements. Called as a plain function, not through `flexRender`: that renders the function
 * as a component, and the columns below are new functions whenever a row, a pin or the selection changes, so every cell
 * was unmounted and mounted again and the focused control with it (#74).
 */
function drawn<P extends object>(def: string | ((props: P) => ReactNode) | undefined, props: P): ReactNode {
  return typeof def === "function" ? def(props) : def;
}

/** "⋯" of one class: the actions that have no cell of their own. */
function RowMenu({ row, onMakeRule, onRevert }: { row: ClassRow; onMakeRule: () => void; onRevert: () => void }) {
  const { t } = useI18n();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<IconButton size="sm" label={t("studio.classes.more", { name: `${row.course_code} §${row.section_label ?? ""}` })} className="pointer-coarse:size-11" data-testid="row-more" />}>
        <MoreHorizontal aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={onMakeRule} data-testid="row-make-rule">
          {t("studio.classes.makeRuleRow")}
        </DropdownMenuItem>
        {row.changed_fields.length ? <DropdownMenuItem onClick={onRevert}>{t("studio.classes.revertRow")}</DropdownMenuItem> : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ClassesStep({ onMakeRule }: { onMakeRule: (eventIds: number[]) => void }) {
  const { t, n, locale } = useI18n();
  const params = useSearchParams();
  const { classes, classesLoading, classesError, rowState, dispatch, local, rooms, sentence, rules, meta, refresh, kind, termWeeks, record } = useStudio();
  const exam = kind === "EXAM";
  const edits = useClassEdit();
  const needs = useRoomNeeds(!exam).data ?? NO_NEEDS;
  const reduce = useReduce();
  const narrow = useIsNarrow();
  const ruleParam = params.get("rule");
  const [filters, setFilters] = useState<ClassFilters>(() => ({ ...EMPTY_FILTERS, ruleId: ruleParam ? Number(ruleParam) : null }));
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [changesOpen, setChangesOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [confirmRevertAll, setConfirmRevertAll] = useState(false);
  const [pinOpen, setPinOpen] = useState<number | null>(null);
  const [changeOpen, setChangeOpen] = useState(false);
  const [pasted, setPasted] = useState<string | null>(null);
  const lastClicked = useRef<number | null>(null);
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (ruleParam) setFilters((f) => ({ ...f, ruleId: Number(ruleParam) }));
  }, [ruleParam]);

  const rows = useMemo(() => classes ?? [], [classes]);
  const opts = useMemo(() => filterOptions(rows), [rows]);
  const shown = useMemo(() => filterClasses(rows, filters, rowState), [rows, filters, rowState]);
  const counts = useMemo(() => quickCounts(rows, rowState), [rows, rowState]);
  const active = activeFilterCount(filters);
  // every draft pin entry (for undo) and which classes a pre-check fix unlocked (shown as "may move")
  const pinByEvent = useMemo(() => new Map(local.pins.map((p) => [p.event_id, p])), [local.pins]);
  const placedByEvent = useMemo(() => new Map(local.pins.filter(isPlacementPin).map((p) => [p.event_id, p])), [local.pins]);
  const unlockedIds = useMemo(() => new Set(local.pins.filter((p) => p.unlock && !isPlacementPin(p)).map((p) => p.event_id)), [local.pins]);
  // in the order of the list: a pasted column fills it from the top
  const sel = [...shown.filter((r) => selected.has(r.id)), ...(shown.length < rows.length ? rows.filter((r) => selected.has(r.id) && !shown.includes(r)) : [])];
  const bulkContext = useMemo(() => ({ termWeeks: termWeeks.map((w) => w.index), buildings: [...new Set(rooms.map((r) => r.building_code).filter(Boolean))].sort() }), [termWeeks, rooms]);
  const changedRows = rows.filter((r) => r.changed_fields.length > 0);
  const inPlan = rows.filter((r) => r.schedulable && !rowState.excluded.has(r.id)).length;
  const ruleFilter = filters.ruleId !== null ? rules?.rules.find((r) => r.id === filters.ruleId) : undefined;

  const set = (patch: Partial<ClassFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const exclude = (ids: number[], label: string) => {
    const was = ids.filter((i) => !rowState.excluded.has(i));
    if (!was.length) return;
    dispatch({ type: "exclude", ids: was });
    record(label, [{ type: "include", ids: was }], [{ type: "exclude", ids: was }]);
  };
  const include = (ids: number[], label: string) => {
    const was = ids.filter((i) => rowState.excluded.has(i));
    if (!was.length) return;
    dispatch({ type: "include", ids: was });
    record(label, [{ type: "exclude", ids: was }], [{ type: "include", ids: was }]);
  };
  const toggleIn = (r: ClassRow) => (rowState.excluded.has(r.id) ? include([r.id], t("studio.history.putBack")) : exclude([r.id], t("studio.history.leftOut")));
  const onlyThese = () => {
    const keep = new Set(shown.map((r) => r.id));
    const before = local.excluded;
    const next = rows.filter((r) => !keep.has(r.id)).map((r) => r.id);
    dispatch({ type: "setExcluded", ids: next });
    record(t("studio.history.onlyThese"), [{ type: "setExcluded", ids: before }], [{ type: "setExcluded", ids: next }]);
  };
  const pin = (p: Pin) => {
    const prev = pinByEvent.get(p.event_id);
    dispatch({ type: "setPin", pin: p });
    record(t("studio.history.pinned"), [prev ? { type: "setPin", pin: prev } : { type: "unpin", eventId: p.event_id }], [{ type: "setPin", pin: p }]);
    setPinOpen(null);
  };
  /** the selected classes in one room, as one undo step; a pinned time stays */
  const pinAll = (roomId: number) => {
    const prev = sel.map((r) => ({ id: r.id, pin: pinByEvent.get(r.id) }));
    const next: Pin[] = prev.map(({ id, pin: p }) => ({ event_id: id, day: p?.day ?? null, start_period: p?.start_period ?? null, room_ids: [roomId] }));
    const redo = next.map((p) => ({ type: "setPin" as const, pin: p }));
    redo.forEach(dispatch);
    record(t("studio.classes.change.done", { n: next.length }), prev.map(({ id, pin: p }) => (p ? { type: "setPin" as const, pin: p } : { type: "unpin" as const, eventId: id })), redo);
  };
  const unpin = (id: number) => {
    const prev = pinByEvent.get(id);
    if (!prev) return;
    dispatch({ type: "unpin", eventId: id });
    record(t("studio.pin.removed"), [{ type: "setPin", pin: prev }], [{ type: "unpin", eventId: id }]);
    setPinOpen(null);
  };
  const save = (r: ClassRow, patch: MeetingPatch) => void edits.edit([r], patch);

  const toggleSelect = (id: number, shift: boolean) => {
    setSelected((s) => {
      const next = new Set(s);
      if (shift && lastClicked.current !== null) {
        const a = shown.findIndex((r) => r.id === lastClicked.current);
        const b = shown.findIndex((r) => r.id === id);
        if (a >= 0 && b >= 0) for (const r of shown.slice(Math.min(a, b), Math.max(a, b) + 1)) next.add(r.id);
      } else if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    lastClicked.current = id;
  };

  const every = useMemo<ColumnDef<ClassRow>[]>(
    () => [
      {
        id: "select",
        header: () => <Checkbox checked={shown.length > 0 && selected.size === shown.length} indeterminate={selected.size > 0 && selected.size < shown.length} onCheckedChange={(v) => setSelected(v ? new Set(shown.map((r) => r.id)) : new Set())} aria-label={t("studio.classes.selectAll")} />,
        cell: ({ row }) => <Checkbox checked={selected.has(row.original.id)} onClick={(e) => { e.preventDefault(); toggleSelect(row.original.id, e.shiftKey); }} aria-label={t("studio.classes.selectRow", { name: `${row.original.course_code} §${row.original.section_label ?? ""}` })} />,
        size: 36,
      },
      {
        id: "inPlan",
        header: () => t("studio.classes.inPlan"),
        cell: ({ row }) => {
          const r = row.original;
          const on = !rowState.excluded.has(r.id);
          return (
            <label className="inline-flex items-center pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center">
              <Switch checked={on} onCheckedChange={() => toggleIn(r)} aria-label={t("studio.classes.inPlanLabel", { name: `${r.course_code} §${r.section_label ?? ""}` })} data-testid="in-plan" />
            </label>
          );
        },
        size: 64,
      },
      {
        id: "course",
        header: () => t("studio.classes.col.course"),
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-xs font-semibold">{(r.course_code ?? "").toLocaleUpperCase(locale === "tr" ? "tr-TR" : "en-US")}</span>
                {r.section_label ? <span className="text-xs text-label-2">§{r.section_label}</span> : null}
                {rowState.excluded.has(r.id) ? <span className="rounded border px-1 text-2xs pointer-coarse:type-caption text-label-2">{t("studio.classes.leftOutChip")}</span> : null}
              </div>
              <div className="truncate text-xs text-label-2" title={r.course_name ?? ""}>
                {r.course_name}
              </div>
            </div>
          );
        },
        size: 220,
      },
      {
        id: "program",
        header: () => t("studio.classes.col.program"),
        cell: ({ row }) => (
          <div className="min-w-0 text-xs">
            <div className="truncate" title={`${row.original.faculty_name ?? ""} › ${row.original.program_name ?? ""}`}>
              {row.original.program_name}
              {row.original.is_evening ? <span className="ml-1 rounded bg-fill-2 px-1 text-2xs pointer-coarse:type-caption">İÖ</span> : null}
            </div>
            <div className="truncate text-label-2">{row.original.faculty_name}</div>
          </div>
        ),
        size: 200,
      },
      { id: "year", header: () => t("studio.classes.col.year"), cell: ({ row }) => <span className="tabular-nums">{row.original.class_year ?? "—"}</span>, size: 56 },
      {
        id: "dayTime",
        header: () => t("studio.classes.col.dayTime"),
        cell: ({ row }) => (
          <ChangedMark row={row.original} group="dayTime" onRevert={(f) => void edits.revert(row.original, f)}>
            <DayTimeCell row={row.original} onSave={(p) => save(row.original, p)} />
          </ChangedMark>
        ),
        size: 220,
      },
      { id: "examDate", header: () => t("studio.classes.col.date"), cell: ({ row }) => <span className="whitespace-nowrap">{row.original.date ? formatPattern(row.original.date, "d MMM yyyy EEE", locale) : "—"}</span>, size: 140 },
      { id: "examTime", header: () => t("studio.classes.col.time"), cell: ({ row }) => <span className={cn("whitespace-nowrap tabular-nums", row.original.start_period === null && "text-status-warning-fg")}>{row.original.time_label ?? t("studio.classes.noTime")}</span>, size: 120 },
      { id: "examStudents", header: () => t("studio.classes.col.students"), cell: ({ row }) => <ChangedMark row={row.original} group="students" onRevert={(f) => void edits.revert(row.original, f)}><span className="tabular-nums">{row.original.enrolment === null ? "—" : n(row.original.enrolment)}</span></ChangedMark>, size: 84 },
      { id: "roomsNeeded", header: () => t("studio.classes.col.roomsNeeded"), cell: ({ row }) => <ChangedMark row={row.original} group="roomsNeeded" onRevert={(f) => void edits.revert(row.original, f)}><span className="tabular-nums">{row.original.needs_room ? (row.original.requested_room_count ?? "—") : t("studio.classes.noRoomNeeded")}</span></ChangedMark>, size: 110 },
      {
        id: "venue",
        header: () => t("studio.classes.col.venue"),
        cell: ({ row }) => {
          const r = row.original;
          const text = r.requested_venue_text || r.requested_room_codes.join(", ") || (r.requested_building ? t("studio.slot.block", { b: r.requested_building }) : "—");
          return (
            <div className="truncate text-xs" title={text}>
              {text}
            </div>
          );
        },
        size: 200,
      },
      {
        id: "weeks",
        header: () => t("studio.classes.col.weeks"),
        cell: ({ row }) => (
          <ChangedMark row={row.original} group="weeks" onRevert={(f) => void edits.revert(row.original, f)}>
            <WeeksCell row={row.original} termWeeks={bulkContext.termWeeks} onSave={(p) => save(row.original, p)} />
          </ChangedMark>
        ),
        size: 84,
      },
      {
        id: "students",
        header: () => t("studio.classes.col.students"),
        cell: ({ row }) => (
          <ChangedMark row={row.original} group="students" onRevert={(f) => void edits.revert(row.original, f)}>
            <StudentsCell row={row.original} onSave={(p) => save(row.original, p)} warning={edits.warnings[row.original.id]?.[0]} />
          </ChangedMark>
        ),
        size: 96,
      },
      {
        id: "mode",
        header: () => t("studio.classes.col.mode"),
        cell: ({ row }) => (
          <ChangedMark row={row.original} group="mode" onRevert={(f) => void edits.revert(row.original, f)}>
            <ModeCell row={row.original} onSave={(p) => save(row.original, p)} />
          </ChangedMark>
        ),
        size: 160,
      },
      {
        id: "rooms",
        header: () => t("studio.classes.col.rooms"),
        cell: ({ row }) => (
          <ChangedMark row={row.original} group="rooms" onRevert={(f) => void edits.revert(row.original, f)}>
            <RoomsCell row={row.original} needs={needs} onSave={(p) => save(row.original, p)} />
          </ChangedMark>
        ),
        size: 180,
      },
      {
        id: "pin",
        header: () => t("studio.classes.col.pin"),
        cell: ({ row }) => <PinCell row={row.original} pin={placedByEvent.get(row.original.id)} unlocked={unlockedIds.has(row.original.id)} roomCode={sentence.roomCode} rooms={rooms} onPin={pin} onUnpin={() => unpin(row.original.id)} open={pinOpen === row.original.id} onOpenChange={(o) => setPinOpen(o ? row.original.id : null)} />,
        size: 110,
      },
      {
        id: "status",
        header: () => t("studio.classes.col.status"),
        cell: ({ row }) => {
          const s = row.original.status as keyof typeof STATUS_KIND;
          return STATUS_KIND[s] ? <StatusBadge kind={STATUS_KIND[s]} label={t(`requests.status.${s}`)} /> : <span className="text-xs">{row.original.status}</span>;
        },
        size: 130,
      },
      {
        id: "changed",
        header: () => <span className="sr-only">{t("studio.classes.col.changed")}</span>,
        cell: ({ row }) => (row.original.changed_fields.length ? <span className="inline-block size-2 rounded-full bg-status-warning-fg" title={t("studio.classes.col.changed")} aria-label={t("studio.classes.col.changed")} role="img" /> : null),
        size: 28,
      },
      {
        id: "more",
        header: () => <span className="sr-only">{t("common.actions")}</span>,
        cell: ({ row }) => <RowMenu row={row.original} onMakeRule={() => onMakeRule([row.original.id])} onRevert={() => void edits.revert(row.original)} />,
        size: 48,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shown, selected, rowState, edits.warnings, pinByEvent, placedByEvent, unlockedIds, pinOpen, rooms, needs, bulkContext, sentence, t, locale],
  );
  const columns = useMemo(() => every.filter((c) => !(exam ? COURSE_ONLY : EXAM_ONLY).has(c.id ?? "")), [every, exam]);

  const table = useReactTable({ data: shown, columns, getCoreRowModel: getCoreRowModel(), getRowId: (r) => String(r.id) });
  const scroller = useRef<HTMLDivElement>(null);
  const virt = useVirtualizer({ count: shown.length, getScrollElement: () => scroller.current, estimateSize: () => (narrow ? 132 : ROW_H), overscan: 12 });
  const vItems = virt.getVirtualItems();
  const tableRows = table.getRowModel().rows;
  const padTop = vItems[0]?.start ?? 0;
  const padBottom = vItems.length ? virt.getTotalSize() - (vItems[vItems.length - 1]?.end ?? 0) : 0;

  const onRowKey = (e: KeyboardEvent<HTMLElement>, r: ClassRow, index: number) => {
    if (e.target !== e.currentTarget) return;
    const focusRow = (i: number) => {
      virt.scrollToIndex(i);
      window.requestAnimationFrame(() => scroller.current?.querySelector<HTMLElement>(`[data-row-index="${i}"]`)?.focus());
    };
    switch (e.key) {
      case "j":
      case "ArrowDown":
        e.preventDefault();
        focusRow(Math.min(shown.length - 1, index + 1));
        break;
      case "k":
      case "ArrowUp":
        e.preventDefault();
        focusRow(Math.max(0, index - 1));
        break;
      case "x":
        toggleSelect(r.id, e.shiftKey);
        break;
      case "i":
        toggleIn(r);
        break;
      case "p":
        setPinOpen(r.id);
        break;
      case "e":
        e.currentTarget.querySelector<HTMLElement>("[data-edit='students']")?.click();
        break;
      case "Escape":
        setSelected(new Set());
        break;
    }
  };

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      if (e.key === "/" && !singleKeysBlocked(e)) {
        e.preventDefault();
        search.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Ctrl/⌘+V on the list with classes selected: the column lands in the "Change…" panel for a look first
  const hasSelection = selected.size > 0 && !exam;
  useEffect(() => {
    if (!hasSelection) return;
    const onPaste = (e: ClipboardEvent) => {
      const el = document.activeElement;
      const text = e.clipboardData?.getData("text/plain") ?? "";
      if (!text.trim() || (el && ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))) return;
      e.preventDefault();
      setPasted(text);
      setChangeOpen(true);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [hasSelection]);

  const filterControls = (
    <>
        <NativeSelect className="w-40" aria-label={t("studio.classes.faculty")} value={filters.faculty ?? ""} onChange={(e) => set({ faculty: e.target.value ? Number(e.target.value) : null, program: null })} data-testid="filter-faculty">
        <option value="">{t("studio.classes.faculty")}</option>
        {opts.faculties.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </NativeSelect>
      <NativeSelect className="w-44" aria-label={t("studio.classes.program")} value={filters.program ?? ""} onChange={(e) => set({ program: e.target.value ? Number(e.target.value) : null })} data-testid="filter-program">
        <option value="">{t("studio.classes.program")}</option>
        {opts.programs.filter((p) => filters.faculty === null || p.faculty === filters.faculty).map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </NativeSelect>
      <NativeSelect className="w-28" aria-label={t("studio.classes.year")} value={filters.year ?? ""} onChange={(e) => set({ year: e.target.value ? Number(e.target.value) : null })}>
        <option value="">{t("studio.classes.year")}</option>
        {opts.years.map((y) => (
          <option key={y} value={y}>
            {t("studio.classes.yearN", { n: y })}
          </option>
        ))}
      </NativeSelect>
      <NativeSelect className="w-32" aria-label={t("common.day")} value={filters.day ?? ""} onChange={(e) => set({ day: e.target.value ? Number(e.target.value) : null })} data-testid="filter-day">
        <option value="">{t("common.day")}</option>
        {[1, 2, 3, 4, 5, 6, 7].map((d) => (
          <option key={d} value={d}>
            {dayName(d, locale)}
          </option>
        ))}
      </NativeSelect>
      <NativeSelect className="w-28" aria-label={t("common.building")} value={filters.building ?? ""} onChange={(e) => set({ building: e.target.value || null })}>
        <option value="">{t("common.building")}</option>
        {opts.buildings.map((b) => (
          <option key={b} value={b}>
            {t("studio.slot.block", { b })}
          </option>
        ))}
      </NativeSelect>
      <NativeSelect className="w-36" aria-label={t("studio.classes.col.mode")} value={filters.mode ?? ""} onChange={(e) => set({ mode: e.target.value || null })}>
        <option value="">{t("studio.classes.col.mode")}</option>
        {opts.modes.map((m) => (
          <option key={m} value={m}>
            {t(`studio.mode.${m as "F2F"}`)}
          </option>
        ))}
      </NativeSelect>
      <label className="flex items-center gap-1.5 text-sm pointer-coarse:min-h-11">
        <input type="checkbox" checked={filters.changed} onChange={(e) => set({ changed: e.target.checked })} data-testid="filter-changed" /> {t("studio.classes.changedOnly")}
      </label>
    </>
  );

  if (classesError)
    return (
      <div role="alert" className="flex items-center gap-2 rounded-md border border-status-infeasible-border bg-status-infeasible p-3 text-sm text-status-infeasible-fg">
        <AlertTriangle className="size-4" aria-hidden /> {t("studio.classes.loadError")}
        <Button size="sm" variant="outline" onClick={() => void refresh(["classes"])}>
          {t("common.retry")}
        </Button>
      </div>
    );

  return (
    <div className="space-y-3" data-testid="classes-step">
      <p className="text-sm text-label-2">{t("studio.classes.helper")}</p>

      <div className="flex flex-wrap items-center gap-2" role="search">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-label-2" aria-hidden />
          <Input ref={search} value={filters.q} onChange={(e) => set({ q: e.target.value })} placeholder={t("studio.classes.search")} aria-label={t("studio.classes.search")} aria-keyshortcuts="/" className="pl-7" data-testid="class-search" />
        </div>
        {narrow ? (
          <Button variant="outline" size="sm" onClick={() => setFiltersOpen(true)} className="pointer-coarse:min-h-11" data-testid="open-filters">
            <SlidersHorizontal aria-hidden /> {t("common.filter")}
            {active ? ` (${active})` : ""}
          </Button>
        ) : (
          filterControls
        )}
        {active ? (
          <Button variant="ghost" size="sm" onClick={() => setFilters(EMPTY_FILTERS)}>
            <X aria-hidden /> {t("studio.classes.clear")}
          </Button>
        ) : null}
      </div>

      <div className="-mx-1 -mt-1 flex gap-1.5 overflow-x-auto p-1" role="group" aria-label={t("studio.classes.quickTitle")}>
        {QUICK_FILTERS.map((q) => (
          <BareButton key={q} aria-pressed={filters.quick === q} onClick={() => set({ quick: filters.quick === q ? null : q })} className={cn("shrink-0 rounded-full border px-2.5 py-1 text-xs pointer-coarse:min-h-11", filters.quick === q ? "border-primary bg-tint-soft font-medium text-tint-text" : "hover:bg-fill-2")} data-testid={`quick-${q}`}>
            {t(QUICK_KEY[q])} <span className="tabular-nums text-label-2">{n(counts[q])}</span>
          </BareButton>
        ))}
      </div>

      {ruleFilter ? (
        <div className="flex items-center gap-2 rounded-md bg-tint-soft px-2.5 py-1.5 text-sm">
          <span className="min-w-0 flex-1 truncate">{t("studio.classes.byRule", { rule: plainRuleText(meta, ruleFilter.kind, ruleFilter.params, ruleFilter.nl_text, sentence) })}</span>
          <Button size="icon-xs" variant="ghost" aria-label={t("studio.classes.clear")} onClick={() => set({ ruleId: null })}>
            <X aria-hidden />
          </Button>
        </div>
      ) : null}

      {active > 0 && shown.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border bg-fill-3 px-2.5 py-1.5 text-sm" data-testid="only-these-bar">
          <span>{t("studio.classes.matchBar", { n: shown.length })}</span>
          <Button size="sm" variant="outline" onClick={onlyThese} data-testid="only-these">
            {t("studio.classes.onlyThese", { n: n(shown.length) })}
          </Button>
          <span className="text-xs text-label-2">{t("studio.classes.onlyTheseHint", { n: n(Math.max(0, rows.length - shown.length)) })}</span>
          <Button size="sm" variant="ghost" onClick={() => exclude(shown.map((r) => r.id), t("studio.history.leftOut"))}>
            {t("studio.classes.leaveTheseOut")}
          </Button>
        </div>
      ) : null}

      {classesLoading ? (
        // mobile-b phase 2 (CLS 0.21 phone / 0.98 tablet): the placeholder is as tall as the list that replaces it
        <div className={cn("space-y-1 overflow-hidden", narrow ? "h-[60dvh]" : "h-[62dvh]")} aria-busy="true" aria-label={t("common.loading")} data-testid="classes-loading">
          {Array.from({ length: 16 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl bg-fill-3 edge-hairline p-6 text-center text-sm">
          <p>{t("studio.scope.nothingToPlan")}</p>
          <Button className="mt-3" render={<Link href={kind === "EXAM" ? "/import?source=exam" : "/import?source=planning"} />}>
            {t("studio.scope.importCta")}
          </Button>
        </div>
      ) : shown.length === 0 ? (
        <div className="rounded-2xl bg-fill-3 edge-hairline p-6 text-center text-sm text-label-2" data-testid="classes-empty">
          {t("studio.classes.empty")}{" "}
          <BareButton className="font-medium text-tint-text underline" onClick={() => setFilters(EMPTY_FILTERS)}>
            {t("studio.classes.clear")}
          </BareButton>
        </div>
      ) : narrow ? (
        <div ref={scroller} className="relative h-[60dvh] overflow-y-auto overscroll-contain rounded-lg border" data-testid="class-cards">
          <ul style={{ height: virt.getTotalSize(), position: "relative" }} aria-label={t("studio.step.classes")}>
            {vItems.map((v) => {
              const r = shown[v.index];
              const out = rowState.excluded.has(r.id);
              return (
                <li key={r.id} data-index={v.index} ref={virt.measureElement} style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${v.start}px)` }} className={cn("border-b p-3", out && "bg-fill-3 text-label-3 [&_*]:text-label-3")} data-testid="class-row" data-class-id={r.id}>
                  <div className="flex items-start gap-3">
                    {/* phone cards: a 44 px cell around the 16 px checkbox, so its tap area never overlaps the row's switch (R1-S-16) */}
                    <span className="flex shrink-0 items-start pointer-coarse:size-11 pointer-coarse:items-center pointer-coarse:justify-center pointer-coarse:-my-1 pointer-coarse:-ml-2">
                      <Checkbox checked={selected.has(r.id)} onClick={(e) => { e.preventDefault(); toggleSelect(r.id, false); }} aria-label={t("studio.classes.selectRow", { name: `${r.course_code} §${r.section_label ?? ""}` })} className="mt-1 pointer-coarse:mt-0" />
                    </span>
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="font-mono text-xs font-semibold">
                        {r.course_code} <span className="text-label-2">§{r.section_label}</span> {out ? <span className="ml-1 rounded border px-1 font-sans text-2xs pointer-coarse:type-caption font-normal text-label-2">{t("studio.classes.leftOutChip")}</span> : null}
                      </p>
                      <p className="truncate text-xs">{r.course_name}</p>
                      <p className="truncate text-xs text-label-2">{r.program_name}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                        {exam ? <span>{[r.date ? formatPattern(r.date, "d MMM EEE", locale) : null, dayTimeLabel(r, locale, t("studio.classes.noTime")).split(" · ")[1]].filter(Boolean).join(" · ")}</span> : <DayTimeCell row={r} onSave={(p) => save(r, p)} />}
                        <span>· {t("studio.classes.studentsN", { n: r.enrolment ?? "—" })}</span>
                        <PinCell row={r} pin={placedByEvent.get(r.id)} unlocked={unlockedIds.has(r.id)} roomCode={sentence.roomCode} rooms={rooms} onPin={pin} onUnpin={() => unpin(r.id)} />
                      </p>
                    </div>
                    {/* a <label>: the whole 44 px box toggles the switch and counts as its hit area (T-R2-28/29, M-02) */}
                    <label className="flex shrink-0 items-start pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:items-center pointer-coarse:justify-center pointer-coarse:-my-1 pointer-coarse:-mr-2">
                      <Switch checked={!out} onCheckedChange={() => toggleIn(r)} aria-label={t("studio.classes.inPlanLabel", { name: `${r.course_code} §${r.section_label ?? ""}` })} data-testid="in-plan" className={cn("relative mt-1 pointer-coarse:mt-0", coarseHitArea)} />
                    </label>
                    <span className="shrink-0 pointer-coarse:-my-1 pointer-coarse:-mr-2">
                      <RowMenu row={r} onMakeRule={() => onMakeRule([r.id])} onRevert={() => void edits.revert(r)} />
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div ref={scroller} className="relative max-h-[62dvh] overflow-auto overscroll-contain rounded-lg border" data-testid="class-table">
          <table role="grid" aria-rowcount={shown.length} className="w-full min-w-[1100px] border-separate border-spacing-0 text-sm" style={{ tableLayout: "fixed" }}>
            <colgroup>
              {table.getAllLeafColumns().map((c) => (
                <col key={c.id} style={{ width: c.getSize() }} />
              ))}
            </colgroup>
            <thead className="sticky top-0 z-[2] bg-background">
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((h, i) => (
                    <th key={h.id} scope="col" className={cn("border-b bg-background px-2 py-2 text-left text-xs font-medium whitespace-nowrap text-label-2", i < 3 && "xl:sticky xl:z-[3]", i === 0 && "xl:left-0", i === 1 && "xl:left-9", i === 2 && "xl:left-[100px]")}>
                      {drawn(h.column.columnDef.header, h.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody>
              {padTop > 0 ? (
                <tr aria-hidden>
                  <td style={{ height: padTop }} colSpan={columns.length} />
                </tr>
              ) : null}
              {vItems.map((v) => {
                const row = tableRows[v.index];
                if (!row) return null;
                const r = row.original;
                const out = rowState.excluded.has(r.id);
                return (
                  <tr
                    key={row.id}
                    data-index={v.index}
                    data-row-index={v.index}
                    ref={virt.measureElement}
                    tabIndex={v.index === 0 ? 0 : -1}
                    aria-rowindex={v.index + 1}
                    aria-selected={selected.has(r.id)}
                    onKeyDown={(e) => onRowKey(e, r, v.index)}
                    className={cn("group/row outline-hidden focus-visible:bg-tint-soft", out && "bg-fill-3 text-label-3 [&_*]:text-label-3", selected.has(r.id) && "bg-tint-soft/60")}
                    data-testid="class-row"
                    data-class-id={r.id}
                    data-included={!out}
                  >
                    {row.getVisibleCells().map((cell, i) => (
                      <td key={cell.id} className={cn("h-11 border-b px-2 py-1 align-middle", i < 3 && "xl:sticky xl:z-[1] xl:bg-background", i === 0 && "xl:left-0", i === 1 && "xl:left-9", i === 2 && "xl:left-[100px]")}>
                        {drawn(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                );
              })}
              {padBottom > 0 ? (
                <tr aria-hidden>
                  <td style={{ height: padBottom }} colSpan={columns.length} />
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-label-2" data-testid="classes-footer">
        <span>{t("studio.classes.footer", { in: n(inPlan), out: n(rowState.excluded.size), pinned: n(rowState.pinned.size) })}</span>
        {changedRows.length ? (
          <>
            <span aria-hidden>·</span>
            <strong className="text-foreground">{t("studio.classes.changed", { n: n(changedRows.length) })}</strong>
            <Button size="xs" variant="outline" onClick={() => setChangesOpen(true)} data-testid="review-changes">
              {t("studio.classes.reviewChanges")}
            </Button>
          </>
        ) : null}
      </div>

      {/* selection bar (audit T8): rises 8 px + fades in on the smooth spring, leaves faster; reduced: 100 ms fade */}
      <AnimatePresence>
      {selected.size > 0 ? (
        <motion.div key="bulk-bar" initial={reduce ? { opacity: 0 } : { y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1, transition: reduce ? tween.reduced : springs.smooth }} exit={{ opacity: 0, transition: reduce ? tween.reduced : tween.fadeOut }} className="sticky bottom-20 z-20 flex flex-wrap items-center gap-2 rounded-xl border bg-popover p-2 text-sm shadow-elev-2 xl:bottom-3" role="toolbar" aria-label={t("studio.classes.bulk")} data-testid="bulk-bar">
          <span className="px-1 font-medium">{t("studio.classes.selected", { n: n(selected.size) })}</span>
          <Button size="sm" variant="outline" onClick={() => exclude([...selected], t("studio.history.leftOut"))} data-testid="bulk-leave-out">
            {t("studio.classes.leaveOut")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => include([...selected], t("studio.history.putBack"))}>
            {t("studio.classes.putBack")}
          </Button>
{/* the panel edits course meetings; exams keep what the exam list says */}
          {exam ? null : <BulkEdit rows={sel} rooms={rooms} needs={needs} context={bulkContext} open={changeOpen} onOpenChange={(o) => { setChangeOpen(o); if (!o) setPasted(null); }} pasted={pasted} onApply={(items) => edits.editMany(items, t("studio.classes.change.done", { n: items.length }))} onPin={pinAll} />}
          <Button size="sm" variant="outline" onClick={() => onMakeRule([...selected])} data-testid="bulk-make-rule">
            {t("studio.classes.makeRule")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => downloadClasses(sel, { kind, needs, isLeftOut: (id) => rowState.excluded.has(id), locale, t })} data-testid="bulk-export">
            {t("studio.classes.export")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            {t("studio.classes.clearSelection")}
          </Button>
        </motion.div>
      ) : null}
      </AnimatePresence>

      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
        {/* mobile-b phase 2: a bottom sheet (MOBILE.md M-04) with one action, like the timetable filters */}
        <SheetContent side="bottom" className="flex max-h-[88dvh] flex-col p-0 sm:mx-auto sm:max-w-[40rem]" data-testid="filters-sheet">
          <SheetHeader>
            <SheetTitle>{t("common.filter")}</SheetTitle>
          </SheetHeader>
          <div className="grid min-h-0 flex-1 gap-3 overflow-y-auto px-4 pb-4 [&>span]:w-full">{filterControls}</div>
          <div className="shrink-0 bg-(--mat-thick-solid) px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] hairline-t">
            <Button className="min-h-11 w-full" onClick={() => setFiltersOpen(false)} data-testid="filters-apply">
              {t("classes.showN", { n: shown.length })}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
      <Sheet open={changesOpen} onOpenChange={setChangesOpen}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl" data-testid="changes-sheet">
          <SheetHeader>
            <SheetTitle id="changes-title" tabIndex={-1} className="rounded-sm outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus)">{t("studio.classes.reviewChanges")}</SheetTitle>
            <SheetDescription>{t("studio.classes.changesHelp")}</SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-4">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-label-2">
                  <th className="py-1 font-medium">{t("studio.classes.col.course")}</th>
                  <th className="py-1 font-medium">{t("studio.classes.field")}</th>
                  <th className="py-1 font-medium">{t("studio.classes.imported")}</th>
                  <th className="py-1 font-medium">{t("studio.classes.current")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {changedRows.flatMap((r) =>
                  r.changed_fields.map((c) => (
                    <tr key={`${r.id}-${c.field}`} className="border-t align-top">
                      <td className="py-1.5 font-mono text-xs">
                        {r.course_code} §{r.section_label}
                      </td>
                      <td className="py-1.5 text-xs">{c.field}</td>
                      <td className="py-1.5 text-xs text-label-2 line-through">{fmt(c.imported)}</td>
                      <td className="py-1.5 text-xs">{fmt(c.current)}</td>
                      <td className="py-1.5 text-right">
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={(e) => {
                            // the line leaves once the server has put the value back: the next line's button takes the focus, else the title
                            const line = e.currentTarget.closest("tr");
                            const next = (line?.nextElementSibling ?? line?.previousElementSibling)?.querySelector("button") ?? null;
                            // the sheet takes the focus itself when the button goes: that is no place the user chose
                            const sheet = e.currentTarget.closest('[data-testid="changes-sheet"]');
                            void edits.revert(r, [c.field]).then(() => {
                              const now = document.activeElement;
                              if (now === sheet || now === document.body || line?.contains(now)) focusSoon(next, "changes-title", sheet);
                            });
                          }}
                          data-testid="change-revert"
                        >
                          {t("studio.classes.revert")}
                        </Button>
                      </td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
            {changedRows.length ? (
              <Button id="changes-revert-all" className="mt-3" variant="destructive" size="sm" onClick={() => setConfirmRevertAll(true)}>
                {t("studio.classes.revertAll")}
              </Button>
            ) : (
              <p className="text-sm text-label-2">{t("studio.classes.noChanges")}</p>
            )}
          </div>
        </SheetContent>
      </Sheet>
      <ConfirmDialog open={confirmRevertAll} onOpenChange={setConfirmRevertAll} title={t("studio.classes.revertAll")} description={t("studio.classes.revertAllConfirm", { n: changedRows.length })} confirmLabel={t("studio.classes.revertAll")} destructive onConfirm={() => void edits.revertAll(changedRows).then(() => focusSoon(null, "changes-title", document.querySelector('[data-testid="changes-sheet"]')))} />
    </div>
  );
}

function fmt(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (Array.isArray(v)) return v.join(", ");
  return String(v);
}
