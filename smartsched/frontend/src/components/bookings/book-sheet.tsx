"use client";
/**
 * "Book a slot" sheet (CRBS `SingleAgent`): single or recurring (tabs by permission for this room), the
 * period (CRBS single_form: change it in the form), notes, department and user (only with
 * `set_department` / `set_user`), and for recurring the start/end choice plus the preview with book / skip /
 * replace per date.
 *
 * Reservation panel: the sheet can hold a span of consecutive free periods (drag / Shift-click in the grid,
 * or the period chips here). One period books as before; a span books every period in one transaction
 * through the multi-booking selection (all or nothing), recurring spans become one weekly series per period.
 *
 * Approvals (P1, wave 1): before submit the sheet asks `GET /approvals/rooms/{id}/check`; a room that needs
 * approval shows the rule ("Talep et" + who approves, lead time) and the submit button sends a request. The
 * backend answers 202 with `status: PENDING`; the toast says it went to the approvers.
 *
 * Unpublished week (A-24, flow-loop R1 #8): the "no timetable for this week" line is shown inline above the form
 * before any press; the one primary acts at once (book or request, its label always names that action) and the
 * request carries `confirm_unpublished`. There is no second "book anyway" step.
 */
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarCheck, ChevronDown, DoorOpen, Repeat, Stamp } from "lucide-react";
import Link from "next/link";
import { useMemo, useReducer, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { BusyLabel, busyProps } from "@/components/ui/busy-label";
import { NoteBack } from "@/components/common/note-back";
import { useShake } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { BOOKING_KEYS, crbs, crbsError, useBookingDates, useBookingUsers, useCrbsMe, useCrbsMutation, useDepartments, type Grid, type GridSlot, type MultiSlotChoice, type RecurringIn } from "@/lib/api/crbs";
import { bookingCapabilities } from "@/lib/permissions";
import { useRoomApprovalCheck } from "@/lib/api/wave1";
import { intlLocale } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { Alert, Field, SelectField } from "@/components/admin/kit";
import { PolicyWhy } from "@/components/policies/policy-why";
import { violationText } from "@/lib/api/booking-policies";
import { bookingErrorMessage } from "./booking-errors";
import type { DateFormatter } from "./date-format";
import { ChipToggleGroup } from "./chip-toggle-group";
import { isSelectable, slotKey, timetableMissing } from "./grid-model";
import { holidaysOnWeekday, initialPreview, instancesPayload, previewReducer, skippedDays, summarise } from "./recurring-preview";
import { RecurringPreviewTable } from "./recurring-preview-table";
import { freeRun, periodSpan, roomDay, toggleRange } from "./reserve-model";
import { isTaken, keptRun, refusedSlots, withoutPeriods, type RefusedSlot } from "./taken-slots";
import { useIsPhone } from "./use-is-phone";
import { cellSelector, focusAfter } from "./focus-after";
import { focusWhenDrawn } from "@/lib/focus-when-drawn";
import { dropKept, useKept } from "@/lib/unsent-text";
import { DateField, stopAtRefusedDate } from "@/components/ui/date-field";

type Kind = "single" | "recurring";
type StartMode = "date" | "session" | "custom";
type EndMode = "session" | "custom";

export interface BookTarget {
  slot: GridSlot;
  grid: Grid;
  /** consecutive reservable periods of the same room and date (includes `slot`) */
  span?: GridSlot[];
}

export function BookSheet({ target, onOpenChange, fmt, onOtherRooms, onStale }: { target: BookTarget | null; onOpenChange: (open: boolean) => void; fmt: DateFormatter; onOtherRooms?: (target: BookTarget) => void; /** a period was taken meanwhile: a list that is no booking grid (those refresh by themselves) asks again */ onStale?: () => void }) {
  const phone = useIsPhone();
  const key = target ? `${slotKey(target.slot)}|${(target.span ?? []).map(slotKey).join(",")}` : "";
  const popupRef = useRef<HTMLDivElement>(null);
  return (
    <Sheet open={!!target} onOpenChange={onOpenChange}>
      {/* R1 #23: the sheet opens on its heading (never on the first period chip), so the reader hears room, period
          and date first and the next Tab lands in the form */}
      <SheetContent
        ref={popupRef}
        side={phone ? "bottom" : "right"}
        className="gap-0 sm:max-w-lg data-[side=right]:sm:max-w-lg"
        initialFocus={() => popupRef.current?.querySelector<HTMLElement>("[data-book-title]") ?? popupRef.current ?? true}
        data-testid="book-sheet"
      >
        {target ? <BookForm key={key} target={target} fmt={fmt} onDone={() => onOpenChange(false)} onBooked={(s) => focusAfter([cellSelector(s), `[data-room-row="${s.room_id}"] button`])} onOtherRooms={onOtherRooms} onStale={onStale} /> : null}
      </SheetContent>
    </Sheet>
  );
}

function initialRange(run: GridSlot[], target: BookTarget): { lo: number; hi: number } {
  const idx = (s: GridSlot) => run.findIndex((x) => x.period_id === s.period_id);
  const span = target.span && target.span.length > 1 ? target.span : [target.slot];
  const lo = Math.max(0, idx(span[0]!));
  const hi = Math.max(lo, idx(span[span.length - 1]!));
  return { lo, hi };
}

function BookForm({ target, fmt, onDone, onBooked, onOtherRooms, onStale }: { target: BookTarget; fmt: DateFormatter; onDone: () => void; onBooked: (slot: GridSlot) => void; onOtherRooms?: (target: BookTarget) => void; onStale?: () => void }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  // R20 NAI-001: the periods the server refused by name are no longer offered
  const [lost, setLost] = useState<ReadonlySet<number>>(new Set());
  const grid = useMemo(() => withoutPeriods(target.grid, target.slot, lost), [target, lost]);
  const me = useCrbsMe();
  const caps = bookingCapabilities(me.data?.permissions);
  const room = grid.rooms.find((r) => r.id === target.slot.room_id);

  // the anchor period can be changed in the form (CRBS single_form.php:24-38); the chips extend it
  const [anchor, setAnchor] = useState<GridSlot>(target.span?.[0] ?? target.slot);
  const run = useMemo(() => freeRun(grid, anchor), [grid, anchor]);
  const [range, setRange] = useState(() => initialRange(run, target));
  const chosen = run.slice(range.lo, range.hi + 1);
  const first = chosen[0] ?? anchor;
  const last = chosen[chosen.length - 1] ?? anchor;
  const isSpan = chosen.length > 1;
  const periods = useMemo(() => new Map(grid.periods.map((p) => [p.id, p])), [grid.periods]);
  const p0 = periods.get(first.period_id);
  const p1 = periods.get(last.period_id);
  const dayChoices = useMemo(() => roomDay(grid, anchor.room_id, anchor.date).filter(isSelectable), [grid, anchor.room_id, anchor.date]);

  const kinds: Kind[] = [...(chosen.every((s) => s.allow_single) ? (["single"] as const) : []), ...(chosen.every((s) => s.allow_recur) ? (["recurring"] as const) : [])];
  const [kindState, setKind] = useState<Kind>(kinds[0] ?? "single");
  const kind = kinds.includes(kindState) ? kindState : (kinds[0] ?? "single");
  // R15 NAI-002: a note typed for this room, day and period before the session ended is back when the sheet opens again
  const keep = `book|${slotKey(target.slot)}`;
  const kept = useKept(keep);
  const [typedNotes, setNotes] = useState<string | null>(null);
  const notes = typedNotes ?? kept ?? "";
  const canDept = kind === "single" ? caps.setDepartment.single : caps.setDepartment.recurring;
  const canUser = kind === "single" ? caps.setUser.single : caps.setUser.recurring;
  const [dept, setDept] = useState<string>("");
  const [user, setUser] = useState<string>("");
  const departments = useDepartments(canDept);
  const users = useBookingUsers(canUser);
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<number | null>(null);
  const [policyRefused, setPolicyRefused] = useState(false);
  const { ref: shakeRef, shake } = useShake<HTMLDivElement>();

  const [startMode, setStartMode] = useState<StartMode>("date");
  const [endMode, setEndMode] = useState<EndMode>("session");
  const [startDate, setStartDate] = useState(anchor.date);
  const [endDate, setEndDate] = useState(grid.term.end);
  const [preview, dispatch] = useReducer(previewReducer, initialPreview);
  const summary = useMemo(() => summarise(preview), [preview]);
  const termDates = useBookingDates({ term_id: grid.term.id }, kind === "recurring");

  const noTimetable = timetableMissing(grid);
  // R1 #23: the 18 period chips open on demand; a span picked in the grid shows them at once
  const [chipsOpen, setChipsOpen] = useState((target.span?.length ?? 0) > 1);
  // P1: does this room need approval for me? (no rule → CRBS behaviour, "book")
  const check = useRoomApprovalCheck(first.room_id, grid.term.id);
  const asks = check.data?.action === "request";
  const ruleSummary = check.data ? (locale === "tr" ? check.data.summary_tr : check.data.summary_en) : "";

  const roomName = (id: number) => grid.rooms.find((r) => r.id === id)?.name;
  const names = (ids: readonly { period_id: number }[]) => ids.map((s) => periods.get(s.period_id)?.name ?? String(s.period_id));
  /** R20 NAI-001: says which periods went, keeps the longest run of the others selected */
  const leaveOut = (refused: readonly RefusedSlot[]) => {
    const gone = new Set([...lost, ...refused.map((r) => r.period_id)]);
    const kept = keptRun(chosen, gone);
    const from = kept[0] ?? first;
    const at = freeRun(withoutPeriods(target.grid, target.slot, gone), from).findIndex((s) => s.period_id === from.period_id);
    setLost(gone);
    setAnchor(from);
    setRange({ lo: at, hi: at + Math.max(kept.length, 1) - 1 });
    setChipsOpen(true);
    const taken = names(refused.filter(isTaken));
    const other = refused.filter((r) => !isTaken(r));
    setError(
      [
        taken.length ? t("reserve.book.taken", { n: taken.length, periods: new Intl.ListFormat(intlLocale(locale)).format(taken) }) : t("crbs.errors.slots_unavailable"),
        ...other.map((r) => `${names([r])[0]}: ${bookingErrorMessage(r.error, t, { roomName, formatDate: fmt.short, locale }).replace(/[^.!?]$/, "$&.")}`),
        kept.length ? t("reserve.book.takenKept", { n: kept.length, periods: periodSpan(names(kept)) }) : t("reserve.book.takenNone"),
      ].join(" "),
    );
    // the button now sends something else (or nothing): the focus goes to the sentence that says so
    focusWhenDrawn(() => document.getElementById("book-refused"));
  };
  const explain = (e: unknown) => {
    const err = crbsError(e);
    const refused = kind === "single" ? refusedSlots(err, chosen) : [];
    if (refused.length || err.code === "conflict") {
      void qc.invalidateQueries({ queryKey: ["crbs", "grid"] });
      onStale?.();
    }
    // U-06: an identical open request exists; link to it instead of a second one
    setDuplicate(err.code === "duplicate_request" ? (Number(err.data.request_id) || null) : null);
    // P8: 409 policy_<rule> carries message_tr / message_en (bookingErrorMessage shows it); "Neden?" next to it
    setPolicyRefused(!!err.code?.startsWith("policy_"));
    if (refused.length) leaveOut(refused);
    else setError(err.code === "duplicate_request" ? t("reserve.book.duplicate") : bookingErrorMessage(err, t, { roomName, formatDate: fmt.short, locale }));
    shake();
  };

  const extras = () => ({
    // A-24 / R1 #8: the warning is on screen before the press, so the one press carries the backend's confirmation
    ...(noTimetable ? { confirm_unpublished: true } : {}),
    notes: notes.trim() || null,
    ...(canDept && dept !== "" ? { department_id: dept === "none" ? null : Number(dept) } : {}),
    ...(canUser && user !== "" ? { user_id: user === "none" ? null : Number(user) } : {}),
  });

  const single = useCrbsMutation(() => crbs.bookings.create({ room_id: first.room_id, date: first.date, period_id: first.period_id, term_id: grid.term.id, ...extras() }), BOOKING_KEYS);

  const recurBody = (): RecurringIn => ({
    room_id: first.room_id,
    period_id: first.period_id,
    date: first.date,
    term_id: grid.term.id,
    start: startMode === "session" ? "session" : startMode === "custom" ? startDate : first.date,
    end: endMode === "session" ? "session" : endDate,
  });
  const previewM = useCrbsMutation(() => crbs.bookings.previewRecurring(recurBody()));
  const recur = useCrbsMutation(() => crbs.bookings.createRecurring({ ...recurBody(), ...extras(), instances: instancesPayload(preview) }), BOOKING_KEYS);

  // a span: one server-side selection, then every period in one transaction (or one series each)
  const spanM = useCrbsMutation(async () => {
    const sel = await crbs.bookings.select(
      chosen.map((s) => ({ date: s.date, period_id: s.period_id, room_id: s.room_id })),
      grid.term.id,
    );
    const x = extras();
    const choices: MultiSlotChoice[] = sel.slots.map((s) => ({
      mbs_id: s.mbs_id,
      ...x,
      ...(kind === "recurring"
        ? { recurring_start: startMode === "custom" ? startDate : startMode === "date" ? first.date : null, recurring_end: endMode === "custom" ? endDate : null }
        : {}),
    }));
    try {
      return await crbs.bookings.multiCreate(sel.id, kind, choices, noTimetable);
    } catch (e) {
      void crbs.bookings.dropSelection(sel.id).catch(() => undefined);
      throw e;
    }
  }, BOOKING_KEYS);

  const runPreview = () => {
    if (stopAtRefusedDate()) return;
    setError(null);
    previewM.mutate(undefined, {
      onSuccess: (plan) => {
        const a = plan.instances[0]?.date ?? first.date;
        const b = plan.instances[plan.instances.length - 1]?.date ?? grid.term.end;
        dispatch({ type: "load", plan, holidays: skippedDays(plan) ?? holidaysOnWeekday(termDates.data?.dates ?? [], plan.weekday, a, b) });
      },
      onError: explain,
    });
  };

  const submit = () => {
    if (stopAtRefusedDate()) return;
    setError(null);
    if (isSpan) {
      spanM.mutate(undefined, {
        onSuccess: (res) => {
          const created = Array.isArray(res.created) ? (res.created as { status?: unknown }[]) : [];
          if (created.some((b) => b.status === "PENDING")) toast.success(t("wave1.book.requested", { room: room?.name ?? "" }));
          else toast.success(t("reserve.book.doneN", { room: room?.name ?? "", date: fmt.weekday(first.date), n: chosen.length }));
          dropKept(keep);
          onDone();
          onBooked(first);
        },
        onError: explain,
      });
      return;
    }
    if (kind === "single") {
      single.mutate(undefined, {
        onSuccess: (b) => {
          // 202 PENDING: a request the approvers decide (P1)
          if (b.status === "PENDING") toast.success(t("wave1.book.requested", { room: b.room_name }));
          else toast.success(t("crbs.book.done", { room: b.room_name, date: fmt.weekday(b.date), period: b.period_name ?? "" }));
          dropKept(keep);
          onDone();
          onBooked(first);
        },
        onError: explain,
      });
      return;
    }
    recur.mutate(undefined, {
      onSuccess: (res) => {
        if (res.status === "PENDING") toast.success(t("wave1.book.requestedSeries", { room: room?.name ?? "", n: res.created.length }));
        else toast.success(t("crbs.recur.done", { created: res.created.length, skipped: res.skipped.length }));
        dropKept(keep);
        onDone();
        onBooked(first);
      },
      onError: explain,
    });
  };

  const pickPeriod = (periodId: number) => {
    const next = dayChoices.find((s) => s.period_id === periodId);
    if (!next) return;
    const nextRun = freeRun(grid, next);
    const i = nextRun.findIndex((s) => s.period_id === next.period_id);
    setAnchor(next);
    setRange({ lo: i, hi: i });
    dispatch({ type: "reset" });
    setError(null);
  };

  const busy = single.isPending || recur.isPending || spanM.isPending;
  const noneLeft = lost.has(first.period_id);
  const periodName = isSpan ? `${p0?.name ?? ""}–${p1?.name ?? ""}` : (p0?.name ?? "");
  const title = `${room?.name ?? ""} · ${periodName}`;
  const timeRange = p0 && p1 ? `${fmt.time(p0.time_start)}–${fmt.time(p1.time_end)}` : "";

  return (
    <>
      <SheetHeader className="px-5 pt-5 pb-3">
        <SheetTitle className="type-title-3 outline-hidden" tabIndex={-1} data-book-title>{title}</SheetTitle>
        <SheetDescription className="type-callout text-label-2">
          {fmt.long(first.date)}
          {timeRange ? ` · ${timeRange}` : ""}
          {room?.capacity ? ` · ${t("crbs.grid.seats", { n: room.capacity })}` : ""}
        </SheetDescription>
      </SheetHeader>
      <div ref={shakeRef} className="t-input flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 pb-4">
        {/* R1 #8: the unpublished-week line is read before anything is typed or pressed; it never becomes a second step.
            FLT R3 #59: the page banner already says the week has no timetable; the sheet says only what changes here */}
        {noTimetable ? (
          <Alert tone="warning" testId="book-no-timetable" live="off">
            <span data-testid="book-no-timetable-note">{t(asks ? "wave1.grid.noTimetableSheetRequest" : "wave1.grid.noTimetableSheetBook")}</span>
          </Alert>
        ) : null}
        {/* R1 #18 (U-04 kept): an approver may record a period that already started; the sheet says so, like the cell */}
        {first.past ? (
          <Alert tone="info" testId="book-started">
            {t("reserve.book.startedAdmin")}
          </Alert>
        ) : null}
        {/* mobile-a fix 7: "Tek seferlik / Her hafta" comes first (it sat below 18 period chips, at y 685 on a phone) */}
        {kinds.length > 1 ? (
          <SegmentedControl<Kind>
            aria-label={t("crbs.book.kind")}
            value={kind}
            onValueChange={(v) => {
              setKind(v);
              setError(null);
            }}
            options={[
              { value: "single", label: t("crbs.book.single"), icon: <CalendarCheck aria-hidden /> },
              { value: "recurring", label: t("crbs.book.recurring"), icon: <Repeat aria-hidden /> },
            ]}
          />
        ) : null}
        {/* HX12B-F11 (fix-h-2026-10-18): one control for the period. With a run of free periods the chips below are
            it; the select (CRBS single_form) stays only when the chips cannot show, to move a lone period */}
        {dayChoices.length > (noneLeft ? 0 : 1) && run.length <= 1 ? (
          <Field label={t("reserve.book.period")} htmlFor="book-period">
            <SelectField id="book-period" value={String(first.period_id)} onChange={(e) => pickPeriod(Number(e.target.value))} data-testid="book-period">
              {noneLeft ? (
                <option value={first.period_id} disabled>
                  {`${p0?.name ?? ""} · ${t("crbs.multi.blocked")}`}
                </option>
              ) : null}
              {dayChoices.map((s) => {
                const p = periods.get(s.period_id);
                return (
                  <option key={s.period_id} value={s.period_id}>
                    {p ? `${p.name} (${fmt.time(p.time_start)}–${fmt.time(p.time_end)})` : s.period_id}
                  </option>
                );
              })}
            </SelectField>
          </Field>
        ) : null}
        {run.length > 1 && !chipsOpen ? (
          <div className="flex flex-wrap items-center justify-between gap-2" data-testid="book-period-summary">
            <span className="type-callout text-label-1 tabular-nums">
              {periodName}
              {timeRange ? ` · ${timeRange}` : ""}
            </span>
            <Button variant="ghost" size="sm" className="pointer-coarse:h-11" aria-expanded={false} aria-controls="book-periods" onClick={() => setChipsOpen(true)} data-testid="book-periods-toggle">
              <ChevronDown aria-hidden />
              {t("reserve.book.addPeriods")}
            </Button>
          </div>
        ) : null}
        {run.length > 1 && chipsOpen ? (
          <fieldset className="flex flex-col gap-2" id="book-periods" data-testid="book-periods">
            <legend className="mb-1 type-subheadline font-medium text-label-1">{t("reserve.book.periods")}</legend>
            <ChipToggleGroup
              className="flex flex-wrap gap-1.5"
              chipClassName="min-h-11 sm:min-h-0"
              onToggle={(i) => {
                setRange((r) => toggleRange(r, i));
                setError(null); // it may name the selection
              }}
              items={run.map((s, i) => {
                const p = periods.get(s.period_id);
                return {
                  id: s.period_id,
                  selected: i >= range.lo && i <= range.hi,
                  label: (
                    <>
                      {p?.name}
                      <span className="font-normal text-label-3 tabular-nums">{p ? fmt.time(p.time_start) : ""}</span>
                    </>
                  ),
                };
              })}
            />
            {/* T-R2-16 (R2-A-07): the helper promises what the submit does: a request under approval-first */}
            <p className="type-footnote text-label-3">{t(asks ? "reserve.book.periodsHintRequest" : "reserve.book.periodsHint")}</p>
          </fieldset>
        ) : null}
        {/* #45 (MOBILE.md M-12, FL-R2-ADM-006): who the booking is for comes before the note about it, so on a phone the
            picker sits above the keyboard line; the note is the last field before the footer */}
        {canUser ? (
          <Field label={t("crbs.book.user")} htmlFor="book-user" hint={t("crbs.book.userHint")}>
            <SelectField id="book-user" value={user} onChange={(e) => setUser(e.target.value)} data-testid="book-user">
              <option value="">{t("crbs.book.userMe")}</option>
              <option value="none">{t("crbs.book.userNone")}</option>
              {(users.data ?? []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </SelectField>
          </Field>
        ) : null}
        {canDept ? (
          <Field label={t("crbs.book.department")} htmlFor="book-dept">
            <SelectField id="book-dept" value={dept} onChange={(e) => setDept(e.target.value)}>
              <option value="">{t("crbs.book.departmentMine")}</option>
              <option value="none">{t("crbs.book.departmentNone")}</option>
              {(departments.data ?? []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </SelectField>
          </Field>
        ) : null}
        <Field label={t("crbs.book.notes")} htmlFor="book-notes" hint={t("crbs.book.notesHint", { n: 255 - notes.length })}>
          <Textarea id="book-notes" data-keep={keep} data-keep-place={`${roomName(target.slot.room_id) ?? ""} · ${fmt.short(target.slot.date)}${periods.has(target.slot.period_id) ? ` · ${periods.get(target.slot.period_id)!.name}` : ""}`} maxLength={255} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("crbs.book.notesPlaceholder")} />
          <NoteBack shown={kept !== null && notes === kept} />
        </Field>
        {kind === "recurring" ? (
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 type-headline text-label-1">{t("crbs.recur.range")}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("crbs.recur.start")} htmlFor="recur-start">
                <SelectField
                  id="recur-start"
                  value={startMode}
                  onChange={(e) => {
                    setStartMode(e.target.value as StartMode);
                    dispatch({ type: "reset" });
                  }}
                >
                  <option value="date">{t("crbs.recur.startThis", { date: fmt.short(first.date) })}</option>
                  <option value="session">{t("crbs.recur.startSession")}</option>
                  <option value="custom">{t("crbs.recur.custom")}</option>
                </SelectField>
                {startMode === "custom" ? (
                  <DateField
                    aria-label={t("crbs.recur.startDate")}
                    min={grid.term.start}
                    max={grid.term.end}
                    value={startDate}
                    onChange={(v) => {
                      setStartDate(v);
                      dispatch({ type: "reset" });
                    }}
                  />
                ) : null}
              </Field>
              <Field label={t("crbs.recur.end")} htmlFor="recur-end">
                <SelectField
                  id="recur-end"
                  value={endMode}
                  onChange={(e) => {
                    setEndMode(e.target.value as EndMode);
                    dispatch({ type: "reset" });
                  }}
                >
                  <option value="session">{t("crbs.recur.endSession", { date: fmt.short(grid.term.end) })}</option>
                  <option value="custom">{t("crbs.recur.custom")}</option>
                </SelectField>
                {endMode === "custom" ? (
                  <DateField
                    aria-label={t("crbs.recur.endDate")}
                    min={grid.term.start}
                    max={grid.term.end}
                    value={endDate}
                    onChange={(v) => {
                      setEndDate(v);
                      dispatch({ type: "reset" });
                    }}
                  />
                ) : null}
              </Field>
            </div>
            {isSpan ? (
              <p className="type-footnote text-label-2">{t("reserve.book.spanRecurring", { date: fmt.short(endMode === "custom" ? endDate : grid.term.end) })}</p>
            ) : (
              <>
                {/* mobile-a fix 7: the first preview is the footer's primary action; here only "refresh" once a plan exists */}
                {preview.plan ? (
                  <Button variant="outline" onClick={runPreview} busy={previewM.isPending} className="self-start" data-testid="recur-preview-btn">
                    <BusyLabel busy={previewM.isPending} label={t("busy.checking")}>
                    {t("crbs.recur.refresh")}</BusyLabel>
                  </Button>
                ) : null}
                {preview.plan ? <RecurringPreviewTable summary={summary} dispatch={dispatch} fmt={fmt} /> : null}
              </>
            )}
          </fieldset>
        ) : null}
        {asks ? (
          <Alert tone="info" title={t("wave1.book.needsApproval")} testId="book-approval">
            {ruleSummary}
          </Alert>
        ) : null}
        {/* P8: a booking policy turns this slot into a request; "Neden?" lists the rules */}
        {!asks && first.request_only ? (
          <Alert tone="info" title={t("policies.book.requestTitle")} testId="book-policy-request">
            {first.policy ? violationText(first.policy, locale) : t("policies.book.request")}{" "}
            <PolicyWhy query={{ room_id: first.room_id, date: first.date, period_id: first.period_id, term_id: grid.term.id }} violation={first.policy} />
          </Alert>
        ) : null}
        {error ? (
          <div id="book-refused" tabIndex={-1} className="outline-hidden">
          <Alert tone="error" testId="book-error">
            {error}
            {policyRefused ? (
              <>
                {" "}
                <PolicyWhy query={{ room_id: first.room_id, date: first.date, period_id: first.period_id, term_id: grid.term.id }} />
              </>
            ) : null}
            {duplicate ? (
              <>
                {" "}
                <Link href={`/my-bookings?request=${duplicate}`} className="font-medium text-tint-text underline-offset-4 hover:underline" data-testid="book-duplicate-link">
                  {t("reserve.book.duplicateOpen")}
                </Link>
              </>
            ) : null}
            {/* the grid's sheet has "Other available rooms" in its footer. The button that opened the sheet is gone with the
                old list, so the focus goes to the line that says how many rooms there are */}
            {lost.size && !onOtherRooms ? (
              <Button variant="outline" size="sm" className="mt-2 flex pointer-coarse:h-11" onClick={() => (onDone(), focusAfter([]))} data-testid="book-back-to-list">
                <ArrowLeft aria-hidden />
                {t("reserve.book.backToList")}
              </Button>
            ) : null}
          </Alert>
          </div>
        ) : null}
      </div>
      <SheetFooter className="hairline-t flex-row flex-wrap items-center justify-end gap-2 px-5 py-3">
        {onOtherRooms ? (
          <Button variant="ghost" className="mr-auto" onClick={() => onOtherRooms({ slot: first, grid, span: chosen })} data-testid="book-other-rooms">
            <DoorOpen aria-hidden />
            {t("reserve.book.otherRooms")}
          </Button>
        ) : null}
        <Button variant="ghost" onClick={onDone}>
          {t("crbs.common.cancel")}
        </Button>
        {/* mobile-a fix 7: until a weekly series has its preview, the footer's one primary action is "Önizle" */}
        {kind === "recurring" && !isSpan && !preview.plan ? (
          <Button className="pointer-coarse:h-11" onClick={runPreview} busy={previewM.isPending} data-testid="recur-preview-btn">
            <BusyLabel busy={previewM.isPending} label={t("busy.checking")}>
            {t("crbs.recur.preview")}</BusyLabel>
          </Button>
        ) : (
        /* T-R1-12 (R1-A-16): aria-busy at once, a gerund that names the action while waiting, focus kept */
        <Button className="pointer-coarse:h-11" onClick={submit} {...busyProps(busy, !kinds.length || noneLeft || (kind === "recurring" && !isSpan && (!preview.plan || summary.willCreate === 0)))} data-testid="book-submit">
          <BusyLabel busy={busy} label={t(asks ? "reserve.book.busyRequest" : "reserve.book.busyBook")} icon={asks ? <Stamp aria-hidden /> : null}>
          {asks
            ? isSpan
              ? t("wave1.book.requestN", { n: chosen.length })
              : kind === "single"
                ? t("wave1.book.request")
                : t("wave1.book.requestSeries", { n: summary.willCreate })
            : isSpan
              ? t("reserve.book.submitN", { n: chosen.length })
              : kind === "single"
                ? t("crbs.book.submit")
                : t("crbs.recur.submit", { n: summary.willCreate })}
          </BusyLabel>
        </Button>
        )}
      </SheetFooter>
    </>
  );
}
