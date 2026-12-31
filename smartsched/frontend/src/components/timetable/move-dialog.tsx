"use client";
/**
 * Move flows (calendar.md §9.2, §9.5; planner usability M11 / ROADMAP "Move dialog: free-room finder,
 * Turkish reasons, date-ranged moves"):
 * - `MoveDialog`: room (from the free-room finder for the chosen slot: "Boş ve sığar" first, best fit),
 *   day, periods, and which weeks: all / only week N / from a date on. Live client check + server dry run.
 * - `MovePopover`: after a drop on a valid slot; old → new, soft warnings, the same scope radio; Enter saves,
 *   Esc reverts, auto-save after 4 s when untouched.
 */
import { Check, TriangleAlert } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { BusyGlyph } from "@/components/ui/busy-label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { calendarApi, useFreeRooms, type FreeRoom, type MoveScope } from "@/lib/api/calendar";
import { useI18n } from "@/lib/i18n/provider";
import { ordinalWeek, withSuffix } from "@/lib/i18n/turkish";
import { PERIODS, PERIODS_PER_DAY, dayName, formatDate } from "@/lib/time";
import { cn } from "@/lib/utils";
import { FloatingPanel } from "./floating-panel";
import { EXAM_TIME, checkMove, holidayIssue, jointPartners, keptRooms, whenText, type CheckIssue } from "./model/check";
import { dateOf } from "./model/dates";
import { maskOf, roomCap, seriesMask, weeksOfMask, type CalEvent, type CalendarModel } from "./model/index-model";
import { BareButton } from "@/components/shell/bare-button";

export interface ScopeValue {
  scope: MoveScope;
  week: number;
  /** leave the other groups of the joint lecture where they are (default: they move along) */
  alone?: boolean;
}

/**
 * The row that holds the moved weeks after a move of one week (or from a week on), which splits the class; null when the
 * row itself moved (FL-R19-ACA-002: the panel stayed on the row that kept the old room and the other weeks).
 */
export function movedRow<R extends Pick<CalEvent["a"], "id" | "mr" | "ex" | "day" | "sp" | "rooms" | "weeks">>(rows: readonly R[], ev: Pick<CalEvent, "a">, target: { room: number; day: number; sp: number }, scope: Pick<ScopeValue, "scope" | "week">): R | null {
  const same = (r: R) => r.id !== ev.a.id && r.mr === ev.a.mr && r.ex === ev.a.ex && r.day === target.day && r.sp === target.sp && r.rooms.includes(target.room);
  return rows.find((r) => same(r) && (scope.scope === "all" || r.weeks.includes(scope.week))) ?? null;
}

/**
 * Where a move goes, for its toast, its undo entry and the drop's popover: the rooms the class ends up in, the new day
 * and time when they change (FL-R19-ADM-002: a move to Saturday said only "ADS 253 → A 109 taşındı") and the weeks the
 * move touched (round-3 #67: "D 105, 3. hafta", "D 105, 3. haftadan itibaren"); desktop and phone say the same.
 */
export function moveTargetText(model: Pick<CalendarModel, "roomById">, ev: Pick<CalEvent, "a" | "day" | "sp" | "ep">, target: { room: number; day: number; sp: number; ep: number }, scope: ScopeValue, t: ReturnType<typeof useI18n>["t"], locale: string): string {
  const name = roomNames(model, keptRooms(ev.a, target.room));
  const when = target.day !== ev.day || target.sp !== ev.sp || target.ep !== ev.ep ? whenText(target.day, target.sp, target.ep)[locale === "tr" ? "tr" : "en"] : "";
  const weeks = scope.scope === "week" ? ordinalWeek(scope.week, locale === "tr" ? "tr" : "en") : scope.scope === "from" ? t("calendar.move.fromWeekOn", { n: scope.week }) : "";
  return [name, when, weeks].filter(Boolean).join(", ");
}

/** "A 101 + A 102": every room a class is held in. */
export function roomNames(model: Pick<CalendarModel, "roomById">, ids: readonly number[]): string {
  return ids.map((id) => model.roomById.get(id)?.name).filter(Boolean).join(" + ");
}

/**
 * The weeks a move can span: the whole weekly series, as the server groups it (round-3 #67: a board import keeps one
 * row per week, so the chip's own mask hid the radios and "Taşı" moved every week).
 */
export function scopeWeeks(model: Pick<CalendarModel, "byRoomDay">, ev: CalEvent): number[] {
  return weeksOfMask(seriesMask(model, ev));
}

/** The scope a dialog opens on: a one-week row of a longer series moves only the week on screen (the planner
 * clicked that week's row); a row that itself spans the weeks keeps "Tüm haftalar" (F-10 S02). */
export function initialScope(model: Pick<CalendarModel, "byRoomDay">, ev: CalEvent, week: number): ScopeValue {
  const own = weeksOfMask(ev.mask);
  const series = scopeWeeks(model, ev);
  const w = series.includes(week) ? week : own[0] ?? series[0] ?? week;
  return { scope: own.length === 1 && series.length > 1 ? "week" : "all", week: w };
}

export function ScopeRadio({ model, ev, value, onChange, day }: { model: CalendarModel; ev: CalEvent; value: ScopeValue; onChange: (v: ScopeValue) => void; day: number }) {
  const { t, locale } = useI18n();
  const name = useId();
  const weeks = scopeWeeks(model, ev);
  const label = (w: number) => {
    const d = dateOf(model.index.weeks, w, day);
    return d ? formatDate(d, locale, { day: "numeric", month: "long" }) : `${w}`;
  };
  if (weeks.length <= 1) return null;
  const range = weeks.length > 1 ? `${weeks[0]}–${weeks[weeks.length - 1]}` : String(weeks[0]);
  const opt = (scope: MoveScope, text: string, extra?: React.ReactNode) => (
    // 44 px rows on touch (MOBILE.md M-02; round-1 R1-S-16: 22 px radios)
    <label className="flex items-center gap-2 py-0.5 pointer-coarse:min-h-11" data-testid={`move-scope-${scope}`}>
      <input type="radio" name={name} checked={value.scope === scope} onChange={() => onChange({ ...value, scope })} className="accent-(--accent)" />
      <span className="flex-1">{text}</span>
      {extra}
    </label>
  );
  return (
    <fieldset className="flex flex-col gap-0.5 type-callout">
      <legend className="mb-1 type-footnote font-semibold text-label-2">{t("calendar.move.scope")}</legend>
      {opt("all", t("calendar.move.scopeAll", { weeks: range }))}
      {opt("week", t("calendar.move.scopeWeek", { n: value.week, date: label(value.week) }))}
      {opt(
        "from",
        t("calendar.move.scopeFrom", { n: value.week, date: label(value.week) }),
        null,
      )}
      {value.scope !== "all" ? (
        // "Hafta" for one week, "Başlangıç haftası" for "from … on": the week the scope means, whatever week is on screen (round-1 R1-M-31);
        // a design-system select: 16 px text and 44 px on phones (MOBILE.md M-02 / M-03)
        <label className="mt-1 flex flex-col gap-1 type-footnote text-label-2">
          {t(value.scope === "week" ? "calendar.move.onlyWeek" : "calendar.move.fromWeek")}
          <NativeSelect size="sm" className="pointer-coarse:[--control-h-sm:var(--control-h-md)]" selectClassName="type-footnote text-label-1" value={value.week} onChange={(e) => onChange({ ...value, week: Number(e.target.value) })} data-testid="move-from-week">
            {weeks.map((w) => (
              <option key={w} value={w}>
                {t("calendar.nav.weekShort", { n: w })} · {label(w)}
              </option>
            ))}
          </NativeSelect>
        </label>
      ) : null}
    </fieldset>
  );
}

/** A joint lecture (one lesson listed once per programme) moves as one; the planner may leave the others behind. */
export function JointToggle({ model, ev, value, onChange }: { model: CalendarModel; ev: CalEvent; value: ScopeValue; onChange: (v: ScopeValue) => void }) {
  const { t } = useI18n();
  const partners = jointPartners(model, ev);
  if (!partners.length) return null;
  const names = partners.map((p) => (p.a.prog ? `${p.a.label} (${p.a.prog})` : p.a.label)).join(", ");
  return (
    <label className="flex items-start gap-2 type-callout pointer-coarse:min-h-11" data-testid="move-together">
      <input type="checkbox" className="mt-0.5 accent-(--accent)" checked={!value.alone} onChange={(e) => onChange({ ...value, alone: !e.target.checked })} />
      <span className="min-w-0 flex-1">{t("calendar.move.together", { names })}</span>
    </label>
  );
}

function scopeMask(model: Pick<CalendarModel, "byRoomDay">, ev: CalEvent, s: ScopeValue): number {
  const all = seriesMask(model, ev);
  if (s.scope === "all") return all;
  const ws = weeksOfMask(all).filter((w) => (s.scope === "week" ? w === s.week : w >= s.week));
  return maskOf(ws);
}

/** A target room the class does not fit is a hard issue of the move (round-2 T-R2-30, R2-M-12: the dry run said
 * 'uygun' for a 'Sığmaz' room, the plain 'Taşı' stayed enabled and the server refused on commit). Not for exams
 * (seat flow is checked per sitting) and never when the server already named capacity. */
export function capacityIssue(size: number | null | undefined, room: FreeRoom | undefined, exam: boolean): CheckIssue | null {
  if (exam || !room || !size || room.status !== "too_small" || size <= room.capacity) return null;
  return {
    code: "capacity",
    severity: "hard",
    text: {
      tr: `${size} öğrenci ${room.capacity} kişilik ${withSuffix(room.code, "dat")} sığmaz`,
      en: `${size} students do not fit ${room.code} (${room.capacity} seats)`,
    },
  };
}

function Issues({ hard, soft, lang }: { hard: CheckIssue[] | { text: { tr: string; en: string } }[]; soft: { text: { tr: string; en: string } }[]; lang: "tr" | "en" }) {
  if (!hard.length && !soft.length) return null;
  return (
    <ul className="flex flex-col gap-1 type-footnote" aria-live="polite">
      {hard.map((h, i) => (
        <li key={`h${i}`} className="flex gap-1.5 text-status-infeasible-fg"><TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />{h.text[lang]}</li>
      ))}
      {soft.map((s, i) => (
        <li key={`s${i}`} className="flex gap-1.5 text-status-warning-fg"><span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[var(--status-warning-solid)]" />{s.text[lang]}</li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ MoveDialog */

export interface MoveDialogProps {
  model: CalendarModel;
  ev: CalEvent | null;
  week: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** `forceReason`: an administrator moves despite the listed hard-rule breaks, with this written reason */
  onConfirm: (target: { room: number; day: number; sp: number; ep: number }, scope: ScopeValue, forceReason?: string) => Promise<boolean>;
  /** may force a move that breaks a hard rule (`planning.admin`), with a written reason (round-1 R1-M-06 / R1-S-09) */
  canForce?: boolean;
  /** open on this target (a refused drop) instead of the class's own cell */
  initialTarget?: { room: number; day: number; sp: number } | null;
}

export function MoveDialog({ model, ev, week, open, onOpenChange, onConfirm, canForce = false, initialTarget = null }: MoveDialogProps) {
  const { t, locale } = useI18n();
  const lang = locale === "tr" ? "tr" : "en";
  const [room, setRoom] = useState<number>(ev?.room ?? 0);
  const [day, setDay] = useState<number>(ev?.day ?? 1);
  const [sp, setSp] = useState<number>(ev?.sp ?? 1);
  /** periods the class runs: the way to lengthen or shorten it without dragging its edge (WCAG 2.5.7) */
  const [length, setLength] = useState<number>(ev ? ev.ep - ev.sp + 1 : 1);
  const [scope, setScope] = useState<ScopeValue>(() => (ev ? initialScope(model, ev, week) : { scope: "all", week }));
  const [busy, setBusy] = useState(false);
  /** the dry run's answer and the target it is about: an answer for the previous target is no answer ("Sunucu kontrolü:
   * uygun" stood there for the next choice until its own reply came, and the server then refused the move, #396) */
  const [reply, setReply] = useState<{ key: string; result: { ok: boolean; hard: CheckIssue[]; soft: CheckIssue[] } | null } | null>(null);
  const [forceReason, setForceReason] = useState("");
  const reasonId = useId();
  const evKey = ev?.key;
  const tKey = initialTarget ? `${initialTarget.room}:${initialTarget.day}:${initialTarget.sp}` : "";
  useEffect(() => {
    if (!ev) return;
    // reset the form whenever another class is opened
    /* eslint-disable react-hooks/set-state-in-effect */
    setRoom(initialTarget?.room ?? ev.room);
    setDay(initialTarget?.day ?? ev.day);
    setSp(initialTarget?.sp ?? ev.sp);
    setLength(ev.ep - ev.sp + 1);
    setForceReason("");
    setScope(initialScope(model, ev, week));
    setReply(null);
    /* eslint-enable react-hooks/set-state-in-effect */
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tKey stands for initialTarget; the model only changes with ev
  }, [evKey, ev, week, tKey]);
  const span = length - 1;
  const ep = Math.min(PERIODS_PER_DAY, sp + span);
  const mask = ev ? scopeMask(model, ev, scope) : 0;
  const weeks = weeksOfMask(mask);
  const finder = useFreeRooms(open && ev ? model.index.run.id : null, ev ? { day, start_period: sp, end_period: ep, weeks, exclude_assignment_id: ev.a.id, together: !scope.alone && !!ev.a.joint?.length } : null);
  const check = useMemo(() => (ev ? checkMove(model, ev, { room, day, sp, ep, mask }, undefined, scope.alone) : null), [ev, model, room, day, sp, ep, mask, scope.alone]);

  // server-confirmed dry run (debounced) so the dialog shows the same reasons the commit will
  const reqId = useRef(0);
  const checkKey = `${ev?.a.id}:${day}:${sp}:${ep}:${room}:${scope.scope}:${scope.scope === "all" ? "" : scope.week}:${!!scope.alone}`;
  useEffect(() => {
    if (!open || !ev) return;
    const id = ++reqId.current;
    const h = setTimeout(() => {
      calendarApi
        .movePreview(model.index.run.id, ev.a.id, { day, start_period: sp, end_period: ep, room_ids: [room], keep_rooms: true, scope: scope.scope, week: scope.scope === "all" ? null : scope.week, together: !scope.alone })
        .then((r) => {
          if (id !== reqId.current) return;
          // the groups of a joint lecture are one move: every reason once
          const once = (list: CheckIssue[]) => [...new Map(list.map((x) => [x.text.en, x])).values()];
          setReply({ key: checkKey, result: r.items.length ? { ok: r.items.every((i) => i.ok), hard: once(r.items.flatMap((i) => i.hard)), soft: once(r.items.flatMap((i) => i.soft)) } : null });
        })
        .catch(() => id === reqId.current && setReply({ key: checkKey, result: null }));
    }, 250);
    return () => clearTimeout(h);
  }, [open, ev, model.index.run.id, day, sp, ep, room, scope, checkKey]);

  if (!ev) return null;
  const groups: { key: string; label: string; rooms: FreeRoom[] }[] = [
    { key: "free", label: t("calendar.move.groupFree"), rooms: [] },
    { key: "too_small", label: t("calendar.move.groupSmall"), rooms: [] },
    { key: "busy", label: t("calendar.move.groupBusy"), rooms: [] },
    { key: "other", label: t("calendar.move.groupOther"), rooms: [] },
  ];
  for (const r of finder.data?.rooms ?? []) {
    const g = r.status === "free" ? groups[0] : r.status === "too_small" ? groups[1] : r.status === "busy" ? groups[2] : groups[3];
    g.rooms.push(r);
  }
  const answered = reply?.key === checkKey;
  const server = answered ? reply.result : null;
  const target = finder.data?.rooms.find((r) => r.room_id === room);
  const size = scope.alone ? ev.a.size : (finder.data?.size ?? ev.a.size);
  // the class keeps every room it has when one of them is chosen; another room takes the whole class
  const own = (id: number) => ev.a.rooms.includes(id);
  const leaves = ev.a.rooms.length > 1 && !own(room);
  // without the server's answer the finder's seats decide, in one sentence: the live check's own note on the seats goes
  // (FL-R18-ADM-003: the same fact stood there twice)
  const tooSmall = server || own(room) ? null : capacityIssue(size, target, model.exam);
  const shown = server ?? (check && tooSmall ? { ...check, ok: false, hard: [...check.hard, tooSmall], soft: check.soft.filter((s) => s.code !== "capacity") } : check);
  const changed = !own(room) || day !== ev.day || sp !== ev.sp || ep !== ev.ep;
  const checking = changed && !answered;
  const ok = !!shown && shown.hard.length === 0;
  const fromRoom = roomNames(model, ev.a.rooms);
  // the hour of an exam is the university's: its own words, for the administrator and for the planner
  const examTime = !!shown?.hard.some((h) => h.code === EXAM_TIME);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-[640px]" data-testid="move-dialog">
        <DialogHeader>
          <DialogTitle>{t("calendar.move.title", { label: ev.a.label })}</DialogTitle>
          <DialogDescription>
            {fromRoom} · {whenText(ev.day, ev.sp, ev.ep)[lang]} · {ev.a.size} {lang === "tr" ? "öğrenci" : "students"}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-[1fr_220px]">
          <div className="flex min-w-0 flex-col gap-2">
            <p className="type-footnote font-semibold text-label-2">{t("calendar.move.finder")}</p>
            <div className="max-h-[300px] overflow-y-auto rounded-xl bg-fill-3 p-1" role="listbox" aria-label={t("calendar.move.room")}>
              {finder.isLoading ? (
                <p className="flex items-center gap-2 p-3 type-footnote text-label-2"><BusyGlyph className="size-3.5" />{t("calendar.move.checking")}</p>
              ) : (
                groups.map((g) =>
                  g.rooms.length ? (
                    <div key={g.key} role="group" aria-label={g.label}>
                      <p className="px-2 pt-2 pb-1 type-caption font-semibold text-label-2">{g.label} · {g.rooms.length}</p>
                      {g.rooms.slice(0, g.key === "free" ? 40 : 12).map((r) => (
                        <BareButton
                          key={r.room_id}
                          role="option"
                          aria-selected={room === r.room_id}
                          data-testid="free-room"
                          data-room-id={r.room_id}
                          data-status={r.status}
                          disabled={g.key === "other" && !canForce}
                          onClick={() => setRoom(r.room_id)}
                          className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left type-callout hover:bg-fill-2 disabled:opacity-50 pointer-coarse:min-h-11", room === r.room_id && "bg-tint-soft")}
                        >
                          <span className="w-14 shrink-0 font-semibold">{r.code}</span>
                          <span className="w-16 shrink-0 type-footnote text-label-2 tabular-nums">{t(model.exam ? "calendar.move.examSeats" : "calendar.move.seats", { n: r.capacity })}</span>
                          <span className="min-w-0 flex-1 truncate type-footnote text-label-2">{own(r.room_id) ? t("calendar.move.current") : r.status === "free" && r.fit ? t("calendar.move.fit", { p: Math.round(r.fit * 100) }) : (r.reason?.[lang] ?? "")}</span>
                          {room === r.room_id ? <Check className="size-3.5 shrink-0 text-tint-text" aria-hidden /> : null}
                        </BareButton>
                      ))}
                    </div>
                  ) : null,
                )
              )}
            </div>
          </div>
          <div className="flex flex-col gap-3">
            {/* design-system selects: 16 px text and 44 px on phones (lane A hand-on: the raw selects read 13 px) */}
            <label className="flex flex-col gap-1 type-footnote font-semibold text-label-2">
              {t("calendar.move.day")}
              <NativeSelect size="sm" className="pointer-coarse:[--control-h-sm:var(--control-h-md)]" selectClassName="type-callout font-normal text-label-1" value={day} onChange={(e) => setDay(Number(e.target.value))} data-testid="move-day">
                {[1, 2, 3, 4, 5, 6, 7].map((d) => <option key={d} value={d}>{dayName(d, locale)}</option>)}
              </NativeSelect>
            </label>
            <label className="flex flex-col gap-1 type-footnote font-semibold text-label-2">
              {t("calendar.move.start")}
              <NativeSelect size="sm" className="pointer-coarse:[--control-h-sm:var(--control-h-md)]" selectClassName="type-callout font-normal text-label-1" value={sp} onChange={(e) => setSp(Number(e.target.value))} data-testid="move-start">
                {PERIODS.filter((p) => p.index + span <= PERIODS_PER_DAY).map((p) => (
                  <option key={p.index} value={p.index}>P{p.index} · {p.start}–{PERIODS[p.index + span - 1].end}</option>
                ))}
              </NativeSelect>
            </label>
            <label className="flex flex-col gap-1 type-footnote font-semibold text-label-2">
              {t("calendar.move.length")}
              <NativeSelect size="sm" className="pointer-coarse:[--control-h-sm:var(--control-h-md)]" selectClassName="type-callout font-normal text-label-1" value={length} onChange={(e) => setLength(Number(e.target.value))} data-testid="move-length">
                {Array.from({ length: Math.max(1, PERIODS_PER_DAY - sp + 1) }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>{t("calendar.move.periods", { n })}</option>
                ))}
              </NativeSelect>
            </label>
            <ScopeRadio model={model} ev={ev} value={scope} onChange={setScope} day={day} />
            <JointToggle model={model} ev={ev} value={scope} onChange={setScope} />
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          {shown ? <Issues hard={shown.hard} soft={shown.soft} lang={lang} /> : null}
          {server && server.ok && ok ? <p className="type-footnote text-status-feasible-fg" data-testid="move-server-ok">✓ {t("calendar.move.serverOk")}</p> : null}
          {checking ? <p className="flex items-center gap-1.5 type-footnote text-label-2" role="status" data-testid="move-checking"><BusyGlyph className="size-3.5" />{t("calendar.move.checking")}</p> : null}
          {leaves ? <p className="type-footnote text-label-2" data-testid="move-leaves-rooms">{t("calendar.move.leavesRooms", { rooms: fromRoom, room: model.roomById.get(room)?.name ?? "" })}</p> : null}
          {scope.scope === "from" && ok ? <p className="type-footnote text-label-2">{t("calendar.move.split", { room: fromRoom })}</p> : null}
        </div>
        {shown && shown.hard.length && changed ? (
          canForce ? (
            // an administrator may move despite the listed breaks, only with a written reason (listed in the run report)
            <div className="grid gap-1.5 rounded-xl bg-status-warning px-3 py-2" data-testid="move-force-panel">
              <p className="type-callout font-medium text-status-warning-fg">{t(examTime ? "calendar.move.forceExamTitle" : "calendar.move.forceTitle")}</p>
              <label htmlFor={reasonId} className="type-footnote font-semibold text-label-1">{t("calendar.move.forceReason")}</label>
              <Textarea id={reasonId} rows={2} value={forceReason} onChange={(e) => setForceReason(e.target.value)} placeholder={t(examTime ? "calendar.move.forceExamPlaceholder" : "calendar.move.forcePlaceholder")} data-testid="move-force-reason" />
            </div>
          ) : (
            <p className="type-footnote text-label-2" data-testid="move-force-admin-only">{t(examTime ? "calendar.move.forceExamAdmin" : "calendar.move.forceAdmin")}</p>
          )
        ) : null}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{t("calendar.insp.cancel")}</Button>
          {canForce && shown && shown.hard.length && changed ? (
            <Button
              variant="destructive"
              data-testid="move-force"
              disabled={busy || forceReason.trim().length < 3}
              onClick={async () => {
                setBusy(true);
                const done = await onConfirm({ room, day, sp, ep }, scope, forceReason.trim());
                setBusy(false);
                if (done) onOpenChange(false);
              }}
            >
              {busy ? t("calendar.move.moving") : t(examTime ? "calendar.move.forceExam" : "calendar.move.force")}
            </Button>
          ) : null}
          <Button
            data-testid="move-confirm"
            disabled={!ok || busy || !changed || checking}
            onClick={async () => {
              setBusy(true);
              const done = await onConfirm({ room, day, sp, ep }, scope);
              setBusy(false);
              if (done) onOpenChange(false);
            }}
          >
            {busy ? t("calendar.move.moving") : changed ? t("calendar.move.confirm") : t("calendar.move.nothing")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ MovePopover (after a drop) */

export interface PendingMove {
  ev: CalEvent;
  target: { room: number; day: number; sp: number; ep: number };
  extra: { ev: CalEvent; target: { room: number; day: number; sp: number; ep: number } }[];
  anchor: { x: number; y: number };
  soft: CheckIssue[];
}

export function MovePopover({ model, pending, week, onSave, onCancel }: { model: CalendarModel; pending: PendingMove | null; week: number; onSave: (scope: ScopeValue) => void; onCancel: () => void }) {
  const { t, locale } = useI18n();
  const lang = locale === "tr" ? "tr" : "en";
  const id = useId();
  const [scope, setScope] = useState<ScopeValue>(() => (pending ? initialScope(model, pending.ev, week) : { scope: "all", week }));
  const [touched, setTouched] = useState(false);
  const pkey = pending?.ev.key;
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    setScope(pending ? initialScope(model, pending.ev, week) : { scope: "all", week });
    setTouched(false);
    /* eslint-enable react-hooks/set-state-in-effect */
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pkey stands for pending
  }, [pkey, week, model]);
  // the weeks are chosen here: a holiday that takes all of them stops the move, one that takes a few is named (ADM-002)
  const holiday = !pending || pending.extra.length || pending.target.day === pending.ev.day ? null : holidayIssue(model, scopeMask(model, pending.ev, scope), pending.target.day);
  const stopped = holiday?.severity === "hard";
  // auto-save after 4 s when the planner does not interact (calendar.md §9.2)
  useEffect(() => {
    if (!pending || touched || stopped) return;
    const h = setTimeout(() => onSave(scope), 4000);
    return () => clearTimeout(h);
  }, [pending, touched, stopped, scope, onSave]);
  if (!pending) return null;
  const soft = [...pending.soft.filter((s) => s.code !== "holiday" || pending.extra.length > 0), ...(holiday && !stopped ? [holiday] : [])];
  const from = roomNames(model, pending.ev.a.rooms);
  const toRooms = keptRooms(pending.ev.a, pending.target.room);
  const to = roomNames(model, toRooms);
  const seats = toRooms.reduce((n, id) => n + roomCap(model, model.roomById.get(id)), 0);
  return (
    <FloatingPanel open anchor={pending.anchor} onClose={onCancel} labelledBy={id} width={330} testId="move-popover">
      <div className="flex flex-col gap-2.5" onPointerDown={() => setTouched(true)} onKeyDown={(e) => {
        setTouched(true);
        if (e.key === "Enter" && !(e.target instanceof HTMLSelectElement)) {
          e.preventDefault();
          if (!stopped) onSave(scope);
        }
      }}>
        <p id={id} className="type-callout font-semibold">
          {pending.extra.length ? t("calendar.drag.multi", { n: pending.extra.length + 1, ok: pending.extra.length + 1, bad: 0 }) : `${pending.ev.a.label} → ${to}`}
        </p>
        <p className="type-footnote text-label-2 tabular-nums">
          <span className="line-through decoration-label-3">{from} {whenText(pending.ev.day, pending.ev.sp, pending.ev.ep)[lang]}</span>
          {" → "}
          <span className="text-label-1">{to} {whenText(pending.target.day, pending.target.sp, pending.target.ep)[lang]} · {seats} {lang === "tr" ? "koltuk" : "seats"}</span>
        </p>
        <Issues hard={holiday && stopped ? [holiday] : []} soft={soft} lang={lang} />
        {pending.extra.length === 0 ? <ScopeRadio model={model} ev={pending.ev} value={scope} onChange={(v) => { setTouched(true); setScope(v); }} day={pending.target.day} /> : null}
        {pending.extra.length === 0 ? <JointToggle model={model} ev={pending.ev} value={scope} onChange={(v) => { setTouched(true); setScope(v); }} /> : null}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" size="sm" onClick={onCancel}>{t("calendar.toast.undo")} <kbd className="ml-1 type-caption text-label-3">esc</kbd></Button>
          <Button size="sm" data-testid="move-confirm" data-autofocus disabled={stopped} onClick={() => onSave(scope)}>{t("calendar.move.confirm")} <kbd className="ml-1 type-caption opacity-80">↵</kbd></Button>
        </div>
      </div>
    </FloatingPanel>
  );
}
