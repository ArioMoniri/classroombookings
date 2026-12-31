"use client";
/**
 * Phone calendar, 360–430 px (calendar.md §14, wireframe calendar-mobile-day.svg): a large-title day list,
 * a horizontal 7-day strip (swipe to change week, heat dot per day), "Liste · Zaman çizelgesi", subject chips,
 * and the inspector as a bottom sheet. Moving uses "Taşı…" (the Move dialog with the free-room finder); no drag.
 */
import { CalendarDays, Search, SlidersHorizontal } from "lucide-react";
import { useMemo, useRef, useState, type ComponentProps, type PointerEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { ClassInspector } from "@/components/classes/class-inspector";
import { useI18n } from "@/lib/i18n/provider";
import { dayName, formatDate } from "@/lib/time";
import { cn } from "@/lib/utils";
import { AgendaLens } from "./agenda-lens";
import { SubjectPicker } from "./capsule-toolbar";
import { EventMenu, eventIn, useEventMenu } from "./event-menu";
import { MonthHeat, TermHeat } from "./heat-lenses";
import { MoveDialog, moveTargetText } from "./move-dialog";
import { TimeGrid, type GridColumn } from "./time-grid";
import { closedDay, eventsOf, blocksOf, roomCap, roomSeats, seated, type CalEvent, type CalendarModel, roomsFor, seatsFor } from "./model/index-model";
import { holidayLine } from "@/lib/holiday";
import type { HeatMetric, HeatValue } from "./model/heat";
import { rowHeightFor } from "./model/geometry";
import type { Lens, Subject } from "./model/view-state";
import type { useCalendarActions } from "./use-calendar-actions";
import { BareButton } from "@/components/shell/bare-button";

export interface MobileCalendarProps {
  model: CalendarModel;
  week: number;
  /** the run says nothing about this week (#191): the sentence and the way back, above the day's list */
  notice?: ReactNode;
  day: number;
  dates: (string | null)[];
  onDay: (d: number) => void;
  onWeek: (w: number) => void;
  heat: Map<string, HeatValue>;
  now: { minutes: number; iso: string };
  selection: ReadonlySet<number>;
  onSelect: (aid: number | null, mode: "replace" | "toggle" | "range") => void;
  subject: Subject | null;
  onSubject: (s: Subject | null) => void;
  runId: number | null;
  termId: number | null;
  actions: ReturnType<typeof useCalendarActions>;
  readOnly: boolean;
  /** may force a move despite a hard-rule break, with a reason (`planning.admin`) */
  canForce?: boolean;
  lens: Lens;
  onLens: (l: Lens) => void;
  /** opens the calendar filters (the desktop sidebar in a sheet; round-2 T-R2-28) */
  onOpenFilters?: () => void;
  /** the calendar filters as one predicate (round-3 R1-S-26: the filters sheet did not filter the day list) */
  keep?: (e: CalEvent) => boolean;
  /** how many filters are on (the trigger says so; an empty day says the filters hide everything) */
  filterCount?: number;
  /** unplaced classes per `week:day` (the month and term lenses' "Yerleşmeyen" metric; RF-04) */
  unplacedByDay?: Map<string, number>;
}

const NO_UNPLACED = new Map<string, number>();

/**
 * The phone month lens keeps its own month, as calendar-view does on the desktop (RF-04: the ‹ › arrows were
 * wired to a no-op and the month was derived from the selected day, so it could never change). It mounts only
 * while the month lens is open, so coming back starts again from the selected day's month.
 */
function PhoneMonth(p: Omit<ComponentProps<typeof MonthHeat>, "month" | "onMonth"> & { start: string }) {
  const { start, ...rest } = p;
  const [month, setMonth] = useState(start);
  return <MonthHeat {...rest} month={month} onMonth={setMonth} />;
}

export function MobileCalendar(p: MobileCalendarProps) {
  const { t, locale } = useI18n();
  const [mode, setMode] = useState<"list" | "timeline">("list");
  const [open, setOpen] = useState<CalEvent | null>(null);
  const [moving, setMoving] = useState<CalEvent | null>(null);
  const [metric, setMetric] = useState<HeatMetric>("occupancy");
  const { menu, openAt: openMenu, close: closeMenu, handlers: menuHandlers } = useEventMenu((aid, room) => eventIn(p.model, aid, room));
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const subjectKeep = (e: CalEvent) => {
    const s = p.subject;
    if (!s) return true;
    if (s.kind === "room") return e.room === Number(s.id);
    if (s.kind === "instructor") return e.a.instr_ids.includes(Number(s.id));
    if (s.kind === "cohort") return e.cohort === s.id;
    return String(e.a.mr) === s.id;
  };
  const dayEvents = useMemo(() => eventsOf(p.model, p.week, p.day).filter((e) => subjectKeep(e) && (p.keep ? p.keep(e) : true)), [p.model, p.week, p.day, p.subject, p.keep]); // eslint-disable-line react-hooks/exhaustive-deps
  const date = p.dates[p.day - 1];
  const big = date ? dayName(p.day, locale) : "";
  const sub = date ? `${formatDate(date, locale, { day: "numeric", month: "long" })} · ${t("calendar.nav.weekShort", { n: p.week })}` : "";

  const onStripDown = (e: PointerEvent<HTMLDivElement>) => {
    swipe.current = { x: e.clientX, y: e.clientY };
  };
  const onStripUp = (e: PointerEvent<HTMLDivElement>) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(e.clientY - s.y)) p.onWeek(p.week + (dx < 0 ? 1 : -1));
  };

  const room = p.subject?.kind === "room" ? Number(p.subject.id) : null;
  const columns: GridColumn[] = [{ key: `d${p.day}`, room, day: p.day, label: dayName(p.day, locale, "short"), ariaLabel: dayName(p.day, locale), closed: !!closedDay(p.model, p.week, p.day) }];

  return (
    <div className="cal-canvas -mx-4 -mt-4 flex min-h-[calc(100dvh-7rem)] flex-col" data-testid="calendar-mobile">
      <header className="flex items-start justify-between gap-2 px-4 pt-4 max-[18rem]:flex-wrap">
        <div>
          <h1 className="type-title-1 capitalize" data-testid="calendar-title">{big}</h1>
          <p className="type-callout text-label-2">{sub}</p>
        </div>
        {/* ui-alignment 2026-10-18: one 48 px row (--control-h-lg on touch): the subject capsule was a 40 px circle around a
            44 px trigger, 4 px above the lens button's centre, with 14 px glyphs beside its 16 px one */}
        <div className="flex items-center gap-2 pt-1">
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="icon-lg" aria-label={t("calendar.lens.label")} />}><CalendarDays /></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {/* RF-M #5: a pick closes the menu (Base UI radio items stay open by default) */}
              <DropdownMenuRadioGroup value={p.lens === "month" || p.lens === "term" ? p.lens : "agenda"} onValueChange={(v) => p.onLens(v as Lens)}>
                <DropdownMenuRadioItem value="agenda" closeOnClick>{t("calendar.lens.day")}</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="month" closeOnClick>{t("calendar.lens.month")}</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="term" closeOnClick>{t("calendar.lens.term")}</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <span className="glass-chrome flex h-(--control-h-lg) min-w-(--control-h-lg) items-center justify-center rounded-full px-0.5" data-glass="chrome">
            <SubjectPicker model={p.model} subject={p.subject} onSubject={p.onSubject} condensed size="md" />
          </span>
        </div>
      </header>

      {p.lens === "month" ? (
        <div className="min-h-[70dvh]"><PhoneMonth model={p.model} heat={p.heat} metric={metric} onMetric={setMetric} unplacedByDay={p.unplacedByDay ?? NO_UNPLACED} todayIso={p.now.iso} onPick={(w, d) => { p.onWeek(w); p.onDay(d); p.onLens("agenda"); }} compareOn={false} start={(date ?? p.now.iso).slice(0, 7)} /></div>
      ) : p.lens === "term" ? (
        <div className="min-h-[70dvh]"><TermHeat model={p.model} heat={p.heat} metric={metric} onMetric={setMetric} unplacedByDay={p.unplacedByDay ?? NO_UNPLACED} todayIso={p.now.iso} onPick={(w, d) => { p.onWeek(w); p.onDay(d); p.onLens("agenda"); }} compareOn={false} brush={null} onBrush={() => undefined} currentWeek={p.week} /></div>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-7 px-2" role="tablist" aria-label={t("calendar.mobile.days")} onPointerDown={onStripDown} onPointerUp={onStripUp} style={{ touchAction: "pan-y" }}>
            {[1, 2, 3, 4, 5, 6, 7].map((d) => {
              const iso = p.dates[d - 1];
              const occ = p.heat.get(`${p.week}:${d}`)?.occupancy ?? 0;
              const selected = d === p.day;
              const today = iso === p.now.iso;
              const holiday = closedDay(p.model, p.week, d);
              return (
                <BareButton key={d} role="tab" aria-selected={selected} onClick={() => p.onDay(d)} className="flex min-h-11 flex-col items-center gap-0.5 py-1" aria-label={`${dayName(d, locale)} ${iso ?? ""}${holiday ? `, ${holidayLine(holiday.name, t)}` : ""}`} data-holiday={holiday ? "true" : undefined}>
                  <span className="type-caption font-semibold text-label-3">{dayName(d, locale, "short").slice(0, 1)}</span>
                  <span className={cn("flex size-9 items-center justify-center rounded-full type-headline tabular-nums", holiday && "line-through decoration-1", selected && "bg-label-1 font-semibold text-(--cal-canvas)", !selected && today && "font-semibold text-[var(--now-strong)]")}>{iso ? Number(iso.slice(8)) : ""}</span>
                  <span aria-hidden className={cn("size-1 rounded-full", occ > 0.75 ? "bg-label-1" : occ > 0.4 ? "bg-label-2" : occ > 0 ? "bg-label-4" : "bg-transparent")} />
                </BareButton>
              );
            })}
          </div>
          <div className="px-4 pt-2">
            <SegmentedControl fill size="md" aria-label={t("calendar.mobile.list")} options={[{ value: "list", label: t("calendar.mobile.list") }, { value: "timeline", label: t("calendar.mobile.timeline") }]} value={mode} onValueChange={setMode} />
          </div>
          <div className="flex gap-2 overflow-x-auto px-4 py-3 [scrollbar-width:none]">
            <Button size="sm" className="pointer-coarse:min-h-11" variant={p.subject ? "secondary" : "default"} onClick={() => p.onSubject(null)}>{t("calendar.subject.all")}</Button>
            {p.subject ? <Button size="sm" className="pointer-coarse:min-h-11">{p.subject.kind === "room" ? (p.model.roomById.get(Number(p.subject.id))?.name ?? "") : p.subject.id}</Button> : null}
            <Button size="sm" className="pointer-coarse:min-h-11" variant="secondary" onClick={() => (document.querySelector("[data-testid=subject-picker]") as HTMLElement | null)?.click()}><Search aria-hidden />{t("calendar.subject.label")}</Button>
            {p.onOpenFilters ? (
              <Button size="sm" variant="secondary" onClick={p.onOpenFilters} className="pointer-coarse:min-h-11" data-testid="open-filters">
                <SlidersHorizontal aria-hidden />
                {locale === "tr" ? "Filtreler" : "Filters"}
                {p.filterCount ? <span className="tabular-nums" data-testid="filters-count">· {p.filterCount}</span> : null}
              </Button>
            ) : null}
          </div>
          {p.notice ? <div className="px-4 pb-3">{p.notice}</div> : null}
          <div className="relative min-h-[60dvh] flex-1" {...menuHandlers}>
            {mode === "list" ? (
              <AgendaLens model={p.model} events={dayEvents} days={[p.day]} dates={p.dates} todayIso={p.now.iso} nowMin={p.now.minutes} selection={p.selection} onSelect={p.onSelect} onOpen={(ev) => setOpen(ev)} compact emptyLabel={p.filterCount ? t("calendar.empty.filtered") : t("calendar.agenda.empty")} />
            ) : p.subject ? (
              <div className="absolute inset-0">
                <TimeGrid model={p.model} mask={1 << (p.week - 1)} columns={columns} colW={Math.max(240, typeof window !== "undefined" ? window.innerWidth - 72 : 300)} rowH={rowHeightFor(3)} events={dayEvents} colOf={() => 0} blocks={room !== null ? blocksOf(p.model, p.week, p.day).filter((b) => b.room === room) : []} blockCol={() => 0} bookings={[]} bookingCol={() => 0} selection={p.selection} onSelect={p.onSelect} onSelectMany={() => undefined} onOpen={(ev) => setOpen(ev)} onMove={() => undefined} onCreate={() => undefined} onResize={() => undefined} onMenu={openMenu} onAnnounce={() => undefined} readOnly nowMin={p.dates[p.day - 1] === p.now.iso ? p.now.minutes : null} nowCols={p.dates[p.day - 1] === p.now.iso ? [0] : []} gridLabel={t("calendar.timelineLabel", { day: dayName(p.day, locale) })} headerH={48} line2={(e) => `${p.model.roomById.get(e.room)?.name ?? ""} · ${seated(e.a)}/${seatsFor(p.model, e)}`} ariaFor={(e) => e.a.label} />
              </div>
            ) : (
              <p className="px-4 type-callout text-label-2">{t("calendar.empty.pickSubject")}</p>
            )}
          </div>
        </>
      )}

      <Sheet open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent side="bottom" className="max-h-[92dvh] p-0" showCloseButton={false}>
          <SheetTitle className="sr-only">{open?.a.label ?? ""}</SheetTitle>
          {open ? (
            <ClassInspector
              surface="calendar"
              className="max-h-[88dvh] rounded-none bg-transparent shadow-none [backdrop-filter:none]"
              termId={p.termId}
              runId={p.runId}
              kind={p.model.exam ? "exams" : "meetings"}
              assignment={open.a}
              rooms={roomsFor(p.model, open)}
              roomName={(id) => p.model.roomById.get(id)?.name ?? `#${id}`}
              roomCap={(ids) => ids.reduce((s, id) => s + roomCap(p.model, p.model.roomById.get(id)), 0)}
              roomSeats={(ids) => roomSeats(p.model, ids)}
              labelOf={(id) => p.model.eventByAid.get(id)?.[0]?.a.label}
              allWeeks={p.model.weeks.filter((w) => w <= 16)}
              readOnly={p.readOnly}
              onClose={() => setOpen(null)}
              onMove={() => {
                setMoving(open);
                setOpen(null);
              }}
              onLock={(locked) => p.actions.lock([open.a.id], locked, open.a.label)}
              actionsPlacement="footer"
              appear={false}
            />
          ) : null}
        </SheetContent>
      </Sheet>
      <EventMenu
        menu={menu}
        onClose={closeMenu}
        selected={[]}
        runId={p.runId}
        readOnly={p.readOnly}
        onDetails={setOpen}
        onMove={setMoving}
        onLock={(evs, locked) => void p.actions.lock(evs.map((e) => e.a.id), locked, evs[0].a.label)}
        onSubject={(kind, id) => p.onSubject({ kind, id: String(id) })}
      />
      <MoveDialog
        model={p.model}
        ev={moving}
        week={p.week}
        open={moving !== null}
        canForce={p.canForce}
        onOpenChange={(o) => !o && setMoving(null)}
        onConfirm={async (target, scope, forceReason) => {
          if (!moving) return false;
          const items = [{ aid: moving.a.id, day: target.day, start_period: target.sp, end_period: target.ep, room_ids: [target.room], keep_rooms: true, scope: scope.scope, week: scope.scope === "all" ? null : scope.week, together: !scope.alone }];
          const roomName = moveTargetText(p.model, moving, target, scope, t, locale);
          const res = forceReason ? await p.actions.move(items, moving.a.label, roomName, true, forceReason) : await p.actions.move(items, moving.a.label, roomName);
          return res.applied;
        }}
      />
    </div>
  );
}
