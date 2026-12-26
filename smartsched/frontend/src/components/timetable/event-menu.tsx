"use client";
/**
 * The menu of a class on the timetable (timetable-grid.md §4.2): right-click, long-press on touch, or the menu key /
 * ⇧F10 on a focused class. It only lists actions the calendar already has (inspector, move, lock, week lenses), so
 * nothing lives in the menu alone. `useEventMenu` listens on one wrapper; the time grid owns its own touch (a long-press
 * lifts the class) and calls `openAt` when the class is put down where it was.
 */
import { CalendarRange, Info, ListTree, Lock, LockOpen, MessageSquareText, MoveRight, UserRound } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { useI18n } from "@/lib/i18n/provider";
import type { CalEvent, CalendarModel } from "./model/index-model";

const HOLD_MS = 450;
const HOLD_TOLERANCE = 8;
/** the finger that opened the menu is still lifting: its click must not close it again */
const LIFT_MS = 350;
const CHIP = '[data-testid="calendar-event"][data-assignment-id]';
/** surfaces with a touch gesture of their own on the long-press */
const OWN_TOUCH = '[data-testid="time-grid"]';

export interface EventMenuState {
  ev: CalEvent;
  x: number;
  y: number;
  /** the class that gets the focus back */
  chip: HTMLElement | null;
}

/** The chip's event: an exam in several rooms shows one chip per room. */
export function eventIn(model: Pick<CalendarModel, "eventByAid"> | null, aid: number, room: number): CalEvent | null {
  const evs = model?.eventByAid.get(aid) ?? [];
  return evs.find((e) => e.room === room) ?? evs[0] ?? null;
}

export function useEventMenu(find: (aid: number, room: number) => CalEvent | null, onOpen?: (ev: CalEvent) => void) {
  const [menu, setMenu] = useState<EventMenuState | null>(null);
  const hold = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const swallowClick = useRef(false);
  const openedAt = useRef(0);

  const openAt = useCallback(
    (ev: CalEvent, at: { x: number; y: number }) => {
      const chips = [...document.querySelectorAll<HTMLElement>(`[data-testid="calendar-event"][data-assignment-id="${ev.a.id}"]`)];
      openedAt.current = performance.now();
      setMenu({ ev, ...at, chip: chips.find((c) => c.dataset.roomId === String(ev.room)) ?? chips[0] ?? null });
      onOpen?.(ev);
    },
    [onOpen],
  );
  const chipOf = useCallback(
    (target: EventTarget | null) => {
      const chip = target instanceof Element ? target.closest<HTMLElement>(CHIP) : null;
      const ev = chip ? find(Number(chip.dataset.assignmentId), Number(chip.dataset.roomId)) : null;
      return chip && ev ? { chip, ev } : null;
    },
    [find],
  );
  const endHold = useCallback(() => {
    if (hold.current) clearTimeout(hold.current.timer);
    hold.current = null;
  }, []);
  useEffect(() => endHold, [endHold]);

  const handlers = useMemo(
    () => ({
      onContextMenu: (e: MouseEvent) => {
        const hit = chipOf(e.target);
        if (!hit) return;
        e.preventDefault();
        // touch browsers send this on a long-press too: the hold timer (or the grid's own lift) answers it
        if ((e.nativeEvent as globalThis.PointerEvent).pointerType === "touch") return;
        const r = hit.chip.getBoundingClientRect();
        openAt(hit.ev, e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { x: r.left + 8, y: r.bottom });
      },
      onKeyDown: (e: KeyboardEvent) => {
        if (e.key !== "ContextMenu" && !(e.shiftKey && e.key === "F10")) return;
        const hit = chipOf(e.target);
        if (!hit) return;
        e.preventDefault();
        const r = hit.chip.getBoundingClientRect();
        openAt(hit.ev, { x: r.left + 8, y: r.bottom });
      },
      onPointerDownCapture: (e: PointerEvent) => {
        swallowClick.current = false;
        endHold();
        if (e.pointerType !== "touch" || (e.target instanceof Element && e.target.closest(OWN_TOUCH))) return;
        const hit = chipOf(e.target);
        if (!hit) return;
        const at = { x: e.clientX, y: e.clientY };
        hold.current = {
          ...at,
          timer: setTimeout(() => {
            hold.current = null;
            swallowClick.current = true;
            openAt(hit.ev, at);
          }, HOLD_MS),
        };
      },
      onPointerMoveCapture: (e: PointerEvent) => {
        if (hold.current && Math.hypot(e.clientX - hold.current.x, e.clientY - hold.current.y) > HOLD_TOLERANCE) endHold();
      },
      onPointerUpCapture: (e: PointerEvent) => {
        endHold();
        // the lift after a long-press is not a tap on the class below
        if (swallowClick.current) e.stopPropagation();
      },
      onPointerCancelCapture: endHold,
      onClickCapture: (e: MouseEvent) => {
        if (!swallowClick.current) return;
        swallowClick.current = false;
        e.preventDefault();
        e.stopPropagation();
      },
    }),
    [chipOf, openAt, endHold],
  );
  const close = useCallback((reason?: string) => {
    if (reason !== "escape-key" && reason !== "item-press" && performance.now() - openedAt.current < LIFT_MS) return;
    setMenu(null);
  }, []);
  return { menu, openAt, close, handlers };
}

export interface EventMenuProps {
  menu: EventMenuState | null;
  onClose: (reason?: string) => void;
  /** more than one class is selected and the menu opened on one of them: only what acts on all of them */
  selected: CalEvent[];
  runId: number | null;
  readOnly: boolean;
  onDetails: (ev: CalEvent) => void;
  onWhy?: (ev: CalEvent) => void;
  onMove: (ev: CalEvent) => void;
  onLock: (evs: CalEvent[], locked: boolean) => void;
  onSubject: (kind: "room" | "instructor", id: number) => void;
}

export function EventMenu(p: EventMenuProps) {
  const { t } = useI18n();
  // the popup keeps its content while it closes
  const [last, setLast] = useState<EventMenuState | null>(p.menu);
  if (p.menu && p.menu !== last) setLast(p.menu);
  const shown = p.menu ?? last;
  const anchor = useMemo(() => (shown ? { getBoundingClientRect: () => ({ x: shown.x, y: shown.y, width: 0, height: 0, top: shown.y, left: shown.x, right: shown.x, bottom: shown.y }) } : undefined), [shown]);
  if (!shown) return null;
  const { ev } = shown;
  const many = p.selected.length > 1 && p.selected.some((e) => e.a.id === ev.a.id);
  const targets = many ? p.selected : [ev];
  const allLocked = targets.every((e) => e.a.locked);
  const lockLabel = many ? t(allLocked ? "calendar.menu.unlockMany" : "calendar.menu.lockMany", { n: targets.length }) : t(allLocked ? "calendar.insp.unlock" : "calendar.insp.lock");
  const teacher = ev.a.instr_ids[0];
  return (
    <DropdownMenu open={p.menu !== null} onOpenChange={(o, d) => !o && p.onClose(d?.reason)}>
      <DropdownMenuContent
        anchor={anchor}
        align="start"
        sideOffset={2}
        className="w-auto min-w-56"
        aria-label={t("calendar.menu.label", { label: many ? t("calendar.selected", { n: targets.length }) : ev.a.label })}
        data-testid="event-menu"
        finalFocus={() => shown.chip}
        onContextMenu={(e) => e.preventDefault()}
      >
        {!many ? (
          <DropdownMenuItem onClick={() => p.onDetails(ev)}><Info aria-hidden />{t("calendar.menu.details")}</DropdownMenuItem>
        ) : null}
        {!many && !p.readOnly ? (
          <DropdownMenuItem onClick={() => p.onMove(ev)} data-testid="event-menu-move"><MoveRight aria-hidden />{t("calendar.insp.move")}</DropdownMenuItem>
        ) : null}
        {!p.readOnly ? (
          <DropdownMenuItem onClick={() => p.onLock(targets, !allLocked)} data-testid="event-menu-lock">
            {allLocked ? <LockOpen aria-hidden /> : <Lock aria-hidden />}
            {lockLabel}
          </DropdownMenuItem>
        ) : null}
        {!many ? (
          <>
            {p.onWhy ? <DropdownMenuItem onClick={() => p.onWhy?.(ev)}><MessageSquareText aria-hidden />{t("calendar.insp.why")}</DropdownMenuItem> : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => p.onSubject("room", ev.room)}><CalendarRange aria-hidden />{t("calendar.menu.roomWeek")}</DropdownMenuItem>
            {teacher ? <DropdownMenuItem onClick={() => p.onSubject("instructor", teacher)}><UserRound aria-hidden />{t("calendar.menu.instructorWeek")}</DropdownMenuItem> : null}
            {ev.a.mr ? <DropdownMenuItem render={<Link href={`/classes?id=${ev.a.mr}${p.runId ? `&run=${p.runId}` : ""}`} />}><ListTree aria-hidden />{t("calendar.insp.openClasses")}</DropdownMenuItem> : null}
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
