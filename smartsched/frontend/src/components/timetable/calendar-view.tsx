"use client";
/**
 * Calendar v2 (docs/design/v2/calendar.md): six lenses over one client-side index.
 * Chrome is glass (capsules, sidebar, inspector, scrubber, popovers); content is opaque.
 */
import "./calendar.css";
import { CalendarArrowDown } from "lucide-react";
import { motion } from "motion/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { BusyGlyph } from "@/components/ui/busy-label";
import { EmptyState } from "@/components/ui/empty-state";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ClassInspector, SelectionSummary } from "@/components/classes/class-inspector";
import { focusInspectorIfLost } from "./inspector-focus";
import { useCalendarIndex } from "@/lib/api/calendar";
import { api } from "@/lib/api/endpoints";
import { useMe } from "@/lib/api/hooks";
import { usePermissions } from "@/lib/permissions";
import { intlLocale } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { springs, tween, useReduce } from "@/lib/motion";
import { dayName, usePeriodGridVersion } from "@/lib/time";
import { cn } from "@/lib/utils";
import { AgendaLens } from "./agenda-lens";
import { BoardStrip } from "./board-strip";
import { CalendarSidebar } from "./calendar-sidebar";
import { CapsuleToolbar } from "./capsule-toolbar";
import { DayTimeline } from "./day-timeline";
import { MonthHeat, TermHeat } from "./heat-lenses";
import { EventMenu, eventIn, useEventMenu } from "./event-menu";
import { MobileCalendar } from "./mobile-calendar";
import { TimetableNoAccess } from "./no-access";
import { MoveDialog, MovePopover, movedRow, moveTargetText, type PendingMove, type ScopeValue } from "./move-dialog";
import { BrokenRulesBanner } from "@/components/runs/broken-banner";
import { ConflictBanner } from "@/components/conflicts/conflict-banner";
import { QuickCreate, type CreateRequest } from "./quick-create";
import { ShortcutsSheet } from "./shortcuts-sheet";
import { ForceReasonHost } from "./force-reason";
import { TimeGrid, type CreateIntent, type GridColumn, type MoveIntent, type TimeGridHandle } from "./time-grid";
import { EXAM_TIME, checkMove, spanText } from "./model/check";
import { reasonText } from "./model/conflict-reason";
import { compareRuns } from "./model/compare";
import { dateOf, minutesNow, rangeTitle, todayIso, weekDayOf, weekTypeKey } from "./model/dates";
import { EMPTY_FILTERS, activeFilterCount, eventFilter, eventPasses, queryMatchesRoom, roomPasses, searchTarget, type CalendarFilters } from "./model/filters";
import { BAND_H, MINUTE_PX_STEPS, ROOM_COL, ROOM_HEADER_H, STRIP_SLOT_STEPS, clampZoom, periodAtMinute, rowHeightFor, type Density } from "./model/geometry";
import { computeHeat, weeklyMean, type HeatMetric } from "./model/heat";
import { blocksOf, bookingsOf, closedDay, eventsOf, meetingMask, isConflictReason, roomCap, roomSeats, seated, subjectWeek, termLongBlocks, type CalEvent, type CalendarModel, roomsFor, seatsFor } from "./model/index-model";
import { useUndoStore } from "./model/undo-store";
import { useActiveTerm, useFollowRunTerm } from "@/components/shell/term-switcher";
import { singleKeysBlocked } from "@/lib/single-keys";
import { useUiStore } from "@/stores/ui";
import { useRememberedWeek, useWorkspaceUser } from "@/components/shell/workspace";
import { NativeSelect } from "@/components/ui/native-select";
import { holidayLine, holidayName } from "@/lib/holiday";
import { HolidayNote } from "./holiday-note";
import { DEFAULT_ROOM_SORT, ROOM_SORTS, isRoomSort, readRoomSort, sortRooms, writeRoomSort, type RoomSort } from "./model/room-sort";
import { buildIcs, icsNow } from "./model/ics";
import { densityFromPersonal, lensDirection, lensForKey, openingWeek, parseViewState, serializeViewState, weeksCovered, type Lens, type Subject, type ViewState } from "./model/view-state";
import { weekRanges } from "./model/run-label";
import { useCalendarActions } from "./use-calendar-actions";
import { downloadExport } from "./export-download";
import { useCalendarData } from "./use-calendar-data";
import { StaleVeil, useDeferredView } from "./stale-veil";
import { WeekScrubber } from "./week-scrubber";
import { BareButton } from "@/components/shell/bare-button";
import { focusClassChip } from "./focus-chip";

const ALLDAY_H = 22;
const ROOM_SORT_LABEL = { "code-asc": "cizelge.roomSort.codeAsc", "code-desc": "cizelge.roomSort.codeDesc", "cap-desc": "cizelge.roomSort.capDesc", "cap-asc": "cizelge.roomSort.capAsc" } as const satisfies Record<RoomSort, string>;

function useMedia(query: string): boolean {
  const [m, setM] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return m;
}

/** Fill the viewport between the element's top edge and the shell's tab bar (--shell-bottom-h: bar + safe area, 0 from
 * lg up), so the week scrubber, the filters and the inspector at the bottom are never under it (R20 ADM-002). */
function useFillHeight(ref: React.RefObject<HTMLElement | null>, enabled: boolean): string | undefined {
  const [h, setH] = useState<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (!enabled) return;
    const el = ref.current;
    if (!el) return;
    const measure = () => setH(`max(420px, calc(${Math.round(window.innerHeight - el.getBoundingClientRect().top - 12)}px - var(--shell-bottom-h)))`);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [ref, enabled]);
  return h;
}

function useNow(): { minutes: number; iso: string } {
  const [now, setNow] = useState(() => ({ minutes: minutesNow(), iso: todayIso() }));
  useEffect(() => {
    // updates every 60 s with no animation (calendar.md §7.4)
    const id = setInterval(() => setNow({ minutes: minutesNow(), iso: todayIso() }), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function subjectKeep(s: Subject | null): ((e: CalEvent) => boolean) | null {
  if (!s) return null;
  if (s.kind === "room") return (e) => e.room === Number(s.id);
  if (s.kind === "instructor") return (e) => e.a.instr_ids.includes(Number(s.id));
  if (s.kind === "cohort") return (e) => e.cohort === s.id;
  return (e) => String(e.a.mr) === s.id || String(e.a.id) === s.id;
}

export interface CalendarViewProps {
  /** run-view embeds the calendar for one run without URL sync or sidebar */
  embedded?: boolean;
  runId?: number;
  initialWeek?: number;
  className?: string;
}

export function CalendarView({ embedded = false, runId: fixedRun, initialWeek, className }: CalendarViewProps) {
  const { t, locale, n } = useI18n();
  // RF-16b: a late period grid re-renders the toolbar, sidebar and lenses in place (no remount: focus, scroll kept)
  usePeriodGridVersion();
  const lang = locale === "tr" ? "tr" : "en";
  const reduce = useReduce();
  const router = useRouter();
  const me = useMe();
  const perms = usePermissions();
  // forcing a hard-rule break is the backend's `planning.admin` right (custom roles hold it too)
  const isAdmin = me.data?.role === "ADMIN" || perms.can("planning.admin");
  const readOnly = me.data?.role === "VIEWER";
  const mobile = useMedia("(max-width: 767px)");
  const wide = useMedia("(min-width: 1600px)");
  const rootRef = useRef<HTMLDivElement>(null);
  const fill = useFillHeight(rootRef, !embedded);
  const now = useNow();

  // ------------------------------------------------------------------ view state ↔ URL
  const search = useSearchParams();
  // RF-10: Ayarlar › Görünüm › Yoğunluk is the timetable's default density (the toolbar changes one view)
  const personalDensity = densityFromPersonal(useUiStore((st) => st.density));
  const [vs, setVs] = useState<ViewState>(() => {
    const params = !embedded ? new URLSearchParams(search.toString()) : new URLSearchParams();
    const s = parseViewState(params, { run: fixedRun ?? null, week: initialWeek ?? null, density: personalDensity });
    return params.has("day") ? s : { ...s, day: 0 };
  });
  const update = useCallback((patch: Partial<ViewState>) => setVs((s) => ({ ...s, ...patch })), []);

  // switching the term in the shell drops a run of the previous term (and its week / selection)
  const shellTermId = useActiveTerm().term?.id ?? null;
  const [seenTerm, setSeenTerm] = useState(shellTermId);
  const data = useCalendarData(fixedRun ?? vs.run);
  const followsLink = !embedded && !fixedRun && vs.run !== null && data.run?.id === vs.run;
  useFollowRunTerm(followsLink ? vs.run : null, data.run?.term_id);
  if (shellTermId !== seenTerm) {
    setSeenTerm(shellTermId);
    // unless the shell just followed the linked run (M-31)
    if (seenTerm !== null && !embedded && !fixedRun && !(followsLink && data.run?.term_id === shellTermId)) setVs((s) => ({ ...s, run: null, week: null, day: 0, sel: null, compare: null }));
  }
  const model = data.model;
  const runId = data.runId;
  const setUndoRun = useUndoStore((s) => s.setRun);
  const canUndo = useUndoStore((s) => s.past.length > 0);
  const canRedo = useUndoStore((s) => s.future.length > 0);
  useEffect(() => setUndoRun(runId), [runId, setUndoRun]);

  const [filters, setFilters] = useState<CalendarFilters>(EMPTY_FILTERS);
  const [selection, setSelection] = useState<Set<number>>(() => new Set(vs.sel ? [vs.sel] : []));
  const [anchorAid, setAnchorAid] = useState<number | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(vs.sel !== null);
  // null = automatic: docked on ≥ 1600 px, closed (overlay when opened) below (calendar.md §5.2)
  const [sidebarPref, setSidebarPref] = useState<boolean | null>(embedded ? false : null);
  const sidebarOpen = sidebarPref ?? wide;
  const setSidebarOpen = useCallback((v: boolean | ((o: boolean) => boolean)) => setSidebarPref((p) => (typeof v === "function" ? v(p ?? wide) : v)), [wide]);
  const [pending, setPending] = useState<PendingMove | null>(null);
  const [moveFor, setMoveFor] = useState<CalEvent | null>(null);
  const [moveTarget, setMoveTarget] = useState<{ room: number; day: number; sp: number } | null>(null);
  const [createReq, setCreateReq] = useState<CreateRequest | null>(null);
  const [shortcuts, setShortcuts] = useState(false);
  const [ghosts, setGhosts] = useState(true);
  const [metric, setMetric] = useState<HeatMetric>("occupancy");
  const [brush, setBrush] = useState<[number, number] | null>(null);
  const [condensed, setCondensed] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [explainSignal, setExplainSignal] = useState(0);
  const [zoomBadge, setZoomBadge] = useState<number | null>(null);
  const gridRef = useRef<TimeGridHandle>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  // a slot right after the shell's skip link for the calendar's own (T-R2-28)
  const [skipSlot, setSkipSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (embedded) return;
    const shellSkip = document.querySelector<HTMLElement>('[data-app-shell] > a[href="#main"]');
    if (!shellSkip) return;
    const el = document.createElement("div");
    el.dataset.calendarSkip = "";
    shellSkip.insertAdjacentElement("afterend", el);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the slot exists only once the shell is mounted
    setSkipSlot(el);
    return () => {
      el.remove();
      setSkipSlot(null);
    };
  }, [embedded]);
  const opts = useMemo(() => ({ isAdmin, announce: setAnnounce }), [isAdmin]);
  const actions = useCalendarActions(runId, opts);

  // ------------------------------------------------------------------ week / day defaults (usability M1)
  const allWeeks = useMemo(() => model?.weeks ?? [], [model]);
  const runWeeks = useMemo(() => (model ? weeksCovered(model) : []), [model]);
  const todayPos = model ? weekDayOf(model.index.weeks, now.iso) : null;
  // live = what the user asked for (toolbar, title, URL, the next step); week / day = what the grid renders,
  // deferred so the lens re-render never blocks the click frame (motion audit T3); the old grid is veiled
  // while they differ (T2)
  // per user: the week last looked at in this run (localStorage; the model exists only after hydration)
  const [rememberedWeek, rememberWeek] = useRememberedWeek(runId);
  const liveWeek = openingWeek({ requested: vs.week, remembered: rememberedWeek, runWeeks, allWeeks, today: todayPos?.week ?? null });
  const liveDay = vs.day || (todayPos && todayPos.week === liveWeek ? todayPos.day : 1);
  // FLT R4 #101: the Excel export is a fetch + blob download with a busy state and the backend's own refusal text,
  // never a new tab; one export at a time
  const [exporting, setExporting] = useState<"week" | "term" | null>(null);
  const exportRun = useCallback(
    async (scope: "week" | "term") => {
      if (runId === null || exporting) return;
      setExporting(scope);
      try {
        await downloadExport(api.runs.exportUrl(runId, "xlsx", scope === "week" ? [liveWeek] : undefined), {
          locale,
          busyLabel: t("common.loading"),
          fallbackName: `smartsched-run${runId}${scope === "week" ? `-hafta${liveWeek}` : ""}.xlsx`,
        });
      } finally {
        setExporting(null);
      }
    },
    [runId, exporting, liveWeek, locale, t],
  );
  const { week, day, stale } = useDeferredView(liveWeek, liveDay);
  const mask = week >= 1 && week <= 31 ? 1 << (week - 1) : 0;
  const urlState = useMemo(() => ({ ...vs, week: model ? liveWeek : vs.week, day: liveDay }), [vs, model, liveWeek, liveDay]);
  useEffect(() => {
    if (model && !embedded) rememberWeek(liveWeek);
  }, [model, embedded, liveWeek, rememberWeek]);
  useEffect(() => {
    if (embedded) return;
    const p = serializeViewState(urlState, new URLSearchParams(window.location.search), { density: personalDensity });
    const url = `${window.location.pathname}?${p.toString()}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, "", url);
  }, [urlState, embedded, personalDensity]);
  const liveWeekInfo = model?.index.weeks.find((w) => w.index === liveWeek);
  const dates = useMemo(() => [1, 2, 3, 4, 5, 6, 7].map((d) => (model ? dateOf(model.index.weeks, week, d) : null)), [model, week]);
  const liveDates = useMemo(() => [1, 2, 3, 4, 5, 6, 7].map((d) => (model ? dateOf(model.index.weeks, liveWeek, d) : null)), [model, liveWeek]);
  const isTodayWeek = todayPos?.week === week;

  // ------------------------------------------------------------------ compare
  const compareIdx = useCalendarIndex(vs.compare);
  const compare = useMemo(() => (model && compareIdx.data ? compareRuns(model.index.assignments, compareIdx.data.assignments, model.weeks) : null), [model, compareIdx.data]);

  // ------------------------------------------------------------------ room order (owner report 2026-11-02)
  // per user in localStorage: natural code order by default ("A101, A102, … A110"), or capacity
  const userKey = useWorkspaceUser((st) => st.userKey);
  const [roomSort, setRoomSortState] = useState<RoomSort>(DEFAULT_ROOM_SORT);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage exists only on the client (no hydration mismatch)
    setRoomSortState(readRoomSort(userKey));
  }, [userKey]);
  const setRoomSort = useCallback((v: RoomSort) => {
    setRoomSortState(v);
    writeRoomSort(userKey, v);
  }, [userKey]);

  // ------------------------------------------------------------------ filtered view
  const rooms = useMemo(() => {
    if (!model) return [];
    const byQuery = filters.query.trim() ? model.rooms.filter((r) => queryMatchesRoom(filters.query, r)) : [];
    const list = (byQuery.length ? byQuery : model.rooms).filter((r) => roomPasses(filters, r) && (r.bookable || model.byRoomDay.has(`${r.id}:${day}`)));
    return sortRooms(list, roomSort, model.exam);
  }, [model, filters, day, roomSort]);
  const roomSet = useMemo(() => new Set(rooms.map((r) => r.id)), [rooms]);
  const roomQuery = useMemo(() => !!model && filters.query.trim() !== "" && model.rooms.some((r) => queryMatchesRoom(filters.query, r)), [model, filters.query]);
  const keep = useCallback((e: CalEvent) => eventPasses(roomQuery ? { ...filters, query: "" } : filters, e), [filters, roomQuery]);
  const weekEvents = useMemo(() => (model ? eventsOf(model, week, undefined, (e) => keep(e)) : []), [model, week, keep]);
  // the phone agenda has no room columns: one predicate applies the room and the event filters (round-3 R1-S-26)
  const phoneKeep = useMemo(() => (model ? eventFilter(model, filters) : () => true), [model, filters]);
  const heat = useMemo(
    () => (model ? computeHeat(model, { rooms: roomSet.size !== model.rooms.length ? roomSet : undefined, keep: activeFilterCount(filters) ? keep : undefined, changed: compare ? (e, w) => compare.movedWeeks.get(e.a.id)?.has(w) ?? false : undefined }) : new Map()),
    [model, roomSet, keep, filters, compare],
  );
  const unplacedByDay = useMemo(() => {
    const m = new Map<string, number>();
    for (const u of model?.unplaced ?? []) if (u.day) for (const w of u.weeks.length ? u.weeks : allWeeks) m.set(`${w}:${u.day}`, (m.get(`${w}:${u.day}`) ?? 0) + 1);
    return m;
  }, [model, allWeeks]);
  const counts = useMemo(() => {
    const slots = new Map<number, number>();
    const buildings = new Map<string, number>();
    const seen = new Set<number>();
    let conflicts = 0;
    let warnings = 0;
    let locked = 0;
    for (const e of model ? eventsOf(model, week) : []) {
      if (seen.has(e.a.id)) continue;
      seen.add(e.a.id);
      slots.set(e.a.slot, (slots.get(e.a.slot) ?? 0) + 1);
      if (e.conflict) conflicts++;
      if (e.warning) warnings++;
      if (e.a.locked) locked++;
    }
    return { slots, buildings, conflicts, warnings, locked };
  }, [model, week]);

  // ------------------------------------------------------------------ selection
  const selectedEvents = useMemo(() => (model ? [...selection].map((aid) => model.eventByAid.get(aid)?.[0]).filter((x): x is CalEvent => !!x) : []), [model, selection]);
  const onSelect = useCallback(
    (aid: number | null, mode: "replace" | "toggle" | "range") => {
      if (aid === null) {
        setSelection(new Set());
        return;
      }
      setSelection((s) => {
        if (mode === "toggle") {
          const next = new Set(s);
          if (next.has(aid)) next.delete(aid);
          else next.add(aid);
          return next;
        }
        if (mode === "range" && anchorAid !== null) {
          const order = weekEvents.filter((e) => e.day === day || vs.lens !== "board").sort((a, b) => a.room - b.room || a.sp - b.sp);
          const i = order.findIndex((e) => e.a.id === anchorAid);
          const j = order.findIndex((e) => e.a.id === aid);
          if (i >= 0 && j >= 0) return new Set(order.slice(Math.min(i, j), Math.max(i, j) + 1).map((e) => e.a.id));
        }
        return new Set([aid]);
      });
      if (mode !== "range") setAnchorAid(aid);
      setInspectorOpen(true);
      // E2EB-F11: a touch tap leaves focus on <main>; once the inspector renders, its heading takes it
      requestAnimationFrame(() => focusInspectorIfLost());
      update({ sel: aid });
    },
    [anchorAid, weekEvents, day, vs.lens, update],
  );
  const onSelectMany = useCallback((aids: number[], additive: boolean) => {
    setSelection((s) => (additive ? new Set([...s, ...aids]) : new Set(aids)));
    if (aids.length) setInspectorOpen(true);
  }, []);
  const onOpen = useCallback(() => setInspectorOpen(true), []);

  // ------------------------------------------------------------------ move / resize / create flows
  const commit = useCallback(
    async (ev: CalEvent, target: { room: number; day: number; sp: number; ep: number }, scope: ScopeValue, extra: PendingMove["extra"] = [], forceReason?: string) => {
      const roomName = model ? moveTargetText(model, ev, target, scope, t, locale) : "";
      const items = [
        { aid: ev.a.id, day: target.day, start_period: target.sp, end_period: target.ep, room_ids: [target.room], keep_rooms: true, scope: scope.scope, week: scope.scope === "all" ? null : scope.week, together: !scope.alone },
        ...extra.map((x) => ({ aid: x.ev.a.id, day: x.target.day, start_period: x.target.sp, end_period: x.target.ep, room_ids: [x.target.room], keep_rooms: true, scope: "all" as const, together: true })),
      ];
      const res = forceReason ? await actions.move(items, ev.a.label, roomName, true, forceReason) : await actions.move(items, ev.a.label, roomName);
      if (res.applied) {
        // focus stays on the moved class, not on the inspector (round-1 R1-M-31): a date-scoped move splits the row,
        // so the new row ids from the server come first, the old id second, the label last
        const ids = [...(res.result?.assignments ?? []).map((a) => a.id), ev.a.id];
        const label = ev.a.label;
        // FL-R19-ACA-002: a move of one week (or from a week on) splits the row; the panel follows the moved weeks,
        // not the row that kept the old room and the other weeks
        const moved = movedRow(res.result?.assignments ?? [], ev, target, scope);
        if (moved && !res.draftRunId) setSelection((s) => (s.has(ev.a.id) ? new Set([...s].map((id) => (id === ev.a.id ? moved.id : id))) : s));
        window.setTimeout(() => {
          const chips = [...document.querySelectorAll<HTMLElement>('[data-testid="calendar-event"]')];
          const chip = ids.map((id) => chips.find((c) => Number(c.dataset.assignmentId) === id)).find(Boolean) ?? chips.find((c) => (c.textContent ?? "").includes(label));
          if (chip && !document.querySelector('[role="dialog"]')) chip.focus();
        }, 80);
      }
      return res.applied;
    },
    [model, actions, locale, t],
  );

  const onMove = useCallback(
    (m: MoveIntent) => {
      if (!model) return;
      // dropped on the other room of the same class at the same hour: it is there already
      if (!m.extra.length && m.ev.a.rooms.includes(m.target.room) && m.target.day === m.ev.day && m.target.sp === m.ev.sp && m.target.ep === m.ev.ep) return;
      if (!m.check.ok) {
        const reason = m.check.hard[0]?.text[lang] ?? "";
        setAnnounce(t("calendar.move.cannot", { reason }));
        if (isAdmin) {
          // round-1 R1-M-06 / R1-S-09: an administrator gets the move dialog on the refused cell, with what breaks,
          // "Yine de taşı" and a required reason (drag and keyboard drops alike)
          setMoveTarget({ room: m.target.room, day: m.target.day, sp: m.target.sp });
          setMoveFor(m.ev);
          return;
        }
        toast.error(t("calendar.move.cannot", { reason }), { description: t(m.check.hard.some((h) => h.code === EXAM_TIME) ? "calendar.move.forceExamAdmin" : "calendar.move.forceAdmin") });
        return;
      }
      const bad = m.extra.filter((x) => !checkMove(model, x.ev, { ...x.target, mask: x.ev.mask }, new Set([m.ev.a.id, ...m.extra.map((y) => y.ev.a.id)])).ok);
      if (m.skipPopover && !bad.length) {
        void commit(m.ev, m.target, { scope: "all", week }, m.extra);
        return;
      }
      setPending({ ev: m.ev, target: m.target, extra: m.extra, anchor: m.anchor, soft: m.check.soft });
    },
    [model, lang, t, isAdmin, commit, week],
  );

  const onResize = useCallback(
    (ev: CalEvent, sp: number, ep: number) => {
      if (!model) return;
      const c = checkMove(model, ev, { room: ev.room, day: ev.day, sp, ep });
      if (!c.ok) {
        toast.error(t("calendar.move.cannot", { reason: c.hard[0]?.text[lang] ?? "" }));
        return;
      }
      void commit(ev, { room: ev.room, day: ev.day, sp, ep }, { scope: "all", week });
    },
    [model, t, lang, commit, week],
  );

  const onCreate = useCallback(
    (c: CreateIntent) => {
      if (readOnly) return;
      const room = c.column.room ?? (vs.subject?.kind === "room" ? Number(vs.subject.id) : null);
      if (room === null) return;
      const holiday = model ? closedDay(model, week, c.column.day) : null;
      if (holiday) {
        // ADM-002: neither a class nor a booking is made on a holiday (the keyboard asks here too)
        setAnnounce(t("closedDays.noCreate", { name: holidayLine(holiday.name, t) }));
        return;
      }
      // the free slot's "+" is "reserve here" (owner report 2026-11-02); a drag on the board places a class
      setCreateReq({ column: c.column, room, sp: c.sp, ep: c.ep, anchor: c.anchor, defaultTab: c.via === "click" || vs.lens === "day" ? "booking" : "request" });
    },
    [readOnly, vs.subject, vs.lens, model, week, t],
  );

  // ------------------------------------------------------------------ navigation
  const setWeek = useCallback((w: number) => {
    const first = allWeeks[0] ?? 1;
    const last = allWeeks[allWeeks.length - 1] ?? 14;
    update({ week: Math.min(last, Math.max(first, w)) });
  }, [allWeeks, update]);
  const [month, setMonth] = useState<string | null>(null);
  const monthValue = month ?? (liveDates[0] ?? now.iso).slice(0, 7);
  const step = useCallback(
    (dir: 1 | -1) => {
      if (vs.lens === "month") {
        const [y, m] = monthValue.split("-").map(Number);
        const d = new Date(Date.UTC(y, m - 1 + dir, 1));
        setMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
        return;
      }
      if ((vs.lens === "board" && vs.board === "day") || vs.lens === "day") {
        const nd = liveDay + dir;
        if (nd < 1) update({ week: Math.max(allWeeks[0] ?? 1, liveWeek - 1), day: 7 });
        else if (nd > 7) update({ week: Math.min(allWeeks[allWeeks.length - 1] ?? 14, liveWeek + 1), day: 1 });
        else update({ day: nd });
        return;
      }
      setWeek(liveWeek + dir);
    },
    [vs.lens, vs.board, liveDay, liveWeek, allWeeks, update, setWeek, monthValue],
  );
  const goToday = useCallback(() => {
    if (todayPos && model?.weeks.includes(todayPos.week)) update({ week: todayPos.week, day: todayPos.day });
    else toast(t("calendar.heat.outOfTerm"));
    setMonth(null);
  }, [todayPos, model, update, t]);
  const setLens = useCallback((l: Lens) => {
    update({ lens: l });
    if (l === "week" && !vs.subject && selectedEvents[0]) update({ lens: l, subject: { kind: "room", id: String(selectedEvents[0].room) } });
  }, [update, vs.subject, selectedEvents]);
  // travel direction of the last lens / week change ("storing information from previous renders")
  const [travel, setTravel] = useState({ lens: vs.lens, week, lensDir: 0, weekDir: 0 });
  if (travel.lens !== vs.lens || travel.week !== week) {
    setTravel({ lens: vs.lens, week, lensDir: travel.lens !== vs.lens ? lensDirection(travel.lens, vs.lens) : travel.lensDir, weekDir: travel.week !== week ? (week > travel.week ? 1 : -1) : 0 });
  }
  const weekDir = travel.weekDir;

  const zoomBy = useCallback((delta: number) => {
    const z = clampZoom(vs.zoom + delta);
    if (z === vs.zoom) return;
    update({ zoom: z });
    setZoomBadge(z);
  }, [vs.zoom, update]);
  useEffect(() => {
    if (zoomBadge === null) return;
    const h = setTimeout(() => setZoomBadge(null), 1000);
    return () => clearTimeout(h);
  }, [zoomBadge]);

  // ------------------------------------------------------------------ overlay sidebar (desktop below 1600 px)
  // round-3 R1-S-26: the overlay covered its own toggle and ignored Esc. It now starts under the toolbar (the toggle
  // stays visible and closes it) and Esc closes it, focus back on the toggle
  const [overlayTop, setOverlayTop] = useState(0);
  const overlayOpen = sidebarOpen && !wide && !mobile && !embedded;
  useLayoutEffect(() => {
    if (!overlayOpen) return;
    const measure = () => {
      const bar = rootRef.current?.querySelector<HTMLElement>('[data-testid="calendar-toolbar"]');
      const root = rootRef.current?.getBoundingClientRect();
      if (bar && root) setOverlayTop(Math.max(0, Math.round(bar.getBoundingClientRect().bottom - root.top + 8)));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [overlayOpen]);
  useEffect(() => {
    if (!overlayOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("[role=dialog][data-open], [data-slot=dialog-content], [data-slot=sheet-content]")) return;
      e.preventDefault();
      e.stopPropagation();
      setSidebarOpen(false);
      requestAnimationFrame(() => rootRef.current?.querySelector<HTMLElement>('[data-testid="calendar-sidebar-toggle"]')?.focus());
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [overlayOpen, setSidebarOpen]);

  // ------------------------------------------------------------------ class menu (right-click, long-press, menu key)
  const findEvent = useCallback((aid: number, room: number) => eventIn(model, aid, room), [model]);
  const menuSelects = useCallback((ev: CalEvent) => setSelection((s) => (s.has(ev.a.id) ? s : new Set([ev.a.id]))), []);
  const { menu, openAt: openMenu, close: closeMenu, handlers: menuHandlers } = useEventMenu(findEvent, menuSelects);

  // ------------------------------------------------------------------ keyboard map (calendar.md §12)
  useEffect(() => {
    if (embedded) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      if (document.querySelector("[role=dialog][data-open], [data-slot=dialog-content], [data-slot=sheet-content]")) return;
      const meta = e.metaKey || e.ctrlKey;
      if (meta && (e.key === "z" || e.key === "Z")) {
        e.preventDefault();
        void (e.shiftKey ? actions.redo() : actions.undo());
        return;
      }
      if (meta && e.key.toLowerCase() === "y") {
        e.preventDefault();
        void actions.redo();
        return;
      }
      if (meta && e.altKey && e.code === "KeyS") {
        e.preventDefault();
        setSidebarOpen((v) => !v);
        return;
      }
      if (meta && e.key.toLowerCase() === "a") {
        e.preventDefault();
        const ids = [...new Set((vs.lens === "board" && vs.board === "day" ? weekEvents.filter((x) => x.day === day && roomSet.has(x.room)) : weekEvents).map((x) => x.a.id))].slice(0, 500);
        setSelection(new Set(ids));
        setAnnounce(t("calendar.selected", { n: ids.length }));
        return;
      }
      if (meta || e.altKey) return;
      if (e.key === "Escape") {
        // the overlay sidebar (narrow windows) closes first: it covers its own toggle (round-1 R1-S-26)
        if (sidebarOpen && !wide && !embedded) setSidebarOpen(false);
        else {
          // focus inside the inspector would fall to <body> when it empties: back to the class chip (mobile-b phase 2)
          const active = document.activeElement as HTMLElement | null;
          const inInspector = Boolean(active?.closest?.('[data-testid="class-inspector"]'));
          // E2EB-F11: after a touch tap focus sat on <main> (or <body>), so Esc left it there: back to the chip too
          const lost = !active || active === document.body || active.tagName === "MAIN";
          if (selection.size) setSelection(new Set());
          else setInspectorOpen(false);
          if (inInspector || lost) focusClassChip(selectedEvents[0]?.a.id);
        }
        return;
      }
      if (singleKeysBlocked(e)) return;
      if (e.key === "?") {
        e.preventDefault(); // this list, not the shell's as well
        return void setShortcuts(true);
      }
      if (e.code === "BracketRight" || e.code === "BracketLeft") {
        e.preventDefault();
        const dir = e.code === "BracketRight" ? 1 : -1;
        if (e.shiftKey) setWeek(liveWeek + 4 * dir);
        else step(dir as 1 | -1);
        return;
      }
      if (e.shiftKey && (e.key === "B" || e.key === "b")) return void update({ lens: "board", board: vs.board === "day" ? "strip" : "day" });
      if (e.shiftKey) return;
      const k = e.key;
      const lens = lensForKey(k);
      if (lens) return void setLens(lens);
      switch (k.toLocaleLowerCase("tr-TR")) {
        case "t":
          return goToday();
        case "j":
          return step(1);
        case "k":
          return step(-1);
        case "+":
        case "=":
          return zoomBy(1);
        case "-":
          return zoomBy(-1);
        case "0":
          return void update({ zoom: 3 });
        case "i":
          return setInspectorOpen((v) => !v);
        case "c":
          return setGhosts((v) => !v);
        case "e":
          setInspectorOpen(true);
          return setExplainSignal((x) => x + 1);
        case "l":
          if (selectedEvents.length && !readOnly) {
            const lockAll = !selectedEvents.every((x) => x.a.locked);
            void actions.lock(selectedEvents.map((x) => x.a.id), lockAll, selectedEvents[0].a.label);
          }
          return;
        case "m":
          if (selectedEvents[0] && !readOnly) setMoveFor(selectedEvents[0]);
          return;
        case "/":
          e.preventDefault();
          setSidebarOpen(true);
          requestAnimationFrame(() => searchRef.current?.focus());
          return;
        case "s":
          (document.querySelector("[data-testid=subject-picker]") as HTMLElement | null)?.click();
          return;
        default:
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [embedded, setSidebarOpen, sidebarOpen, wide, actions, vs.lens, vs.board, weekEvents, day, roomSet, selection.size, t, setWeek, liveWeek, step, update, setLens, goToday, zoomBy, selectedEvents, readOnly]);

  // ------------------------------------------------------------------ lens content
  const chipLine2 = useCallback(
    (e: CalEvent) => {
      const room = model?.roomById.get(e.room);
      const cap = model ? seatsFor(model, e) : 0;
      if (vs.lens === "week" && vs.subject?.kind !== "room") return `${room?.name ?? ""} · ${seated(e.a)}/${cap}`;
      return e.a.size ? `${seated(e.a)}/${cap}${model?.exam ? ` ${lang === "tr" ? "sınav" : "exam"}` : ""}` : `—/${cap}`;
    },
    [model, vs.lens, vs.subject, lang],
  );
  const ariaFor = useCallback(
    (e: CalEvent) => {
      const room = model?.roomById.get(e.room);
      const parts = [e.a.label, e.a.prog && e.a.year ? `${e.a.prog} ${e.a.year}${lang === "tr" ? ". sınıf" : ""}` : e.a.prog, room?.name, `${dayName(e.day, locale)} ${spanText(e.sp, e.ep)}`, e.a.size ? `${seated(e.a)} ${lang === "tr" ? "öğrenci" : "students"}` : null, room ? `${seatsFor(model as CalendarModel, e)} ${lang === "tr" ? "koltuk" : "seats"}` : null, e.a.locked ? t("calendar.state.locked").toLocaleLowerCase(locale) : null, model && !model.exam && closedDay(model, week, e.day) && !(meetingMask(model, e) & mask) ? t("closedDays.classOff", { name: holidayLine(closedDay(model, week, e.day)?.name, t) }) : null, e.conflict ? `${t("calendar.state.conflict").toLocaleLowerCase(locale)}: ${reasonText(e.a.reasons.find(isConflictReason) ?? "", lang, (id) => model?.eventByAid.get(id)?.[0]?.a.label)}` : null, selection.has(e.a.id) ? t("calendar.state.selected") : null];
      return parts.filter(Boolean).join(", ");
    },
    [model, lang, locale, t, selection, week, mask],
  );

  const gridColumnsBoard = useMemo<GridColumn[]>(() => rooms.map((r) => ({ key: `r${r.id}`, room: r.id, day, label: r.name, sub: t(model?.exam ? "cizelge.colSeatsExam" : "cizelge.colSeats", { cap: r.capacity, exam: r.exam_capacity }), ariaLabel: t("cizelge.roomAria", { room: r.name, cap: r.capacity, exam: r.exam_capacity }), building: r.building, tag: r.tags.includes("TIP") ? "TIP" : r.tags.includes("PC") ? "PC" : undefined, closed: !!model && !!closedDay(model, week, day) })), [rooms, day, week, model, t]);
  const boardIndex = useMemo(() => new Map(rooms.map((r, i) => [r.id, i])), [rooms]);

  const subjectFilter = subjectKeep(vs.subject);
  const weekLensEvents = useMemo(() => {
    if (!subjectFilter) return [];
    const seen = new Set<number>();
    return weekEvents.filter((e) => {
      if (!subjectFilter(e)) return false;
      if (vs.subject?.kind === "room") return true;
      if (seen.has(e.a.id)) return false;
      seen.add(e.a.id);
      return true;
    });
  }, [weekEvents, subjectFilter, vs.subject]);
  const weekDays = useMemo(() => [1, 2, 3, 4, 5, 6, 7].filter((d) => d <= 5 || weekLensEvents.some((e) => e.day === d)), [weekLensEvents]);
  const subjectRoom = vs.subject?.kind === "room" ? Number(vs.subject.id) : null;
  const gridColumnsWeek = useMemo<GridColumn[]>(() => weekDays.map((d) => {
    const holiday = model ? closedDay(model, week, d) : null;
    return { key: `d${d}`, room: subjectRoom, day: d, label: `${dayName(d, locale, "short")} ${dates[d - 1]?.slice(8) ?? ""}`, sub: holiday ? holidayName(holiday.name, t) : undefined, ariaLabel: `${dayName(d, locale)} ${dates[d - 1] ?? ""}${holiday ? `, ${holidayLine(holiday.name, t)}` : ""}`, today: dates[d - 1] === now.iso, closed: !!holiday };
  }), [weekDays, subjectRoom, locale, dates, now.iso, model, week, t]);
  const dayIndex = useMemo(() => new Map(weekDays.map((d, i) => [d, i])), [weekDays]);

  const termLong = useMemo(() => (model ? termLongBlocks(model, day).filter((b) => roomSet.has(b.room)) : []), [model, day, roomSet]);
  const boardHeader = useMemo(() => {
    if (!model) return null;
    const bands: { b: string; start: number; count: number }[] = [];
    // a capacity order mixes buildings: one band per room would only repeat the letter
    if (roomSort === "code-asc" || roomSort === "code-desc") rooms.forEach((r, i) => {
      const last = bands[bands.length - 1];
      if (last && last.b === r.building) last.count++;
      else bands.push({ b: r.building, start: i, count: 1 });
    });
    const colW = ROOM_COL[vs.density];
    const summary = new Map<string, { label: string; rooms: string[]; sp: number; ep: number }>();
    for (const b of termLong) {
      const k = `${b.label}:${b.sp}:${b.ep}`;
      const x = summary.get(k) ?? { label: b.label, rooms: [], sp: b.sp, ep: b.ep };
      x.rooms.push(model.roomById.get(b.room)?.name ?? "");
      summary.set(k, x);
    }
    return (
      <>
        {bands.map((band) => (
          <div key={`${band.b}${band.start}`} className="absolute top-0 flex h-6 items-center px-2 type-caption font-semibold text-label-2" style={{ left: 56 + band.start * colW, width: band.count * colW, boxShadow: "inset 1px 0 0 var(--cal-line-strong)" }}>
            <span className="sticky left-16 truncate">{t("calendar.buildingBand", { b: band.b, n: band.count })}</span>
          </div>
        ))}
        <div className="absolute flex items-center gap-3 overflow-hidden px-2 type-caption text-label-2" style={{ top: BAND_H, left: 56, height: ALLDAY_H, right: 0 }}>
          <span className="sticky left-14 shrink-0 font-semibold">{t("calendar.allDay")}</span>
          {[...summary.values()].slice(0, 3).map((s) => (
            <span key={`${s.label}${s.sp}`} className="truncate">
              {s.label} · {s.rooms.length > 2 ? `${s.rooms[0]}–${s.rooms[s.rooms.length - 1]}` : s.rooms.join(", ")} · P{s.sp}–P{s.ep} · {t("calendar.termLong")}
            </span>
          ))}
          {summary.size > 3 ? <span className="shrink-0">+{summary.size - 3}</span> : null}
          {closedDay(model, week, day) ? <span className="font-semibold" data-testid="board-holiday">{holidayName(closedDay(model, week, day)?.name, t)}</span> : null}
        </div>
      </>
    );
  }, [model, rooms, vs.density, termLong, t, week, day, roomSort]);

  const pendingList = pending && model
    ? [{ ev: pending.ev, col: vs.lens === "week" ? (dayIndex.get(pending.target.day) ?? -1) : (boardIndex.get(pending.target.room) ?? -1), sp: pending.target.sp, ep: pending.target.ep }].filter((x) => x.col >= 0)
    : [];

  const subjectTitle = useMemo(() => {
    if (!model || !vs.subject) return null;
    const s = vs.subject;
    if (s.kind === "room") {
      const r = model.roomById.get(Number(s.id));
      return r ? t("cizelge.roomHeader", { room: r.name, cap: r.capacity, exam: r.exam_capacity }) + (r.tags.length ? ` · ${r.tags.join(" ")}` : "") : null;
    }
    const { any: e, n } = subjectWeek(model, week, subjectKeep(s) ?? (() => false));
    if (s.kind === "instructor") {
      const i = e ? e.a.instr_ids.indexOf(Number(s.id)) : -1;
      return e ? t("calendar.subject.instructorHeader", { name: e.a.instr[i] ?? "", n }) : null;
    }
    if (s.kind === "cohort") {
      return e ? t("calendar.subject.cohortHeader", { name: t("calendar.subject.cohortLabel", { program: e.a.prog ?? "", year: e.a.year ?? "" }), n }) : null;
    }
    return e?.a.label ?? null;
  }, [model, vs.subject, week, t]);
  // .ics of the subject (room / instructor / cohort) across the run's weeks, built from the loaded index
  const exportIcs = useCallback(() => {
    const keep = subjectKeep(vs.subject);
    if (!model || !keep) return;
    const text = buildIcs(model, keep, { title: subjectTitle ?? "SmartSched", stamp: icsNow() });
    const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `smartsched-${vs.subject?.kind ?? "subject"}-${vs.subject?.id ?? ""}.ics`.replace(/[^\w.-]+/g, "_");
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [model, vs.subject, subjectTitle]);

  const renderLens = () => {
    if (!model) return null;
    const rowH = rowHeightFor(vs.zoom);
    const ghostList = compare && ghosts ? (compare.ghosts.get(week) ?? []) : [];
    if (vs.lens === "board" && vs.board === "strip")
      return <BoardStrip model={model} rooms={rooms} events={weekEvents.filter((e) => roomSet.has(e.room))} blocks={blocksOf(model, week).filter((b) => roomSet.has(b.room))} slotW={STRIP_SLOT_STEPS[vs.zoom - 1]} rowH={vs.density === "compact" ? 24 : 32} heat={heat} week={week} dates={dates} selection={selection} onSelect={onSelect} onOpen={onOpen} onPickDay={(d) => update({ board: "day", day: d })} onPickRoom={(id) => update({ lens: "week", subject: { kind: "room", id: String(id) } })} todayDay={isTodayWeek ? (todayPos?.day ?? null) : null} ariaFor={ariaFor} />;
    if (vs.lens === "board") {
      const evs = weekEvents.filter((e) => e.day === day && roomSet.has(e.room));
      return (
        <TimeGrid
          ref={gridRef}
          model={model}
          mask={mask}
          columns={gridColumnsBoard}
          colW={ROOM_COL[vs.density]}
          rowH={rowH}
          events={evs}
          colOf={(e) => boardIndex.get(e.room) ?? -1}
          blocks={blocksOf(model, week, day).filter((b) => roomSet.has(b.room))}
          blockCol={(b) => boardIndex.get(b.room) ?? -1}
          bookings={bookingsOf(model, week, day).filter((b) => roomSet.has(b.room))}
          bookingCol={(b) => boardIndex.get(b.room) ?? -1}
          ghosts={ghostList.filter((g) => g.day === day)}
          ghostCol={(g) => boardIndex.get(g.room) ?? -1}
          movedAids={compare?.movedAids}
          selection={selection}
          onSelect={onSelect}
          onSelectMany={onSelectMany}
          onOpen={onOpen}
          onMove={onMove}
          onCreate={onCreate}
          onResize={onResize}
          onZoom={(d) => zoomBy(d)}
          onAnnounce={setAnnounce}
          onMenu={openMenu}
          readOnly={readOnly}
          nowMin={isTodayWeek && todayPos?.day === day ? now.minutes : null}
          nowCols={isTodayWeek && todayPos?.day === day ? rooms.map((_, i) => i) : []}
          gridLabel={t("calendar.gridLabel", { day: dayName(day, locale), week })}
          header={boardHeader}
          headerH={BAND_H + ALLDAY_H + ROOM_HEADER_H}
          pending={pendingList}
          focusAid={vs.sel}
          line2={chipLine2}
          ariaFor={ariaFor}
          emptyHint={evs.length === 0 && activeFilterCount(filters) > 0 ? <FilteredEmpty onClear={() => setFilters(EMPTY_FILTERS)} /> : null}
        />
      );
    }
    if (vs.lens === "week") {
      if (!vs.subject) return <EmptyState className="px-6" title={t("calendar.subject.placeholder")} description={t("calendar.empty.pickSubject")} size="sm" />;
      const room = subjectRoom;
      const blocks = room !== null ? blocksOf(model, week).filter((b) => b.room === room) : [];
      const bks = room !== null ? bookingsOf(model, week).filter((b) => b.room === room) : [];
      return (
        <TimeGrid
          ref={gridRef}
          model={model}
          mask={mask}
          columns={gridColumnsWeek}
          colW={Math.max(ROOM_COL[vs.density], 132)}
          rowH={rowH}
          events={weekLensEvents}
          colOf={(e) => dayIndex.get(e.day) ?? -1}
          blocks={blocks}
          blockCol={(b) => dayIndex.get(b.day) ?? -1}
          bookings={bks}
          bookingCol={(b) => dayIndex.get(b.day) ?? -1}
          ghosts={ghostList.filter((g) => (room === null ? false : g.room === room))}
          ghostCol={(g) => dayIndex.get(g.day) ?? -1}
          movedAids={compare?.movedAids}
          selection={selection}
          onSelect={onSelect}
          onSelectMany={onSelectMany}
          onOpen={onOpen}
          onMove={onMove}
          onCreate={onCreate}
          onResize={onResize}
          onZoom={(d) => zoomBy(d)}
          onAnnounce={setAnnounce}
          onMenu={openMenu}
          readOnly={readOnly}
          nowMin={isTodayWeek ? now.minutes : null}
          nowCols={isTodayWeek && todayPos ? [dayIndex.get(todayPos.day) ?? -1].filter((x) => x >= 0) : []}
          gridLabel={t("calendar.weekGridLabel", { subject: subjectTitle ?? "", week })}
          headerH={ROOM_HEADER_H}
          pending={pendingList}
          focusAid={vs.sel}
          line2={chipLine2}
          ariaFor={ariaFor}
          emptyHint={weekLensEvents.length === 0 ? <div className="absolute top-24 left-20 max-w-sm"><EmptyState size="sm" title={t("calendar.empty.subject", { subject: subjectTitle ?? "" })} description={t("calendar.empty.subjectHint")} /></div> : null}
        />
      );
    }
    if (vs.lens === "day") {
      const evs = weekEvents.filter((e) => e.day === day && roomSet.has(e.room));
      const cur = todayPos?.day === day ? (periodAtMinute(now.minutes) ?? 0) : 0;
      const busyNow = new Set(evs.filter((e) => e.sp <= cur && cur <= e.ep).map((e) => e.room));
      const list = filters.freeNow ? [...rooms].sort((a, b) => Number(busyNow.has(a.id)) - Number(busyNow.has(b.id))) : rooms;
      return <DayTimeline model={model} rooms={list} day={day} mask={mask} pxPerMin={MINUTE_PX_STEPS[vs.zoom - 1]} events={evs} blocks={blocksOf(model, week, day).filter((b) => roomSet.has(b.room))} bookings={bookingsOf(model, week, day).filter((b) => roomSet.has(b.room))} nowMin={now.minutes} isToday={isTodayWeek && todayPos?.day === day} selection={selection} readOnly={readOnly} onSelect={onSelect} onOpen={onOpen} onMove={onMove} onCreate={onCreate} onMenu={openMenu} onAnnounce={setAnnounce} ariaFor={ariaFor} label={t("calendar.timelineLabel", { day: dayName(day, locale) })} />;
    }
    if (vs.lens === "month") return <MonthHeat model={model} heat={heat} metric={metric} onMetric={setMetric} unplacedByDay={unplacedByDay} todayIso={now.iso} onPick={(w, d) => update({ lens: "board", board: "day", week: w, day: d })} compareOn={!!compare} month={monthValue} onMonth={setMonth} />;
    if (vs.lens === "term") return <TermHeat model={model} heat={heat} metric={metric} onMetric={setMetric} unplacedByDay={unplacedByDay} todayIso={now.iso} onPick={(w, d) => update({ lens: "board", board: "day", week: w, day: d })} compareOn={!!compare} brush={brush} onBrush={setBrush} currentWeek={week} />;
    const evs = subjectFilter ? weekEvents.filter(subjectFilter) : weekEvents.filter((e) => roomSet.has(e.room));
    return <AgendaLens model={model} events={evs} days={[1, 2, 3, 4, 5, 6, 7]} dates={dates} todayIso={now.iso} nowMin={now.minutes} selection={selection} onOpen={onOpen} onSelect={onSelect} emptyLabel={t("calendar.empty.filtered")} />;
  };


  // ------------------------------------------------------------------ states
  if (data.forbidden) {
    return (
      <div ref={rootRef} className={cn("cal-canvas flex items-start p-8", className)} style={{ height: embedded ? undefined : fill }}>
        <TimetableNoAccess />
      </div>
    );
  }
  if (data.noRun) {
    return (
      <div ref={rootRef} className={cn("cal-canvas flex items-start p-8", className)} style={{ height: embedded ? undefined : fill }}>
        <EmptyState title={t("calendar.empty.noRun")} actions={<><Button onClick={() => router.push("/generate")}>{t("calendar.empty.generate")}</Button><Button variant="outline" onClick={() => router.push("/import")}>{t("calendar.empty.import")}</Button></>} />
      </div>
    );
  }
  // the filters sidebar: docked (wide), an overlay (desktop below 1600) or a sheet (phone, round-2 T-R2-28)
  const sidebar = (className: string, compact = false, style?: React.CSSProperties) =>
    model && runId !== null && !embedded ? (
      <CalendarSidebar
        ref={searchRef}
        className={className}
        style={style}
        compact={compact}
        model={model}
        term={data.term}
        run={data.run}
        onClose={!wide ? () => setSidebarOpen(false) : undefined}
        onSearchEnter={() => {
          if (compact) {
            // phone (round-3 R1-S-26): close the sheet and land on the first matching chip of the day list, or say why
            // the list is empty
            const n = eventsOf(model, liveWeek, liveDay).filter(phoneKeep).length;
            setSidebarOpen(false);
            if (n === 0) setAnnounce(t("calendar.empty.filtered"));
            else setTimeout(() => document.querySelector<HTMLElement>('[data-testid="calendar-mobile"] [data-testid="calendar-event"]')?.focus(), 360);
            return;
          }
          // Enter in the search focuses the first match on the board (round-1 R1-S-26). Round-3 #68: the match is
          // decided on the model, not the DOM - the day board shows one day and virtualises its room columns, so the
          // class present that week was "not found"; the board switches to its day, scrolls to it, then focuses it
          const target = searchTarget(weekEvents.filter((e) => roomSet.has(e.room)), day);
          if (!target) {
            setAnnounce(t("calendar.empty.filtered"));
            return;
          }
          const dayView = vs.lens === "month" || vs.lens === "term" || vs.lens === "day" || (vs.lens === "board" && vs.board === "day");
          const switchDay = dayView && target.day !== day;
          if (vs.lens === "month" || vs.lens === "term") update({ lens: "board", board: "day", day: target.day, sel: target.a.id });
          else update({ sel: target.a.id, ...(switchDay ? { day: target.day } : {}) });
          gridRef.current?.scrollToEvent(target.a.id);
          let tries = 0;
          const land = () => {
            const chip = document.querySelector<HTMLElement>(`[data-testid="calendar-event"][data-assignment-id="${target.a.id}"]`) ?? document.querySelector<HTMLElement>('[data-testid="calendar-event"]');
            if (chip) chip.focus();
            else if (++tries < 8) requestAnimationFrame(land);
            else setAnnounce(t("calendar.empty.filtered"));
          };
          requestAnimationFrame(land);
        }}
        runs={data.runs}
        runId={runId}
        onRun={(id) => {
          update({ run: id, sel: null });
          setSelection(new Set());
        }}
        week={liveWeek}
        day={liveDay}
        onPickDate={(w, d) => update({ week: w, day: d, ...(vs.lens === "month" || vs.lens === "term" ? { lens: "board" as Lens, board: "day" as const } : {}) })}
        heat={heat}
        todayIso={now.iso}
        filters={filters}
        onFilters={setFilters}
        counts={counts}
        compare={vs.compare}
        onCompare={(id) => update({ compare: id })}
        ghosts={ghosts}
        onGhosts={setGhosts}
      />
    ) : null;
  // keyboard: the shell's top bar and sub-navigation put ~30 Tab stops before the calendar (R1-M-32 / T-R2-28); the
  // link is portalled right after the shell's "İçeriğe atla", so it is the second Tab stop from the page start
  const skipLink = (
    <BareButton
      className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-tint focus:px-3 focus:py-2 focus:type-callout focus:font-medium focus:text-tint-foreground focus:shadow-elev-3"
      data-testid="skip-to-grid"
      onClick={() => {
        const target = document.querySelector<HTMLElement>('[data-testid="time-grid"],[data-testid="day-timeline"],[data-testid="calendar-mobile"],[data-testid="agenda"]') ?? document.querySelector<HTMLElement>('[data-testid="calendar-event"]') ?? document.getElementById("calendar-title");
        target?.focus();
      }}
    >
      {t("calendar.skipToGrid")}
    </BareButton>
  );
  // a week the run says nothing about: outside a WEEK run, or without a sheet on the imported board (#191)
  const coverage =
    model && runWeeks.length > 0 && !runWeeks.includes(liveWeek) ? (
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-fill-3 px-3 py-2 type-callout" role="status" data-testid="week-coverage">
        {model.index.run.horizon === "WEEK" ? t("calendar.empty.outsideRun", { weeks: runWeeks.join(", ") }) : t("calendar.empty.noSheet", { n: liveWeek, weeks: weekRanges(runWeeks) })}
        <Button size="xs" variant="secondary" className="pointer-coarse:min-h-11" onClick={() => setWeek(runWeeks[0])}>{t("calendar.empty.goToRunWeek", { n: runWeeks[0] })}</Button>
      </div>
    ) : null;

  // the shown day is a holiday: its name, and what that means for the classes still on the board
  const holidayHere = model ? closedDay(model, liveWeek, liveDay) : null;

  if (mobile && !embedded && model) {
    return (
      <>
        {/* round-3 #69: one collapsed line above the phone board, the board itself stays in the first viewport */}
        <BrokenRulesBanner runId={runId} className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-status-infeasible px-3 py-1.5 type-callout text-status-infeasible-fg" compact />
        <ConflictBanner className="mb-3" />
        <MobileCalendar notice={coverage || holidayHere ? <div className="flex flex-col gap-2">{coverage}{holidayHere ? <HolidayNote name={holidayHere.name} /> : null}</div> : null} model={model} week={liveWeek} day={liveDay} dates={liveDates} onDay={(d) => update({ day: d })} onWeek={setWeek} heat={heat} now={now} selection={selection} onSelect={onSelect} subject={vs.subject} onSubject={(s) => update({ subject: s })} runId={runId} termId={data.term?.id ?? null} actions={actions} readOnly={readOnly} canForce={isAdmin} lens={vs.lens} onLens={setLens} onOpenFilters={runId !== null ? () => setSidebarOpen(true) : undefined} keep={phoneKeep} filterCount={activeFilterCount(filters)} unplacedByDay={unplacedByDay} />
        {/* round-3 R3-M-05: the filters as a full-width bottom sheet with 44 px rows, a 16 px search and a sticky
            "show" action (MOBILE M-04 / M-02 / M-03 / M-05), not the desktop sidebar in a 293 px side panel */}
        <Sheet open={sidebarOpen} onOpenChange={(o) => setSidebarOpen(o)}>
          <SheetContent side="bottom" className="flex max-h-[88dvh] flex-col p-0" showCloseButton={false} data-testid="filters-sheet">
            <SheetTitle className="sr-only">{t("calendar.sidebar.label")}</SheetTitle>
            {sidebar("min-h-0 w-full flex-1", true)}
            <div className="shrink-0 bg-(--mat-thick-solid) px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] hairline-t">
              <Button className="min-h-11 w-full" onClick={() => setSidebarOpen(false)} data-testid="filters-apply">
                {locale === "tr" ? `${eventsOf(model, liveWeek, liveDay).filter(phoneKeep).length} dersi göster` : `Show ${eventsOf(model, liveWeek, liveDay).filter(phoneKeep).length} classes`}
              </Button>
            </div>
          </SheetContent>
        </Sheet>
      </>
    );
  }

  const showScrubber = model && vs.lens !== "month" && vs.lens !== "term";
  const rangeStart = liveDates[0];
  const rangeEnd = liveDates[6];
  const title = vs.lens === "month"
    ? new Intl.DateTimeFormat(intlLocale(locale), { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${monthValue}-01T00:00:00Z`))
    : vs.lens === "term"
      ? (data.term?.name ?? "")
      : rangeStart && rangeEnd
        ? rangeTitle(rangeStart, rangeEnd, locale)
        : t("calendar.nav.weekTitle", { n: liveWeek, type: "" });
  const weekType = t(`calendar.weekType.${weekTypeKey(liveWeekInfo?.kind ?? "LECTURE")}`);
  const dayLens = (vs.lens === "board" && vs.board === "day") || vs.lens === "day";
  const selected = selectedEvents.length === 1 ? selectedEvents[0] : null;
  const inspectorVisible = inspectorOpen && selectedEvents.length > 0 && !embedded;
  const docked = wide;

  return (
    <div ref={rootRef} className={cn("relative flex min-h-0 gap-2", className)} style={{ height: embedded ? undefined : fill }} data-testid="calendar">
      {!embedded && model ? (skipSlot ? createPortal(skipLink, skipSlot) : skipLink) : null}
      {sidebarOpen ? sidebar(cn("w-[272px] shrink-0", !wide && "absolute bottom-0 left-0 z-40 shadow-elev-3"), false, !wide ? { top: overlayTop } : undefined) : null}

      <section className="cal-canvas relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl" aria-label={t("calendar.lens.label")} onScrollCapture={(e) => {
        const top = (e.target as HTMLElement).scrollTop ?? 0;
        const next = top > 24;
        if (next !== condensed) setCondensed(next);
      }}>
        <div className="px-3 pt-3">
          <BrokenRulesBanner runId={runId} />
          {embedded ? null : <ConflictBanner className="mb-3" />}
          {model ? (
            <CapsuleToolbar
              model={model}
              lens={vs.lens}
              onLens={setLens}
              board={vs.board}
              onBoard={(b) => update({ board: b })}
              weekLabel={t("calendar.nav.weekTitle", { n: liveWeek, type: "" }).replace(/ · $/, "")}
              weeks={model.index.weeks}
              week={liveWeek}
              onWeek={setWeek}
              onPrev={() => step(-1)}
              onNext={() => step(1)}
              onToday={goToday}
              onToggleSidebar={() => setSidebarOpen((v) => !v)}
              sidebarOpen={sidebarOpen}
              subject={vs.subject}
              onSubject={(s) => update({ subject: s, ...(s && vs.lens !== "agenda" ? { lens: "week" as Lens } : {}) })}
              conflicts={counts.conflicts}
              warnings={counts.warnings}
              onIssues={() => setFilters((f) => ({ ...f, status: f.status.includes("conflict") ? [] : ["conflict"] }))}
              canUndo={canUndo}
              canRedo={canRedo}
              onUndo={() => void actions.undo()}
              onRedo={() => void actions.redo()}
              density={vs.density}
              onDensity={(d: Density) => update({ density: d })}
              runs={data.runs}
              compare={vs.compare}
              onCompare={(id) => update({ compare: id })}
              onExport={(scope) => void exportRun(scope)}
              exporting={exporting}
              onShortcuts={() => setShortcuts(true)}
              onSearch={() => {
                setSidebarOpen(true);
                requestAnimationFrame(() => searchRef.current?.focus());
              }}
              condensed={condensed}
              readOnly={readOnly}
            />
          ) : null}
        </div>
        <div className="flex flex-wrap items-end gap-x-3 gap-y-1 px-4 pt-2 pb-2">
          <h1 id="calendar-title" tabIndex={-1} className="type-title-2 capitalize outline-hidden" data-testid="calendar-title">{title}</h1>
          {vs.lens !== "month" && vs.lens !== "term" ? (
            <p className="pb-0.5 type-callout text-label-2">
              {t("calendar.nav.weekTitle", { n: liveWeek, type: weekType })}
              {vs.lens === "week" && subjectTitle ? ` · ${subjectTitle}` : ""}
            </p>
          ) : null}
          {vs.subject && model && vs.lens !== "month" && vs.lens !== "term" ? (
            <Button size="xs" variant="ghost" onClick={exportIcs} data-testid="export-ics" title={t("calendar.exportIcsHint")}>
              <CalendarArrowDown aria-hidden /> {t("calendar.exportIcs")}
            </Button>
          ) : null}
          {compare && vs.compare ? (
            <p className="pb-0.5 type-footnote text-label-2" role="status">
              {t("calendar.compare.summary", { run: vs.compare, m: n(compare.moved), a: n(compare.onlyA), r: n(compare.onlyB) })}
              <Button size="xs" variant="ghost" onClick={() => update({ compare: null })}>{t("calendar.compare.close")}</Button>
            </p>
          ) : null}
          {model && (vs.lens === "board" || vs.lens === "day") ? (
            <label className="ml-auto flex items-center gap-1.5 type-footnote text-label-2">
              <span>{t("cizelge.roomSort.label")}</span>
              <NativeSelect size="sm" className="w-auto" value={roomSort} onChange={(e) => isRoomSort(e.target.value) && setRoomSort(e.target.value)} data-testid="room-sort">
                {ROOM_SORTS.map((v) => <option key={v} value={v}>{t(ROOM_SORT_LABEL[v])}</option>)}
              </NativeSelect>
            </label>
          ) : null}
          {dayLens && model ? (
            <div>
              <SegmentedControl size="sm" aria-label={t("calendar.lens.day")} options={[1, 2, 3, 4, 5, 6, 7].map((d) => ({ value: String(d), label: `${dayName(d, locale, "short")} ${liveDates[d - 1]?.slice(8) ?? ""}` }))} value={String(liveDay)} onValueChange={(v) => update({ day: Number(v) })} />
            </div>
          ) : null}
          {vs.lens === "day" ? (
            <label className="flex items-center gap-1.5 pb-0.5 type-footnote"><input type="checkbox" checked={filters.freeNow} onChange={(e) => setFilters((f) => ({ ...f, freeNow: e.target.checked }))} className="accent-(--accent)" />{t("calendar.freeNow")}</label>
          ) : null}
        </div>
        {coverage ? <div className="mx-4 mb-2">{coverage}</div> : null}
        {dayLens && holidayHere ? <div className="mx-4 mb-2"><HolidayNote name={holidayHere.name} /></div> : null}
        <div className="relative min-h-0 flex-1" {...menuHandlers} aria-busy={stale || undefined} data-stale={stale ? "" : undefined} data-testid="calendar-canvas">
          {data.loading && !model ? (
            <p className="flex h-full items-start gap-2 px-6 py-6 type-callout text-label-2" role="status"><BusyGlyph className="size-3.5 text-label-2" />{t("calendar.loading")}</p>
          ) : data.error && !model ? (
            <div className="px-6 py-6"><p className="mb-2 type-callout">{t("calendar.error")}</p><Button size="sm" variant="secondary" onClick={data.refetch}>{t("calendar.retry")}</Button></div>
          ) : model ? (
            <motion.div
              key={`${vs.lens}-${vs.board}`}
              className="absolute inset-0"
              initial={reduce ? false : { x: 8 * travel.lensDir }}
              animate={{ x: 0 }}
              transition={springs.smooth}
            >
              <motion.div key={`w${week}-${day}`} className="absolute inset-0" initial={reduce || weekDir === 0 ? false : { x: 12 * weekDir }} animate={{ x: 0 }} transition={springs.smooth}>
                {renderLens()}
              </motion.div>
              {/* veil on top fades out instead of fading the lens (keeps the glass headers' blur, backdrop-root rule) */}
              {!reduce ? (
                <motion.div key={`veil-${vs.lens}-${week}-${day}`} aria-hidden className="cal-canvas pointer-events-none absolute inset-0 z-30" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={tween.fadeIn} />
              ) : null}
              <StaleVeil stale={stale} />
            </motion.div>
          ) : null}
          {zoomBadge !== null ? <span role="status" className="glass-thick absolute top-3 right-3 z-40 rounded-full px-3 py-1 type-footnote font-medium">{t("calendar.zoom", { n: zoomBadge })}</span> : null}
        </div>
        {showScrubber && model ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex justify-center">
            <WeekScrubberLazy model={model} week={liveWeek} heat={heat} onWeek={setWeek} onToday={goToday} todayWeek={todayPos?.week ?? null} runWeeks={runWeeks} />
          </div>
        ) : null}
      </section>

      {inspectorVisible && model ? (
        <div className={cn("flex min-h-0 w-[360px] shrink-0 flex-col", !docked && "absolute inset-y-0 right-0 z-40")}>
          {selected ? (
            <ClassInspector
              surface="calendar"
              className="h-full"
              termId={model.index.run.term_id}
              runId={runId}
              kind={model.exam ? "exams" : "meetings"}
              assignment={selected.a}
              rooms={roomsFor(model, selected)}
              roomName={(id) => model.roomById.get(id)?.name ?? `#${id}`}
              roomCap={(ids) => ids.reduce((s, id) => s + roomCap(model, model.roomById.get(id)), 0)}
              roomSeats={(ids) => roomSeats(model, ids)}
              labelOf={(id) => model.eventByAid.get(id)?.[0]?.a.label}
              allWeeks={model.weeks.filter((w) => w <= 16)}
              readOnly={readOnly}
              onClose={() => {
                // the close button leaves with the inspector: focus returns to the class it showed (T4)
                const aid = selected?.a.id;
                setInspectorOpen(false);
                setSelection(new Set());
                update({ sel: null });
                focusClassChip(aid);
              }}
              onMove={() => setMoveFor(selected)}
              onLock={(locked) => actions.lock([selected.a.id], locked, selected.a.label)}
              explainSignal={explainSignal}
            />
          ) : (
            <SelectionSummary
              className="h-fit"
              count={selectedEvents.length}
              students={selectedEvents.reduce((s, e) => s + e.a.size, 0)}
              buildings={new Set(selectedEvents.map((e) => model.roomById.get(e.room)?.building)).size}
              onLock={readOnly ? undefined : () => void actions.lock(selectedEvents.map((e) => e.a.id), true, selectedEvents[0].a.label)}
              onUnlock={readOnly ? undefined : () => void actions.lock(selectedEvents.map((e) => e.a.id), false, selectedEvents[0].a.label)}
              onClear={() => setSelection(new Set())}
            />
          )}
        </div>
      ) : null}

      {model ? (
        <>
          <EventMenu
            menu={menu}
            onClose={closeMenu}
            selected={selectedEvents}
            runId={runId}
            readOnly={readOnly}
            onDetails={(ev) => onSelect(ev.a.id, "replace")}
            onWhy={(ev) => {
              onSelect(ev.a.id, "replace");
              setExplainSignal((x) => x + 1);
            }}
            onMove={setMoveFor}
            onLock={(evs, locked) => void actions.lock(evs.map((e) => e.a.id), locked, evs[0].a.label)}
            onSubject={(kind, id) => update({ lens: "week", subject: { kind, id: String(id) } })}
          />
          <MovePopover
            model={model}
            pending={pending}
            week={week}
            onCancel={() => setPending(null)}
            onSave={(scope) => {
              const p = pending;
              setPending(null);
              if (p) void commit(p.ev, p.target, scope, p.extra);
            }}
          />
          <MoveDialog
            model={model}
            ev={moveFor}
            week={week}
            open={moveFor !== null}
            canForce={isAdmin}
            initialTarget={moveTarget}
            onOpenChange={(o) => {
              if (!o) {
                setMoveFor(null);
                setMoveTarget(null);
              }
            }}
            onConfirm={(target, scope, forceReason) => (moveFor ? commit(moveFor, target, scope, [], forceReason) : Promise.resolve(false))}
          />
          <QuickCreate model={model} req={createReq} week={week} onClose={() => setCreateReq(null)} onMoveHere={async (aid, target) => {
            const ev = model.eventByAid.get(aid)?.[0];
            if (!ev) return false;
            const c = checkMove(model, ev, { ...target, open: true });
            if (!c.ok) {
              toast.error(t("calendar.move.cannot", { reason: c.hard[0]?.text[lang] ?? "" }));
              return false;
            }
            return commit(ev, target, { scope: "all", week });
          }} />
        </>
      ) : null}
      <ShortcutsSheet open={shortcuts} onOpenChange={setShortcuts} />
      <ForceReasonHost />
      <p className="sr-only" aria-live="polite" data-testid="calendar-live">{announce}</p>
    </div>
  );
}

function FilteredEmpty({ onClear }: { onClear: () => void }) {
  const { t } = useI18n();
  return (
    <div className="absolute top-32 left-20 z-10 max-w-sm">
      <EmptyState size="sm" title={t("calendar.empty.filtered")} actions={<Button size="sm" variant="secondary" onClick={onClear}>{t("calendar.empty.clearFilters")}</Button>} />
    </div>
  );
}

function WeekScrubberLazy({ model, week, heat, onWeek, onToday, todayWeek, runWeeks }: { model: CalendarModel; week: number; heat: ReturnType<typeof computeHeat>; onWeek: (w: number) => void; onToday: () => void; todayWeek: number | null; runWeeks: readonly number[] }) {
  const weeks = model.index.weeks.filter((w) => w.start_date || w.index <= 16);
  return <WeekScrubber weeks={weeks} week={week} occupancy={(w) => weeklyMean(heat, w)} onWeek={onWeek} onToday={onToday} todayWeek={todayWeek} runWeeks={runWeeks} />;
}
