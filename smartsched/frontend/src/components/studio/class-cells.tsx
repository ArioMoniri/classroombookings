"use client";

import { Lock, LockOpen, RotateCcw } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { NativeSelect } from "@/components/common/native-select";
import { Button, IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdaptiveContent, AdaptivePopover, AdaptiveTrigger } from "./adaptive-popover";
import type { ClassMode, ClassRow, MeetingPatch, Pin } from "@/lib/api/studio-schemas";
import { ClassMode as ClassModeEnum } from "@/lib/api/studio-schemas";
import type { MessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { PERIODS, dayName } from "@/lib/time";
import { cn } from "@/lib/utils";
import { SlotEditor } from "./slot-picker";
import { patchFor, weeksLabel } from "./bulk-change";
import { changedIn, type FieldGroup } from "./use-class-edit";
import { useMe } from "@/lib/api/hooks";
import type { RoomNeed } from "@/lib/api/wave1";
import { BareButton } from "@/components/shell/bare-button";

export const MODE_KEY: Record<ClassMode, MessageKey> = {
  F2F: "studio.mode.F2F",
  ONLINE: "studio.mode.ONLINE",
  HYBRID: "studio.mode.HYBRID",
  UZEM: "studio.mode.UZEM",
  ASYNC: "studio.mode.ASYNC",
  HOSPITAL: "studio.mode.HOSPITAL",
  SIMULATION: "studio.mode.SIMULATION",
  OTHER: "studio.mode.OTHER",
};
const ROOMLESS = new Set(["ONLINE", "UZEM", "ASYNC", "HOSPITAL"]);

export function dayTimeLabel(r: ClassRow, locale: string, noTime: string, anyTime = noTime): string {
  if (r.start_period === null && r.duration_periods) return r.day ? `${dayName(r.day, locale, "short")} · ${anyTime}` : anyTime;
  if (r.start_period === null || r.end_period === null) return noTime;
  const day = r.day ?? r.days[0] ?? null;
  const a = PERIODS[r.start_period - 1];
  const b = PERIODS[r.end_period - 1];
  return `${day ? dayName(day, locale, "short") : "—"} P${r.start_period}–P${r.end_period} · ${a?.start ?? ""}–${b?.end ?? ""}`;
}

/**
 * Wraps an editable cell: amber underline + "↺" when it differs from the imported file. The two wrappers are always
 * there (`contents` while nothing differs): the first change must not remount the cell that was just edited, its focus
 * would fall to <body> (#74). "↺" leaves with its click, so the focus goes to the cell it belonged to.
 */
export function ChangedMark({ row, group, onRevert, children }: { row: ClassRow; group: FieldGroup; onRevert: (fields: string[]) => void; children: ReactNode }) {
  const { t } = useI18n();
  const cell = useRef<HTMLSpanElement>(null);
  const changed = changedIn(row, group);
  const on = changed.length > 0;
  const imported = changed.map((c) => (Array.isArray(c.imported) ? c.imported.join(", ") : String(c.imported ?? "—"))).join(" · ");
  return (
    <span className={on ? "inline-flex max-w-full items-center gap-1" : "contents"}>
      <span ref={cell} className={on ? "border-b-2 border-status-warning-border" : "contents"} title={on ? t("studio.classes.changedFrom", { value: imported }) : undefined}>
        {children}
        {on ? <span className="sr-only">, {t("studio.classes.changedFrom", { value: imported })}</span> : null}
      </span>
      {on ? (
        <IconButton
          size="xs"
          shape="rect"
          onClick={() => {
            // an exam's cell has no control of its own: its row
            (cell.current?.querySelector<HTMLElement>("button, select, input") ?? cell.current?.closest("tr"))?.focus();
            onRevert(changed.map((c) => c.field));
          }}
          className="text-status-warning-fg hover:bg-status-warning"
          label={t("studio.classes.revertField", { field: t(`studio.classes.col.${group}`) })}
          data-testid="revert-field"
        >
          <RotateCcw className="size-3" aria-hidden />
        </IconButton>
      ) : null}
    </span>
  );
}

export function StudentsCell({ row, onSave, warning }: { row: ClassRow; onSave: (patch: MeetingPatch) => void; warning?: string }) {
  const { t, n } = useI18n();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(row.enrolment ?? ""));
  // the input leaves on Enter and Escape and the focus with it (#74, U-07): the cell's button takes it in that same
  // commit (two frames later could be a quarter of a second while the list renders); a Tab-away save keeps the place
  // the user moved to
  const cellId = `students-cell-${row.id}`;
  const cell = useRef<HTMLButtonElement>(null);
  const back = useRef(false);
  useLayoutEffect(() => {
    if (editing || !back.current) return;
    back.current = false;
    cell.current?.focus();
  }, [editing]);
  if (editing)
    return (
      <Input
        autoFocus
        type="number"
        min={0}
        max={5000}
        className="h-7 w-20"
        value={value}
        aria-label={t("studio.classes.edit", { field: t("studio.classes.col.students") })}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") {
            // the button has the focus before the key press is over: without this the press would click it, and the
            // cell would open again
            e.preventDefault();
            back.current = true;
            e.currentTarget.blur();
          }
          if (e.key === "Escape") {
            back.current = true;
            setValue(String(row.enrolment ?? ""));
            setEditing(false);
          }
        }}
        onBlur={() => {
          setEditing(false);
          const v = value.trim() === "" ? null : Number(value);
          if (v !== row.enrolment && (v === null || Number.isFinite(v))) onSave({ enrolment: v });
        }}
        data-testid="students-input"
      />
    );
  return (
    <span className="inline-flex flex-col">
      <BareButton
        ref={cell}
        id={cellId}
        className="rounded px-1 text-right tabular-nums hover:bg-fill-2"
        onClick={() => {
          setValue(String(row.enrolment ?? ""));
          setEditing(true);
        }}
        aria-label={t("studio.classes.editValue", { field: t("studio.classes.col.students"), value: row.enrolment ?? "—" })}
        data-edit="students"
        data-testid="students-cell"
      >
        {row.enrolment !== null ? n(row.enrolment) : "—"}
      </BareButton>
      {warning ? <span role="status" className="type-caption text-status-warning-fg">{warning}</span> : null}
    </span>
  );
}

export function ModeCell({ row, onSave }: { row: ClassRow; onSave: (patch: MeetingPatch) => void }) {
  const { t } = useI18n();
  const mode = (ClassModeEnum.options as readonly string[]).includes(row.mode ?? "") ? (row.mode as ClassMode) : "OTHER";
  return (
    <span className="inline-flex flex-col">
      <NativeSelect className="h-7 w-36 text-xs" value={mode} aria-label={t("studio.classes.edit", { field: t("studio.classes.col.mode") })} onChange={(e) => onSave({ mode: e.target.value as ClassMode })}>
        {ClassModeEnum.options.map((m) => (
          <option key={m} value={m}>
            {t(MODE_KEY[m])}
          </option>
        ))}
      </NativeSelect>
      {ROOMLESS.has(mode) ? <span className="type-caption text-label-2">{t("studio.classes.noRoomNeeded")}</span> : null}
    </span>
  );
}

export function DayTimeCell({ row, onSave }: { row: ClassRow; onSave: (patch: MeetingPatch) => void }) {
  const { t, locale } = useI18n();
  const [day, setDay] = useState<number | null>(row.day ?? row.days[0] ?? null);
  const [start, setStart] = useState<number | null>(row.start_period);
  const [end, setEnd] = useState<number | null>(row.end_period);
  const [flex, setFlex] = useState(row.flexible_day);
  // a length instead of a time: the solver chooses the start (roadmap: duration-only requests)
  const free = row.start_period === null ? (row.duration_periods ?? null) : null;
  const [length, setLength] = useState<number | null>(free);
  const [open, setOpen] = useState(false);
  const label = dayTimeLabel(row, locale, t("studio.classes.noTime"), t("studio.classes.anyTime", { n: free ?? 0 }));
  return (
    <AdaptivePopover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setDay(row.day ?? row.days[0] ?? null);
          setStart(row.start_period);
          setEnd(row.end_period);
          setFlex(row.flexible_day);
          setLength(free);
        }
      }}
    >
      <AdaptiveTrigger render={<BareButton className={cn("rounded px-1 text-left whitespace-nowrap hover:bg-fill-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center", row.start_period === null && !free && "text-status-warning-fg")} aria-label={t("studio.classes.editValue", { field: t("studio.classes.col.dayTime"), value: label })} data-edit="dayTime" />}>
        {label}
      </AdaptiveTrigger>
      <AdaptiveContent title={t("studio.classes.col.dayTime")} className="w-80" align="start">
        <div className="grid gap-2 text-sm">
          <label className="grid gap-1">
            <span className="text-xs font-medium">{t("common.day")}</span>
            <NativeSelect value={day ?? ""} onChange={(e) => setDay(e.target.value ? Number(e.target.value) : null)} disabled={flex}>
              <option value="">—</option>
              {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                <option key={d} value={d}>
                  {dayName(d, locale)}
                </option>
              ))}
            </NativeSelect>
          </label>
          {length !== null ? (
            <label className="grid gap-1">
              <span className="text-xs font-medium">{t("studio.classes.length")}</span>
              <NativeSelect value={length} onChange={(e) => setLength(Number(e.target.value))} data-testid="class-length">
                {PERIODS.map((p) => (
                  <option key={p.index} value={p.index}>
                    {t("studio.classes.lengthN", { n: p.index })}
                  </option>
                ))}
              </NativeSelect>
            </label>
          ) : (
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1">
              <span className="text-xs font-medium">{t("studio.slot.from")}</span>
              <NativeSelect value={start ?? ""} onChange={(e) => setStart(e.target.value ? Number(e.target.value) : null)}>
                <option value="">—</option>
                {PERIODS.map((p) => (
                  <option key={p.index} value={p.index}>{`P${p.index} ${p.start}`}</option>
                ))}
              </NativeSelect>
            </label>
            <label className="grid gap-1">
              <span className="text-xs font-medium">{t("studio.slot.to")}</span>
              <NativeSelect value={end ?? ""} onChange={(e) => setEnd(e.target.value ? Number(e.target.value) : null)}>
                <option value="">—</option>
                {PERIODS.map((p) => (
                  <option key={p.index} value={p.index}>{`P${p.index} ${p.end}`}</option>
                ))}
              </NativeSelect>
            </label>
          </div>
          )}
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={length !== null} onChange={(e) => setLength(e.target.checked ? (free ?? (start && end && end >= start ? end - start + 1 : 2)) : null)} data-testid="any-time" /> {t("studio.classes.anyTimeChoose")}
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={flex} onChange={(e) => setFlex(e.target.checked)} /> {t("studio.classes.flexible")}
          </label>
          {length === null && start && end && end < start ? <p className="text-xs text-status-infeasible-fg">{t("studio.classes.endBeforeStart")}</p> : null}
          <Button
            size="sm"
            disabled={Boolean(length === null && start && end && end < start)}
            onClick={() => {
              const time = length === null ? { start_period: start, end_period: end } : { start_period: null, end_period: null, duration_periods: length };
              onSave({ day: flex ? null : day, ...time, flexible_day: flex });
              setOpen(false);
            }}
          >
            {t("common.save")}
          </Button>
        </div>
      </AdaptiveContent>
    </AdaptivePopover>
  );
}

/** "1–14" → a text field that reads "1-7, 9" (Enter saves). */
export function WeeksCell({ row, termWeeks, onSave }: { row: ClassRow; termWeeks: readonly number[]; onSave: (patch: MeetingPatch) => void }) {
  const { t } = useI18n();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const label = weeksLabel(row.weeks);
  const patch = patchFor("weeks", text, { termWeeks, buildings: [] });
  return (
    <AdaptivePopover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setText(label === "—" ? "" : label);
      }}
    >
      <AdaptiveTrigger render={<BareButton className="rounded px-1 text-left text-xs tabular-nums hover:bg-fill-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11" aria-label={t("studio.classes.editValue", { field: t("studio.classes.col.weeks"), value: label })} data-edit="weeks" data-testid="weeks-cell" />}>{label}</AdaptiveTrigger>
      <AdaptiveContent title={t("studio.classes.col.weeks")} className="w-64" align="start">
        <form
          className="grid gap-2 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            if (!patch) return;
            if (patch.weeks?.join() !== row.weeks.join()) onSave(patch);
            setOpen(false);
          }}
        >
          <label htmlFor={id} className="text-xs font-medium">
            {t("studio.classes.col.weeks")}
          </label>
          <Input id={id} value={text} onChange={(e) => setText(e.target.value)} placeholder="1-7, 9" autoComplete="off" aria-invalid={text !== "" && !patch ? true : undefined} aria-describedby={`${id}-hint`} data-testid="weeks-input" />
          <p id={`${id}-hint`} className={cn("type-caption", text !== "" && !patch ? "text-status-infeasible-fg" : "text-label-2")}>
            {t(text !== "" && !patch ? "studio.classes.change.weeksBad" : "studio.classes.change.weeksHint")}
          </p>
          <Button type="submit" size="sm" disabled={!patch}>
            {t("common.save")}
          </Button>
        </form>
      </AdaptiveContent>
    </AdaptivePopover>
  );
}

const sameSet = (a: readonly (string | number)[], b: readonly (string | number)[]) => a.length === b.length && a.every((x) => b.includes(x));

/** Preferred rooms, and below them what the room must have: the features of the catalogue that carry a solver tag. */
export function RoomsCell({ row, needs = [], onSave }: { row: ClassRow; needs?: readonly RoomNeed[]; onSave: (patch: MeetingPatch) => void }) {
  const { t, n } = useI18n();
  const [ids, setIds] = useState<number[]>(row.requested_room_ids);
  const [tags, setTags] = useState<string[]>(row.requested_tags);
  const places = row.requested_room_codes.length ? row.requested_room_codes : row.requested_building ? [t("studio.slot.block", { b: row.requested_building })] : [];
  const chips = [...places, ...needs.filter((x) => row.requested_tags.includes(x.tag)).map((x) => x.label)];
  return (
    <AdaptivePopover
      onOpenChange={(o) => {
        if (o) {
          setIds(row.requested_room_ids);
          setTags(row.requested_tags);
          return;
        }
        const patch: MeetingPatch = {};
        if (JSON.stringify(ids) !== JSON.stringify(row.requested_room_ids)) patch.requested_room_ids = ids;
        if (!sameSet(tags, row.requested_tags)) patch.requested_tags = tags;
        if (Object.keys(patch).length) onSave(patch);
      }}
    >
      <AdaptiveTrigger render={<BareButton className="flex max-w-56 flex-wrap gap-1 rounded px-1 text-left hover:bg-fill-2" aria-label={t("studio.classes.editValue", { field: t("studio.classes.col.rooms"), value: chips.join(", ") || "—" })} data-edit="rooms" />}>
        {chips.length ? chips.slice(0, 3).map((c) => <span key={c} className="rounded border px-1 font-mono type-caption">{c}</span>) : <span className="text-label-2">—</span>}
        {chips.length > 3 ? <span className="type-caption text-label-2">+{chips.length - 3}</span> : null}
      </AdaptiveTrigger>
      <AdaptiveContent title={t("studio.classes.col.rooms")} className="w-80" align="start">
        <p className="text-xs font-medium text-label-2">{t("studio.classes.col.rooms")}</p>
        <SlotEditor field={{ name: "rooms", type: "rooms", param: "requested_room_ids", required: false, ordered: true }} value={ids} onChange={(v) => setIds(Array.isArray(v) ? v.map(Number) : [])} />
        <p className="type-caption text-label-2">{t("studio.classes.roomsHint", { n: row.enrolment ?? 0 })}</p>
        {needs.length ? (
          <fieldset className="mt-2 grid gap-1 border-t pt-2" data-testid="room-needs">
            <legend className="sr-only">{t("studio.classes.needs")}</legend>
            <p aria-hidden className="text-xs font-medium text-label-2">
              {t("studio.classes.needs")}
            </p>
            <div className="grid max-h-48 overflow-y-auto">
              {needs.map((x) => (
                <label key={x.tag} className="flex items-center gap-2 py-1 text-sm pointer-coarse:min-h-11">
                  <input type="checkbox" checked={tags.includes(x.tag)} onChange={(e) => setTags((v) => (e.target.checked ? [...v, x.tag] : v.filter((y) => y !== x.tag)))} />
                  <span className="min-w-0 flex-1">{x.label}</span>
                  <span className={cn("type-caption tabular-nums", x.rooms ? "text-label-2" : "text-status-warning-fg")}>{t("studio.classes.needRooms", { n: n(x.rooms) })}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
      </AdaptiveContent>
    </AdaptivePopover>
  );
}

export function PinCell({ row, pin, unlocked, roomCode, rooms, onPin, onUnpin, open, onOpenChange }: { row: ClassRow; pin: Pin | undefined; /** a pre-check fix unlocked the class for this draft (it may move) */ unlocked?: boolean; roomCode: (id: number) => string; rooms: { id: number; display_name: string; capacity: number; is_bookable: boolean }[]; onPin: (p: Pin) => void; onUnpin: () => void; open?: boolean; onOpenChange?: (v: boolean) => void }) {
  const { t, n, locale } = useI18n();
  const initialRoom = pin?.room_ids[0] ?? row.definitive_room_ids[0] ?? row.requested_room_ids[0] ?? null;
  const [room, setRoom] = useState<number | null>(initialRoom);
  // the list hides rooms the class does not fit; it says so and an administrator may show them anyway (round-3 #76):
  // such a pin is kept as a draft pin and the pre-check names it (`locked_small`) for the decision
  const [showSmall, setShowSmall] = useState(false);
  const isAdmin = useMe().data?.role === "ADMIN";
  const seats = row.enrolment ?? 0;
  const bookable = rooms.filter((r) => r.is_bookable);
  const hidden = bookable.filter((r) => r.capacity < seats).sort((a, b) => b.capacity - a.capacity);
  const fit = showSmall && isAdmin ? [...bookable].sort((a, b) => b.capacity - a.capacity) : bookable.filter((r) => r.capacity >= seats);
  const smallHint = hidden.length ? t("studio.pin.smallHidden", { n: n(seats), room: hidden[0].display_name, cap: n(hidden[0].capacity) }) : null;
  // a room that is too small needs a written reason (#76), like every other forced placement; it stays on the pin
  const [reason, setReason] = useState(pin?.reason ?? "");
  const small = room !== null && hidden.some((r) => r.id === room) && !row.definitive_room_ids.includes(room);
  const why = small ? reason.trim() : "";
  const reasonId = useId();
  // the cell stays mounted, so every opening starts from the pin as it is now (the `p` key opens it from outside)
  const reset = () => {
    setRoom(initialRoom);
    setReason(pin?.reason ?? "");
    setShowSmall(false);
  };
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    if (open) reset();
  }
  const label = pin ? (pin.room_ids.length ? pin.room_ids.map(roomCode).join(", ") : pin.day ? `${dayName(pin.day, locale, "short")} P${pin.start_period ?? ""}` : t("studio.pin.pinned")) : null;
  return (
    <AdaptivePopover
      open={open}
      onOpenChange={(o) => {
        if (o) reset();
        onOpenChange?.(o);
      }}
    >
      <AdaptiveTrigger render={<BareButton className={cn("inline-flex items-center gap-1 rounded px-1 py-0.5 text-xs pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center", pin ? "bg-status-locked text-status-locked-fg" : "text-label-2 hover:bg-fill-2")} aria-label={pin ? t("studio.pin.pinnedTo", { where: label ?? "" }) : unlocked ? t("studio.pin.unlockedHint") : t("studio.pin.title")} data-testid="pin-button" data-unlocked={!pin && unlocked ? "true" : undefined} />}>
        {pin ? <Lock className="size-3.5" aria-hidden /> : <LockOpen className="size-3.5" aria-hidden />}
        {label ? <span className="max-w-24 truncate">{label}</span> : unlocked ? <span className="max-w-24 truncate">{t("studio.pin.unlocked")}</span> : null}
      </AdaptiveTrigger>
      <AdaptiveContent title={t("studio.pin.title")} className="w-72" align="end">
        <div className="grid gap-2 text-sm">
          <p className="text-xs font-medium text-label-2">{t("studio.pin.title")}</p>
          <label className="grid gap-1">
            <span>{t("studio.pin.room")}</span>
            <NativeSelect value={room ?? ""} onChange={(e) => setRoom(e.target.value ? Number(e.target.value) : null)}>
              <option value="">{t("studio.pin.pickRoom")}</option>
              {fit.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.display_name} · {r.capacity}
                </option>
              ))}
            </NativeSelect>
          </label>
          {smallHint ? (
            <p className="type-caption text-label-2" data-testid="pin-small-hidden">
              {smallHint}
              {isAdmin ? (
                <>
                  {" "}
                  <BareButton onClick={() => setShowSmall((v) => !v)} aria-pressed={showSmall} className="font-medium underline underline-offset-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center" data-testid="pin-show-small">
                    {t(showSmall ? "studio.pin.onlyFit" : "studio.pin.showAnyway")}
                  </BareButton>
                </>
              ) : null}
            </p>
          ) : null}
          {small && isAdmin ? (
            <div className="grid gap-1">
              <label htmlFor={reasonId}>{t("studio.pin.whySmall")}</label>
              <Input id={reasonId} value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} data-testid="pin-reason" />
            </div>
          ) : null}
          <Button size="sm" disabled={room === null || (small && isAdmin && why.length < 3)} onClick={() => room !== null && onPin({ event_id: row.id, room_ids: [room], day: null, start_period: null, ...(why ? { reason: why } : {}) })} data-testid="pin-room">
            {t("studio.pin.room")}
          </Button>
          <Button size="sm" variant="outline" disabled={row.start_period === null} onClick={() => onPin({ event_id: row.id, room_ids: [], day: row.day ?? row.days[0] ?? null, start_period: row.start_period })}>
            {t("studio.pin.time")}
          </Button>
          {pin ? (
            <Button size="sm" variant="ghost" onClick={onUnpin}>
              {t("studio.pin.remove")}
            </Button>
          ) : null}
        </div>
      </AdaptiveContent>
    </AdaptivePopover>
  );
}
