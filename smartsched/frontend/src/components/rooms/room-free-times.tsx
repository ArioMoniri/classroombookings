"use client";
/**
 * Round 16 (FL-R16-ACA-001): booking from a room's own page for everybody who does not read the planning run. The page
 * took its free times from that run only, so a teacher had a button that did nothing and a finder without a time.
 * Here both read the booking grid's room week (`GET /bookings/grid?display=room`: permissions, room rules, holidays and
 * limits applied), the button and every free time open the booking sheet, and whoever may not book this room reads that
 * in place of the button.
 */
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert } from "@/components/admin/kit";
import { BookSheet, type BookTarget } from "@/components/bookings/book-sheet";
import { bookingErrorMessage } from "@/components/bookings/booking-errors";
import { formatPattern } from "@/components/bookings/date-format";
import { SlotButton } from "@/components/bookings/free-slots-list";
import { restrictedRooms, slotKey } from "@/components/bookings/grid-model";
import { daysAround } from "@/components/bookings/grid-refused";
import { freeSlotsByRoom, isOwnPending, type FreeRoom } from "@/components/bookings/reserve-model";
import { useNow } from "@/components/bookings/room-info-sheet";
import { useBookingFormat } from "@/components/bookings/use-booking-format";
import { useShownGrid, useSlotDisplay } from "@/components/bookings/use-slot-display";
import { scheduleDay, type BookingSession } from "@/components/quick-reserve/quick-reserve-model";
import { crbsError, useBookingContext, useBookingGrid, type GridSlot } from "@/lib/api/crbs";
import { useApprovalFirst } from "@/lib/api/booking-policies";
import { useI18n } from "@/lib/i18n/provider";

const LENGTHS = [1, 2, 3, 4, 6];
/** how many weeks without a free time the page skips by itself before it says so */
const SKIP_WEEKS = 4;

/** The day whose week the booking grid can show: `day` inside a term, else the nearest school day of the next term (or
 * the last one of the term before); null when there is no term at all. */
export function roomWeekDay(sessions: readonly BookingSession[], day: string): { date: string; term?: number } | null {
  if (sessions.some((s) => s.start <= day && day <= s.end)) return { date: day };
  const { before, after } = daysAround(sessions, day);
  const term = after ?? before;
  return term ? { date: scheduleDay(day, term), term: term.id } : null;
}

/** The free starts of `n` periods in a row, by day: `[date, spans]`, each span the `n` slots it books. */
export function freeSpans(room: FreeRoom | undefined, n: number): [string, GridSlot[][]][] {
  return (room?.days ?? [])
    .map((d): [string, GridSlot[][]] => [
      d.date,
      d.runs.flatMap((run) => run.map((_, i) => run.slice(i, i + n)).filter((x) => x.length === n && !x.some(isOwnPending))),
    ])
    .filter(([, spans]) => spans.length > 0);
}

export type RoomFree = ReturnType<typeof useRoomFree>;

/** The room's week on the booking grid; `mayBook` false or `enabled` false asks nothing. */
export function useRoomFree(roomId: number, asked: string, opts: { enabled: boolean; mayBook: boolean; bookable: boolean }) {
  const on = opts.enabled && opts.mayBook && opts.bookable;
  const ctx = useBookingContext();
  const [at, setAt] = useState<{ date: string; term?: number; skipped: number; own: boolean } | null>(null);
  const [n, setN] = useState(1);
  const [target, setTarget] = useState<BookTarget | null>(null);
  const start = useMemo(() => (ctx.data ? roomWeekDay(ctx.data.sessions, asked) : null), [ctx.data, asked]);
  const day = at ?? (start ? { ...start, skipped: 0, own: false } : null);
  const q = useBookingGrid({ display: "room", room_id: roomId, date: day?.date, term_id: day?.term }, on && !!day);
  const { display } = useSlotDisplay();
  const grid = useShownGrid(q.data, display);
  const now = useNow();
  const room = useMemo(() => (grid ? freeSlotsByRoom([grid], { now }).find((r) => r.room.id === roomId) : undefined), [grid, now, roomId]);
  const days = useMemo(() => freeSpans(room, n), [room, n]);
  const restricted = restrictedRooms(grid).find((r) => r.id === roomId) ?? null;
  // the week is over or full: the first later week with a free time, unless the reader turned the pages herself
  if (on && day && !day.own && grid && now && !q.isPlaceholderData && !restricted && !room && grid.nav.next && day.skipped < SKIP_WEEKS) {
    setAt({ date: grid.nav.next, term: grid.term.id, skipped: day.skipped + 1, own: false });
  }
  const all = days.flatMap(([, spans]) => spans);
  return {
    ...opts,
    roomId,
    grid,
    room,
    days,
    n,
    setN,
    restricted,
    target,
    open: (span: GridSlot[]) => grid && setTarget({ slot: span[0]!, grid, ...(span.length > 1 ? { span } : {}) }),
    close: () => setTarget(null),
    /** the first free time from the asked day on */
    first: all.find((s) => s[0]!.date >= asked) ?? all[0] ?? null,
    noTerm: on && ctx.isSuccess && !day,
    error: q.error ?? ctx.error,
    loading: on && !q.error && !ctx.error && !grid && !(ctx.isSuccess && !day),
    turning: q.isPlaceholderData,
    turn: (to: string | null | undefined) => to && grid && setAt({ date: to, term: grid.term.id, skipped: 0, own: true }),
  };
}

/** "Bu dersliği rezerve et", or the reason it is not there. */
export function RoomBookAction({ free }: { free: RoomFree }) {
  const { t } = useI18n();
  const said = !free.bookable
    ? t("roomsV2.closedRoom")
    : !free.mayBook
      ? t("roomsV2.mayNotBook")
      : free.restricted
        ? free.restricted.owner_faculty
          ? t("roomsV2.restrictedTo", { faculty: free.restricted.owner_faculty })
          : t("roomsV2.mayNotBookThis")
        : null;
  if (said) return <p className="max-w-xs type-callout text-label-2" data-testid="room-may-not-book">{said}</p>;
  if (free.loading) return <Skeleton className="h-(--control-h-sm) w-44 rounded-full" />;
  if (!free.first) return null; // the card below says why (no free time, no term, an error)
  const first = free.first;
  return (
    <Button size="sm" className="pointer-coarse:min-h-11" onClick={() => free.open(first)} aria-haspopup="dialog" data-testid="room-book">
      {t("roomsV2.book")}
    </Button>
  );
}

/** The room's free times of one week; a time opens the booking sheet. */
export function RoomFreeTimes({ free, phone }: { free: RoomFree; phone: boolean }) {
  const { t, locale } = useI18n();
  const fmt = useBookingFormat();
  const { display } = useSlotDisplay();
  const { grid, room, days, n } = free;
  const request = useApprovalFirst(grid ? free.roomId : null, grid?.term.id);
  if (!free.bookable || !free.mayBook || free.restricted) return null;
  const dates = grid?.dates ?? [];
  const range = dates.length ? `${formatPattern(dates[0]!.date, "d MMMM", locale)} – ${formatPattern(dates[dates.length - 1]!.date, "d MMMM", locale)}` : "";
  return (
    <Card className="gap-3 p-4" data-testid="room-free-times" aria-busy={free.loading || free.turning}>
      <h2 id="free-finder" tabIndex={-1} className="type-headline outline-hidden" data-focus-fallback>{t("roomsV2.freeFinder")}</h2>
      {free.noTerm ? <p className="type-callout text-label-2">{t("roomsV2.noWeek")}</p> : null}
      {free.error && !grid ? <Alert tone="error">{bookingErrorMessage(crbsError(free.error), t, { formatDate: fmt.short, locale })}</Alert> : null}
      {free.loading ? <Skeleton data-settling className="h-40 rounded-xl" /> : null}
      {grid ? (
        <>
          <div className="flex items-center gap-1" role="group" aria-label={t("roomsV2.week")}>
            <Button variant="ghost" size="icon-sm" className="pointer-coarse:size-11" aria-label={t("roomsV2.prevWeek")} disabled={!grid.nav.prev} onClick={() => free.turn(grid.nav.prev)}><ChevronLeft /></Button>
            <span className="min-w-0 flex-1 text-center type-callout font-semibold text-label-1 tabular-nums" aria-live="polite" data-testid="room-free-week">{range}</span>
            <Button variant="ghost" size="icon-sm" className="pointer-coarse:size-11" aria-label={t("roomsV2.nextWeek")} disabled={!grid.nav.next} onClick={() => free.turn(grid.nav.next)}><ChevronRight /></Button>
          </div>
          <SegmentedControl
            size="sm"
            fill={phone}
            aria-label={t("roomsV2.minLen", { n })}
            value={String(n)}
            onValueChange={(v) => free.setN(Number(v))}
            options={LENGTHS.map((x) => ({ value: String(x), label: `≥ ${x}` }))}
          />
          {room && days.length ? (
            <div className="flex flex-col gap-3 transition-opacity duration-(--dur-fast) data-[stale=true]:opacity-60" data-stale={free.turning ? "true" : undefined} data-testid="free-slots">
              <p className="type-footnote text-label-2">{t("roomsV2.pickSlot")}</p>
              {days.map(([date, spans]) => (
                <div key={date} className="flex flex-col gap-1">
                  <h3 className="type-footnote font-medium text-label-2">{fmt.weekday(date)}</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {spans.map((span) => (
                      <SlotButton key={slotKey(span[0]!)} slot={span[0]!} room={room} fmt={fmt} onReserve={() => free.open(span)} request={request || !!span[0]!.request_only} sd={display} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="type-callout text-label-2" role="status" data-testid="room-free-none">{n > 1 && room ? t("roomsV2.noFreeLen", { n }) : t("reserve.free.emptyWeek")}</p>
          )}
        </>
      ) : null}
      <BookSheet target={free.target} onOpenChange={(o) => !o && free.close()} fmt={fmt} />
    </Card>
  );
}
