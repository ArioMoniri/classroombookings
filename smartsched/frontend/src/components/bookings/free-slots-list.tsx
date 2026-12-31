"use client";
/**
 * The "Free slots" lens: only the periods the user may reserve, for the chosen day or week, grouped by
 * room (the department's rooms first), consecutive periods kept together. Every period is a 44 px tap
 * target that opens the booking sheet; a room name opens the room details. The default lens on phones.
 * Data list, so no glass (A8): opaque rows on the thick material colour.
 */
import { Hourglass, Info } from "lucide-react";
import type { GridRoom, GridSlot, RoomInfo } from "@/lib/api/crbs";
import { useI18n } from "@/lib/i18n/provider";
import { Button } from "@/components/ui/button";
import { Loading } from "@/components/admin/kit";
import { EmptyState } from "@/components/ui/empty-state";
import type { BookTarget } from "./book-sheet";
import { formatPattern, type DateFormatter } from "./date-format";
import { roomMatches, slotKey } from "./grid-model";
import { isOwnPending, periodSpan, type BlockedHours, type FreeRoom } from "./reserve-model";
import Link from "next/link";
import { BareButton } from "@/components/shell/bare-button";
import { DEFAULT_SLOT_DISPLAY, slotLabel, type SlotDisplay } from "./slot-display";

/** #125: the rooms of another room group (block) that match the room search */
export interface GroupMatch {
  groupId: number;
  group: string;
  rooms: { id: number; code: string; name: string }[];
}

/** #125: the search matches in the whole building: every matching room outside the shown list, under its group (0 = ungrouped). */
export function matchesElsewhere(all: readonly Pick<RoomInfo, "id" | "code" | "name" | "room_group_id">[], groups: readonly { id: number; name: string }[], shown: readonly { id: number }[], query: string, ungrouped: string): GroupMatch[] {
  if (!query.trim()) return [];
  const here = new Set(shown.map((r) => r.id));
  const found = all.filter((r) => !here.has(r.id) && roomMatches(r, query));
  return groups
    .map((g) => ({ groupId: g.id, group: g.id === 0 ? ungrouped : g.name, rooms: found.filter((r) => (r.room_group_id ?? 0) === g.id).map(({ id, code, name }) => ({ id, code, name })) }))
    .filter((m) => m.rooms.length > 0);
}

const NAMED_ROOMS = 3;
/** "C 606", "C 601, C 602, C 603 +4" */
const roomNames = (rooms: readonly { name: string }[]) => rooms.slice(0, NAMED_ROOMS).map((r) => r.name).join(", ") + (rooms.length > NAMED_ROOMS ? ` +${rooms.length - NAMED_ROOMS}` : "");

export function FreeSlotsList({ rooms, loading, week, fmt, deptFirst, onReserve, onRoomInfo, approvalFirst = false, requestFor, slotDisplay = DEFAULT_SLOT_DISPLAY, restricted = [], closedDays = [], rules = [], filter = "", groupRooms = [], elsewhere = [], searching = false, onOpenMatch }: { rooms: FreeRoom[]; loading: boolean; week: boolean; fmt: DateFormatter; deptFirst: boolean; onReserve: (target: BookTarget) => void; onRoomInfo: (roomId: number, date: string) => void; approvalFirst?: boolean; requestFor?: (bookingId: number) => number | null; slotDisplay?: SlotDisplay; /** R1 #11: rooms the viewer may not book at all (left out of the list; the summary says so) */ restricted?: readonly { name: string }[]; /** #280: the closed days of the shown week, with why */ closedDays?: readonly { date: string; reason: string }[]; /** #277: the hours a booking rule closes */ rules?: readonly BlockedHours[]; /** R1 #24: a room search ("606" finds C 606) */ filter?: string; /** #125: every room of the shown group, free or not */ groupRooms?: readonly GridRoom[]; /** #125: matches in the other groups */ elsewhere?: readonly GroupMatch[]; /** #125: the building's rooms are still loading */ searching?: boolean; onOpenMatch?: (match: GroupMatch) => void }) {
  const { t, locale } = useI18n();
  if (loading && !rooms.length) return <Loading label={t("reserve.free.loading")} />;
  const total = rooms.reduce((n, r) => n + r.count, 0);
  // R1 #11 (M-11): the rooms another faculty owns are not silently missing; one line says how many and why
  const restrictedNote = restricted.length ? (
    <p className="type-footnote text-label-2" data-testid="free-slots-restricted">
      {t("reserve.free.hiddenRestricted", { n: restricted.length, rooms: restricted.map((r) => r.name).join(", ") })}
    </p>
  ) : null;
  // #277: the hours a rule closes are not silently missing either
  const ruleNotes = rules.length ? (
    <ul className="flex flex-col gap-0.5 type-footnote text-label-2" data-testid="free-slots-rules">
      {rules.map((r) => (
        <li key={r.text}>
          {r.days.length > 1 && r.hours
            ? t(r.everywhere ? "reserve.free.ruleHoursDays" : "reserve.free.ruleHoursDaysSome", { days: r.days.map((d) => formatPattern(d, "EEE", locale)).join(", "), periods: periodSpan(r.periods), start: r.hours.start, end: r.hours.end })
            : t(r.everywhere ? "reserve.free.ruleHours" : "reserve.free.ruleHoursSome", { periods: periodSpan(r.periods), rule: r.text })}
        </li>
      ))}
    </ul>
  ) : null;
  // #280: a closed day of the week is a row of its own, not a gap between two dates
  const closedRows =
    week && closedDays.length ? (
      <ul className="flex flex-col gap-0.5 type-footnote text-label-2" data-testid="free-week-closed">
        {closedDays.map((d) => (
          <li key={d.date} data-testid={`free-closed-${d.date}`}>
            <span className="font-medium text-label-1">{fmt.weekday(d.date)}</span> · {d.reason}
          </li>
        ))}
      </ul>
    ) : null;
  const q = filter.trim();
  const shown = q ? rooms.filter((r) => roomMatches(r.room, q)) : rooms;
  // #125: "no room matches" is said only when none in the building does; a match without a free period says that instead
  const inGroup = q ? groupRooms.filter((r) => roomMatches(r, q)) : [];
  const full = inGroup.filter((r) => !rooms.some((x) => x.room.id === r.id) && !restricted.some((x) => x.name === r.name));
  const searchNotes = q ? (
    <>
      {full.length ? (
        <p className="type-callout text-label-2" data-testid="free-slots-full">
          {t(week ? "reserve.free.matchFullWeek" : "reserve.free.matchFull", { rooms: roomNames(full) })}
        </p>
      ) : null}
      {elsewhere.length ? (
        <div className="flex flex-wrap items-center gap-2" data-testid="free-slots-elsewhere">
          <span className="type-callout text-label-2">{t("reserve.free.elsewhere")}</span>
          {elsewhere.map((m) => (
            <Button key={m.groupId} variant="outline" size="sm" className="max-w-full pointer-coarse:min-h-11" onClick={() => onOpenMatch?.(m)} data-testid={`free-match-${m.groupId}`}>
              <span className="truncate">{`${roomNames(m.rooms)} · ${m.group}`}</span>
            </Button>
          ))}
        </div>
      ) : null}
      {!shown.length && !inGroup.length && !elsewhere.length ? searching ? <Loading label={t("reserve.free.loading")} /> : <EmptyState title={t("reserve.free.noMatch", { q })} size="sm" data-testid="free-slots-no-match" /> : null}
    </>
  ) : null;
  if (!rooms.length)
    return (
      <div className="flex flex-col gap-3">
        {searchNotes ?? <EmptyState title={week ? t("reserve.free.emptyWeek") : t("reserve.free.empty")} size="sm" />}
        {closedRows}
        {ruleNotes}
        {restrictedNote}
      </div>
    );
  return (
    <section aria-labelledby="free-title" className="flex flex-col gap-3" data-testid="free-slots">
      {/* T-R1-12: where focus returns after a booking from this list when the slot left it */}
      <p id="free-title" className="type-callout text-label-2 outline-hidden" aria-live="polite" tabIndex={-1} data-focus-fallback>
        {t("reserve.free.count", { n: total })} {t("reserve.free.rooms", { n: rooms.length })}
        {deptFirst ? ` · ${t("reserve.free.deptFirst")}` : ""}
        {approvalFirst ? ` · ${t("reserve.free.approvalFirst")}` : ""}
      </p>
      {closedRows}
      {ruleNotes}
      {restrictedNote}
      {searchNotes}
      {shown.length ? (
      <ul className="flex flex-col overflow-hidden rounded-xl bg-(--mat-thick-solid) edge-hairline">
        {shown.map((r) => (
          <li key={r.room.id} className="flex flex-col gap-2 px-3 py-3 not-last:edge-hairline-b [contain-intrinsic-size:auto_320px] [content-visibility:auto] sm:flex-row sm:items-start sm:gap-4" data-testid={`free-room-${r.room.code}`} data-room-row={r.room.id}>
            <BareButton
              onClick={() => onRoomInfo(r.room.id, r.days[0]?.date ?? r.grid.date)}
              aria-label={t("crbs.roomInfo.open", { name: r.room.name })}
              className="flex min-h-11 w-full shrink-0 items-center justify-between gap-2 rounded-md text-left sm:w-40 sm:flex-col sm:items-start sm:justify-start sm:gap-0"
            >
              <span className="type-headline text-label-1">{r.room.name}</span>
              <span className="flex items-center gap-1 type-footnote text-label-3">
                {r.room.capacity ? t("reserve.free.seats", { n: r.room.capacity }) : null}
                <Info className="size-3.5" aria-hidden />
              </span>
            </BareButton>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              {r.days.map((d) => (
                <div key={d.date} className="flex flex-col gap-1">
                  {week ? <span className="type-footnote font-medium text-label-2">{fmt.weekday(d.date)}</span> : null}
                  <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                    {d.runs.map((run) => (
                      <div key={slotKey(run[0]!)} className="flex flex-wrap gap-1">
                        {run.map((s) => (
                          isOwnPending(s) ? (
                            <PendingChip key={s.period_id} slot={s} room={r} fmt={fmt} requestId={s.booking ? (requestFor?.(s.booking.id) ?? null) : null} />
                          ) : (
                            <SlotButton key={s.period_id} slot={s} room={r} fmt={fmt} onReserve={onReserve} request={approvalFirst || !!s.request_only} sd={slotDisplay} />
                          )
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
      ) : null}
    </section>
  );
}

export function SlotButton({ slot, room, fmt, onReserve, request, sd }: { slot: GridSlot; room: FreeRoom; fmt: DateFormatter; onReserve: (target: BookTarget) => void; request: boolean; sd: SlotDisplay }) {
  const { t } = useI18n();
  const p = room.grid.periods.find((x) => x.id === slot.period_id);
  const time = p ? `${fmt.time(p.time_start)}–${fmt.time(p.time_end)}` : "";
  // the list shows the start time under the period (its rows are narrow); "time" labels keep the chosen format
  const label = p ? slotLabel(p, sd.label === "both" ? { ...sd, time_format: "start" } : sd, { time: fmt.time, ordinal: (n) => t("slotDisplay.ordinal", { n }) }) : null;
  const name = t(request ? "reserve.free.requestAt" : "reserve.free.reserveAt", { room: room.room.name, date: fmt.weekday(slot.date), time: label ? (sd.label === "time" ? label.a11y : label.a11y.replace(", ", " ")) : time });
  return (
    <BareButton
      onClick={() => onReserve({ slot, grid: room.grid })}
      // R1 #18: a started period the viewer may still record says so here too, as the grid cell does
      aria-label={slot.past ? `${name}, ${t("reserve.cell.startedAdmin")}` : name}
      data-slot-key={slotKey(slot)}
      data-testid="free-slot"
      data-started={slot.past ? "true" : undefined}
      className={`flex min-h-11 min-w-16 flex-col items-start justify-center rounded-md bg-[color-mix(in_oklab,var(--mat-thick-solid),var(--accent)_7%)] px-2.5 py-1 text-left inset-ring inset-ring-[color-mix(in_oklab,var(--accent)_22%,transparent)] hover:bg-[color-mix(in_oklab,var(--mat-thick-solid),var(--accent)_13%)]${slot.past ? " opacity-60" : ""}`}
    >
      {/* W3-SLOT: one label rule (slot-display.md §5): primary over secondary, the accessible name stays complete */}
      <span className="type-caption font-semibold text-tint-text tabular-nums">{label?.primary}</span>
      {label?.secondary || slot.past ? (
        <span className="type-caption text-label-2 tabular-nums">{[label?.secondary, slot.past ? t("reserve.free.startedTag") : null].filter(Boolean).join(" · ")}</span>
      ) : null}
    </BareButton>
  );
}

/** T-R1-14 (R1-A-06): the viewer's own request in this slot, waiting for the approvers: a link to it, not a free slot */
function PendingChip({ slot, room, fmt, requestId }: { slot: GridSlot; room: FreeRoom; fmt: DateFormatter; requestId: number | null }) {
  const { t } = useI18n();
  const p = room.grid.periods.find((x) => x.id === slot.period_id);
  const time = p ? `${fmt.time(p.time_start)}–${fmt.time(p.time_end)}` : "";
  return (
    <Link
      href={requestId ? `/my-bookings?request=${requestId}` : "/my-bookings"}
      aria-label={t("reserve.free.pendingAt", { room: room.room.name, date: fmt.weekday(slot.date), time: `${p?.name ?? ""} ${time}` })}
      data-slot-key={slotKey(slot)}
      data-testid="free-slot-pending"
      className="flex min-h-11 min-w-16 flex-col items-start justify-center rounded-md bg-fill-3 px-2.5 py-1 text-left outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus)"
    >
      <span className="flex items-center gap-1 type-caption font-semibold text-label-1">
        <Hourglass className="size-3" aria-hidden />
        {p?.name}
      </span>
      <span className="type-caption text-label-2">{t("reserve.free.pendingTag")}</span>
    </Link>
  );
}
