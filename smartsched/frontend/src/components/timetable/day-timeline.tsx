"use client";
/**
 * Gün (Day timeline, calendar.md §6.4): rooms × proportional time 08:30–22:50 (1.4 px/min standard),
 * a vertical now-line with its time capsule, past time shaded, "Şu an boş" / "≥ 60" / "PC" quick filters.
 * Drag across a free range creates (booking default); chips drag horizontally (period snap, 16 px magnet)
 * and vertically (room rows) with the same live check as the board.
 * Keyboard, as on the board: one tab stop, the arrows go along the day and between rooms, Enter opens (or creates on a
 * free slot), Space picks a class up and puts it down, Esc cancels.
 */
import { Plus } from "lucide-react";
import { animate, motion, useMotionValue } from "motion/react";
import { memo, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { PERIODS, PERIODS_PER_DAY, usePeriodGridVersion } from "@/lib/time";
import { springs, useReduce } from "@/lib/motion";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import type { IndexRoom } from "@/lib/api/calendar";
import { chipVars } from "./event-chip";
import { checkMove, slotFree, spanText, whenText, type CheckResult } from "./model/check";
import { dayEndMin, dayStartMin, minuteX, periodEndMin, periodStartMin, visibleRange } from "./model/geometry";
import { allClosed, meetingMask, type CalBlock, type CalBooking, type CalEvent, type CalendarModel, type WeekMask } from "./model/index-model";
import { pullFactor } from "./model/magnet";
import type { CreateIntent, GridColumn, MoveIntent } from "./time-grid";
import { OnGrid } from "./on-grid";

const LABEL_W = 104;
const ROW_H = 40;
const HEAD_H = 32;
const VERDICT = "glass-thick mt-1 w-max max-w-[320px] rounded-full px-2.5 py-1 type-caption font-medium";

export interface DayTimelineProps {
  model: CalendarModel;
  rooms: IndexRoom[];
  day: number;
  mask: WeekMask;
  pxPerMin: number;
  events: CalEvent[];
  blocks: CalBlock[];
  bookings: CalBooking[];
  nowMin: number | null;
  isToday: boolean;
  selection: ReadonlySet<number>;
  readOnly?: boolean;
  onSelect: (aid: number | null, mode: "replace" | "toggle" | "range") => void;
  onOpen: (ev: CalEvent) => void;
  onMove: (intent: MoveIntent) => void;
  onCreate: (intent: CreateIntent) => void;
  /** the class menu from the keyboard (menu key, Shift+F10) */
  onMenu?: (ev: CalEvent, at: { x: number; y: number }) => void;
  onAnnounce: (msg: string) => void;
  ariaFor: (ev: CalEvent) => string;
  label: string;
}

function nearestPeriodByX(x: number, pxPerMin: number): { p: number; x: number } {
  let best = 1;
  let bx = 0;
  let d = Number.POSITIVE_INFINITY;
  for (let p = 1; p <= PERIODS_PER_DAY; p++) {
    const px = minuteX(periodStartMin(p), pxPerMin);
    if (Math.abs(px - x) < d) {
      d = Math.abs(px - x);
      best = p;
      bx = px;
    }
  }
  return { p: best, x: bx };
}

function periodAtX(x: number, pxPerMin: number): number {
  const min = dayStartMin() + x / pxPerMin;
  for (let p = 1; p <= PERIODS_PER_DAY; p++) if (min < periodEndMin(p)) return p;
  return PERIODS_PER_DAY;
}

function DayTimelineImpl(p: DayTimelineProps) {
  const { t, locale } = useI18n();
  const lang = locale === "tr" ? "tr" : "en";
  const reduce = useReduce();
  const ref = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 600 });
  const [drag, setDrag] = useState<{ ev: CalEvent; grabX: number; grabY: number; row: number; sp: number; check: CheckResult | null } | null>(null);
  const [create, setCreate] = useState<{ row: number; p0: number; p1: number } | null>(null);
  const [kb, setKb] = useState<{ ev: CalEvent; row: number; sp: number; check: CheckResult } | null>(null);
  const [cursorAt, setCursor] = useState<{ row: number; per: number } | null>(null);
  const gridId = useId();
  const ptr = useRef<{ id: number; x: number; y: number; ev: CalEvent | null; started: boolean; meta: boolean } | null>(null);
  const gx = useMotionValue(0);
  const gy = useMotionValue(0);
  // RF-16b: the period header and bar positions follow a late period grid (memoised view: subscribe)
  usePeriodGridVersion();
  const width = LABEL_W + minuteX(dayEndMin(), p.pxPerMin);
  const rowIndex = useMemo(() => new Map(p.rooms.map((r, i) => [r.id, i])), [p.rooms]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setView({ top: el.scrollTop, height: el.clientHeight });
    measure();
    let raf: number | null = null;
    const onScroll = () => {
      if (raf === null)
        raf = requestAnimationFrame(() => {
          raf = null;
          measure();
        });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", onScroll);
      ro.disconnect();
    };
  }, []);

  // scroll the now-line into view once when the day is today
  const scrolled = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || scrolled.current || !p.isToday || p.nowMin === null) return;
    scrolled.current = true;
    el.scrollLeft = Math.max(0, minuteX(p.nowMin, p.pxPerMin) - el.clientWidth / 3);
  }, [p.isToday, p.nowMin, p.pxPerMin]);

  const [r0, r1] = visibleRange(Math.max(0, view.top - HEAD_H), view.height, ROW_H, p.rooms.length, 8);
  const xOf = (sp: number) => LABEL_W + minuteX(periodStartMin(sp), p.pxPerMin);
  const wOf = (sp: number, ep: number) => Math.max(6, minuteX(periodEndMin(ep), p.pxPerMin) - minuteX(periodStartMin(sp), p.pxPerMin) - 1);
  const content = (cx: number, cy: number) => {
    const el = ref.current;
    if (!el) return { x: 0, y: 0 };
    const r = el.getBoundingClientRect();
    return { x: cx - r.left + el.scrollLeft, y: cy - r.top + el.scrollTop - HEAD_H };
  };
  // a holiday: nothing is created on it (ADM-002)
  const closed = allClosed(p.model, p.mask, p.day);
  const target = (ev: CalEvent, row: number, sp: number) => ({ room: p.rooms[row]?.id ?? ev.room, day: p.day, sp, ep: sp + (ev.ep - ev.sp) });

  const onDown = (e: ReactPointerEvent<HTMLDivElement>, ev: CalEvent | null) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    ptr.current = { id: e.pointerId, x: e.clientX, y: e.clientY, ev, started: false, meta: e.metaKey || e.ctrlKey };
    ref.current?.setPointerCapture(e.pointerId);
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const pt = ptr.current;
    if (!pt || pt.id !== e.pointerId) return;
    const c = content(e.clientX, e.clientY);
    if (!pt.started) {
      if (Math.hypot(e.clientX - pt.x, e.clientY - pt.y) < 6 || p.readOnly) return;
      pt.started = true;
      const c0 = content(pt.x, pt.y);
      if (pt.ev) {
        const row = rowIndex.get(pt.ev.room) ?? 0;
        const left = xOf(pt.ev.sp);
        const top = HEAD_H + row * ROW_H + 4;
        gx.set(left);
        gy.set(top);
        setDrag({ ev: pt.ev, grabX: c0.x - left, grabY: c0.y + HEAD_H - top, row, sp: pt.ev.sp, check: null });
        p.onAnnounce(t("calendar.drag.pickedUp", { label: pt.ev.a.label }));
      } else {
        const row = Math.floor(c0.y / ROW_H);
        const per = periodAtX(c0.x - LABEL_W, p.pxPerMin);
        if (!closed) setCreate({ row, p0: per, p1: per });
      }
    }
    if (drag) {
      const left = c.x - drag.grabX;
      const top = c.y + HEAD_H - drag.grabY;
      const snap = nearestPeriodByX(left - LABEL_W, p.pxPerMin);
      const row = Math.min(p.rooms.length - 1, Math.max(0, Math.round((top - HEAD_H - 4) / ROW_H)));
      const slotX = LABEL_W + snap.x;
      const slotY = HEAD_H + row * ROW_H + 4;
      const pull = reduce ? 0 : pullFactor(Math.hypot(slotX - left, slotY - top));
      gx.set(left + (slotX - left) * pull);
      gy.set(top + (slotY - top) * pull);
      const sp = Math.min(snap.p, PERIODS_PER_DAY - (drag.ev.ep - drag.ev.sp));
      if (row !== drag.row || sp !== drag.sp || !drag.check) {
        const check = checkMove(p.model, drag.ev, { ...target(drag.ev, row, sp), mask: p.mask });
        setDrag({ ...drag, row, sp, check });
      }
    } else if (create) {
      const per = periodAtX(c.x - LABEL_W, p.pxPerMin);
      if (per !== create.p1) setCreate({ ...create, p1: per });
    }
  };
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const pt = ptr.current;
    if (!pt || pt.id !== e.pointerId) return;
    ptr.current = null;
    if (!pt.started) {
      if (pt.ev) {
        p.onSelect(pt.ev.a.id, pt.meta ? "toggle" : "replace");
        if (!pt.meta) p.onOpen(pt.ev);
      } else {
        p.onSelect(null, "replace");
        // a click (or tap) on a free slot opens quick-create there, as on the board (owner report 2026-11-02)
        const c0 = content(pt.x, pt.y);
        // not on the sticky period header or room labels (they stay put while the content scrolls under them)
        const box = ref.current?.getBoundingClientRect();
        const onChrome = !box || pt.x - box.left < LABEL_W || pt.y - box.top < HEAD_H;
        const room = !onChrome && c0.y >= 0 ? p.rooms[Math.floor(c0.y / ROW_H)] : undefined;
        if (room && !pt.meta && !p.readOnly) {
          const per = periodAtX(c0.x - LABEL_W, p.pxPerMin);
          if (slotFree(p.model, room.id, p.day, per, per, p.mask)) {
            const column: GridColumn = { key: `r${room.id}`, room: room.id, day: p.day, label: room.name, ariaLabel: room.name };
            p.onCreate({ column, sp: per, ep: per, anchor: { x: e.clientX, y: e.clientY }, via: "click" });
          }
        }
      }
      return;
    }
    if (drag) {
      const d = drag;
      setDrag(null);
      const tg = target(d.ev, d.row, d.sp);
      if (tg.room === d.ev.room && tg.sp === d.ev.sp) return;
      if (!reduce) {
        void animate(gx, xOf(tg.sp), springs.snappy);
        void animate(gy, HEAD_H + d.row * ROW_H + 4, springs.snappy);
      }
      const check = checkMove(p.model, d.ev, { ...tg, mask: p.mask });
      p.onMove({ ev: d.ev, target: tg, extra: [], check, skipPopover: e.shiftKey, anchor: { x: e.clientX, y: e.clientY } });
      return;
    }
    if (create) {
      const c = create;
      setCreate(null);
      const room = p.rooms[c.row];
      if (!room) return;
      const column: GridColumn = { key: `r${room.id}`, room: room.id, day: p.day, label: room.name, ariaLabel: room.name };
      p.onCreate({ column, sp: Math.min(c.p0, c.p1), ep: Math.max(c.p0, c.p1), anchor: { x: e.clientX, y: e.clientY } });
    }
  };

  const nowX = p.isToday && p.nowMin !== null && p.nowMin >= dayStartMin() && p.nowMin <= dayEndMin() ? LABEL_W + minuteX(p.nowMin, p.pxPerMin) : null;
  const nowLabel = p.nowMin !== null ? `${String(Math.floor(p.nowMin / 60)).padStart(2, "0")}:${String(p.nowMin % 60).padStart(2, "0")}` : "";
  const byRoom = useMemo(() => {
    const m = new Map<number, CalEvent[]>();
    for (const e of p.events) m.set(e.room, [...(m.get(e.room) ?? []), e]);
    return m;
  }, [p.events]);

  // ------------------------------------------------------------------ keyboard
  const eventAt = (row: number, per: number) => (byRoom.get(p.rooms[row]?.id ?? -1) ?? []).find((e) => e.sp <= per && per <= e.ep) ?? null;
  // it starts on the first class of the day; a shorter room list pulls it in
  const firstRow = p.rooms.findIndex((r) => byRoom.has(r.id));
  const cursor = cursorAt
    ? { row: Math.min(cursorAt.row, Math.max(0, p.rooms.length - 1)), per: cursorAt.per }
    : { row: Math.max(0, firstRow), per: Math.min(...(byRoom.get(p.rooms[firstRow]?.id ?? -1) ?? []).map((e) => e.sp), PERIODS_PER_DAY) };
  const cellId = (row: number, per: number) => `${gridId}-${row}-${per}`;
  const chipId = (ev: CalEvent) => `${gridId}-c-${ev.key}`;
  const cursorEv = eventAt(cursor.row, cursor.per);

  const reveal = (row: number, sp: number, ep: number) => {
    const el = ref.current;
    if (!el) return;
    if (xOf(sp) < el.scrollLeft + LABEL_W) el.scrollLeft = xOf(sp) - LABEL_W;
    else if (xOf(sp) + wOf(sp, ep) > el.scrollLeft + el.clientWidth) el.scrollLeft = xOf(sp) + wOf(sp, ep) - el.clientWidth;
    if (row * ROW_H < el.scrollTop) el.scrollTop = row * ROW_H;
    else if (HEAD_H + (row + 1) * ROW_H > el.scrollTop + el.clientHeight) el.scrollTop = HEAD_H + (row + 1) * ROW_H - el.clientHeight;
  };
  const go = (row: number, per: number) => {
    const r = Math.min(p.rooms.length - 1, Math.max(0, row));
    const q = Math.min(PERIODS_PER_DAY, Math.max(1, per));
    setCursor({ row: r, per: q });
    reveal(r, q, q);
  };
  const anchorOf = (row: number, per: number) => {
    const el = ref.current;
    const box = el?.getBoundingClientRect();
    return { x: (box?.left ?? 0) + xOf(per) - (el?.scrollLeft ?? 0) + 8, y: (box?.top ?? 0) + HEAD_H + (row + 1) * ROW_H - (el?.scrollTop ?? 0) };
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!p.rooms.length) return;
    if (kb) {
      const span = kb.ev.ep - kb.ev.sp;
      let { row, sp } = kb;
      if (e.key === "ArrowLeft") sp = Math.max(1, sp - 1);
      else if (e.key === "ArrowRight") sp = Math.min(PERIODS_PER_DAY - span, sp + 1);
      else if (e.key === "ArrowUp") row = Math.max(0, row - 1);
      else if (e.key === "ArrowDown") row = Math.min(p.rooms.length - 1, row + 1);
      else if (e.key === " " || e.key === "Enter" || e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation(); // Esc here only puts the class back; the page's Esc would also close the inspector
        setKb(null);
        const tg = target(kb.ev, row, sp);
        if (e.key === "Escape" || (tg.room === kb.ev.room && tg.sp === kb.ev.sp)) return p.onAnnounce(t("calendar.drag.cancelled"));
        setCursor({ row, per: sp });
        return p.onMove({ ev: kb.ev, target: tg, extra: [], check: kb.check, skipPopover: false, anchor: anchorOf(row, sp) });
      } else return;
      e.preventDefault();
      const tg = target(kb.ev, row, sp);
      const check = checkMove(p.model, kb.ev, { ...tg, mask: p.mask });
      setKb({ ev: kb.ev, row, sp, check });
      reveal(row, sp, sp + span);
      p.onAnnounce(t("calendar.drag.over", { label: kb.ev.a.label, room: p.rooms[row]?.name ?? "", when: whenText(tg.day, tg.sp, tg.ep)[lang], state: check.ok ? t("calendar.drag.fits") : (check.hard[0]?.text[lang] ?? "") }));
      return;
    }
    // a clicked chip holds the focus: the keys act on it
    const key = e.target instanceof HTMLElement ? e.target.closest<HTMLElement>("[data-event-key]")?.dataset.eventKey : undefined;
    const ev = (key ? p.events.find((x) => x.key === key) : null) ?? cursorEv;
    const row = ev ? (rowIndex.get(ev.room) ?? cursor.row) : cursor.row;
    const move = (r: number, per: number) => {
      e.preventDefault();
      // the focus returns from a clicked chip to the grid, where the cursor lives
      if (key) ref.current?.focus();
      go(r, per);
    };
    if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
      if (!ev || !p.onMenu) return;
      e.preventDefault();
      e.stopPropagation();
      return p.onMenu(ev, anchorOf(row, ev.sp));
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    switch (e.key) {
      case "ArrowLeft":
        return move(row, (ev?.sp ?? cursor.per) - 1);
      case "ArrowRight":
        return move(row, (ev?.ep ?? cursor.per) + 1);
      case "ArrowUp":
        return move(row - 1, cursor.per);
      case "ArrowDown":
        return move(row + 1, cursor.per);
      case "PageUp":
        return move(row - 6, cursor.per);
      case "PageDown":
        return move(row + 6, cursor.per);
      case "Home":
        return move(row, 1);
      case "End":
        return move(row, PERIODS_PER_DAY);
      case "Enter":
        e.preventDefault();
        if (ev) {
          p.onSelect(ev.a.id, "replace");
          p.onOpen(ev);
        } else if (!p.readOnly) {
          const room = p.rooms[row]!;
          p.onCreate({ column: { key: `r${room.id}`, room: room.id, day: p.day, label: room.name, ariaLabel: room.name }, sp: cursor.per, ep: cursor.per, anchor: anchorOf(row, cursor.per) });
        }
        return;
      case " ":
        e.preventDefault();
        if (!ev || p.readOnly) return;
        setKb({ ev, row, sp: ev.sp, check: checkMove(p.model, ev, { ...target(ev, row, ev.sp), mask: p.mask }) });
        p.onSelect(ev.a.id, "replace");
        return p.onAnnounce(t("calendar.drag.pickedUp", { label: ev.a.label }));
      default:
    }
  };
  const shown = drag ?? kb;
  const verdict = (d: { ev: CalEvent; row: number; sp: number; check: CheckResult | null }) =>
    d.check ? (d.check.ok ? `${p.rooms[d.row]?.name ?? ""} · ${spanText(d.sp, d.sp + d.ev.ep - d.ev.sp)} ✓` : `✕ ${d.check.hard[0]?.text[lang] ?? ""}`) : "";

  return (
    <div
      ref={ref}
      role="grid"
      aria-label={p.label}
      aria-rowcount={p.rooms.length + 1}
      aria-activedescendant={cursorEv ? chipId(cursorEv) : cellId(cursor.row, cursor.per)}
      aria-describedby="cal-grid-help"
      tabIndex={0}
      onKeyDown={onKeyDown}
      onBlur={() => setKb(null)}
      className="cal-canvas relative h-full overflow-auto outline-hidden"
      onPointerDown={(e) => onDown(e, null)}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => {
        ptr.current = null;
        setDrag(null);
        setCreate(null);
      }}
      data-testid="day-timeline"
    >
      <span id="cal-grid-help" hidden>{t("calendar.lassoHint")}</span>
      <div className="relative" style={{ width, height: HEAD_H + p.rooms.length * ROW_H }}>
        <div className="cal-sticky sticky top-0 z-20 hairline-b" style={{ width, height: HEAD_H }} role="row">
          <div className="cal-sticky sticky left-0 z-10 h-full" style={{ width: LABEL_W }} />
          {PERIODS.map((per) => (
            <span key={per.index} role="columnheader" className="absolute top-2 type-caption text-label-3 tabular-nums" style={{ left: LABEL_W + minuteX(periodStartMin(per.index), p.pxPerMin) + 3 }} title={`P${per.index}`}>
              {per.start}
            </span>
          ))}
          {nowX !== null ? <span className="cal-now-pill" style={{ left: nowX - 20, top: 8 }}>{nowLabel}</span> : null}
        </div>
        {/* period ticks + past shading */}
        <div aria-hidden className="pointer-events-none absolute" style={{ left: 0, top: HEAD_H, width, height: p.rooms.length * ROW_H }}>
          {PERIODS.map((per) => (
            <div key={per.index} className="absolute inset-y-0 w-px" style={{ left: LABEL_W + minuteX(periodStartMin(per.index), p.pxPerMin), background: "var(--cal-line)" }} />
          ))}
          {nowX !== null ? <div className="absolute inset-y-0" style={{ left: LABEL_W, width: nowX - LABEL_W, background: "var(--cal-past)" }} /> : null}
        </div>
        {closed ? <div aria-hidden className="cal-closed pointer-events-none absolute" data-testid="closed-column" style={{ left: LABEL_W, top: HEAD_H, width: width - LABEL_W, height: p.rooms.length * ROW_H }} /> : null}
        {p.rooms.slice(r0, r1 + 1).map((room, i) => {
          const row = r0 + i;
          const top = HEAD_H + row * ROW_H;
          return (
            <div key={room.id} role="row" aria-rowindex={row + 2} className="absolute left-0" style={{ top, width, height: ROW_H, boxShadow: "inset 0 -1px 0 var(--cal-line)" }}>
              <div role="rowheader" className="cal-canvas sticky left-0 z-10 flex h-full items-center justify-between px-2" style={{ width: LABEL_W, boxShadow: "inset -1px 0 0 var(--cal-line-strong)" }} aria-label={t("cizelge.roomAria", { room: room.name, cap: room.capacity, exam: room.exam_capacity })}>
                <span className="type-footnote font-semibold">{room.name}</span>
                <span className="type-caption text-label-3 tabular-nums">{p.model.exam ? room.exam_capacity : room.capacity}{room.tags.includes("PC") ? " · PC" : ""}</span>
              </div>
              {PERIODS.map((per) => {
                const free = slotFree(p.model, room.id, p.day, per.index, per.index, p.mask);
                return (
                  <div key={per.index} id={cellId(row, per.index)} role="gridcell" data-testid="grid-drop-cell" data-room-id={room.id} data-day={p.day} data-period={per.index} data-free={free ? "true" : undefined} className={cn("group absolute inset-y-0", free && !p.readOnly && "cursor-pointer hover:bg-fill-3")} style={{ left: xOf(per.index), width: wOf(per.index, per.index) + 1 }} aria-label={`${room.name} ${whenText(p.day, per.index, per.index)[lang]}`}>
                    {free && !p.readOnly ? (
                      <span aria-hidden className="pointer-events-none absolute inset-0 hidden items-center justify-center text-tint-text group-hover:flex" data-slot="free-plus">
                        <Plus className="size-3.5 stroke-2" />
                      </span>
                    ) : null}
                  </div>
                );
              })}
              {p.blocks.filter((b) => b.room === room.id).map((b) => (
                <OnGrid key={b.key}>
                  <div className="cal-block" style={{ left: xOf(b.sp), width: wOf(b.sp, b.ep), top: 4, height: ROW_H - 8 }} role="note" aria-label={t("calendar.insp.blockLabel", { label: b.b.label })}>{b.b.label}</div>
                </OnGrid>
              ))}
              {p.bookings.filter((b) => b.room === room.id).map((b) => (
                <OnGrid key={b.key}>
                  <div className="cal-chip cal-booking" style={{ left: xOf(b.sp), width: wOf(b.sp, b.ep), top: 4, height: ROW_H - 8, pointerEvents: "none" }} role="note">
                    <span className="cal-code truncate">{b.bk.title}</span>
                  </div>
                </OnGrid>
              ))}
              {(byRoom.get(room.id) ?? []).map((ev) => {
                const past = nowX !== null && periodEndMin(ev.ep) < (p.nowMin ?? 0);
                return (
                  <OnGrid key={ev.key}>
                    <div
                      id={chipId(ev)}
                      data-event-key={ev.key}
                      data-room-id={ev.room}
                      role="button"
                      tabIndex={-1}
                      className="cal-chip"
                      data-testid="calendar-event"
                      data-assignment-id={ev.a.id}
                      data-selected={p.selection.has(ev.a.id) ? "true" : undefined}
                      data-conflict={ev.conflict ? "true" : undefined}
                      data-locked={ev.a.locked ? "true" : undefined}
                      data-past={past || (closed && !p.model.exam && (meetingMask(p.model, ev) & p.mask) === 0) ? "true" : undefined}
                      data-origin-drag={shown?.ev.key === ev.key ? "true" : undefined}
                      data-culprit={shown?.check?.culprits.includes(ev.key) ? "true" : undefined}
                      aria-label={p.ariaFor(ev)}
                      style={{ ...chipVars(ev.a.slot), left: xOf(ev.sp), width: wOf(ev.sp, ev.ep), top: 4, height: ROW_H - 8, justifyContent: "center" }}
                      onPointerDown={(e) => onDown(e, ev)}
                    >
                      <span className="cal-code truncate">{ev.a.code ?? ev.a.label}</span>
                    </div>
                  </OnGrid>
                );
              })}
            </div>
          );
        })}
        {nowX !== null ? <div className="cal-now" aria-hidden style={{ left: nowX - 1, width: 2, top: HEAD_H, height: p.rooms.length * ROW_H }} /> : null}
        {create ? (
          <div className="cal-slot" data-state="create" style={{ left: xOf(Math.min(create.p0, create.p1)), width: wOf(Math.min(create.p0, create.p1), Math.max(create.p0, create.p1)), top: HEAD_H + create.row * ROW_H + 3, height: ROW_H - 6 }}>
            <span className="absolute -top-5 left-0 type-caption font-medium whitespace-nowrap text-tint-text tabular-nums">{spanText(Math.min(create.p0, create.p1), Math.max(create.p0, create.p1))}</span>
          </div>
        ) : null}
        {/* keyboard cursor, on free slots as on classes */}
        {kb || !p.rooms.length ? null : (
          <div aria-hidden className="pointer-events-none absolute z-[7] rounded-sm outline-2 outline-(--focus) [[role=grid]:not(:focus-visible)_&]:hidden" style={{ left: xOf(cursorEv?.sp ?? cursor.per), width: wOf(cursorEv?.sp ?? cursor.per, cursorEv?.ep ?? cursor.per), top: HEAD_H + cursor.row * ROW_H + 2, height: ROW_H - 4 }} data-testid="day-cursor" />
        )}
        {shown ? (
          <>
            <motion.div className="cal-slot" layoutId={reduce ? undefined : "drop-slot"} transition={reduce ? { duration: 0 } : springs.snappy} data-state={!shown.check ? "ok" : !shown.check.ok ? "hard" : shown.check.soft.some((x) => x.code === "capacity") ? "soft" : "ok"} style={{ left: xOf(shown.sp), width: wOf(shown.sp, shown.sp + shown.ev.ep - shown.ev.sp), top: HEAD_H + shown.row * ROW_H + 4, height: ROW_H - 8 }} />
            {drag ? (
              <motion.div className="pointer-events-none absolute top-0 left-0 z-30" style={{ x: gx, y: gy }}>
                <motion.div initial={{ scale: 1 }} animate={{ scale: reduce ? 1 : 1.03 }} transition={springs.snappy} className="cal-chip shadow-elev-3" style={{ ...chipVars(drag.ev.a.slot), position: "relative", width: wOf(drag.ev.sp, drag.ev.ep), height: ROW_H - 8, justifyContent: "center" }}>
                  <span className="cal-code truncate">{drag.ev.a.code ?? drag.ev.a.label}</span>
                </motion.div>
                <div className={VERDICT} role="status">
                  {verdict(drag)}
                </div>
              </motion.div>
            ) : (
              // read out by the page's live region (onAnnounce), so no second one here
              <div className="pointer-events-none absolute z-30" style={{ left: xOf(shown.sp), top: HEAD_H + (shown.row + 1) * ROW_H - 4 }}>
                <div className={VERDICT}>{verdict(shown)}</div>
              </div>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}

export const DayTimeline = memo(DayTimelineImpl);
