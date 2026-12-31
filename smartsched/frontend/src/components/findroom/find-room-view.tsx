"use client";
/**
 * /find-room (T1, docs/product/wave1-api.md §1): "Boş derslik bul". When (one date, a weekday in term weeks, or
 * a date range), what time (clock, periods, or a duration that may slide in a window), how many people, the
 * features (GET /rooms/facets), buildings and free text (the backend matches Turkish-insensitively). Results come
 * ranked with the backend's TR/EN reasons; one click opens the existing booking sheet prefilled with the room,
 * date and periods. Fewer than three free rooms → the backend's alternatives. Recent searches re-run in one click.
 *
 * Motion: none on search results (a frequent action; motion_designer §2.1). The booking sheet brings its own.
 */
import { Ban, Building2, CalendarClock, CalendarX, CheckCircle2, ChevronDown, CircleDashed, History, Hourglass, Loader2, PackageX, Search, ShieldAlert, SlidersHorizontal, Stamp, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { PolicyWhy } from "@/components/policies/policy-why";
import { PeakChip } from "./peak-chip";
import { useApprovalFirst, type EffectiveQuery } from "@/lib/api/booking-policies";
import { useSearchParams } from "next/navigation";
import { memo, useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { BusyLabel, busyProps, useBusyDelay } from "@/components/ui/busy-label";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { DateField } from "@/components/ui/date-field";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { Alert, Field, Loading, PageTitle, SelectField } from "@/components/admin/kit";
import { useHydrated } from "@/lib/use-hydrated";
import { WaitButton } from "@/components/bookings/wait-button";
import { BookSheet, type BookTarget } from "@/components/bookings/book-sheet";
import { focusAfter } from "@/components/bookings/focus-after";
import { useBookingFormat, useProfileLanguage } from "@/components/bookings/use-booking-format";
import { crbs, crbsKeys, useBookingContext, useBookingDates, useBookingGrid, type GridQuery } from "@/lib/api/crbs";
import { useSlotDisplay } from "@/components/bookings/use-slot-display";
import { scheduleDay } from "@/components/quick-reserve/quick-reserve-model";
import { errorText, pickLang, useFacets, useMyRequests, useRecentSearches, w1Keys, wave1, wave1Error, type Feature, type FindAlternative, type FindQuery, type FindResponse, type FindRow, type WaitIn } from "@/lib/api/wave1";
import { intlLocale, type MessageKey } from "@/lib/i18n";
import { productName } from "@/lib/i18n/product-names";
import { useI18n } from "@/lib/i18n/provider";
import { useReduce } from "@/lib/motion";
import { holidayName } from "@/lib/holiday";
import { cn } from "@/lib/utils";
import { altWhyQuery, asRequestable, buildQuery, calendarRefusal, clockDefaults, emptyForm, regridForm, searchFromParams, searchToParams, firstFreeDate, formFromRecent, isFeatureMiss, largestRooms, ownRequestFor, buildingLabel, periodOptions, recentParts, roomHref, SHOWN, slotsFor, spanRefusal, whyQuery, wholeSpan, type FindForm, type FormError, type TimeMode, type WhenMode } from "./find-room-model";
import { BareButton } from "@/components/shell/bare-button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { NoBookingTerm } from "@/components/bookings/no-booking-term";
import { useIsCompact, useIsPhone } from "@/components/bookings/use-is-phone";
import { PERIODS, usePeriodGridVersion } from "@/lib/time";
import { rememberRow, restoreRow } from "@/lib/row-place";

const STATUS: Record<string, { icon: LucideIcon; cls: string; key: MessageKey }> = {
  free: { icon: CheckCircle2, cls: "bg-status-feasible text-status-feasible-fg", key: "wave1.find.status.free" },
  // P8: a booking policy refuses this room for the search (the rule's words are the row's reason)
  policy: { icon: ShieldAlert, cls: "bg-status-infeasible text-status-infeasible-fg", key: "policies.find.status" },
  requestable: { icon: Stamp, cls: "bg-tint-soft text-tint-text", key: "wave1.find.status.requestable" },
  // T-R1-14: the caller's own open request holds the slot
  mine_pending: { icon: Hourglass, cls: "bg-tint-soft text-tint-text", key: "wave1.find.status.mine_pending" },
  partial: { icon: CircleDashed, cls: "bg-status-warning text-status-warning-fg", key: "wave1.find.status.partial" },
  busy: { icon: Ban, cls: "bg-status-preoccupied text-status-preoccupied-fg", key: "wave1.find.status.busy" },
  too_small: { icon: Users, cls: "bg-status-warning text-status-warning-fg", key: "wave1.find.status.too_small" },
  feature_missing: { icon: PackageX, cls: "bg-status-warning text-status-warning-fg", key: "wave1.find.status.feature_missing" },
  capacity_unknown: { icon: CircleDashed, cls: "bg-status-preoccupied text-status-preoccupied-fg", key: "wave1.find.status.capacity_unknown" },
  closed: { icon: CalendarX, cls: "bg-status-preoccupied text-status-preoccupied-fg", key: "wave1.find.status.closed" },
};

const ERROR_KEY: Record<FormError, MessageKey> = {
  date: "wave1.find.err.date",
  weeks: "wave1.find.err.weeks",
  range: "wave1.find.err.range",
  start: "wave1.find.err.start",
  end: "wave1.find.err.end",
  order: "wave1.find.err.order",
  window: "wave1.find.err.window",
};

/** ISO weekday names in the user's language (16 Feb 2026 is a Monday). */
function useWeekdayNames(): { long: string[]; short: string[] } {
  const { locale } = useI18n();
  return useMemo(() => {
    const tag = intlLocale(locale);
    const days = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2026, 1, 16 + i)));
    return {
      long: days.map((d) => new Intl.DateTimeFormat(tag, { weekday: "long", timeZone: "UTC" }).format(d)),
      short: days.map((d) => new Intl.DateTimeFormat(tag, { weekday: "short", timeZone: "UTC" }).format(d)),
    };
  }, [locale]);
}

export function FindRoomView() {
  const { t, locale } = useI18n();
  const reduce = useReduce();
  useProfileLanguage();
  const fmt = useBookingFormat();
  const qc = useQueryClient();
  const params = useSearchParams();
  const ctx = useBookingContext();
  const termId = ctx.data?.current_term_id ?? undefined;
  // with the term: without one the backend refuses (409) while no term covers today, and the form had no "today" at all
  const dates = useBookingDates({ term_id: termId }, ctx.isSuccess && termId != null);
  // FLT R2 #35: the room page is linked only for a viewer who may read rooms
  const canViewRoom = (ctx.data?.permissions ?? []).some((p) => p === "room.view" || p === "planning.view");
  const today = dates.data?.today ?? "";
  const facets = useFacets();
  const recent = useRecentSearches();
  const rooms = useQuery({ queryKey: ["crbs", "booking-rooms"], queryFn: () => crbs.bookings.rooms(), retry: false, staleTime: 60_000 });
  const buildings = useMemo(() => [...new Set((rooms.data ?? []).map((r) => r.building).filter((b): b is string => !!b))].sort((a, b) => a.localeCompare(b, "tr")), [rooms.data]);
  const kinds = useMemo(() => Object.fromEntries((facets.data ?? []).map((f) => [String(f.id), f.kind])), [facets.data]);
  // T-R1-10: approval-first on for the caller -> alternatives say "Talep et", like the results' `action: request`
  const approvalFirst = useApprovalFirst(rooms.data?.[0]?.id, termId);

  const [form, setForm] = useState<FindForm | null>(null);
  const [advOpen, setAdvOpen] = useState(false);
  const [dated, setDated] = useState(false);
  // #153: until the clock answers the date is the link's or empty, never an invented day (the field showed 01.01.2026)
  const linkedDate = params.get("date");
  // R18 NAI-002: the search made on this page is in the address and its answer in the cache for some minutes, so Back
  // from a room's page shows the same rooms at once; they are asked for again behind it
  const [opened] = useState(() => ({ body: searchFromParams(params), key: params.toString() }));
  const blank = emptyForm(linkedDate ?? "");
  // the form starts on the booking clock's "today" (the backend's, so the e2e clock and the term agree) or the link's
  // ?date= (ISO or GG.AA.YYYY); a switch flipped before the clock answered keeps its value but gets the real date
  if (!dated && today) {
    setDated(true);
    // HX12B-F02 / PER-F08: on a closed day (a Sunday) the form starts on the next teaching day, so "Ara" finds rooms
    const init = emptyForm(linkedDate ?? dates.data?.next_open ?? today);
    const text = params.get("text");
    const head = params.get("headcount");
    // a date the person typed meanwhile stays
    setForm((p) => (p ? { ...p, date: p.date || init.date, weekday: p.weekday === blank.weekday ? init.weekday : p.weekday, dateFrom: p.dateFrom || init.dateFrom, dateTo: p.dateTo || init.dateTo } : opened.body ? formFromRecent(opened.body, init) : { ...init, text: text ?? "", headcount: head ?? "" }));
  }
  // RF-16b: a late period grid moves the default clock fields the person has not changed (and the placeholders)
  const gridVersion = usePeriodGridVersion();
  const [grid, setGrid] = useState(() => ({ version: gridVersion, clocks: clockDefaults() }));
  if (grid.version !== gridVersion) {
    const clocks = clockDefaults();
    setGrid({ version: gridVersion, clocks });
    setForm((p) => (p ? regridForm(p, grid.clocks, clocks) : p));
  }
  const f = form ?? blank;
  const set = <K extends keyof FindForm>(k: K, v: FindForm[K]) => setForm((p) => ({ ...(p ?? f), [k]: v }));
  // W3-SLOT: the period selects read like the grid (the administrator's labels, hidden periods left out); the term's
  // periods come from one day grid, fetched only while the "periods" time mode is open
  const slot = useSlotDisplay();
  const gridDay = today ? scheduleDay(today, ctx.data?.sessions.find((s) => s.id === termId)) : undefined;
  const dayGrid = useBookingGrid({ display: "day", date: gridDay, term_id: termId }, f.time === "periods" && !!gridDay && ctx.isSuccess);
  const labelFormat = useMemo(() => ({ time: fmt.time, ordinal: (n: number) => t("slotDisplay.ordinal", { n }) }), [fmt, t]);
  const periodChoices = periodOptions(dayGrid.data?.periods, slot.display, labelFormat, [f.startPeriod, f.endPeriod]);

  const [formError, setFormError] = useState<FormError | null>(null);
  // FLT R2 #33: the API's 409 `calendar` (the date is in no open term) is shown on the date field, not in the results
  const [dateError, setDateError] = useState<string | null>(null);
  const [found, setFound] = useState<Found | null>(() => (opened.body ? (qc.getQueryData<Found>(answerKey(opened.key)) ?? null) : null));
  // T3: a new answer renders in slices, so a tap or a key is answered in between; the button stays busy until it shows
  const [applying, startApply] = useTransition();
  const [searchError, setSearchError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const busy = asking || applying;
  // T2: while searching again the old answer dims (after 120 ms, like the booking grid)
  const stale = useBusyDelay(busy && found !== null, 120);
  const lastQuery = useRef<ReturnType<typeof buildQuery> | null>(null);
  const resultsRef = useRef<HTMLElement>(null);
  // FL-R17-ACA-001: text that is no date leaves the form's date as it was. The rooms shown (or on their way) are for that
  // date, not for what the field says, so they go; the form does not submit until the field is right (ui/date-field)
  const search = useRef(0);
  const onRefused = useCallback((why: string | null) => {
    if (!why) return;
    search.current++;
    setFound(null);
    setAsking(false);
    setDateError(null);
  }, []);
  /** a recent search fills the form: fields that hold unreadable text start again */
  const [filled, setFilled] = useState(0);

  const run = async (next: FindForm = f, scroll = true, focus = scroll) => {
    const built = buildQuery(next, termId, kinds);
    if ("error" in built) {
      setFormError(built.error);
      return;
    }
    setFormError(null);
    setSearchError(null);
    setDateError(null);
    setAsking(true);
    lastQuery.current = built;
    const address = searchToParams(built.query);
    if (address !== window.location.search.slice(1)) window.history.replaceState(null, "", `${window.location.pathname}?${address}`);
    const mine = ++search.current;
    try {
      const res = await wave1.find.search(built.query);
      if (mine !== search.current) return;
      const answer: Found = { res, asked: built.query, headcount: Number(next.headcount) || 0, text: next.text.trim() };
      startApply(() => setFound(answer));
      qc.setQueryData(answerKey(address), answer);
      void qc.invalidateQueries({ queryKey: w1Keys.recent });
      const glide = scroll && window.matchMedia("(max-width: 1023px)").matches;
      if (glide) resultsRef.current?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
      // T-R1-12 (R1-A-15): the result summary takes the focus (its role=status announces the count); a quiet
      // refresh after closing the sheet leaves the focus where the sheet put it
      if (focus) focusAfter(['[data-testid="fr-summary"]'], 0, undefined, { preventScroll: glide });
    } catch (e) {
      if (mine !== search.current) return;
      const err = wave1Error(e);
      const calendar = calendarRefusal(err, locale);
      if (calendar) {
        setDateError(calendar);
        setFound(null); // R20 NAI-002: the rooms shown were for another date
        focusAfter(["#fr-date"], 0);
      } else if (err.status === 429) setSearchError(t("wave1.find.rateLimited"));
      else setSearchError(errorText(err, locale));
    } finally {
      if (mine === search.current) setAsking(false);
    }
  };

  // reserve: the room's day grid (the sheet needs it), its periods for the result's span
  const [target, setTarget] = useState<BookTarget | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const reserve = async (key: string, roomId: number, date: string, start: number, end: number, request = false) => {
    setOpening(key);
    try {
      const info = rooms.data?.find((r) => r.id === roomId) ?? (await crbs.bookings.room(roomId));
      // FLT R2 #33: the grid of the term the result was found in (a spring date searched in autumn)
      const q: GridQuery = { display: "day", date, term_id: found?.res.term_id ?? termId, room_group_id: info.room_group_id ?? undefined };
      const fetched = await qc.fetchQuery({ queryKey: crbsKeys.grid(q), queryFn: () => crbs.bookings.grid(q), staleTime: 0 });
      const grid = request ? asRequestable(fetched, roomId, date, start, end) : fetched;
      // T-R2-14: the whole promised window or nothing (a stale card never opens a trimmed sheet)
      const span = wholeSpan(slotsFor(grid, roomId, date, start, end));
      if (!span) {
        // BUG-01: a closed day (Sunday, a holiday) says so; only a period booked meanwhile is "az önce doldu"
        toast.error(t(spanRefusal(slotsFor(grid, roomId, date, start, end)) === "closed" ? "wave1.find.dayClosed" : "wave1.find.notFree"));
        // R3-S-02: the pressed card leaves with the refreshed list, so the refreshed summary takes the focus (not <body>)
        void run(f, false, true);
        return;
      }
      setTarget({ slot: span[0]!, grid, span });
    } catch (e) {
      toast.error(errorText(wave1Error(e), locale));
    } finally {
      setOpening(null);
    }
  };

  // stable handlers for the memoised results: they always run the newest closure
  const clearText = () => {
    const next = { ...f, text: "" };
    setForm(next);
    void run(next, false, true);
  };
  // #276: every searched day is closed: the same search on the next day one can book on
  const goDate = (date: string) => {
    const next: FindForm = { ...f, when: "date", date };
    setForm(next);
    void run(next, false, true);
  };
  const latest = useRef({ reserve, clearText, goDate, again: () => run(f, false) });
  useEffect(() => {
    latest.current = { reserve, clearText, goDate, again: () => run(f, false) };
  });
  // once, when the form stands (the kinds of the features decide how they are asked for)
  const againReady = opened.body !== null && dated && !facets.isPending;
  const asked = useRef(false);
  useEffect(() => {
    if (!againReady || asked.current) return;
    asked.current = true;
    void latest.current.again();
  }, [againReady]);
  const onReserve = useCallback<Reserve>((...a) => void latest.current.reserve(...a), []);
  const onClearText = useCallback(() => latest.current.clearText(), []);
  const onGoDate = useCallback((date: string) => latest.current.goDate(date), []);

  const days = useWeekdayNames();
  const compact = useIsCompact();
  // the search waits for the clock; when that request failed a typed date is enough
  const waiting = !dated && !dates.isError;
  const phone = useIsPhone();
  const [moreOpen, setMoreOpen] = useState(false);
  // the form starts from the backend's booking clock and the user's facets: client-only (no #418 mismatch)
  const hydrated = useHydrated();
  if (!hydrated) return <Loading />;

  // features, buildings, free text and the two switches: inline on desktop, a "Filters" sheet below 1024 px
  const examSwitch = (
    <label className="flex min-h-11 items-center justify-between gap-3 type-callout text-label-1 pointer-fine:min-h-8">
      {t("wave1.find.exam")}
      <Switch checked={f.purpose === "exam"} onCheckedChange={(v) => set("purpose", v ? "exam" : "teaching")} aria-label={t("wave1.find.exam")} />
    </label>
  );
  // FLT R2 #36: on the phone the text field leads the sheet (reachable without scrolling); the desktop fold keeps its order
  const textField = (
    <Field label={t("wave1.find.text")} htmlFor="fr-text" hint={t("wave1.find.textHint")}>
      <Input id="fr-text" type="search" value={f.text} placeholder={t("wave1.find.textPlaceholder")} onChange={(e) => set("text", e.target.value)} data-testid="fr-text" />
    </Field>
  );
  const advanced = (
    <>
      {compact ? textField : null}
      {examSwitch}
      {facets.data?.length ? <FeaturePicker facets={facets.data} value={f.features} onChange={(v) => set("features", v)} /> : null}

      {buildings.length ? (
        <div className="flex flex-col gap-1.5">
          <span className="type-footnote font-medium text-label-2">{t("wave1.find.buildings")}</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("wave1.find.buildings")}>
            {buildings.map((b) => (
              <Chip key={b} size="sm" icon={<Building2 aria-hidden />} selected={f.buildings.includes(b)} onSelectedChange={(on) => set("buildings", on ? [...f.buildings, b] : f.buildings.filter((x) => x !== b))}>
                {buildingLabel(b, t)}
              </Chip>
            ))}
          </div>
        </div>
      ) : null}
      {compact ? null : textField}

      {/* touch: each row is a 44 px label (the whole row toggles), so the switches' hit areas never overlap (M-02) */}
      <div className="flex flex-col gap-2 pointer-coarse:gap-0">
        <label className="flex items-center justify-between gap-3 type-callout text-label-1 pointer-coarse:min-h-11">
          {t("wave1.find.showBusy")}
          <Switch checked={f.showBusy} onCheckedChange={(v) => set("showBusy", v)} aria-label={t("wave1.find.showBusy")} />
        </label>
        {f.when === "date" ? (
          <label className="flex items-center justify-between gap-3 type-callout text-label-1 pointer-coarse:min-h-11">
            {t("wave1.find.otherDays")}
            <Switch checked={f.otherDays} onCheckedChange={(v) => set("otherDays", v)} aria-label={t("wave1.find.otherDays")} />
          </label>
        ) : null}
      </div>
    </>
  );
  const moreCount = (f.purpose === "exam" ? 1 : 0) + Object.keys(f.features).length + f.buildings.length + (f.text.trim() ? 1 : 0) + (f.showBusy ? 1 : 0) + (f.when === "date" && f.otherDays ? 1 : 0);

  // E2EB-F03: no bookable term yet (empty install): say why and the next step, never a form whose Ara stays off
  if (ctx.isSuccess && ctx.data?.current_term_id == null)
    return (
      <div className="flex flex-col gap-5" data-testid="find-room">
        <PageTitle title={t("wave1.find.title")} subtitle={t("wave1.find.lead")} />
        <NoBookingTerm testId="fr-no-term" />
      </div>
    );

  return (
    <div className={cn("flex flex-col gap-5", compact && "pb-20")} data-testid="find-room">
      <PageTitle title={t("wave1.find.title")} subtitle={t("wave1.find.lead")} />
      {/* F-MA-1: one shrinkable column below lg (an implicit grid column is as wide as its widest min-content; a
          fieldset is min-content wide by default: the search form ran to 559 px at 200 % text) */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(20rem,22.5rem)_minmax(0,1fr)] lg:items-start">
        <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-16">
          <Card className="gap-0 overflow-visible px-4 py-4">
            <form
              id="fr-form"
              className="flex flex-col gap-4"
              aria-label={t("wave1.find.title")}
              onSubmit={(e) => {
                e.preventDefault();
                void run();
              }}
            >
              <fieldset className="flex min-w-0 flex-col gap-2">
                <legend className="mb-2 type-headline text-label-1">{t("wave1.find.when")}</legend>
                <SegmentedControl<WhenMode>
                  aria-label={t("wave1.find.when")}
                  size="sm"
                  fill
                  value={f.when}
                  onValueChange={(v) => set("when", v)}
                  options={[
                    { value: "date", label: t("wave1.find.mode.date") },
                    { value: "weekday", label: t("wave1.find.mode.weekday") },
                    { value: "range", label: t("wave1.find.mode.range") },
                  ]}
                />
                {f.when === "date" ? (
                  <Field label={t("wave1.find.date")} htmlFor="fr-date" error={formError === "date" ? t(ERROR_KEY.date) : null}>
                    {/* FLT R2 #33: a 409 `calendar` marks the field itself (aria-invalid on the input, the field surface paints it) */}
                    <DateField
                      key={filled}
                      id="fr-date"
                      onRefused={onRefused}
                      value={f.date}
                      onChange={(v) => {
                        setDateError(null);
                        set("date", v);
                      }}
                      invalid={!!dateError}
                      aria-describedby={dateError ? "fr-date-error" : undefined}
                      data-testid="fr-date"
                    />
                    {dateError ? (
                      <p id="fr-date-error" role="alert" className="type-footnote text-status-infeasible-fg" data-testid="fr-date-error">
                        {dateError}
                      </p>
                    ) : null}
                  </Field>
                ) : f.when === "weekday" ? (
                  <div className="grid grid-cols-2 gap-2">
                    <Field label={t("wave1.find.weekday")} htmlFor="fr-weekday">
                      <SelectField id="fr-weekday" value={String(f.weekday)} onChange={(e) => set("weekday", Number(e.target.value))}>
                        {days.long.slice(0, 6).map((d, i) => (
                          <option key={d} value={i + 1}>
                            {d}
                          </option>
                        ))}
                      </SelectField>
                    </Field>
                    <Field label={t("wave1.find.weeks")} htmlFor="fr-weeks" hint={t("wave1.find.weeksHint")} error={formError === "weeks" ? t(ERROR_KEY.weeks) : null}>
                      <Input id="fr-weeks" inputMode="numeric" placeholder="3-5, 7" value={f.weeks} onChange={(e) => set("weeks", e.target.value)} />
                    </Field>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    <div className="grid grid-cols-2 gap-2">
                      <Field label={t("wave1.find.from")} htmlFor="fr-from" error={formError === "range" ? t(ERROR_KEY.range) : null}>
                        <DateField key={`from${filled}`} onRefused={onRefused} id="fr-from" value={f.dateFrom} onChange={(v) => set("dateFrom", v)} />
                      </Field>
                      <Field label={t("wave1.find.to")} htmlFor="fr-to">
                        <DateField key={`to${filled}`} onRefused={onRefused} id="fr-to" value={f.dateTo} min={f.dateFrom || undefined} onChange={(v) => set("dateTo", v)} />
                      </Field>
                    </div>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("wave1.find.onDays")}>
                      {days.short.slice(0, 6).map((d, i) => (
                        <Chip key={d} size="sm" selected={f.weekdays.includes(i + 1)} onSelectedChange={(on) => set("weekdays", on ? [...f.weekdays, i + 1] : f.weekdays.filter((x) => x !== i + 1))} aria-label={days.long[i]}>
                          {d}
                        </Chip>
                      ))}
                    </div>
                  </div>
                )}
              </fieldset>

              <fieldset className="flex min-w-0 flex-col gap-2">
                <legend className="mb-2 type-headline text-label-1">{t("wave1.find.time")}</legend>
                <SegmentedControl<TimeMode>
                  aria-label={t("wave1.find.time")}
                  size="sm"
                  fill
                  value={f.time}
                  onValueChange={(v) => set("time", v)}
                  options={[
                    { value: "clock", label: t("wave1.find.mode.clock") },
                    { value: "periods", label: t("wave1.find.mode.periods") },
                    { value: "duration", label: t("wave1.find.mode.duration") },
                  ]}
                />
                {f.time === "clock" ? (
                  <div className="grid grid-cols-2 gap-2">
                    <Field label={t("wave1.find.start")} htmlFor="fr-start" error={formError === "start" ? t(ERROR_KEY.start) : null}>
                      <Input id="fr-start" inputMode="numeric" placeholder={PERIODS[2].start} value={f.start} onChange={(e) => set("start", e.target.value)} data-testid="fr-start" />
                    </Field>
                    <Field label={t("wave1.find.end")} htmlFor="fr-end" error={formError === "end" || formError === "order" ? t(ERROR_KEY[formError]) : null}>
                      <Input id="fr-end" inputMode="numeric" placeholder={PERIODS[4].end} value={f.end} onChange={(e) => set("end", e.target.value)} data-testid="fr-end" />
                    </Field>
                  </div>
                ) : f.time === "periods" ? (
                  <div className="grid grid-cols-2 gap-2">
                    <Field label={t("wave1.find.fromPeriod")} htmlFor="fr-p1">
                      <SelectField id="fr-p1" value={String(f.startPeriod)} onChange={(e) => set("startPeriod", Number(e.target.value))} data-testid="fr-p1">
                        {periodChoices.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </SelectField>
                    </Field>
                    <Field label={t("wave1.find.toPeriod")} htmlFor="fr-p2" error={formError === "order" ? t(ERROR_KEY.order) : null}>
                      <SelectField id="fr-p2" value={String(f.endPeriod)} onChange={(e) => set("endPeriod", Number(e.target.value))} data-testid="fr-p2">
                        {periodChoices.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </SelectField>
                    </Field>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    <Field label={t("wave1.find.duration")} htmlFor="fr-dur">
                      <SelectField id="fr-dur" value={String(f.durationPeriods)} onChange={(e) => set("durationPeriods", Number(e.target.value))}>
                        {Array.from({ length: 8 }, (_, i) => (
                          <option key={i} value={i + 1}>
                            {t("wave1.find.periodsN", { n: i + 1 })}
                          </option>
                        ))}
                      </SelectField>
                    </Field>
                    <Field label={t("wave1.find.between")} htmlFor="fr-w1" error={formError === "start" ? t(ERROR_KEY.start) : null}>
                      <Input id="fr-w1" inputMode="numeric" value={f.windowStart} onChange={(e) => set("windowStart", e.target.value)} />
                    </Field>
                    <Field label={t("wave1.find.and")} htmlFor="fr-w2" error={formError === "window" ? t(ERROR_KEY.window) : null}>
                      <Input id="fr-w2" inputMode="numeric" value={f.windowEnd} onChange={(e) => set("windowEnd", e.target.value)} />
                    </Field>
                  </div>
                )}
              </fieldset>

              <Field label={t("wave1.find.headcount")} htmlFor="fr-head" hint={t("wave1.find.headcountHint")}>
                <Input id="fr-head" type="number" min={0} max={5000} inputMode="numeric" placeholder="0" value={f.headcount} onChange={(e) => set("headcount", e.target.value)} data-testid="fr-headcount" />
              </Field>

              {compact ? (
                <Button variant="outline" onClick={() => setMoreOpen(true)} aria-haspopup="dialog" className="self-start" data-testid="fr-filters-open" data-tour="find-room-filters">
                  <SlidersHorizontal aria-hidden />
                  {moreCount ? t("reserve.filters.openCount", { n: moreCount }) : t("reserve.filters.open")}
                </Button>
              ) : (
                // HX12B-F02 / PER-F08: date, time and head count stay; the rest waits behind "Gelişmiş" (open when set);
                // E2EB-F06: the desktop "Göster" anchor of find_room.filters (the phone's is the Filtreler button)
                <details className="group rounded-xl" open={advOpen || moreCount > 0} onToggle={(e) => setAdvOpen(e.currentTarget.open)} data-testid="fr-advanced" data-tour="find-room-filters">
                  <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg py-1 type-callout text-label-2 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus) pointer-coarse:min-h-11">
                    <ChevronDown className="size-4 transition-transform duration-(--dur-fast) group-open:rotate-180" aria-hidden />
                    {moreCount ? t("wave1.find.advancedN", { n: moreCount }) : t("wave1.find.advanced")}
                  </summary>
                  <div className="mt-3 flex flex-col gap-4">{advanced}</div>
                </details>
              )}

              {/* desktop: the search button closes the form; phones / tablets get the page-level capsule below (T-R2-10) */}
              {!compact ? (
                <Button type="submit" {...busyProps(busy, waiting)} className="min-h-11 w-full" data-testid="fr-search">
                  <BusyLabel busy={busy} label={t("busy.searching")} icon={<Search aria-hidden />}>
                  {busy ? t("wave1.find.searching") : t("wave1.find.search")}</BusyLabel>
                </Button>
              ) : null}
            </form>
          </Card>
          <RecentSearches
            items={recent.data ?? []}
            facets={facets.data ?? []}
            onPick={(body) => {
              const next = formFromRecent(body, f);
              setFilled((n) => n + 1);
              setForm(next);
              void run(next);
            }}
          />
        </div>

        <section ref={resultsRef} aria-labelledby="fr-results" aria-busy={busy} className="flex min-w-0 scroll-mt-16 flex-col gap-3">
          <h2 id="fr-results" className="sr-only">
            {t("wave1.find.results")}
          </h2>
          {searchError ? <Alert tone="error">{searchError}</Alert> : null}
          {!found && !searchError && !busy ? <p className="py-6 type-callout text-label-2">{t("wave1.find.empty")}</p> : null}
          {!found && busy ? (
            <div className="flex flex-col gap-2" aria-hidden data-testid="fr-results-loading">
              <Skeleton className="h-7 w-2/3 rounded-md" />
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-16 w-full rounded-xl" />
              ))}
            </div>
          ) : null}
          {found ? (
            <div data-stale={stale ? "true" : undefined} className="flex min-w-0 flex-col gap-3 transition-opacity duration-(--dur-fast) data-[stale=true]:opacity-60" data-testid="fr-results-wrap">
              <FindResults found={found} termId={termId} canViewRoom={canViewRoom} approvalFirst={approvalFirst} opening={opening} onReserve={onReserve} onClearText={onClearText} onGoDate={onGoDate} />
            </div>
          ) : null}
        </section>
      </div>
      <Sheet open={compact && moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side={phone ? "bottom" : "right"} className="gap-0 data-[side=bottom]:max-h-[92dvh] data-[side=right]:sm:max-w-md" data-testid="fr-filters-sheet">
          <SheetHeader className="px-5 pt-5">
            <SheetTitle className="type-title-3">{t("reserve.filters.open")}</SheetTitle>
            <SheetDescription className="sr-only">{t("wave1.find.lead")}</SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 scroll-py-4 flex-col gap-4 overflow-y-auto overscroll-contain px-5 pt-4 pb-5">{advanced}</div>
          <div className="flex items-center gap-2 border-t border-hairline px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] max-sm:pb-4">
            {moreCount ? (
              <Button variant="ghost" onClick={() => setForm((p) => ({ ...(p ?? f), features: {}, buildings: [], text: "", showBusy: false, otherDays: false }))} data-testid="fr-filters-reset">
                {t("reserve.filters.reset")}
              </Button>
            ) : null}
            {/* FLT R2 #36: the sheet applies its picks and closes; the single "Ara" stays the page capsule (one search per Ara) */}
            <Button className="ml-auto min-w-32" onClick={() => setMoreOpen(false)} data-testid="fr-filters-apply">
              {t("wave1.find.applyFilters")}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
      {/* T-R2-10 (R2-A-04, MOBILE M-05): on phones and tablets "Ara" is a capsule fixed above the tab bar, so it stays in
          thumb reach while the form and the results scroll (the sticky wrapper inside the form card left with the card) */}
      {compact ? (
        <div className="fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[calc(var(--shell-bottom-h)+0.75rem)] left-[max(1rem,env(safe-area-inset-left))] z-20 rounded-3xl glass-chrome [--mat-chrome-filter:none] [--mat-chrome:var(--mat-chrome-solid)] p-1.5 shadow-elev-2" data-testid="fr-search-capsule">
          <Button type="submit" form="fr-form" {...busyProps(busy, waiting)} className="w-full" data-testid="fr-search">
            <BusyLabel busy={busy} label={t("busy.searching")} icon={<Search aria-hidden />}>
            {busy ? t("wave1.find.searching") : t("wave1.find.search")}</BusyLabel>
          </Button>
        </div>
      ) : null}
      <BookSheet
        target={target}
        fmt={fmt}
        onStale={() => void run(f, false)}
        onOpenChange={(o) => {
          if (o) return;
          setTarget(null);
          // the slot may now be booked or requested: refresh the ranking quietly
          if (found) void run(f, false);
        }}
      />
    </div>
  );
}


/* -------------------------------------------------------------------------------------- results */

/** One answer and the search it belongs to: the rows keep the searched head count while the form changes. */
interface Found {
  /** the search that was sent (W3E-23: what one waits for) */
  asked: FindQuery;
  res: FindResponse;
  headcount: number;
  text: string;
}
const answerKey = (search: string) => ["find-room", "answer", search] as const;
type Reserve = (key: string, roomId: number, date: string, start: number, end: number, request?: boolean) => void;

/**
 * The answer. Memoised (motion audit T3): typing in the form, a switch or the filters sheet no longer renders up to a
 * hundred rows again; a new answer is applied in a transition, and the folded rooms are rendered when they are opened.
 */
const FindResults = memo(function FindResults({ found, termId, canViewRoom, approvalFirst, opening, onReserve, onClearText, onGoDate }: { found: Found; termId: number | undefined; canViewRoom: boolean; approvalFirst: boolean; opening: string | null; onReserve: Reserve; onClearText: () => void; onGoDate: (date: string) => void }) {
  const { t, n, locale } = useI18n();
  const fmt = useBookingFormat();
  const [othersOpen, setOthersOpen] = useState(false);
  const { res: result, asked, headcount, text } = found;
  const results = result.results;
  const free = results.filter((r) => SHOWN.has(r.status));
  const others = results.filter((r) => !SHOWN.has(r.status));
  // FLT R2 #33: the term the result was found in (the API resolves it from the date); the current term until then
  const resultTerm = result.term_id ?? termId;
  // FLT R2 #37 (F-03 S08): nothing fits the head count: the three largest rooms and a split hint instead of a bare "none"
  const largest = !free.length && headcount > 0 ? largestRooms(result) : [];
  // FLT R2 #35: the room page on the searched date (the result's first date)
  const roomDate = result.slots[0]?.date ?? null;
  const linkFor = (roomId: number, date: string | null) => (canViewRoom ? roomHref(roomId, date) : null);
  // T-R1-14: the own open requests behind "Talebiniz bekliyor" rows (a link to the request)
  const mine = useMyRequests(results.some((r) => r.status === "mine_pending"));
  const ownRequest = (r: FindRow) => ownRequestFor(r.room_id, result.slots.map((x) => x.date), r.start_period, r.end_period, mine.data ?? []);
  const allClosed = !result.slots.length && result.closed_dates.length > 0;
  const blocked = text ? null : result.blocked;
  const alts = result.alternatives;
  const nearAlts = alts.filter((a) => !isFeatureMiss(a));
  const featureMiss = alts.filter(isFeatureMiss);
  const multi = result.slots.length > 1;
  const { too_small: tooSmall = 0, no_exam_capacity: noExam = 0 } = result.summary?.left_out ?? {};
  const leftOut = [tooSmall ? t("wave1.find.leftOutSmall", { n: n(tooSmall) }) : null, noExam ? t("wave1.find.leftOutNoExam", { n: n(noExam) }) : null].filter(Boolean);
  // W3E-23: one full slot can be waited for: one date and fixed times, not an exam or a word search
  const one = result.slots.length === 1 ? result.slots[0]! : null;
  const slotIn: WaitIn | null = one && result.duration_periods === one.end_period - one.start_period + 1 && asked.purpose !== "exam" && !asked.text ? { ...one, term_id: resultTerm } : null;
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-2" role="status" aria-live="polite">
        <p className="type-title-3 text-label-1 outline-hidden" data-testid="fr-summary" tabIndex={-1} data-focus-fallback>
          {result.summary ? (locale === "tr" ? result.summary.text_tr : result.summary.text_en) : t("wave1.find.count", { n: results.length })}
        </p>
        {/* the search window only: the server timing is no end-user fact (R1-A-08) */}
        {result.time ? (
          <p className="type-footnote text-label-3 tabular-nums">
            {fmt.time(result.time.start)}–{fmt.time(result.time.end)}
          </p>
        ) : null}
        {/* FL-R14: an exam search with 60 people showed 3 rooms and never said that 29 have no exam capacity on record */}
        {leftOut.length ? (
          <p className="w-full type-footnote text-label-2" data-testid="fr-left-out">
            {t("wave1.find.leftOut", { why: leftOut.join(", ") })}
          </p>
        ) : null}
      </div>
      {/* AS-17: a hint when the searched time is a peak hour (the results are unchanged) */}
      <PeakChip termId={resultTerm} slot={result.slots[0]} />
      {result.closed_dates.length ? (
        <Alert
          tone="warning"
          title={t("wave1.find.closedTitle", { n: result.closed_dates.length })}
          data-testid="fr-closed"
        >
          {result.closed_dates
            .slice(0, 6)
            .map((c) => `${fmt.short(c.date)}${c.label ? ` (${pickLang(c.label, locale)})` : c.holiday ? ` (${holidayName(c.holiday, t)})` : ""}`)
            .join(", ")}
          {result.next_open ? (
            // under the reason: beside it the button left the text a 70 px column on a phone
            <div className="mt-2">
              <Button size="sm" className="pointer-coarse:min-h-11" onClick={() => onGoDate(result.next_open!)} data-testid="fr-next-open">
                {t("wave1.find.searchOn", { date: fmt.long(result.next_open) })}
              </Button>
            </div>
          ) : null}
        </Alert>
      ) : null}
      {free.length ? (
        <Card className="gap-0 overflow-hidden py-0">
          <ul data-testid="fr-results">
            {free.map((r, i) => (
              <ResultRow key={r.room_id} row={r} rank={i + 1} multi={multi} headcount={headcount} opening={opening === `r${r.room_id}`} why={whyQuery(r, result.slots, resultTerm)} href={linkFor(r.room_id, firstFreeDate(r, result.slots) ?? roomDate)} ownRequest={r.status === "mine_pending" ? ownRequest(r) : null} onReserve={() => {
                const date = firstFreeDate(r, result.slots);
                if (date) onReserve(`r${r.room_id}`, r.room_id, date, r.start_period, r.end_period, r.action === "request");
              }} />
            ))}
          </ul>
        </Card>
      ) : (
        <div className="flex w-full flex-col items-start gap-2" data-testid="fr-none">
          {/* #277: hours a booking rule closes say so; "no free room" would send the person looking for one */}
          {allClosed ? null : blocked ? (
            <p className="type-callout text-label-1" data-testid="fr-blocked">
              {pickLang(blocked, locale)}
            </p>
          ) : (
            <p className="type-callout text-label-2">{text ? t("wave1.find.noneText", { text: text }) : t("wave1.find.noneFree")}</p>
          )}
          {/* waiting helps only for a taken room the person could book once it is free (older servers do not say) */}
          {slotIn && result.waitable !== false ? <WaitButton slot={{ ...slotIn, headcount: asked.headcount, features: asked.features, buildings: asked.buildings }} /> : null}
          {largest.length ? (
            <>
              <p className="type-callout text-label-1">{t("wave1.find.splitHint", { n: headcount })}</p>
              <h3 className="mt-1 type-headline text-label-1">{t("wave1.find.largest")}</h3>
              <Card variant="plain" className="w-full gap-0 overflow-hidden py-0">
                <ul data-testid="fr-largest">
                  {largest.map((r, i) => (
                    <ResultRow key={r.room_id} row={r} rank={i + 1} multi={false} headcount={headcount} opening={false} href={linkFor(r.room_id, roomDate)} />
                  ))}
                </ul>
              </Card>
            </>
          ) : null}
          {text ? (
            <Button
              size="sm"
              variant="outline"
              onClick={onClearText}
              data-testid="fr-clear-text"
            >
              {t("wave1.find.clearText")}
            </Button>
          ) : null}
        </div>
      )}
      {alts.length ? (
        <section aria-labelledby="fr-alts" className="flex flex-col gap-2">
          <h3 id="fr-alts" className="type-headline text-label-1">
            {t("wave1.find.alternatives")}
          </h3>
          <p className="type-footnote text-label-2">{t("wave1.find.alternativesLead")}</p>
          <Card variant="plain" className="gap-0 overflow-hidden py-0">
            <ul data-testid="fr-alternatives">
              {nearAlts.map((a, i) => (
                <AlternativeRow key={`${a.kind}-${a.room_id}-${i}`} alt={a} termId={resultTerm} request={approvalFirst} opening={opening === `a${i}`} href={linkFor(a.room_id, a.dates[0] ?? a.date ?? roomDate)} onReserve={() => {
                  const date = a.dates[0] ?? a.date ?? result.slots[0]?.date;
                  if (date) onReserve(`a${i}`, a.room_id, date, a.start_period, a.end_period);
                }} />
              ))}
            </ul>
          </Card>
          {/* T-R1-14 (R1-A-07): rooms lacking the one asked feature are not near fits: folded away */}
          {featureMiss.length ? (
            <details className="group rounded-xl" data-testid="fr-feature-missing">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg py-1 type-callout text-label-2 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus) pointer-coarse:min-h-11">
                <ChevronDown className="size-4 transition-transform duration-(--dur-fast) group-open:rotate-180" aria-hidden />
                {t("wave1.find.featureMissingN", { n: featureMiss.length })}
              </summary>
              <Card variant="plain" className="mt-2 gap-0 overflow-hidden py-0">
                <ul>
                  {featureMiss.map((a, i) => (
                    <AlternativeRow key={`fm-${a.room_id}-${i}`} alt={a} termId={resultTerm} request={approvalFirst} opening={false} href={linkFor(a.room_id, a.dates[0] ?? a.date ?? roomDate)} onReserve={() => undefined} />
                  ))}
                </ul>
              </Card>
            </details>
          ) : null}
        </section>
      ) : null}
      {others.length ? (
        <details className="group rounded-xl" onToggle={(e) => setOthersOpen(e.currentTarget.open)} data-testid="fr-others">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg py-1 type-callout text-label-2 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus) pointer-coarse:min-h-11">
            <ChevronDown className="size-4 transition-transform duration-(--dur-fast) group-open:rotate-180" aria-hidden />
            {t("wave1.find.othersN", { n: others.length })}
          </summary>
          <Card variant="plain" className="mt-2 gap-0 overflow-hidden py-0">
            <ul>
              {(othersOpen ? others : []).map((r, i) => (
                <ResultRow key={r.room_id} row={r} rank={free.length + i + 1} multi={multi} headcount={headcount} opening={false} why={whyQuery(r, result.slots, resultTerm)} href={linkFor(r.room_id, roomDate)} wait={slotIn && r.status === "busy" ? { ...slotIn, room_id: r.room_id } : null} />
              ))}
            </ul>
          </Card>
        </details>
      ) : null}
    </>
  );
});

/* ------------------------------------------------------------------------------------- features */

function FeaturePicker({ facets, value, onChange }: { facets: Feature[]; value: FindForm["features"]; onChange: (v: FindForm["features"]) => void }) {
  const { t, locale } = useI18n();
  const setOne = (id: number, v: true | number | number[] | null) => {
    const next = { ...value };
    if (v === null || (Array.isArray(v) && v.length === 0)) delete next[String(id)];
    else next[String(id)] = v;
    onChange(next);
  };
  const booleans = facets.filter((x) => x.kind === "BOOLEAN");
  const numbers = facets.filter((x) => x.kind === "NUMBER");
  const options = facets.filter((x) => x.kind === "SELECT" || x.kind === "MULTISELECT");
  return (
    <div className="flex flex-col gap-2" data-testid="fr-features">
      <span className="type-footnote font-medium text-label-2">{t("wave1.find.features")}</span>
      {booleans.length ? (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("wave1.find.features")}>
          {booleans.map((x) => {
            const n = x.counts?.true;
            return (
              <Chip key={x.id} size="sm" selected={value[String(x.id)] === true} onSelectedChange={(on) => setOne(x.id, on ? true : null)} data-testid={`fr-feature-${x.id}`}>
                {productName(x.name, locale)}
                {n !== undefined ? <span className="text-label-3 tabular-nums">{n}</span> : null}
              </Chip>
            );
          })}
        </div>
      ) : null}
      {numbers.map((x) => {
        const v = value[String(x.id)];
        return (
          <label key={x.id} className="flex items-center justify-between gap-3 type-callout text-label-1">
            <span className="min-w-0 truncate">{x.name}</span>
            <span className="flex items-center gap-1.5 type-footnote text-label-2">
              ≥
              <Input
                type="number"
                min={0}
                inputMode="decimal"
                className="h-7 w-20 pointer-coarse:h-11 pointer-coarse:w-24"
                aria-label={t("wave1.find.atLeast", { name: x.name })}
                value={typeof v === "number" ? v : ""}
                onChange={(e) => setOne(x.id, e.target.value === "" ? null : Math.max(0, Number(e.target.value)))}
              />
              {x.unit ?? ""}
            </span>
          </label>
        );
      })}
      {options.map((x) => {
        const v = value[String(x.id)];
        const picked = Array.isArray(v) ? v : [];
        return (
          <div key={x.id} className="flex flex-col gap-1" role="group" aria-label={x.name}>
            <span className="type-footnote text-label-3">{x.name}</span>
            <div className="flex flex-wrap gap-1.5">
              {x.options.map((o) => (
                <Chip key={o.id} size="sm" selected={picked.includes(o.id)} onSelectedChange={(on) => setOne(x.id, on ? [...picked, o.id] : picked.filter((p) => p !== o.id))}>
                  {o.value}
                </Chip>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* --------------------------------------------------------------------------------------- results */

function StatusTag({ status }: { status: string }) {
  const { t } = useI18n();
  const s = STATUS[status] ?? STATUS.busy!;
  return (
    <span className={cn("inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 type-caption", s.cls)} data-status={status}>
      <s.icon className="size-3.5" aria-hidden />
      {t(s.key)}
    </span>
  );
}

/** Seats used by the group: a static bar (no animation: it changes on every search). */
function FitBar({ capacity, headcount }: { capacity: number; headcount: number }) {
  const { t } = useI18n();
  if (!capacity || !headcount) return null;
  const used = Math.min(1, headcount / capacity);
  return (
    <span className="flex items-center gap-1.5" aria-label={t("wave1.find.fitAria", { used: headcount, cap: capacity })}>
      <span aria-hidden className="relative block h-1.5 w-16 overflow-hidden rounded-full bg-fill-1">
        <span className="absolute inset-y-0 left-0 rounded-full bg-(--accent)" style={{ width: `${Math.round(used * 100)}%` }} />
      </span>
      <span aria-hidden className="type-caption text-label-3 tabular-nums">
        {headcount}/{capacity}
      </span>
    </span>
  );
}

/** FLT R2 #35: the room code opens the room page (week grid, details) on the searched date; 44 px on touch, before the primary action in the tab order.
 *  FLT R4 #91 (MOBILE.md M-02): the link was only as wide as "A 105" (37 px); on coarse pointers it is at least 44 px wide
 *  too, the text left-aligned with the card (the hit area grows to the right). */
export const ROOM_LINK_CLASS = "inline-flex items-center rounded-sm outline-hidden hover:text-tint-text hover:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus) pointer-coarse:min-h-11 pointer-coarse:min-w-11";
function RoomLink({ href, name, code }: { href: string; name: string; code: string }) {
  const { t } = useI18n();
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => (ref.current ? restoreRow(code, ref.current) : undefined), [code]);
  return (
    <Link ref={ref} href={href} onClick={(e) => rememberRow(code, e.currentTarget)} className={ROOM_LINK_CLASS} aria-label={t("wave1.find.openRoom", { room: name })} data-testid={`fr-room-link-${code}`}>
      {name}
    </Link>
  );
}

function ResultRow({ row: r, rank, multi, headcount, opening, onReserve, why, href = null, ownRequest = null, wait = null }: { row: FindRow; rank: number; multi: boolean; headcount: number; opening: boolean; onReserve?: () => void; why?: EffectiveQuery; href?: string | null; ownRequest?: number | null; /** W3E-23: the full slot one can wait for in this room */ wait?: WaitIn | null }) {
  const { t, locale } = useI18n();
  const fmt = useBookingFormat();
  const reason = pickLang(r.reason, locale);
  const extra = r.reasons.map((x) => pickLang(x, locale)).filter((x) => x && x !== reason);
  const request = r.action === "request";
  const holder = pickLang(r.busy_label, locale) || r.busy_with;
  return (
    <li className="flex flex-col gap-2 px-4 py-3 [contain-intrinsic-size:auto_6rem] [content-visibility:auto] not-last:edge-hairline-b sm:flex-row sm:items-start sm:gap-4" data-testid={`fr-room-${r.code}`} data-status={r.status} data-action={r.action}>
      <span className="hidden w-5 pt-0.5 text-right type-footnote text-label-3 tabular-nums sm:block" aria-hidden>
        {rank}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="type-headline text-label-1">{href ? <RoomLink href={href} name={r.name} code={r.code} /> : r.name}</p>
          <StatusTag status={r.status} />
          {multi ? <span className="type-footnote text-label-2 tabular-nums">{t("wave1.find.freeDates", { free: r.free_dates, open: r.open_dates })}</span> : null}
        </div>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 type-footnote text-label-2">
          <span>{[r.capacity ? t("crbs.grid.seats", { n: r.capacity }) : t("wave1.find.status.capacity_unknown"), r.building ? buildingLabel(r.building, t) : null, ...r.features.slice(0, 3).map((x) => productName(x, locale))].filter(Boolean).join(" · ")}</span>
          <FitBar capacity={r.capacity ?? 0} headcount={headcount} />
        </p>
        {reason ? <p className="mt-1 type-callout text-label-1">{reason}</p> : null}
        {extra.length ? <p className="type-footnote text-label-3">{extra.join(" · ")}</p> : null}
        {holder ? <p className="type-footnote text-label-2">{t("wave1.find.busyWith", { what: holder })}</p> : null}
        {/* #204: a "requestable" row says it in its badge and its reason; the sentence is for the other rows that end in a request */}
        {request && r.status !== "requestable" ? <p className="mt-1 type-footnote text-tint-text">{t("wave1.find.needsApproval")}</p> : null}
        {/* P8 "Neden?": the booking policies that refuse this room (full verdict with the slot's period_id) */}
        {why && r.status === "policy" ? <PolicyWhy className="mt-1" query={why} violation={{ effect: "refuse", message_tr: r.reason?.tr ?? "", message_en: r.reason?.en ?? "" }} /> : null}
        {multi && r.per_date?.length ? (
          <details className="mt-1">
            <summary className="cursor-pointer type-footnote text-label-2 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus)">{t("wave1.find.perDate")}</summary>
            <ul className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 type-footnote sm:grid-cols-3">
              {r.per_date.map((d) => (
                <li key={d.date} className="flex items-center gap-1.5 text-label-2">
                  <span className="tabular-nums">{fmt.short(d.date)}</span>
                  <span className={d.status === "free" ? "text-status-feasible-fg" : "text-label-3"}>{STATUS[d.status] ? t(STATUS[d.status]!.key) : d.status}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
      {r.status === "mine_pending" ? (
        <Button size="sm" variant="outline" className="min-h-11 self-start sm:min-h-0" render={<Link href={ownRequest ? `/my-bookings?request=${ownRequest}` : "/my-bookings"} />} nativeButton={false} data-testid={`fr-mine-${r.code}`}>
          <Hourglass aria-hidden />
          {t("wave1.find.openRequest")}
        </Button>
      ) : onReserve && r.action !== "none" ? (
        // #204: "Neden?" of a request shares the button's row on a phone (it had 52 px of its own), and stands under it on desktop
        <div className="flex items-center gap-4 sm:flex-col sm:items-end sm:gap-1">
          <Button size="sm" variant="outline" className="min-h-11 sm:pointer-fine:min-h-0" onClick={onReserve} disabled={opening} aria-label={t(request ? "wave1.find.requestRoom" : "wave1.find.reserveRoom", { room: r.name })} data-testid={`fr-reserve-${r.code}`}>
            {opening ? <Loader2 className="animate-spin" aria-hidden /> : request ? <Stamp aria-hidden /> : <CalendarClock aria-hidden />}
            {t(request ? "wave1.find.request" : "wave1.find.reserve")}
          </Button>
          {why && r.status === "requestable" ? <PolicyWhy query={why} /> : null}
        </div>
      ) : wait ? (
        <WaitButton slot={wait} roomName={r.name} />
      ) : null}
    </li>
  );
}

const ALT_KIND: Record<string, MessageKey> = { time: "wave1.find.alt.time", day: "wave1.find.alt.day", near_miss: "wave1.find.alt.near_miss" };

function AlternativeRow({ alt: a, termId, request, opening, onReserve, href = null }: { alt: FindAlternative; termId?: number; request: boolean; opening: boolean; onReserve: () => void; href?: string | null }) {
  const { t, locale } = useI18n();
  const fmt = useBookingFormat();
  const date = a.dates[0] ?? a.date;
  return (
    <li className="flex items-center gap-3 px-4 py-2.5 not-last:edge-hairline-b" data-testid={`fr-alt-${a.code}`}>
      <div className="min-w-0 flex-1">
        <p className="type-callout font-medium text-label-1">
          {href ? <RoomLink href={href} name={a.name} code={a.code} /> : a.name}
          <span className="ml-2 type-footnote font-normal text-label-3">
            {t(ALT_KIND[a.kind] ?? "wave1.find.alt.other")}
            {date ? ` · ${fmt.weekday(date)}` : ""} · P{a.start_period}–P{a.end_period}
          </span>
        </p>
        <p className="type-footnote text-label-2">{pickLang(a.reason, locale)}</p>
        {/* alternatives are found without the booking policies: the verdict for that slot before reserving */}
        {a.period_id != null && a.kind !== "near_miss" ? <PolicyWhy query={altWhyQuery(a, termId)} label={t("wave1.find.altWhy")} /> : null}
      </div>
      {a.kind !== "near_miss" ? (
        <Button size="sm" variant="outline" className="min-h-11 sm:min-h-0" onClick={onReserve} busy={opening} aria-label={t(request ? "wave1.find.requestRoom" : "wave1.find.reserveRoom", { room: a.name })} data-action={request ? "request" : "book"}>
          <BusyLabel busy={opening} label={t("busy.opening")}>
          {t(request ? "wave1.find.request" : "wave1.find.reserve")}</BusyLabel>
        </Button>
      ) : null}
    </li>
  );
}

/* --------------------------------------------------------------------------------------- recent */

function RecentSearches({ items, facets, onPick }: { items: Record<string, unknown>[]; facets: readonly Pick<Feature, "id" | "name">[]; onPick: (body: Record<string, unknown>) => void }) {
  const { t, locale } = useI18n();
  const fmt = useBookingFormat();
  const days = useWeekdayNames();
  if (!items.length) return null;
  // ENH R2 #49: the chip names the feature, building and text filters it replays ("… · Bilgisayar laboratuvarı · A Blok")
  const label = (body: Record<string, unknown>): string => {
    const p = recentParts(body, facets);
    const when = p.date ? fmt.short(p.date) : p.weekday ? days.long[p.weekday - 1] : p.range ? `${fmt.short(p.range[0])}–${fmt.short(p.range[1])}` : "";
    return [when, p.time, p.headcount ? t("wave1.find.people", { n: p.headcount }) : null, ...(p.features ?? []).map((x) => productName(x, locale)), ...(p.buildings ?? []).map((b) => buildingLabel(b, t)), p.text ? `“${p.text}”` : null].filter(Boolean).join(" · ");
  };
  return (
    <section aria-labelledby="fr-recent" className="flex flex-col gap-2">
      <h2 id="fr-recent" className="flex items-center gap-1.5 type-footnote font-semibold text-label-3">
        <History className="size-3.5" aria-hidden />
        {t("wave1.find.recent")}
      </h2>
      <ul className="flex flex-col gap-1" data-testid="fr-recent">
        {items.slice(0, 6).map((body, i) => (
          <li key={i}>
            <BareButton onClick={() => onPick(body)} title={label(body)} className="min-h-11 w-full truncate rounded-lg px-2 py-1.5 text-left type-callout text-label-1 hover:bg-fill-2 pointer-fine:min-h-0">
              {label(body)}
            </BareButton>
          </li>
        ))}
      </ul>
    </section>
  );
}
