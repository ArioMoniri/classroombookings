"use client";
/**
 * /bookings — the CRBS booking grid on Liquid Glass, and the reservation panel around it. Chrome (toolbar,
 * tray, sheets) is glass; the grid and the free-slot list are opaque. State lives in the URL
 * (?display=day|room&date=&group=&room=&term=&lens=grid|free&scope=day|week) so a view can be shared; the
 * department lens is remembered per user.
 *
 * Reserve: a free cell (or a period in the "Free slots" lens) opens the booking sheet with room, date and
 * period; drag / Shift-click selects a span. Room names open the room details with "Other available rooms".
 */
import { CalendarSync, ChevronLeft, ChevronRight, CircleSlash, DoorOpen, Eye, Info, LayoutGrid, Layers, List, ListChecks, Printer, Search, SlidersHorizontal, Trash2, Wrench, X, Zap } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useBusyDelay } from "@/components/ui/busy-label";
import { Chip } from "@/components/ui/chip";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Toolbar, ToolbarButton, ToolbarLabel } from "@/components/ui/toolbar";
import { Skeleton } from "@/components/ui/skeleton";
import { crbs, crbsError, crbsKeys, useBookingContext, useBookingDates, useBookingGrid, useCrbsMe, useOrgPublic, type Grid, type GridQuery, type GridSlot } from "@/lib/api/crbs";
import { bookingCapabilities, hasPermission } from "@/lib/permissions";
import { useActiveTerm } from "@/components/shell/term-switcher";
import { useUiStore } from "@/stores/ui";
import { useI18n } from "@/lib/i18n/provider";
import { Alert, PageTitle, SelectField } from "@/components/admin/kit";
import { BookSheet, type BookTarget } from "./book-sheet";
import { ConflictBanner } from "@/components/conflicts/conflict-banner";
import { PolicyWhy } from "@/components/policies/policy-why";
import { useApprovalFirst, violationText } from "@/lib/api/booking-policies";
import { useMyRequests } from "@/lib/api/wave1";
import { useHydrated } from "@/lib/use-hydrated";
import { BookingDetailSheet } from "./booking-detail-sheet";
import { useDeepLinkedBooking } from "./deep-link";
import { BookingGrid, pickKind, reasonKey, SlotGlyph, TONE_CLASS, TONE_ICON } from "./booking-grid";
import { bookingErrorMessage } from "./booking-errors";
import { DatePicker } from "./date-picker";
import { groupStorageKey, isPastDay, isSelectable, mayBookStarted, rememberedGroup, restrictedRooms, slotKey, timetableMissing, type SlotTone } from "./grid-model";
import { MultiBookDialog } from "./multi-book-dialog";
import { GridRefused } from "./grid-refused";
import { beyondTerm, OutsideTermPicker, outsideTerm } from "./outside-term";
import { RoomInfoSheet, useNow, type RoomContext } from "./room-info-sheet";
import { buildingLabel } from "@/components/findroom/find-room-model";
import { todayIso } from "@/components/timetable/model/dates";
import { CalendarSyncPanel } from "./calendar-sync";
import { CancelManyDialog } from "./cancel-many-dialog";
import { DepartmentBar, useDepartmentLens } from "./department-lens";
import { FreeSlotsList, matchesElsewhere, type GroupMatch } from "./free-slots-list";
import { focusAfter } from "./focus-after";
import { holidayLine, holidayName } from "@/lib/holiday";
import { ClosedDayNextButton, ClosedDayNotice, closedDayInfo, closedLabel, hasEntries, holidayOf, isClosedDay } from "./closed-day";
import { addDays } from "./date-format";
import { blockedHours, freeSlotsByRoom } from "./reserve-model";
import { EntityIcon } from "@/components/admin/icons";
import { useBookingFormat, useProfileLanguage } from "./use-booking-format";
import { useIsCompact, useIsPhone } from "./use-is-phone";
import { TINT_ONLY_BELOW_LG, TINT_ONLY_OVER_CONTENT } from "@/components/shell/blur-budget";
import { cn } from "@/lib/utils";
import { applySlotDisplay, hiddenPeriodCount, openingView } from "./slot-display";
import { useShownGrid, useSlotDisplay } from "./use-slot-display";
import { SlotDisplaySheet } from "@/components/settings/slot-display";

type Display = "day" | "room";
type Lens = "grid" | "free";
type Scope = "day" | "week";
/** closed for everybody and all the time: no day of the shown week that a reader would miss */
const NOT_A_DAY = new Set(["closed_day", "date_range"]);

/**
 * ENH R3 #62: the toolbar for the person. Phones and tablets: one compact row and the filters sheet. Desktop bookers
 * (no planning.view): the week, the free cells and one primary action: Çizelge/Boş saatler, prev · date · next (Bugün in
 * the date popover) and one "Diğer" button that opens the same sheet (≤ 6 controls), with the block tabs above the grid
 * (#146). GLISSE-6: planners and administrators ("full") get the same row. They had five rows of controls (49) above the
 * first booking; by day / by room, the session, print, sync, multi-select, the department and the slot display are in the
 * sheet behind "Diğer", which counts what differs from the defaults.
 */
export type ToolbarMode = "compact" | "simple" | "full";
export function toolbarMode(planner: boolean, compact: boolean): ToolbarMode {
  if (compact) return "compact";
  return planner ? "full" : "simple";
}

/**
 * FLT R3 #61: every filter change is a `router.replace` (only another day pushes, #203), so a /bookings visit was one history entry and back after
 * "Göster" left for the previous page. Applying the sheet pushes one entry when the filters changed while it was open
 * (back returns to the unfiltered grid); an unchanged sheet pushes nothing.
 */
export function filtersApplyHistory(openedSearch: string, currentSearch: string): "push" | "none" {
  return openedSearch === currentSearch ? "none" : "push";
}

export function BookingsView() {
  const { t, locale } = useI18n();
  usePrintInLight();
  useProfileLanguage();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const qc = useQueryClient();
  const fmt = useBookingFormat();
  const ctx = useBookingContext();
  const me = useCrbsMe();
  const org = useOrgPublic();
  const caps = bookingCapabilities(me.data?.permissions);
  // PUT /settings needs planning.admin (app/api/deps.py Admin): only they get the slot display sheet
  const isAdmin = hasPermission(me.data?.permissions, "planning.admin");

  // W3-SLOT: the administrator's slot display (labels, density, hidden periods, default view) shapes every surface here
  const { display: slotDisplay, ready: slotReady } = useSlotDisplay();
  const onPhone = useIsPhone();
  const opening = openingView(slotDisplay, onPhone, ctx.data?.display.type);
  // "+N gizli saat": the hidden periods for this session (a display filter, never a permission)
  const [revealHidden, toggleHidden] = useReducer((v: boolean) => !v, false);
  const display = (params.get("display") as Display | null) ?? opening.display;
  const num = (k: string) => (params.get(k) ? Number(params.get(k)) : undefined);
  // one working term: once a planner has picked a term (the sidebar's switcher, or this page's session select, which
  // moves the sidebar with it), the grid opens that session when the link names none and it is bookable (the page
  // said 2026-BAHAR under a chosen 2026-GUZ). With nothing picked the server's current session stays the default.
  const planner = hasPermission(me.data?.permissions, "planning.view");
  // R1 #24: the last room group the user opened is remembered per user (like the department lens); a link with
  // ?group= still wins
  const uid = me.data?.id;
  const rememberedGroupId = useMemo(() => {
    if (!uid || typeof window === "undefined" || !ctx.data?.display.use_room_groups) return undefined;
    try {
      return rememberedGroup(window.localStorage.getItem(groupStorageKey(uid)), ctx.data.room_groups ?? []);
    } catch {
      return undefined;
    }
  }, [uid, ctx.data]);
  const rememberGroup = (v: string) => {
    if (!uid || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(groupStorageKey(uid), v);
    } catch {
      /* storage blocked: the choice lasts for this page */
    }
  };
  const picked = useUiStore((s) => s.termId);
  const shell = useActiveTerm({ enabled: planner && picked !== null });
  const shellSession = planner && picked !== null && shell.term && (ctx.data?.sessions ?? []).some((s) => s.id === shell.term?.id) ? shell.term.id : undefined;
  // R20 NAI-006: between two terms today has no grid. With no day in the link the page opens on the first day one can
  // book of the term it would show, as /reserve and /find-room do; the server's clock decides what today is
  const homeSession = ctx.data?.sessions.find((s) => s.id === ctx.data?.current_term_id);
  const clock = todayIso();
  const mayBeBetween = !!homeSession && !params.get("date") && (num("term") ?? shellSession ?? homeSession.id) === homeSession.id && (!homeSession.is_current || clock < homeSession.start || clock > homeSession.end);
  const openDates = useBookingDates({ term_id: homeSession?.id }, mayBeBetween);
  const between = mayBeBetween && openDates.data && (openDates.data.today < homeSession.start || openDates.data.today > homeSession.end) ? (openDates.data.next_open ?? null) : null;
  const query: GridQuery = { display, date: params.get("date") ?? between ?? undefined, term_id: num("term") ?? shellSession ?? (between ? homeSession?.id : undefined), room_group_id: num("group") ?? (display === "day" ? rememberedGroupId : undefined), room_id: num("room") };
  const grid = useBookingGrid(query, ctx.isSuccess && !me.isPending && !(planner && picked !== null && shell.isLoading) && !(mayBeBetween && openDates.isLoading));
  const g = useShownGrid(grid.data, slotDisplay, revealHidden);
  const hiddenCount = grid.data ? hiddenPeriodCount(grid.data.periods, slotDisplay) : 0;
  // the administrator made quick reserve the landing view: a bare /bookings opens it (links with parameters stay here)
  useEffect(() => {
    if (slotReady && opening.quick && params.toString() === "") router.replace("/reserve");
  }, [slotReady, opening.quick, params, router]);
  // T-R1-10: approval-first on for this viewer -> every free slot says "Talep et · Onay gerekir"
  const approvalFirst = useApprovalFirst(g?.rooms[0]?.id, g?.term.id);
  // T-R1-14: the own open requests of the free-slot list link to the request (booking id -> request id)
  const myRequests = useMyRequests(!!g && g.slots.some((s) => s.reason === "pending" && s.booking?.is_owner));
  const requestFor = useCallback((bookingId: number) => myRequests.data?.find((r) => r.bookings.some((b) => b.id === bookingId))?.id ?? null, [myRequests.data]);
  // motion audit T2: the previous grid stays while the next one loads (keepPreviousData). The date control shows
  // the requested day in the input frame, and after 120 ms the stale grid dims (opacity only, no travel)
  const pendingDate = grid.isPlaceholderData ? (query.date ?? null) : null;
  const stale = useBusyDelay(!!g && grid.isPlaceholderData, 120);
  const dates = useBookingDates({ term_id: g?.term.id }, !!g);
  const rooms = useQuery({ queryKey: ["crbs", "booking-rooms"], queryFn: () => crbs.bookings.rooms(), enabled: ctx.isSuccess, retry: false, staleTime: 60_000 });
  const roomIcons = useMemo(() => new Map((rooms.data ?? []).map((r) => [r.id, r.icon])), [rooms.data]);
  const highlight = num("highlight") ?? null;
  const [roomInfo, setRoomInfo] = useState<{ id: number; context: RoomContext } | null>(null);
  const phone = useIsPhone();
  const compact = useIsCompact();
  const [filtersOpen, setFiltersOpen] = useState(false);
  // #61: the URL when the sheet opened; "Göster" pushes one history entry when the filters changed meanwhile
  const openedSearch = useRef("");
  const lens: Lens = (params.get("lens") as Lens | null) ?? opening.lens;
  const baseScope: Scope = opening.scope;
  const scope: Scope = params.get("scope") === "week" ? "week" : params.get("scope") === "day" ? "day" : baseScope;
  const [displayOpen, setDisplayOpen] = useState(false);
  const [department, setDepartment, myDepartment] = useDepartmentLens();
  const [syncOpen, setSyncOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const now = useNow();
  const hydrated = useHydrated();

  const [multi, setMulti] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [book, setBook] = useState<BookTarget | null>(null);
  const [detail, setDetail] = useState<number | null>(null);
  // RF-11: an e-mail's ?booking=<id> or ?series=<id> (the series' earliest booking on the shown grid) opens its sheet
  const gridBookings = useMemo(() => (g ? g.slots.flatMap((s) => (s.booking ? [s.booking] : [])) : null), [g]);
  useDeepLinkedBooking(setDetail, gridBookings);
  const [info, setInfo] = useState<{ slot: GridSlot; grid: Grid } | null>(null);
  const [multiOpen, setMultiOpen] = useState(false);

  const setParams = useCallback(
    (patch: Record<string, string | number | null | undefined>, history: "replace" | "push" = "replace") => {
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === undefined || v === "") next.delete(k);
        else next.set(k, String(v));
      }
      router[history](`${pathname}?${next.toString()}`, { scroll: false });
    },
    [params, pathname, router],
  );

  const onActivate = useCallback(
    (slot: GridSlot) => {
      if (!g) return;
      if (multi) {
        if (!pickKind(slot)) {
          if (slot.status === "booked" && slot.booking) setDetail(slot.booking.id);
          return;
        }
        setSelected((prev) => {
          const next = new Set(prev);
          const k = slotKey(slot);
          if (next.has(k)) next.delete(k);
          else next.add(k);
          return next;
        });
        return;
      }
      if (slot.status === "booked" && slot.booking) setDetail(slot.booking.id);
      else if (isSelectable(slot)) setBook({ slot, grid: g });
      else setInfo({ slot, grid: g });
    },
    [g, multi],
  );

  const onSpan = useCallback((slots: GridSlot[]) => g && slots[0] && setBook({ slot: slots[0], grid: g, span: slots }), [g]);
  const openRoom = useCallback((id: number, context: RoomContext = {}) => setRoomInfo({ id, context: { termId: g?.term.id, date: g?.display === "day" ? g.date : undefined, ...context } }), [g]);
  // stable, so the memoised grid does not re-render when a sheet opens (motion audit T3)
  const onGridRoomInfo = useCallback((id: number) => openRoom(id), [openRoom]);
  const otherRooms = useCallback(
    (target: BookTarget) => {
      const span = target.span?.length ? target.span : [target.slot];
      const periods = span.map((s) => target.grid.periods.find((p) => p.id === s.period_id)).filter((p): p is NonNullable<typeof p> => !!p);
      setBook(null);
      openRoom(target.slot.room_id, { date: target.slot.date, periods, termId: target.grid.term.id });
    },
    [openRoom],
  );

  // #61 / #62 toolbar handlers
  // memoised: as a plain call between the hooks it made the React Compiler treat the state setters as reactive
  const mode = useMemo(() => toolbarMode(planner, compact), [planner, compact]);
  // the handlers below run on user events only and read the live URL from window.location: reading the `params` /
  // `pathname` hook values here made the React Compiler treat the setters as reactive (preserve-manual-memoization)
  const openFilters = () => {
    openedSearch.current = window.location.search.replace(/^\?/, "");
    setFiltersOpen(true);
  };
  const applyFilters = () => {
    setFiltersOpen(false);
    const current = window.location.search.replace(/^\?/, "");
    if (filtersApplyHistory(openedSearch.current, current) === "push") {
      const path = window.location.pathname;
      // native history (Next syncs the router): the entry below is the grid as it was, the top one the filtered grid
      window.history.replaceState(null, "", `${path}${openedSearch.current ? `?${openedSearch.current}` : ""}`);
      window.history.pushState(null, "", `${path}${current ? `?${current}` : ""}`);
    }
  };
  // R1 #24: the phone's free-slot list for a 480-row block gets a room search ("606" → C 606); #61: in the URL (?q=),
  // so back undoes it with the other filters (native replaceState per keystroke: no RSC round trip)
  const roomQuery = params.get("q") ?? "";
  const setRoomQuery = (v: string) => {
    const next = new URLSearchParams(window.location.search);
    if (v) next.set("q", v);
    else next.delete("q");
    window.history.replaceState(null, "", `${window.location.pathname}${next.size ? `?${next.toString()}` : ""}`);
  };

  const weekById = useMemo(() => new Map((dates.data?.weeks ?? []).map((w) => [w.id, w])), [dates.data]);
  const slotByKey = useMemo(() => new Map((g?.slots ?? []).map((x) => [slotKey(x), x])), [g?.slots]);
  const bookKeys = [...selected].filter((k) => isSelectable(slotByKey.get(k)));
  const cancelIds = [...selected].map((k) => slotByKey.get(k)).filter((x) => x?.status === "booked" && x.booking?.can_cancel).map((x) => x!.booking!.id);

  // Free slots lens: the day grid, or the open days of its week (same group) for "Week"
  const weekMonday = g && g.display === "day" && lens === "free" && scope === "week" ? addDays(g.date, -((new Date(`${g.date}T12:00:00`).getDay() + 6) % 7)) : null;
  const weekDates = useMemo(() => {
    if (!weekMonday) return [];
    const open = new Map((dates.data?.dates ?? []).map((d) => [d.date, d]));
    return Array.from({ length: 7 }, (_, i) => addDays(weekMonday, i)).filter((d) => open.get(d)?.open && !open.get(d)?.holiday);
  }, [dates.data?.dates, weekMonday]);
  // #280: the week's closed days (a holiday, a blackout) stay in the list with their reason; a weekday the schedule has
  // no periods on is no day of this week
  const closedWeekDays = useMemo(() => {
    // #276: the room's week brings its own days
    const days = weekMonday ? (dates.data?.dates ?? []).filter((d) => d.date >= weekMonday && d.date <= addDays(weekMonday, 6)) : g?.display === "room" && lens === "free" ? g.dates : [];
    return days
      .filter((d) => !d.open || !!d.holiday || (!!d.closed && d.closed.reason !== "no_week"))
      .filter((d) => !!d.holiday || (!!d.closed && !NOT_A_DAY.has(d.closed.reason)))
      .filter((d) => revealHidden || !(slotDisplay.hide_weekend && d.weekday > 5))
      .map((d) => ({ date: d.date, reason: d.holiday ? holidayLine(d.holiday, t) : (closedLabel(d, locale) ?? "") }));
  }, [dates.data?.dates, weekMonday, g, lens, revealHidden, slotDisplay.hide_weekend, t, locale]);
  const weekGrids = useQueries({
    queries: weekDates.map((d) => {
      const q: GridQuery = { display: "day", date: d, term_id: g?.term.id, room_group_id: g?.room_group_id ?? undefined };
      return { queryKey: crbsKeys.grid(q), queryFn: () => crbs.bookings.grid(q), staleTime: 10_000, retry: false };
    }),
  });
  const deptRooms = useQuery({
    queryKey: ["crbs", "department-rooms", department === "all" ? null : department, g?.term.id],
    queryFn: () => crbs.bookings.departmentRooms(department === "all" ? 0 : department, g?.term.id, 8),
    enabled: department !== "all" && !!g,
    retry: false,
    staleTime: 60_000,
  });
  const weekData = weekGrids.map((x) => x.data);
  const weekKey = weekData.map((x) => x?.date ?? "").join(",") + weekGrids.map((x) => x.dataUpdatedAt).join(",");
  const firstRooms = useMemo(() => new Set((deptRooms.data?.rooms ?? []).map((r) => r.room_id)), [deptRooms.data]);
  const freeRooms = useMemo(
    () => {
      const grids = scope === "week" && g?.display === "day" ? weekData.filter((x): x is Grid => !!x).filter((x) => revealHidden || !(slotDisplay.hide_weekend && [0, 6].includes(new Date(`${x.date}T12:00:00`).getDay()))).map((x) => applySlotDisplay(x, slotDisplay, revealHidden)) : g ? [g] : [];
      // R1 #18 (U-04 kept): an approver the grid offers started periods to sees the same periods in this list
      return freeSlotsByRoom(grids, { now: mayBookStarted(g) ? undefined : now, firstRooms });
    },
    // weekKey stands for the week grids (a new array every render)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scope, g, weekKey, now, firstRooms, slotDisplay, revealHidden],
  );

  // #277: the hours a booking rule keeps out of the list, by rule (the week says each rule once)
  const freeRules = useMemo(
    () => blockedHours(scope === "week" && g?.display === "day" ? weekData.filter((x): x is Grid => !!x) : g ? [g] : [], locale),
    // weekKey stands for the week grids (a new array every render)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scope, g, weekKey, locale],
  );

  // FL-R15-NAI-004: a day (or week) that is over says so, with the next day one can book on: of this term, else of the
  // current one. Not for those who may still book it
  const shownEnd = g ? (weekMonday ? addDays(weekMonday, 6) : display === "room" ? (g.dates[g.dates.length - 1]?.date ?? g.date) : g.date) : null;
  const over = !!g && (weekMonday !== null || !isClosedDay(g)) && !!dates.data && !!shownEnd && shownEnd < dates.data.today && !mayBookStarted(g);
  const homeTerm = ctx.data?.current_term_id ?? undefined;
  const homeDates = useBookingDates({ term_id: homeTerm }, over && !dates.data?.next_open && homeTerm != null && homeTerm !== g?.term.id);
  const freeDay = over ? (dates.data?.next_open ? { date: dates.data.next_open, term: g.term.id } : homeDates.data?.next_open ? { date: homeDates.data.next_open, term: homeTerm! } : null) : null;

  // T-R1-19 (R1-A-32): the page hydrates after the shell, whose queries (me, the booking context) may already have
  // filled the shared cache: the first client render would then differ from the server's (React #418). The
  // cache-fed markup starts after hydration; until then both render the same skeleton.
  // mobile-a fix 12: the skeletons take the grid's height from md up (the 420 px box gave way to a 784 px grid: CLS 0.28 at 768)
  if (!hydrated) return <Skeleton className="h-[420px] w-full rounded-xl md:h-[calc(100dvh-15rem)]" data-testid="bookings-hydrating" />;

  if (ctx.isError) {
    const err = crbsError(ctx.error);
    if (err.status === 503) {
      return (
        <section className="max-w-xl py-10" aria-labelledby="maint-title">
          <Wrench className="mb-3 size-6 text-label-2" aria-hidden />
          <h1 id="maint-title" className="type-title-2 text-label-1">
            {t("crbs.maintenance.title")}
          </h1>
          <p className="mt-2 type-body text-label-2" data-testid="maintenance-message">
            {err.message || t("crbs.maintenance.default")}
          </p>
        </section>
      );
    }
    return <Alert tone="error">{bookingErrorMessage(err, t)}</Alert>;
  }

  const day = g?.date ?? params.get("date") ?? "";
  const dayInfo = g?.dates.find((d) => d.date === day) ?? g?.dates[0];
  const week = dayInfo?.timetable_week_id != null ? weekById.get(dayInfo.timetable_week_id) : undefined;
  // R20 NAI-003: a group still named after its building reads in the page's language; a typed name stays
  const namedGroups = (ctx.data?.room_groups ?? []).map((x) => (x.building ? { ...x, name: buildingLabel(x.name, t) } : x));
  const groups = ctx.data?.display.use_room_groups ? namedGroups : [];
  const sessions = ctx.data?.sessions ?? [];
  const remaining = g?.remaining_bookings ?? ctx.data?.remaining_bookings;
  const max = g?.limits.max_active_bookings ?? ctx.data?.limits.max_active_bookings;
  const columns = ctx.data?.display.columns ?? "periods";
  const fitColumns = display === "day" ? (columns === "days" ? "periods" : columns) : columns === "rooms" ? "periods" : columns;

  // #203: another day (or week) is a place of its own: one history entry, so the browser's back returns to the previous
  // one. The day on screen, or the one already on its way, adds none
  const shownDate = pendingDate ?? (g ? (display === "day" ? g.date : (g.dates[0]?.date ?? g.date)) : null);
  const goDate = (d: string | null | undefined) => setParams({ date: d }, d && d !== shownDate ? "push" : "replace");
  const goToday = () => goDate(dates.data?.today);
  const datePickerProps = (gr: Grid) => ({
    value: shownDate ?? gr.date,
    onChange: goDate,
    dates: dates.data?.dates ?? [],
    weeks: dates.data?.weeks ?? [],
    termStart: gr.term.start,
    termEnd: gr.term.end,
    today: dates.data?.today,
    fmt,
  });
  // the filters the sheet changes away from the defaults (the compact trigger says "Filters · n")
  const activeFilters = [display === "room", lens === "free" && display === "day" && scope === "week", compact && display === "day" && groups.length > 1 && params.has("group"), params.has("term"), department !== "all", display === "day" && roomQuery.trim() !== ""].filter(Boolean).length;
  const resetFilters = () => {
    setSelected(new Set());
    setDepartment("all");
    // #146: on desktop the block tabs are on the page, not a filter of the sheet, so a reset keeps the chosen block
    setParams({ display: null, scope: null, ...(compact ? { group: null } : {}), term: null, room: null, q: null });
  };
  const selectGroup = (v: string) => {
    setSelected(new Set());
    rememberGroup(v);
    setParams({ group: v });
  };
  // #125: rooms of the other blocks that match the search; a tap opens that block with the search kept
  const otherGroups = display === "day" && groups.length > 1 && roomQuery.trim() && g ? matchesElsewhere(rooms.data ?? [], groups, g.rooms, roomQuery, t("crbs.grid.ungrouped")) : [];
  const openMatch = (m: GroupMatch) => {
    selectGroup(String(m.groupId));
    // the button leaves with the old block's list: the matched room takes the focus when its block has loaded
    focusAfter(m.rooms.map((r) => `[data-testid="free-room-${r.code}"] button`), 50, 5000);
  };
  // #89: a holiday or a day without periods is a closed day on the grid and the free lens (a week of free slots still
  // lists the other days); the next bookable day is the grid's `nav.next`: it skips holidays and weekdays without
  // periods, which `DateInfo.open` does not know (a Friday holiday led to the closed Saturday); null = none left in the term
  const closedDay = !!g && isClosedDay(g) && !(lens === "free" && scope === "week");
  // #276: `next_open` also skips the days a rule closes (the second day of a blackout)
  const nextDay = closedDay ? ((g.nav.next_open === undefined ? g.nav.next : g.nav.next_open) ?? null) : null;
  // classes and bookings of a day a rule closed for new ones stay readable under the notice (not on a holiday, #89)
  const closedWithEntries = closedDay && lens === "grid" && !dayInfo?.holiday && hasEntries(g);
  const goNextDay = (d: string) => {
    if (freeDay && freeDay.term !== g?.term.id) setParams({ date: d, term: freeDay.term }, "push");
    else goDate(d);
    focusAfter(["#free-title", '[data-testid="booking-grid"] button[data-tone="available"]'], 50, 5000);
  };
  // a day outside every term has no grid and no neighbours of its own: the bar leads to the terms around it
  const refusedDay = query.date ?? dates.data?.today ?? todayIso();
  const around = g ? beyondTerm(sessions, g.term) : grid.isError ? outsideTerm(sessions, refusedDay) : null;
  const outside = { prev: g?.nav.prev ? null : (around?.prev ?? null), next: g?.nav.next ? null : (around?.next ?? null) };
  const refusedPicker = { day: refusedDay, sessions, today: dates.data?.today, fmt, onGo: (to: { date: string; term: number }) => setParams(to, "push") };
  // FL-R19-NAI-004: while the next day loads (or at the term's edge) an arrow rests but keeps the focus
  const navPrev = (
    <ToolbarButton size={compact ? "icon" : "icon-sm"} className="shrink-0" aria-label={display === "day" ? t("crbs.toolbar.prevDay") : t("crbs.toolbar.prevWeek")} disabled={!g?.nav.prev && !outside.prev} focusableWhenDisabled onClick={() => (outside.prev ? setParams({ ...outside.prev }, "push") : goDate(g?.nav.prev))} data-testid="nav-prev">
      <ChevronLeft />
    </ToolbarButton>
  );
  const navNext = (
    <ToolbarButton size={compact ? "icon" : "icon-sm"} className="shrink-0" aria-label={display === "day" ? t("crbs.toolbar.nextDay") : t("crbs.toolbar.nextWeek")} disabled={!g?.nav.next && !outside.next} focusableWhenDisabled onClick={() => (outside.next ? setParams({ ...outside.next }, "push") : goDate(g?.nav.next))} data-testid="nav-next">
      <ChevronRight />
    </ToolbarButton>
  );
  const lensControl = (labelledBy?: string) => (
    <SegmentedControl<Lens>
      aria-label={labelledBy ? undefined : t("reserve.lens.label")}
      aria-labelledby={labelledBy}
      size="sm"
      fill={!!labelledBy}
      value={lens}
      onValueChange={(v) => {
        setSelected(new Set());
        setMulti(false);
        setParams({ lens: v });
      }}
      options={[
        { value: "grid", label: t("reserve.lens.grid"), icon: <LayoutGrid aria-hidden /> },
        { value: "free", label: t("reserve.lens.free"), icon: <List aria-hidden /> },
      ]}
      data-testid="lens"
    />
  );
  const displayControl = () => (
    <SegmentedControl<Display>
      aria-label={t("crbs.toolbar.display")}
      size="sm"
      fill={compact}
      value={display}
      onValueChange={(v) => {
        setSelected(new Set());
        setParams({ display: v, group: null });
      }}
      options={[
        { value: "day", label: t("crbs.toolbar.byDay") },
        { value: "room", label: t("crbs.toolbar.byRoom") },
      ]}
    />
  );
  const scopeControl = () => (
    <SegmentedControl<Scope>
      aria-label={t("reserve.free.scope")}
      size="sm"
      fill={compact}
      value={scope}
      onValueChange={(v) => setParams({ scope: v === baseScope ? null : v })}
      options={[
        { value: "day", label: t("reserve.free.day") },
        { value: "week", label: t("reserve.free.week") },
      ]}
    />
  );
  const groupControl = (labelledBy?: string) => (
    <SegmentedControl<string>
      aria-label={labelledBy ? undefined : t("crbs.toolbar.groups")}
      aria-labelledby={labelledBy}
      size="sm"
      fill={!!labelledBy}
      value={String(g?.room_group_id ?? groups[0]?.id ?? "")}
      onValueChange={selectGroup}
      options={groups.map((gr) => {
        const name = gr.id === 0 ? t("crbs.grid.ungrouped") : gr.name;
        // no glyph on the page's own row: it was the same on every tab, and its 80 px folded the tabs into a select at 1280 px (#146)
        return { value: String(gr.id), label: gr.room_count != null ? t("reserve.toolbar.groupCount", { name, n: gr.room_count }) : name, icon: labelledBy ? <Layers aria-hidden /> : undefined };
      })}
    />
  );
  const roomPicker = (wide = false) => (
    <>
      <span className="sr-only">{t("crbs.toolbar.room")}</span>
      <SelectField value={String(g?.rooms[0]?.id ?? "")} onChange={(e) => setParams({ room: e.target.value })} aria-label={t("crbs.toolbar.room")} className={wide ? "min-w-0 flex-1" : undefined} fieldSize={wide ? "md" : "sm"} data-testid="room-select">
        {/* CRBS filter/room.php: rooms under their room group */}
        {roomOptions((rooms.data ?? []).map((r) => ({ ...r, group: namedGroups.find((x) => x.id !== 0 && x.id === r.room_group_id)?.name ?? r.group })), g?.rooms ?? [], t("reserve.toolbar.ungrouped")).map((grp) =>
          grp.label === null ? (
            grp.rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))
          ) : (
            <optgroup key={grp.label} label={grp.label}>
              {grp.rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </optgroup>
          ),
        )}
      </SelectField>
      {g?.rooms[0] ? (
        <ToolbarButton size="icon-sm" aria-label={t("crbs.roomInfo.open", { name: g.rooms[0].name })} onClick={() => g.rooms[0] && (setFiltersOpen(false), openRoom(g.rooms[0].id, { date: g.date }))}>
          <Info />
        </ToolbarButton>
      ) : null}
    </>
  );
  const sessionPicker = (wide = false) => (
    <>
      <span className="sr-only">{t("crbs.toolbar.session")}</span>
      <SelectField value={String(g?.term.id ?? "")} aria-label={t("crbs.toolbar.session")} onChange={(e) => {
          setParams({ term: e.target.value, date: null });
          if (planner) useUiStore.getState().setTermId(Number(e.target.value));
        }} className={wide ? "w-full" : undefined} fieldSize={wide ? "md" : "sm"} data-testid="session-select">
        {/* CRBS grid/Controls.php: "Current and future" and "Past" */}
        {[
          { label: t("reserve.toolbar.current"), items: sessions.filter((s) => s.is_current || !dates.data?.today || s.end >= dates.data.today) },
          { label: t("reserve.toolbar.past"), items: sessions.filter((s) => !s.is_current && !!dates.data?.today && s.end < dates.data.today) },
        ]
          .filter((x) => x.items.length)
          .map((x) => (
            <optgroup key={x.label} label={x.label}>
              {x.items.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </optgroup>
          ))}
      </SelectField>
    </>
  );
  const endMulti = () => {
    setMulti(false);
    setSelected(new Set());
  };
  const multiChip =
    (caps.single || caps.recurring) && lens === "grid" ? (
      <Chip
        selected={multi}
        onSelectedChange={(v) => {
          if (!v) return endMulti();
          setMulti(true);
          applyFilters(); // the next step is on the grid
        }}
        icon={<ListChecks aria-hidden />}
        data-testid="multi-toggle"
      >
        {t("crbs.toolbar.multi")}
      </Chip>
    ) : null;

  // the dot ends a part, so a part that wraps to its own line on a phone does not start with it (R20 FL-R20-RTA-002)
  const subtitleParts = g
    ? [
        { key: "term", node: g.term.name },
        dayInfo?.term_week ? { key: "termWeek", node: t("crbs.grid.termWeek", { n: dayInfo.term_week }) } : null,
        week
          ? {
              key: "week",
              node: (
                <>
                  <span aria-hidden className="inline-block size-2.5 rounded-full" style={{ background: week.bgcol }} />
                  <EntityIcon name={week.icon} />
                  {week.name}
                </>
              ),
            }
          : null,
        dayInfo?.holiday ? { key: "holiday", node: <span className="font-medium text-label-1">{holidayName(dayInfo.holiday, t)}</span> } : null,
        max != null
          ? {
              key: "limits",
              node: (
                <span data-testid="limits" aria-live="polite">
                  {t("crbs.limits.pill", { remaining: remaining ?? 0, max })}
                </span>
              ),
            }
          : null,
      ].filter((x) => x !== null)
    : [];
  const subtitle = subtitleParts.length ? (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {subtitleParts.map((x, i) => (
        <span key={x.key} className="inline-flex items-center gap-1.5">
          {x.node}
          {i < subtitleParts.length - 1 ? <span>·</span> : null}
        </span>
      ))}
    </span>
  ) : null;

  return (
    <div className="flex flex-col gap-4 lg:has-[[data-testid=multi-tray]]:pb-24 max-lg:has-[[data-testid=multi-tray]]:[&_[data-slot=page-actions]]:hidden print:gap-2 print:pb-0" data-print-area>
      <style>{PRINT_CSS}</style>
      <div className="hidden print:block">
        <p className="type-headline">{org.data?.name ?? ""}</p>
        <p className="type-callout">
          {g ? (display === "day" ? fmt.long(g.date) : `${fmt.long(g.dates[0]?.date ?? g.date)} – ${fmt.long(g.dates[g.dates.length - 1]?.date ?? g.date)}`) : ""}
          {display === "day" && groups.length > 1 ? ` · ${groups.find((x) => x.id === g?.room_group_id)?.name ?? ""}` : ""}
          {display === "room" && g?.rooms[0] ? ` · ${g.rooms[0].name}` : ""}
        </p>
      </div>
      <PageTitle
        title={t("crbs.bookings.title")}
        subtitle={subtitle}
        actions={
          // #89 (M-05): on a closed day the phone's capsule carries the one useful action, the next bookable day (the
          // quick reserve and find-a-room links would open the closed date)
          compact && (nextDay ?? freeDay) ? (
            <ClosedDayNextButton next={(nextDay ?? freeDay?.date)!} long={fmt.long} onGo={goNextDay} size="md" className="max-sm:w-full" />
          ) : (
          <>
            {/* W3-SLOT: the simple way to book comes first */}
            {caps.single ? (
              <Button size="sm" render={<Link href={g ? `/reserve?date=${display === "day" ? g.date : (g.dates[0]?.date ?? g.date)}` : "/reserve"} />} nativeButton={false} data-testid="bookings-quick-reserve">
                <Zap aria-hidden />
                {/* at 150 % text and more the short word of the tab, so both actions fit one row */}
                <span className="max-[18rem]:hidden">{t("quickReserve.title")}</span>
                <span className="hidden max-[18rem]:inline">{t("nav.tab.reserve")}</span>
              </Button>
            ) : null}
            {/* T1: the same day in "Find a room" (wave 1) */}
            <Button variant="outline" size="sm" render={<Link href={g ? `/find-room?date=${display === "day" ? g.date : (g.dates[0]?.date ?? g.date)}` : "/find-room"} />} nativeButton={false} data-testid="bookings-find-room">
              <Search aria-hidden />
              {/* one row at 320 px too: the name stays for screen readers */}
              <span className="max-[22.5rem]:sr-only">{t("wave1.find.title")}</span>
            </Button>
          </>
          )
        }
        className="mb-0 print:hidden"
      />

      {org.data?.maintenance_mode && caps.bypassMaintenance ? <Alert tone="warning" title={t("crbs.maintenance.bypassTitle")}>{org.data.maintenance_message || t("crbs.maintenance.bypass")}</Alert> : null}
      {/* P2: planners see the open clashes of a newly published timetable, with a link to the resolver */}
      <ConflictBanner />

      {/* one row: the time and the view in the capsule, the block tabs beside it (they scroll sideways when the row is
          short). Below lg the capsule is alone and tint-only: the page keeps two blurred bars (blur-budget.ts).
          It rests under the top bar: at top-2 it covered the search and the notifications of a scrolled page */}
      <div className={cn("sticky top-[calc(var(--shell-top-h)+0.25rem)] z-30 flex min-w-0 items-center gap-3 print:static", compact && "@container/controls")} data-testid="bookings-controls">
        {compact ? (
          <Toolbar placement="inline" data-print-hide className={cn("h-auto w-full flex-nowrap gap-1 p-1", TINT_ONLY_OVER_CONTENT)} aria-label={t("crbs.toolbar.label")} data-testid="bookings-toolbar">
            {navPrev}
            {g ? (
              <DatePicker {...datePickerProps(g)} compact onToday={goToday} className="flex-1" />
            ) : grid.isError ? (
              <div className="flex min-w-0 flex-1"><OutsideTermPicker {...refusedPicker} compact className="flex-1" /></div>
            ) : (
              <Skeleton className="h-(--control-h-md) min-w-0 flex-1 rounded-full" data-testid="date-picker-loading" />
            )}
            {navNext}
            <ToolbarButton size="md" onClick={openFilters} aria-haspopup="dialog" className="shrink-0" data-testid="filters-open">
              <SlidersHorizontal aria-hidden />
              {/* E2EB-F09: at 320 px the label took the date chip's room ("2."); below 22.5rem it is icon-only, the
                  name stays for screen readers */}
              <span className="max-[22.5rem]:sr-only @max-[20.5rem]/controls:sr-only">{activeFilters ? t("reserve.filters.openCount", { n: activeFilters }) : t("reserve.filters.open")}</span>
            </ToolbarButton>
          </Toolbar>
        ) : (
          <Toolbar placement="inline" data-print-hide className="h-auto flex-none justify-start gap-2 p-1.5" aria-label={t("crbs.toolbar.label")} data-testid="bookings-toolbar" data-mode={mode}>
            {lensControl()}
            <div className="flex items-center gap-1">
              {navPrev}
              {g ? <DatePicker {...datePickerProps(g)} size="sm" onToday={goToday} /> : grid.isError ? <OutsideTermPicker {...refusedPicker} size="sm" /> : <Skeleton className="h-(--control-h-sm) w-48 rounded-full" data-testid="date-picker-loading" />}
              {navNext}
            </div>
            {display === "room" ? <label className="flex min-w-40 items-center gap-2">{roomPicker()}</label> : null}
            {/* the way out of multi-select stays on the page while it is on; it is switched on in the sheet */}
            {multi ? (
              <Chip selected onSelectedChange={endMulti} icon={<ListChecks aria-hidden />} data-testid="multi-active">
                {t("crbs.toolbar.multi")}
              </Chip>
            ) : null}
            <ToolbarButton onClick={openFilters} aria-haspopup="dialog" data-testid="toolbar-more">
              <SlidersHorizontal aria-hidden />
              {/* the blocks are the page's main choice (#146): below 1440 px this button gives them its room; the count
                  stays in sight and the name stays for screen readers */}
              <span className="max-[89.99rem]:sr-only">{t("glass.shell.more")}{activeFilters ? " · " : null}</span>
              {activeFilters || null}
            </ToolbarButton>
          </Toolbar>
        )}

        {/* #146: every desktop viewer sees which blocks exist; phones and tablets switch them in the filters sheet */}
        {mode !== "compact" && display === "day" && groups.length > 1 ? (
          <nav aria-label={t("crbs.toolbar.groups")} data-print-hide className="min-w-0 overflow-x-auto rounded-full bg-(--mat-chrome-solid) p-1 scrollbar-thin" data-testid="group-tabs">
            {groupControl()}
          </nav>
        ) : null}
      </div>

      <DepartmentBar grid={g} value={department} onChange={setDepartment} mine={myDepartment} termId={g?.term.id} onRoomInfo={(id) => openRoom(id)} part="strip" />

      <Sheet open={filtersOpen} onOpenChange={(open) => (open ? openFilters() : setFiltersOpen(false))}>
        <SheetContent side={phone ? "bottom" : "right"} className="gap-0 data-[side=bottom]:max-h-[92dvh] data-[side=right]:sm:max-w-md" data-testid="filters-sheet">
          <SheetHeader className="px-5 pt-5">
            <SheetTitle className="type-title-3">{t("reserve.filters.title")}</SheetTitle>
            <SheetDescription>{t("reserve.filters.lead")}</SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-5 pt-4 pb-5">
            <FilterGroup label={t("reserve.filters.view")}>
              {(id) => (
                <>
                  {lensControl(id)}
                  {displayControl()}
                  {lens === "free" && display === "day" ? scopeControl() : null}
                </>
              )}
            </FilterGroup>
            {display === "room" ? <FilterGroup label={t("crbs.toolbar.room")}>{() => <div className="flex items-center gap-2">{roomPicker(true)}</div>}</FilterGroup> : null}
            {mode === "compact" && display === "day" && groups.length > 1 ? <FilterGroup label={t("crbs.toolbar.groups")}>{(id) => groupControl(id)}</FilterGroup> : null}
            {/* the search filters the list of a day's rooms; "by room" has the room picker above */}
            {lens === "free" && display === "day" ? (
              <FilterGroup label={t("reserve.filters.roomSearch")}>
                {(id) => <Input type="search" inputMode="search" autoComplete="off" aria-labelledby={id} placeholder={t("reserve.filters.roomSearchPlaceholder")} value={roomQuery} onChange={(e) => setRoomQuery(e.target.value)} fieldSize="md" data-testid="room-search" />}
              </FilterGroup>
            ) : null}
            {sessions.length > 1 ? <FilterGroup label={t("crbs.toolbar.session")}>{() => sessionPicker(true)}</FilterGroup> : null}
            <DepartmentBar grid={g} value={department} onChange={setDepartment} mine={myDepartment} termId={g?.term.id} onRoomInfo={(id) => (setFiltersOpen(false), openRoom(id))} part="picker" />
            <FilterGroup label={t("reserve.filters.more")}>
              {() => (
                <div className="flex flex-wrap items-center gap-2">
                  {multiChip}
                  <Button variant="outline" size="sm" onClick={() => (setFiltersOpen(false), setSyncOpen(true))} data-testid="sync-open">
                    <CalendarSync aria-hidden />
                    {t("reserve.sync.open")}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => (setFiltersOpen(false), window.setTimeout(() => window.print(), 300))} data-testid="print">
                    <Printer aria-hidden />
                    {t("crbs.toolbar.print")}
                  </Button>
                  {isAdmin ? (
                    <Button variant="outline" size="sm" onClick={() => (setFiltersOpen(false), setDisplayOpen(true))} aria-haspopup="dialog" data-testid="slot-display-open">
                      <Eye aria-hidden />
                      {t("slotDisplay.open")}
                    </Button>
                  ) : null}
                </div>
              )}
            </FilterGroup>
          </div>
          <div className="flex items-center gap-2 border-t border-hairline px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] max-sm:pb-4">
            {activeFilters ? (
              <Button variant="ghost" onClick={resetFilters} data-testid="filters-reset">
                {t("reserve.filters.reset")}
              </Button>
            ) : null}
            <Button className="ml-auto min-w-32" onClick={applyFilters} data-testid="filters-apply">
              {t("reserve.filters.apply")}
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* FLT R3 #59: said once per page load; the book sheet adds only what changes for the person */}
      {timetableMissing(g) && !closedDay ? (
        <Alert tone="warning" testId="grid-no-timetable" once>
          {t("wave1.grid.noTimetable")}
        </Alert>
      ) : null}
      {g?.problems.includes("no_schedule") ? (
        <Alert tone="warning" title={t("crbs.problems.noScheduleTitle")}>
          {/* one run of text: the link reads (and is hit-tested, M-02) as part of the sentence */}
          <span>
            {t("crbs.problems.noSchedule")}{" "}
            {hasPermission(me.data?.permissions, "setup.sessions") ? (
              <Link className="font-medium underline" href="/admin/sessions">
                {t("crbs.problems.fix")}
              </Link>
            ) : null}
          </span>
        </Alert>
      ) : null}
      {g?.problems.includes("no_rooms") ? (
        <Alert tone="info" title={t("crbs.problems.noRoomsTitle")}>
          {/* one run of text: the link reads (and is hit-tested, M-02) as part of the sentence */}
          <span>
            {t("crbs.problems.noRooms")}{" "}
            {hasPermission(me.data?.permissions, "setup.rooms") ? (
              <Link className="font-medium underline" href="/admin/rooms">
                {t("crbs.problems.fix")}
              </Link>
            ) : null}
          </span>
        </Alert>
      ) : null}
      {/* #152: a day outside the term is refused (409): the way back, since there is no grid to navigate from */}
      {grid.isError ? <GridRefused error={grid.error} day={refusedDay} sessions={sessions} formatDate={fmt.short} onGo={(to) => setParams(to)} /> : null}

      <HiddenPeriodsChip count={hiddenCount} revealed={revealHidden} onToggle={toggleHidden} />
      <div aria-busy={grid.isFetching} data-stale={stale ? "true" : undefined} className="relative transition-opacity duration-(--dur-fast) data-[stale=true]:opacity-60" data-testid="booking-grid-wrap">
        {g && closedDay ? (
          <div className={closedWithEntries ? "mb-3" : undefined}>
            <ClosedDayNotice next={compact ? null : nextDay} holiday={holidayOf(g)} reason={closedLabel(closedDayInfo(g), locale)} long={fmt.long} onGo={goNextDay} />
          </div>
        ) : null}
        {g && over ? (
          <div className="mb-3">
            <ClosedDayNotice title={t(display === "day" && !weekMonday ? "reserve.free.pastDay" : "reserve.free.pastWeek")} next={compact ? null : (freeDay?.date ?? null)} long={fmt.long} onGo={goNextDay} />
          </div>
        ) : null}
        {(g && closedDay && !closedWithEntries) || (over && lens === "free") ? null : g && lens === "free" ? (
          <FreeSlotsList
            rooms={freeRooms}
            loading={grid.isFetching || weekGrids.some((x) => x.isLoading)}
            week={display === "room" || scope === "week"}
            fmt={fmt}
            deptFirst={firstRooms.size > 0 && freeRooms.some((r) => firstRooms.has(r.room.id))}
            onReserve={setBook}
            onRoomInfo={(id, date) => openRoom(id, { date })}
            approvalFirst={approvalFirst}
            requestFor={requestFor}
            slotDisplay={slotDisplay}
            restricted={restrictedRooms(g)}
            closedDays={closedWeekDays}
            rules={freeRules}
            filter={display === "day" ? roomQuery : ""}
            groupRooms={g.rooms}
            elsewhere={otherGroups}
            searching={groups.length > 1 && rooms.isLoading}
            onOpenMatch={openMatch}
          />
        ) : g ? (
          <BookingGrid
            grid={g}
            columns={fitColumns}
            fmt={fmt}
            multi={multi}
            selected={selected}
            onActivate={onActivate}
            onSpan={caps.single || caps.recurring ? onSpan : undefined}
            crosshair={!!ctx.data?.display.grid_highlight}
            highlightBookingId={highlight}
            roomIcons={roomIcons}
            onRoomInfo={onGridRoomInfo}
            department={department}
            approvalFirst={approvalFirst}
            slotDisplay={slotDisplay}
            today={dates.data?.today}
          />
        ) : grid.isLoading || ctx.isLoading || (mayBeBetween && openDates.isLoading) ? (
          <Skeleton className="h-[420px] w-full rounded-xl md:h-[calc(100dvh-15rem)]" />
        ) : null}
      </div>

      {/* ADM-006: a closed day has nothing to click; its legend stays only for a grid that still shows entries */}
      {lens === "grid" && !grid.isError && (!closedDay || closedWithEntries) ? <Legend approvalFirst={approvalFirst} hint={!closedDay} rules={!!g?.slots.some((s) => s.reason === "policy")} /> : null}

      {/* below lg it stands above the tab bar, in the place of the page actions */}
      {multi && (compact || selected.size > 0) ? (
        <Toolbar placement="floating-bottom" className={cn("max-lg:bottom-[calc(var(--shell-bottom-h)+0.75rem)]", "transition-[opacity,translate] duration-(--spring-smooth-ms) ease-(--spring-smooth) starting:translate-y-2 starting:opacity-0", TINT_ONLY_BELOW_LG)} aria-label={t("crbs.multi.tray")} data-testid="multi-tray" data-print-hide>
          <ToolbarLabel className="px-2 type-callout text-label-1" aria-live="polite">
            {t("crbs.multi.selected", { n: selected.size })}
          </ToolbarLabel>
          <ToolbarButton onClick={() => (compact && selected.size === 0 ? endMulti() : setSelected(new Set()))}>
            <X aria-hidden />
            {t("crbs.multi.clear")}
          </ToolbarButton>
          {cancelIds.length ? (
            <ToolbarButton onClick={() => setCancelOpen(true)} className="text-status-infeasible-fg" data-testid="multi-cancel">
              <Trash2 aria-hidden />
              {t("reserve.multi.cancelN", { n: cancelIds.length })}
            </ToolbarButton>
          ) : null}
          {bookKeys.length ? (
            <Button size="sm" onClick={() => setMultiOpen(true)} data-testid="multi-book">
              {t("crbs.multi.book")}
            </Button>
          ) : null}
        </Toolbar>
      ) : null}

      {isAdmin ? <SlotDisplaySheet open={displayOpen} onOpenChange={setDisplayOpen} /> : null}
      <BookSheet target={book} onOpenChange={(o) => !o && setBook(null)} fmt={fmt} onOtherRooms={otherRooms} />
      <BookingDetailSheet bookingId={detail} onOpenChange={(o) => !o && setDetail(null)} fmt={fmt} onRoomInfo={(id, date) => (setDetail(null), openRoom(id, { date }))} />
      <SlotInfoSheet
        info={info}
        today={dates.data?.today}
        onOpenChange={(o) => !o && setInfo(null)}
        onAlternatives={(slot, gr) => {
          const p = gr.periods.find((x) => x.id === slot.period_id);
          openRoom(slot.room_id, { date: slot.date, periods: p ? [p] : undefined, termId: gr.term.id });
        }}
      />
      <RoomInfoSheet roomId={roomInfo?.id ?? null} context={roomInfo?.context} fmt={fmt} onOpenChange={(o) => !o && setRoomInfo(null)} onReserve={setBook} />
      <Sheet open={syncOpen} onOpenChange={setSyncOpen}>
        <SheetContent side={phone ? "bottom" : "right"} className="gap-0 data-[side=bottom]:max-h-[92dvh] data-[side=right]:sm:max-w-lg" data-testid="sync-sheet">
          <SheetHeader className="px-5 pt-5">
            <SheetTitle className="type-title-3">{t("reserve.sync.title")}</SheetTitle>
            <SheetDescription className="sr-only">{t("reserve.sync.lead")}</SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
            {syncOpen ? <CalendarSyncPanel roomId={g?.rooms[0]?.id ?? null} departmentId={department === "all" ? null : department} /> : null}
          </div>
        </SheetContent>
      </Sheet>
      <CancelManyDialog
        ids={cancelIds}
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        description={t("reserve.multi.cancelBody")}
        onDone={() => {
          setSelected(new Set());
          setCancelOpen(false);
          setMulti(false);
        }}
      />
      <MultiBookDialog
        open={multiOpen}
        onOpenChange={setMultiOpen}
        slotKeys={bookKeys}
        termId={g?.term.id}
        termEnd={g?.term.end}
        fmt={fmt}
        onBooked={() => {
          setSelected(new Set());
          setMulti(false);
          void qc.invalidateQueries({ queryKey: ["crbs", "grid"] });
        }}
      />
    </div>
  );
}

/** W3-SLOT "+N gizli saat": reveal the periods the administrator hid, for this session (slot-display.md §3). */
function HiddenPeriodsChip({ count, revealed, onToggle }: { count: number; revealed: boolean; onToggle: () => void }) {
  const { t } = useI18n();
  if (count <= 0) return null;
  return (
    <div className="flex print:hidden" data-print-hide>
      <Chip size="sm" selected={revealed} onSelectedChange={onToggle} data-testid="hidden-periods-chip">
        {revealed ? t("slotDisplay.hiddenHide") : t("slotDisplay.hiddenChip", { n: count })}
      </Chip>
    </div>
  );
}

/** A labelled group in the filters sheet; the render prop gets the heading id for aria-labelledby. */
function FilterGroup({ label, children }: { label: string; children: (labelId: string) => ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="type-footnote font-medium text-label-2">
        {label}
      </h3>
      {children(id)}
    </section>
  );
}

function SlotInfoSheet({ info, today, onOpenChange, onAlternatives }: { info: { slot: GridSlot; grid: Grid } | null; today?: string | null; onOpenChange: (o: boolean) => void; onAlternatives: (slot: GridSlot, grid: Grid) => void }) {
  const { t, locale } = useI18n();
  const fmt = useBookingFormat();
  const phone = useIsPhone();
  const room = info?.grid.rooms.find((r) => r.id === info.slot.room_id);
  const period = info?.grid.periods.find((p) => p.id === info.slot.period_id);
  const s = info?.slot;
  const message = !s
    ? ""
    : s.status === "timetable"
      ? t("crbs.slot.timetableInfo", { label: s.label || t("reserve.cell.class"), room: room?.name ?? "", period: period?.name ?? "" })
      : s.reason === "policy" && s.policy
        ? violationText(s.policy, locale)
        : isPastDay(s, today)
          ? t("crbs.slot.reason.pastDay") // R1 #17: a past day, not a period that "started"
          : s.reason === "holiday"
            ? holidayLine(s.label, t)
            : t(reasonKey(s.reason), { name: s.label ?? "" });
  // R1 #17: no "free rooms at this time" for a slot that is over
  const past = s?.reason === "past";
  // motion audit T9: "other rooms" opens its sheet when this one has left
  const next = useRef<{ slot: GridSlot; grid: Grid } | null>(null);
  return (
    <Sheet
      open={!!info}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(open) => {
        const target = next.current;
        next.current = null;
        if (!open && target) onAlternatives(target.slot, target.grid);
      }}
    >
      <SheetContent side={phone ? "bottom" : "right"} className="sm:max-w-md" data-testid="slot-info">
        {s ? (
          <>
            <SheetHeader className="px-5 pt-5">
              <SheetTitle className="type-title-3">
                {room?.name} · {period?.name}
              </SheetTitle>
              <SheetDescription>
                {fmt.long(s.date)}
                {period ? ` · ${fmt.time(period.time_start)}–${fmt.time(period.time_end)}` : ""}
              </SheetDescription>
            </SheetHeader>
            <div className="px-5 pb-5">
              <Alert tone={s.status === "timetable" ? "info" : "warning"} title={s.status === "timetable" ? t("crbs.legend.timetable") : t("crbs.slot.notBookable")} testId="slot-info-message">
                <span className="inline-flex items-center gap-1.5">
                  <CircleSlash className="size-3.5 shrink-0" aria-hidden />
                  {message}
                </span>
                {s.class_group ? <span className="mt-1 block" data-testid="slot-info-class">{t("crbs.slot.timetableGroup", { group: s.class_group.years[0] ? t("calendar.subject.cohortLabel", { program: s.class_group.program, year: s.class_group.years.join(", ") }) : s.class_group.program })}</span> : null}
              </Alert>
              {/* P8 "Neden?": the rules behind a policy refusal, from GET /booking-policies/effective */}
              {s.reason === "policy" ? <PolicyWhy className="mt-2" query={{ room_id: s.room_id, date: s.date, period_id: s.period_id, term_id: info.grid.term.id }} violation={s.policy} /> : null}
              {!past ? (
                <Button variant="outline" className="mt-3 min-h-11 sm:min-h-0" onClick={() => { next.current = { slot: s, grid: info.grid }; onOpenChange(false); }} data-testid="slot-info-alternatives">
                  <DoorOpen aria-hidden />
                  {t("reserve.slotInfo.alternatives")}
                </Button>
              ) : null}
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

const LEGEND: { tone: SlotTone; key: Parameters<ReturnType<typeof useI18n>["t"]>[0] }[] = [
  { tone: "available", key: "crbs.legend.available" },
  { tone: "booked-mine", key: "crbs.legend.mine" },
  { tone: "booked-single", key: "crbs.legend.single" },
  { tone: "booked-recurring", key: "crbs.legend.recurring" },
  { tone: "booked-pending", key: "wave1.grid.pendingLegend" },
  { tone: "timetable", key: "crbs.legend.timetable" },
  { tone: "holiday", key: "crbs.legend.holiday" },
  { tone: "unavailable", key: "crbs.legend.unavailable" },
];

function Legend({ approvalFirst = false, hint = true, rules = false }: { approvalFirst?: boolean; hint?: boolean; /** some hours shown are closed by a booking rule (the shield) */ rules?: boolean }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-2">
    {/* mobile-a fix 15: the drag / Shift-click hint is for a mouse; a touch tablet gets the touch hint at any width */}
    {hint ? <p className="hidden type-footnote text-label-3 sm:pointer-fine:block print:hidden">{t(approvalFirst ? "reserve.grid.hintRequest" : "reserve.grid.hint")}</p> : null}
    {hint ? <p className="type-footnote text-label-3 sm:pointer-fine:hidden print:hidden">{t("reserve.grid.longPress")}</p> : null}
    <ul className="flex flex-wrap gap-x-4 gap-y-2 type-footnote text-label-2" aria-label={t("crbs.legend.label")}>
      {LEGEND.map(({ tone, key }) => {
        const Icon = TONE_ICON[tone];
        return (
          <li key={tone} className="flex items-center gap-1.5">
            <span aria-hidden className={`flex size-5 items-center justify-center rounded-[5px] edge-hairline ${TONE_CLASS[tone]}`}>
              <Icon className="size-3" />
            </span>
            {t(key)}
          </li>
        );
      })}
      {rules ? (
        <li className="flex items-center gap-1.5" data-testid="legend-rule">
          <span aria-hidden className={`flex size-5 items-center justify-center rounded-[5px] edge-hairline ${TONE_CLASS.unavailable}`}>
            <SlotGlyph slot={{ date: "", period_id: 0, room_id: 0, status: "unavailable", reason: "policy" }} className="size-3" />
          </span>
          {t("crbs.legend.rule")}
        </li>
      ) : null}
    </ul>
    </div>
  );
}

/** Room picker options under their room group (CRBS filter/room.php), in the grid's order. */
function roomOptions(infos: { id: number; name: string; group?: string | null }[], fallback: { id: number; name: string }[], ungrouped: string): { label: string | null; rooms: { id: number; name: string }[] }[] {
  if (!infos.length) return [{ label: null, rooms: fallback }];
  const out: { label: string | null; rooms: { id: number; name: string }[] }[] = [];
  for (const r of infos) {
    const label = r.group ?? ungrouped;
    const last = out[out.length - 1];
    if (last && last.label === label) last.rooms.push(r);
    else out.push({ label, rooms: [r] });
  }
  return out.length === 1 ? [{ label: null, rooms: out[0]!.rooms }] : out;
}

/* CRBS print.css: only the grid (with its title and legend) on white paper, landscape, every column on the
   page, colours kept. The shell is not ours, so everything outside the print area is hidden by visibility
   rather than by selectors; the light palette for dark-mode users comes from usePrintInLight(). */
const PRINT_CSS = `@media print {
  @page { size: A4 landscape; margin: 8mm; }
  html, body { background: #fff !important; background-image: none !important; color-scheme: light; }
  body * { visibility: hidden !important; }
  [data-print-area], [data-print-area] * { visibility: visible !important; }
  [data-print-area] { position: absolute; left: 0; top: 0; width: 100%; }
  [data-print-hide], [data-print-hide] * { display: none !important; }
  [data-print-area] * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  [data-testid="booking-grid"] { max-height: none !important; overflow: visible !important; border-radius: 0 !important; }
  [data-testid="booking-grid"] table { width: 100% !important; min-width: 0 !important; table-layout: fixed !important; font-size: 7pt; line-height: 1.15; }
  [data-testid="booking-grid"] col { width: auto !important; }
  [data-testid="booking-grid"] col:first-child { width: 20mm !important; }
  [data-testid="booking-grid"] th { position: static !important; padding: 1mm !important; }
  [data-testid="booking-grid"] thead { display: table-header-group; }
  [data-testid="booking-grid"] tr { break-inside: avoid; }
  [data-testid="booking-grid"] [data-cell] { height: auto !important; min-height: 8mm; padding: 0.6mm 0.8mm !important; outline: none !important; }
  [data-testid="booking-grid"] [data-tone="available"] svg { display: none !important; }
  [data-testid="booking-grid"] button { color: inherit; }
}`;

/** Dark-mode users still print on white: drop the theme class for the print only (CRBS prints light). */
function usePrintInLight() {
  useEffect(() => {
    const root = document.documentElement;
    let restore = false;
    const before = () => {
      restore = root.classList.contains("dark");
      if (restore) root.classList.remove("dark");
    };
    const after = () => {
      if (restore) root.classList.add("dark");
      restore = false;
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
      after();
    };
  }, []);
}
