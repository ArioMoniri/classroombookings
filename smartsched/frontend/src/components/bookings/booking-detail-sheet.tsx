"use client";
/**
 * Booking details (CRBS `Bookings::view`, `UpdateAgent`, `cancel_*`): room, period, user and notes as far
 * as the viewer may see them, the series, and the edit / cancel actions the backend allows. Edit fields
 * follow `edit_features[scope]`; future/all scopes only change notes, department and user (CRBS rule).
 */
import { CalendarClock, Info, Pencil, Repeat, Trash2, User } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { cancelToastText } from "./cancel-toast";
import { cancelReasonText } from "./cancel-reason";
import { Button } from "@/components/ui/button";
import { BusyLabel } from "@/components/ui/busy-label";
import { NoteBack } from "@/components/common/note-back";
import { useShake } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import {
  BOOKING_KEYS,
  crbs,
  crbsError,
  useBooking,
  useBookingDates,
  useBookingGrid,
  useBookingUsers,
  useCrbsMutation,
  useDepartments,
  useSeries,
  type BookingDetail,
  type BookingOut,
  type Scope,
} from "@/lib/api/crbs";
import { useQuery } from "@tanstack/react-query";
import type { MessageKey } from "@/lib/i18n";
import { dropKept, useKept } from "@/lib/unsent-text";
import { productName } from "@/lib/i18n/product-names";
import { useI18n } from "@/lib/i18n/provider";
import { Alert, ConfirmDialog, Field, Loading, SelectField } from "@/components/admin/kit";
import { STATUS_KEY } from "@/components/approvals/request-parts";
import { useMyRequests } from "@/lib/api/wave1";
import { bookingErrorMessage } from "./booking-errors";
import type { DateFormatter } from "./date-format";
import { useIsPhone } from "./use-is-phone";
import { RefusedDay } from "./refused-day";
import { cellSelector, focusAfter } from "./focus-after";
import { bookedOnBehalfBy } from "./my-bookings-model";
import { DateField, stopAtRefusedDate } from "@/components/ui/date-field";

/** The slot a cancel freed: where the focus goes when the sheet has closed. */
type FreedSlot = { date: string; period_id: number; room_id: number };

export function BookingDetailSheet({ bookingId, onOpenChange, fmt, onRoomInfo, onCancelled }: { bookingId: number | null; onOpenChange: (open: boolean) => void; fmt: DateFormatter; onRoomInfo?: (roomId: number, date: string) => void; /** R3-S-05: the caller places focus after a cancel (else the freed cell / next row) */ onCancelled?: (bookingId: number) => void }) {
  const phone = useIsPhone();
  // #43 (reopened, FL-R4-ADM-015): the sheet is controlled without a trigger, so its default close returned the focus
  // to the cell that opened it — a node the grid had replaced (booked → free) — and the focus fell to <body>. The
  // sheet's own close now resolves the freed cell by its stable `data-slot-key` the moment the popup leaves (the
  // mutation already waited for the grid to re-read); no timer, no watcher. A caller that places the focus itself
  // (My bookings) gets `false`: nothing is taken from the row it chose. Any other close keeps the default.
  const freed = useRef<FreedSlot | null>(null);
  const finalFocus = () => {
    const slot = freed.current;
    freed.current = null;
    if (!slot) return true;
    if (onCancelled) return false;
    return document.querySelector<HTMLElement>(cellSelector(slot)) ?? document.querySelector<HTMLElement>("[data-focus-fallback]") ?? document.getElementById("main") ?? true;
  };
  return (
    <Sheet open={bookingId !== null} onOpenChange={onOpenChange}>
      <SheetContent side={phone ? "bottom" : "right"} className="gap-0 sm:max-w-lg data-[side=right]:sm:max-w-lg" finalFocus={finalFocus} data-testid="booking-sheet">
        {bookingId !== null ? (
          <Detail
            key={bookingId}
            id={bookingId}
            fmt={fmt}
            onClose={() => onOpenChange(false)}
            onRoomInfo={onRoomInfo}
            onCancelledFocus={(b) => {
              freed.current = { date: b.date, period_id: b.period_id, room_id: b.room_id };
              onCancelled?.(b.id);
            }}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function Detail({ id, fmt, onClose, onRoomInfo, onCancelledFocus }: { id: number; fmt: DateFormatter; onClose: () => void; onRoomInfo?: (roomId: number, date: string) => void; onCancelledFocus: (booking: BookingDetail) => void }) {
  const { t, locale } = useI18n();
  const q = useBooking(id);
  // CRBS bookings/view.php: the timetable week of the date and "Occurs: Week A, every Monday"
  const day = useBookingDates({ term_id: q.data?.term_id ?? undefined, from: q.data?.date, to: q.data?.date }, !!q.data?.term_id);
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [showSeries, setShowSeries] = useState(false);
  const b = q.data;
  // the series list feeds the "show series" panel and the cancel dialog's scope counts (#44)
  const series = useSeries(b?.series_id ? id : null, showSeries || cancelOpen);
  // the viewer's own waiting booking: its request's row in My bookings is where it can be withdrawn (?request=<id>)
  const requests = useMyRequests(b?.status === "PENDING" && !!b.is_owner);
  const requestId = requests.data?.find((r) => r.bookings.some((x) => x.id === id))?.id ?? null;

  if (q.isLoading) return <Loading className="px-5" />;
  if (!b) {
    return (
      <div className="p-5">
        <SheetTitle className="type-title-3">{t("crbs.detail.title")}</SheetTitle>
        <Alert tone="error" className="mt-3">
          {bookingErrorMessage(crbsError(q.error), t)}
        </Alert>
      </div>
    );
  }
  const cancelled = b.status !== "BOOKED";
  const weeks = new Map((day.data?.weeks ?? []).map((w) => [w.id, w]));
  const dayWeek = weeks.get(day.data?.dates.find((d) => d.date === b.date)?.timetable_week_id ?? -1);
  const seriesWeek = b.series?.timetable_week_id != null ? weeks.get(b.series.timetable_week_id) : undefined;
  const weekday = b.series ? t(`days.${b.series.weekday}` as MessageKey) : "";
  const who = b.is_owner ? t("crbs.slot.mine") : b.user_name || (b.user_hidden ? t("crbs.detail.userHidden") : t("crbs.detail.noUser"));
  const onBehalfBy = b.is_owner ? bookedOnBehalfBy(b) : null;

  return (
    <>
      <SheetHeader className="px-5 pt-5 pb-3">
        <SheetTitle className="type-title-3">
          {b.room_name} · {b.period_name}
        </SheetTitle>
        <SheetDescription className="type-callout text-label-2">
          {fmt.long(b.date)}
          {b.time_start ? ` · ${fmt.time(b.time_start)}–${fmt.time(b.time_end ?? "")}` : ""}
        </SheetDescription>
      </SheetHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-4">
        {b.status === "PENDING" ? (
          // P1: a request the designated approvers decide; the timeline and "Geri çek" are in My bookings.
          // The sheet closes with the tap: on /my-bookings only the address changes and it would cover the row
          <Alert tone="info" title={t("wave1.detail.pending")} testId="booking-pending">
            <Link href={!b.is_owner ? "/approvals" : requestId !== null ? `/my-bookings?request=${requestId}` : "/my-bookings"} onClick={onClose} className="text-tint-text hover:underline">
              {b.is_owner ? t("wave1.detail.pendingMine") : t("wave1.detail.pendingInbox")}
            </Link>
          </Alert>
        ) : b.status === "REJECTED" || b.status === "EXPIRED" || b.status === "WITHDRAWN" ? (
          <Alert tone="warning" title={t(STATUS_KEY[b.status]!)}>
            <ReasonLine reason={b.cancel_reason} />
          </Alert>
        ) : cancelled ? (
          <Alert tone="warning" title={t("crbs.detail.cancelled")}>
            <ReasonLine reason={b.cancel_reason} />
          </Alert>
        ) : null}
        {mode === "view" ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 type-callout">
            <dt className="text-label-3">{t("crbs.detail.type")}</dt>
            <dd className="flex items-center gap-1.5 text-label-1">
              {b.type === "recurring" ? <Repeat className="size-3.5" aria-hidden /> : <CalendarClock className="size-3.5" aria-hidden />}
              {b.type === "recurring" ? t("crbs.legend.recurring") : t("crbs.legend.single")}
            </dd>
            {dayWeek ? (
              <>
                <dt className="text-label-3">{t("reserve.detail.week")}</dt>
                <dd className="flex items-center gap-1.5 text-label-1" data-testid="detail-week">
                  <span aria-hidden className="inline-block size-2.5 rounded-full" style={{ background: dayWeek.bgcol }} />
                  {dayWeek.name}
                </dd>
              </>
            ) : null}
            {b.series ? (
              <>
                <dt className="text-label-3">{t("reserve.detail.occurs")}</dt>
                <dd className="text-label-1" data-testid="detail-occurs">
                  {seriesWeek ? t("reserve.detail.occursWeek", { week: seriesWeek.name, weekday }) : t("reserve.detail.occursEvery", { weekday })}
                </dd>
              </>
            ) : null}
            <dt className="text-label-3">{t("crbs.detail.user")}</dt>
            <dd className="flex flex-col gap-0.5 text-label-1">
              <span className="flex items-center gap-1.5">
                <User className="size-3.5" aria-hidden />
                {who}
              </span>
              {/* #53: the owner sees who booked in their name (same sentence as the Rezervasyonlarım row) */}
              {onBehalfBy ? (
                <span className="type-footnote text-label-2" data-testid="detail-on-behalf">
                  {t("crbs.mine.onBehalf", { name: onBehalfBy })}
                </span>
              ) : null}
            </dd>
            {b.department_name ? (
              <>
                <dt className="text-label-3">{t("crbs.book.department")}</dt>
                <dd className="text-label-1">{b.department_name}</dd>
              </>
            ) : null}
            <dt className="text-label-3">{t("crbs.book.notes")}</dt>
            <dd className="whitespace-pre-wrap text-label-1">{b.notes || (b.notes_hidden ? t("crbs.detail.notesHidden") : "—")}</dd>
            {b.room ? (
              <>
                <dt className="text-label-3">{t("crbs.detail.room")}</dt>
                <dd className="flex flex-col items-start gap-1 text-label-1">
                  <span>{[b.room.group ? productName(b.room.group, locale) : null, b.room.location, b.room.capacity ? t("crbs.grid.seats", { n: b.room.capacity }) : null, b.room.owner ? t("crbs.detail.owner", { name: b.room.owner }) : null].filter(Boolean).join(" · ")}</span>
                  {onRoomInfo ? (
                    <Button variant="link" size="sm" onClick={() => onRoomInfo(b.room_id, b.date)} className="gap-1" data-testid="detail-room-info">
                      <Info className="size-3.5" aria-hidden />
                      {t("reserve.slotInfo.room")}
                    </Button>
                  ) : null}
                </dd>
                {/* eslint-disable-next-line @next/next/no-img-element -- uploaded by an administrator, served by the backend */}
                {b.room.photo_url ? <img src={b.room.photo_url} alt={t("crbs.rooms.photoAlt", { name: b.room_name })} className="col-span-2 max-h-48 w-full rounded-xl object-cover" data-testid="detail-photo" /> : null}
                {b.room.fields
                  .filter((f) => f.value !== null && f.value !== "" && f.value !== false)
                  .map((f) => (
                    <div key={f.field_id} className="contents">
                      <dt className="text-label-3">{f.name}</dt>
                      <dd className="text-label-1">{f.value === true ? t("crbs.common.yes") : String(f.value)}</dd>
                    </div>
                  ))}
              </>
            ) : null}
          </dl>
        ) : (
          <EditForm booking={b} fmt={fmt} onDone={() => setMode("view")} />
        )}
        {mode === "view" ? (
          <Link
            href={`/bookings?display=day&date=${b.date}${b.room?.room_group_id ? `&group=${b.room.room_group_id}` : ""}&highlight=${b.id}`}
            className="self-start type-callout font-medium text-tint-text underline-offset-4 hover:underline"
            onClick={onClose}
          >
            {t("crbs.detail.showInGrid")}
          </Link>
        ) : null}
        {b.series_id && mode === "view" ? (
          <section aria-label={t("crbs.detail.series")}>
            <Button variant="ghost" size="sm" onClick={() => setShowSeries((v) => !v)} aria-expanded={showSeries}>
              <Repeat aria-hidden />
              {showSeries ? t("crbs.detail.hideSeries") : t("crbs.detail.showSeries")}
            </Button>
            {showSeries ? (
              series.isLoading ? (
                <Loading />
              ) : (
                <ol className="mt-2 flex flex-col rounded-xl bg-(--mat-thick-solid) edge-hairline">
                  {(series.data ?? []).map((x) => (
                    <li key={x.id} className="flex items-center justify-between px-3 py-1.5 type-callout not-last:edge-hairline-b">
                      <span className={x.status !== "BOOKED" ? "text-label-3 line-through" : x.id === b.id ? "font-semibold text-label-1" : "text-label-1"}>{fmt.weekday(x.date)}</span>
                      <span className="type-footnote text-label-3">{x.status === "BOOKED" ? t("crbs.status.booked") : t("crbs.status.cancelled")}</span>
                    </li>
                  ))}
                </ol>
              )
            ) : null}
          </section>
        ) : null}
        {mode === "view" && !cancelled && !b.is_owner && (b.can_edit || b.can_cancel) ? (
          <Alert tone="warning" testId="not-own-warning">
            {t("reserve.detail.notOwn")}
          </Alert>
        ) : null}
      </div>
      {mode === "view" && !cancelled && (b.can_edit || b.can_cancel) ? (
        <SheetFooter className="hairline-t flex-row justify-end gap-2 px-5 py-3">
          {b.can_cancel ? (
            <Button variant="ghost" className="text-status-infeasible-fg" onClick={() => setCancelOpen(true)} data-testid="booking-cancel">
              <Trash2 aria-hidden />
              {t("crbs.detail.cancel")}
            </Button>
          ) : null}
          {b.can_edit ? (
            <Button variant="outline" onClick={() => setMode("edit")} data-testid="booking-edit">
              <Pencil aria-hidden />
              {t("crbs.detail.edit")}
            </Button>
          ) : null}
        </SheetFooter>
      ) : null}
      <CancelDialog booking={b} series={series.data} open={cancelOpen} onOpenChange={setCancelOpen} onCancelled={onClose} fmt={fmt} onFocus={onCancelledFocus} />
    </>
  );
}

/**
 * #44 (R2 FL-R2-ADM-005): the cancelled notice is a title plus "Gerekçe: …" on its own line; without a boundary a
 * screen reader (and `textContent`) hears "…iptal edildiGerekçe: …". The separator is spoken, not shown.
 */
function ReasonLine({ reason }: { reason: string | null | undefined }) {
  const { t } = useI18n();
  if (!reason) return null;
  return (
    <>
      <span className="sr-only"> · </span>
      {t("crbs.detail.reason", { reason: cancelReasonText(reason, t)! })}
    </>
  );
}

/**
 * #44 (persona-user Enh. #7): how many dates each cancel scope takes, from the series rows still BOOKED: this date,
 * this and the later ones, the whole series. `null` until the series is known (the labels then carry no number).
 */
export function scopeCounts(series: readonly Pick<BookingOut, "date" | "status">[] | undefined, current: Pick<BookingOut, "date">): Record<Scope, number> | null {
  if (!series?.length) return null;
  const live = series.filter((x) => x.status === "BOOKED");
  return { one: 1, future: live.filter((x) => x.date >= current.date).length, all: live.length };
}

function ScopePicker({ value, onChange, booking, counts }: { value: Scope; onChange: (s: Scope) => void; booking: BookingDetail; counts?: Record<Scope, number> | null }) {
  const { t } = useI18n();
  if (!booking.series_id) return null;
  // #44: "Bu tarih (1)", "Bu ve sonrakiler (2 tarih)", "Tüm seri (5 tarih)": the counts the scope takes
  const label = (key: MessageKey, scope: Scope) => (counts ? `${t(key)} (${scope === "one" ? counts.one : t("crbs.scope.count", { n: counts[scope] })})` : t(key));
  return (
    <Field label={t("crbs.scope.label")}>
      <SegmentedControl<Scope>
        aria-label={t("crbs.scope.label")}
        value={value}
        onValueChange={onChange}
        fill
        size="sm"
        options={[
          { value: "one", label: label("crbs.scope.one", "one") },
          { value: "future", label: label("crbs.scope.future", "future") },
          { value: "all", label: label("crbs.scope.all", "all") },
        ]}
      />
    </Field>
  );
}

function EditForm({ booking: b, fmt, onDone }: { booking: BookingDetail; fmt: DateFormatter; onDone: () => void }) {
  const { t } = useI18n();
  const [scope, setScope] = useState<Scope>("one");
  const f = b.edit_features[scope];
  const [date, setDate] = useState(b.date);
  const [periodId, setPeriodId] = useState(String(b.period_id));
  const [roomId, setRoomId] = useState(String(b.room_id));
  const keep = `edit|${b.id}`;
  const kept = useKept(keep);
  const [typedNotes, setNotes] = useState<string | null>(null);
  const notes = typedNotes ?? kept ?? b.notes ?? "";
  const [dept, setDept] = useState(b.department_id ? String(b.department_id) : "none");
  const [user, setUser] = useState(b.user_id ? String(b.user_id) : "none");
  const [error, setError] = useState<string | null>(null);
  const { ref: shakeRef, shake } = useShake<HTMLDivElement>();
  // "Booked by" choices come from /bookings/users (book_*.set_user), so planners need no setup.users
  const canPickUser = f.edit_user;
  const departments = useDepartments(f.department);
  const users = useBookingUsers(canPickUser);
  const rooms = useQuery({ queryKey: ["crbs", "booking-rooms"], queryFn: () => crbs.bookings.rooms(), enabled: f.room, retry: false });
  const periodsGrid = useBookingGrid({ display: "room", date, room_id: Number(roomId) }, f.period);
  const periods = (!periodsGrid.isError && periodsGrid.data?.periods) || [];

  const body = () => {
    const out: Parameters<typeof crbs.bookings.update>[2] = {};
    if (f.date && date !== b.date) out.date = date;
    if (f.period && Number(periodId) !== b.period_id) out.period_id = Number(periodId);
    if (f.room && Number(roomId) !== b.room_id) out.room_id = Number(roomId);
    if (f.edit_notes && notes !== (b.notes ?? "")) out.notes = notes.trim() || null;
    if (f.department && (dept === "none" ? null : Number(dept)) !== (b.department_id ?? null)) out.department_id = dept === "none" ? null : Number(dept);
    if (canPickUser && (user === "none" ? null : Number(user)) !== (b.user_id ?? null)) out.user_id = user === "none" ? null : Number(user);
    return out;
  };
  const save = useCrbsMutation(() => crbs.bookings.update(b.id, scope, body()), BOOKING_KEYS);

  const submit = () => {
    if (stopAtRefusedDate()) return;
    setError(null);
    const changes = body();
    if (!Object.keys(changes).length) {
      onDone();
      return;
    }
    save.mutate(undefined, {
      onSuccess: (rows) => {
        toast.success(t("crbs.detail.saved", { n: rows.length }));
        dropKept(keep);
        onDone();
        // back in view mode: the sheet's own Edit button, not <body>
        focusAfter(['[data-testid="booking-edit"]', '[data-testid="booking-cancel"]'], 60);
      },
      onError: (e) => {
        setError(bookingErrorMessage(crbsError(e), t, { roomName: (id) => rooms.data?.find((r) => r.id === id)?.name ?? (id === b.room_id ? b.room_name : undefined), formatDate: fmt.short }));
        shake();
      },
    });
  };

  return (
    <div ref={shakeRef} className="t-input flex flex-col gap-3" data-testid="booking-edit-form">
      <ScopePicker value={scope} onChange={setScope} booking={b} />
      {f.date ? (
        <Field label={t("crbs.edit.date")} htmlFor="edit-date">
          <DateField id="edit-date" value={date} onChange={(v) => setDate(v)} />
        </Field>
      ) : null}
      {f.period ? (
        <Field label={t("crbs.edit.period")} htmlFor="edit-period">
          <SelectField id="edit-period" value={periodId} onChange={(e) => setPeriodId(e.target.value)}>
            {periods.length === 0 ? <option value={b.period_id}>{b.period_name}</option> : null}
            {periods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {fmt.time(p.time_start)}–{fmt.time(p.time_end)}
              </option>
            ))}
          </SelectField>
          <RefusedDay error={periodsGrid.error} day={date} onDay={f.date ? setDate : undefined} />
        </Field>
      ) : null}
      {f.room ? (
        <Field label={t("crbs.edit.room")} htmlFor="edit-room">
          <SelectField id="edit-room" value={roomId} onChange={(e) => setRoomId(e.target.value)}>
            {!rooms.data ? <option value={b.room_id}>{b.room_name}</option> : null}
            {(rooms.data ?? []).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </SelectField>
        </Field>
      ) : null}
      {f.edit_notes ? (
        <Field label={t("crbs.book.notes")} htmlFor="edit-notes">
          <Textarea id="edit-notes" data-keep={keep} data-keep-place={`${b.room_name} · ${fmt.short(b.date)}`} maxLength={255} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          <NoteBack shown={kept !== null && notes === kept} />
        </Field>
      ) : null}
      {f.department ? (
        <Field label={t("crbs.book.department")} htmlFor="edit-dept">
          <SelectField id="edit-dept" value={dept} onChange={(e) => setDept(e.target.value)}>
            <option value="none">{t("crbs.book.departmentNone")}</option>
            {(departments.data ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </SelectField>
        </Field>
      ) : null}
      {canPickUser ? (
        <Field label={t("crbs.book.user")} htmlFor="edit-user">
          <SelectField id="edit-user" value={user} onChange={(e) => setUser(e.target.value)}>
            <option value="none">{t("crbs.book.userNone")}</option>
            {(users.data ?? []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </SelectField>
        </Field>
      ) : null}
      {scope !== "one" ? <p className="type-footnote text-label-3">{t("crbs.edit.scopeHint")}</p> : null}
      {error ? (
        <Alert tone="error" testId="edit-error">
          {error}
        </Alert>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          {t("crbs.common.cancel")}
        </Button>
        <Button onClick={submit} busy={save.isPending} data-testid="edit-save">
          <BusyLabel busy={save.isPending} label={t("busy.saving")}>
          {t("crbs.common.save")}</BusyLabel>
        </Button>
      </div>
    </div>
  );
}

function CancelDialog({ booking: b, series, open, onOpenChange, onCancelled, fmt, onFocus }: { booking: BookingDetail; series?: BookingOut[]; open: boolean; onOpenChange: (o: boolean) => void; onCancelled: () => void; fmt: DateFormatter; onFocus: (booking: BookingDetail) => void }) {
  const { t } = useI18n();
  const [scope, setScope] = useState<Scope>("one");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const cancel = useCrbsMutation(() => crbs.bookings.cancel(b.id, scope, reason.trim() || null), BOOKING_KEYS);
  const counts = scopeCounts(series, b);
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("crbs.cancel.title")}
      description={t("crbs.cancel.body", { room: b.room_name, date: fmt.weekday(b.date), period: b.period_name ?? "" })}
      // #44: the confirm repeats the number of dates the chosen scope takes ("2 rezervasyonu iptal et")
      confirmLabel={counts ? t("crbs.cancel.confirmN", { n: counts[scope] }) : t("crbs.cancel.confirm")}
      destructive
      busy={cancel.isPending}
      onConfirm={() => {
        setError(null);
        cancel.mutate(undefined, {
          onSuccess: (res) => {
            toast.success(cancelToastText(t, res.cancelled.length, { reason }));
            // #43: the sheet notes the freed slot before it closes and focuses that cell itself when its popup leaves
            // (My bookings places the focus on the next row instead, R3-S-05)
            onFocus(b);
            onOpenChange(false);
            onCancelled();
          },
          onError: (e) => setError(bookingErrorMessage(crbsError(e), t)),
        });
      }}
    >
      <div className="flex flex-col gap-3">
        <ScopePicker value={scope} onChange={setScope} booking={b} counts={counts} />
        <Field label={t("crbs.cancel.reason")} htmlFor="cancel-reason" hint={t("crbs.cancel.reasonHint")}>
          <Textarea id="cancel-reason" maxLength={1000} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {error ? <Alert tone="error">{error}</Alert> : null}
      </div>
    </ConfirmDialog>
  );
}
