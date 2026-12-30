"use client";
/**
 * The requester's side of P1 in My bookings: my requests (GET /approvals/mine), newest first, each with its
 * timeline, a Withdraw button while it is open and, when it was rejected, the rooms the approver (or the
 * service) suggested, each opening Find a room prefilled. `?request=<id>` (the in-app notification) opens
 * and scrolls to that request. Without any request the section is not shown (CRBS default: no approvals).
 * A rejected request shows its reason (code label + text) and who decided, on the card itself and in the
 * expanded timeline (owner requirement 2026-10-15). Withdraw asks first (a bottom sheet on phones, M-04).
 * A submission of several periods is one row with one status and the periods inside (T-R1-13, A-12).
 * On Taleplerim (`openInBookings`) each row also has "Aç", to its booking in My bookings (#127).
 */
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Search, Undo2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { BusyLabel } from "@/components/ui/busy-label";
import { SectionTitle } from "@/components/admin/kit";
import type { DateFormatter } from "@/components/bookings/date-format";
import { APPROVAL_KEYS, errorText, pickLang, suggestionsOf, useMyRequests, wave1, wave1Error, type ApprovalRequest } from "@/lib/api/wave1";
import { useI18n } from "@/lib/i18n/provider";
import { useReduce } from "@/lib/motion";
import { useHydrated } from "@/lib/use-hydrated";
import { cn } from "@/lib/utils";
import { focusAfter } from "@/components/bookings/focus-after";
import { asItStands, groupInbox, groupStatus, isOpen, requestSlots, suggestionRooms } from "./approvals-model";
import { GroupSlotLine, RequestReason, RequestTimeline, SlotLine, StatusPill } from "./request-parts";
import { ResponsiveDialog } from "./responsive-dialog";

/** The booking a request made, in My bookings (its detail sheet opens on arrival); null when the request carries none. */
export const requestBookingHref = (r: Pick<ApprovalRequest, "bookings" | "booking_id">): string | null => {
  const id = r.bookings[0]?.id ?? r.booking_id;
  return id ? `/my-bookings?booking=${id}` : null;
};

const HIGHLIGHT_MS = 2000;

/** motion audit #24: a row opened from a link scrolls into view (smoothly, unless motion is reduced), takes the focus
 *  and is tinted for two seconds; the tint then fades instead of staying. Returns whether the row is tinted. */
function useArrival(ref: React.RefObject<HTMLLIElement | null>, arrived: boolean, asked: number | null): boolean {
  const reduce = useReduce();
  const [faded, setFaded] = useState<number | null>(null);
  useEffect(() => {
    if (!arrived) return;
    ref.current?.scrollIntoView?.({ block: "center", behavior: reduce ? "auto" : "smooth" });
    // after the notifications sheet's exit (its close returns the focus to the bell), the row keeps the focus
    const btn = ref.current?.querySelector<HTMLElement>("button[data-testid]");
    if (btn?.dataset.testid) focusAfter([`[data-testid="${btn.dataset.testid}"]`], undefined, undefined, { preventScroll: true });
    const id = window.setTimeout(() => setFaded(asked), HIGHLIGHT_MS);
    return () => window.clearTimeout(id);
    // the preference is read when the link arrives; switching it later must not scroll again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrived, asked, ref]);
  return arrived && faded !== asked;
}

/** R17 NAI-002: the note the person typed, in every state of the request (one line when the periods share it) */
function OwnNote({ reqs }: { reqs: ApprovalRequest[] }) {
  const { t } = useI18n();
  const notes = [...new Set(reqs.flatMap((r) => r.bookings.map((b) => b.notes?.trim() ?? "")).filter(Boolean))];
  if (!notes.length) return null;
  return (
    <div className="type-callout" data-testid="my-request-note">
      <p className="type-footnote font-medium text-label-2">{t("crbs.book.notes")}</p>
      {notes.map((x) => (
        <p key={x} className="wrap-anywhere whitespace-pre-wrap text-label-1">{x}</p>
      ))}
    </div>
  );
}

/** "Aç" at the end of a request's row: a sibling of the button that expands the row, 44 px on touch (MOBILE.md M-02) */
function OpenBooking({ req, fmt }: { req: ApprovalRequest; fmt: DateFormatter }) {
  const { t } = useI18n();
  const href = requestBookingHref(req);
  if (!href) return null;
  const date = requestSlots(req).first?.date;
  return (
    <Link href={href} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mr-4 pointer-coarse:min-w-11")} aria-label={`${t("common.open")}: ${[req.room_name, date ? fmt.short(date) : null].filter(Boolean).join(", ")}`} data-testid={`request-open-${req.id}`}>
      {t("common.open")}
    </Link>
  );
}

export function MyRequests({ fmt, testId = "my-requests", openInBookings = false }: { fmt: DateFormatter; /** PER-F02: Taleplerim shows it under its own id */ testId?: string; /** #127: outside My bookings, each row leads to its booking there */ openInBookings?: boolean }) {
  const { t } = useI18n();
  const mine = useMyRequests();
  const params = useSearchParams();
  const asked = Number(params.get("request")) || null;
  const hydrated = useHydrated();
  const rows = (mine.data ?? []).map(asItStands);
  if (!hydrated || !rows.length) return null;
  // T-R1-13 (A-12): one row per submission ("A 103 · P6–P7"), the periods inside; the count is of submissions
  const entries = groupInbox(rows);
  const open = entries.filter((e) => e.requests.some(isOpen)).length;
  return (
    <section aria-labelledby="mine-requests" data-testid={testId}>
      <SectionTitle id="mine-requests">
        {t("wave1.mine.title")}
        {open ? <span className="ml-2 type-callout font-normal text-label-2">{t("wave1.mine.openN", { n: open })}</span> : null}
      </SectionTitle>
      <Card variant="glass" className="gap-0 overflow-hidden py-0">
        <ul>
          {entries.map((e) =>
            e.requests.length > 1 ? (
              <GroupRow key={e.key} reqs={e.requests} fmt={fmt} asked={asked} openInBookings={openInBookings} initiallyOpen={e.requests.some((r) => r.id === asked)} />
            ) : (
              <RequestRow key={e.key} req={e.requests[0]!} fmt={fmt} asked={asked} openInBookings={openInBookings} initiallyOpen={e.requests[0]!.id === asked} />
            ),
          )}
        </ul>
      </Card>
    </section>
  );
}

/** One submission of several periods: one status (or the periods' own when they differ), one slot line. */
function GroupRow({ reqs, fmt, initiallyOpen, asked, openInBookings }: { reqs: ApprovalRequest[]; fmt: DateFormatter; initiallyOpen: boolean; asked: number | null; openInBookings: boolean }) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(initiallyOpen);
  const [, startTransition] = useTransition();
  const ref = useRef<HTMLLIElement>(null);
  // T-R2-17 (R2-A-09): a bell item selected while already on /my-bookings changes ?request= on the same page: the
  // asked row expands, scrolls into view and takes the focus (the first mount did this through the initial state only)
  const [seenAsked, setSeenAsked] = useState(asked);
  if (asked !== seenAsked) {
    setSeenAsked(asked);
    if (initiallyOpen) setExpanded(true);
  }
  const lit = useArrival(ref, initiallyOpen, asked);
  const r0 = reqs[0]!;
  const status = groupStatus(reqs);
  const openReqs = reqs.filter(isOpen);
  const withReason = reqs.find((r) => r.status === "REJECTED") ?? r0;
  const panel = `req-panel-g${r0.id}`;
  const periodOf = (r: ApprovalRequest) => requestSlots(r).periods;
  return (
    <li ref={ref} className={cn("hairline-b last:shadow-none transition-colors duration-(--dur-base)", lit && "bg-tint-soft/40")} data-request-id={r0.id} data-group-id={r0.group_id ?? undefined} data-status={status ?? "MIXED"} data-testid="my-request-group">
      <div className="flex items-center">
        <Button
          variant="ghost" shape="rect" className="h-auto min-w-0 flex-1 shrink rounded-none whitespace-normal font-normal active:not-aria-[haspopup]:scale-100 focus-visible:-outline-offset-2 justify-start gap-3 px-4 py-3 text-left hover:bg-fill-3"
          onClick={() => startTransition(() => setExpanded((x) => !x))}
          aria-expanded={expanded}
          aria-controls={panel}
          data-testid={`my-request-${r0.id}`}
        >
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="type-headline text-label-1">{r0.room_name}</span>
              {status ? (
                <StatusPill status={status} />
              ) : (
                reqs.map((r) => (
                  <span key={r.id} className="inline-flex items-center gap-1 type-caption text-label-2">
                    {periodOf(r)} <StatusPill status={r.status} />
                  </span>
                ))
              )}
            </span>
            <GroupSlotLine reqs={reqs} fmt={fmt} className="block type-footnote text-label-2" />
            {!expanded ? <RequestReason req={withReason} compact className="mt-0.5" /> : null}
          </span>
          <ChevronDown className={cn("size-4 shrink-0 text-label-3 transition-transform duration-(--dur-fast)", expanded && "rotate-180")} aria-hidden />
        </Button>
        {openInBookings ? <OpenBooking req={openReqs[0] ?? r0} fmt={fmt} /> : null}
      </div>
      {expanded ? (
        <div id={panel} className="flex flex-col gap-4 px-4 pb-4">
          {status ? <RequestReason req={withReason} /> : null}
          {/* #15 (R01-ACA-5): the primary action withdraws the whole request and comes first; "Yalnız P3" is secondary,
              inside its period below (the per-period one came first and the obvious tap half-withdrew the request) */}
          <OwnNote reqs={reqs} />
          {openReqs.length ? <WithdrawButton reqs={openReqs} label={openReqs.length > 1 ? t("wave1.mine.withdrawAll", { n: openReqs.length }) : t("wave1.mine.withdraw")} focusTo={`[data-testid="my-request-${r0.id}"]`} /> : null}
          {reqs.map((r) => (
            <div key={r.id} className="flex flex-col gap-2 rounded-lg bg-fill-3 px-3 py-2" data-request-id={r.id} data-status={r.status}>
              <p className="flex flex-wrap items-center gap-2 type-callout font-medium text-label-1">
                {periodOf(r)}
                {status ? null : <StatusPill status={r.status} />}
              </p>
              {status ? null : <RequestReason req={r} />}
              <RequestTimeline req={r} fmt={fmt} />
              {isOpen(r) && openReqs.length > 1 ? <WithdrawButton reqs={[r]} label={t("wave1.mine.withdrawOne", { period: periodOf(r) })} focusTo={`[data-testid="my-request-${r0.id}"]`} secondary /> : null}
            </div>
          ))}
        </div>
      ) : null}
    </li>
  );
}

/** "Talebi geri çek" with its confirmation; a whole submission (several periods under one group_id) goes through the
 * group endpoint in one call (#16: one toast, one notice), a single request through its own. */
function WithdrawButton({ reqs, label, focusTo, secondary = false }: { reqs: ApprovalRequest[]; label: string; focusTo: string; /** the per-period variant under the whole-request one: quieter, same 44 px target */ secondary?: boolean }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const r0 = reqs[0]!;
  const withdraw = async () => {
    setBusy(true);
    try {
      if (reqs.length > 1 && r0.group_id != null) await wave1.approvals.withdrawGroup(r0.group_id);
      else for (const r of reqs) await wave1.approvals.withdraw(r.id);
      await Promise.all(APPROVAL_KEYS.map((k) => qc.invalidateQueries({ queryKey: k })));
      toast.success(t("wave1.mine.withdrawn"));
      setConfirm(false);
      // the Withdraw button goes away with the open state: focus the request's own row (motion audit T4)
      focusAfter([focusTo]);
    } catch (e) {
      toast.error(errorText(wave1Error(e), locale));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button variant={secondary ? "ghost" : "outline"} className="self-start max-sm:w-full" onClick={() => setConfirm(true)} data-testid={reqs.length > 1 ? `withdraw-group-${r0.group_id ?? r0.id}` : `withdraw-${r0.id}`}>
        <Undo2 aria-hidden />
        {label}
      </Button>
      <ResponsiveDialog
        open={confirm}
        onOpenChange={(o) => !busy && setConfirm(o)}
        role="alertdialog"
        title={t("wave1.mine.withdrawTitle", { room: r0.room_name ?? "" })}
        description={t("wave1.mine.withdrawBody")}
        testId="withdraw-confirm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)} disabled={busy}>
              {t("crbs.common.cancel")}
            </Button>
            <Button variant="destructive" onClick={() => void withdraw()} busy={busy} data-testid="withdraw-confirm-button">
              <BusyLabel busy={busy} label={t("approvals.mine.withdrawing")}>
                {t("wave1.mine.withdraw")}
              </BusyLabel>
            </Button>
          </>
        }
      />
    </>
  );
}

function RequestRow({ req: r, fmt, initiallyOpen, asked, openInBookings }: { req: ApprovalRequest; fmt: DateFormatter; initiallyOpen: boolean; asked: number | null; openInBookings: boolean }) {
  const { t, locale } = useI18n();
  const [expanded, setExpanded] = useState(initiallyOpen);
  // the timeline renders as a transition, so the tap answers at once (academician A-32: a 451 ms frame)
  const [, startTransition] = useTransition();
  const ref = useRef<HTMLLIElement>(null);
  // T-R2-17 (R2-A-09): a bell item selected while already on /my-bookings changes ?request= on the same page: the
  // asked row expands, scrolls into view and takes the focus (the first mount did this through the initial state only)
  const [seenAsked, setSeenAsked] = useState(asked);
  if (asked !== seenAsked) {
    setSeenAsked(asked);
    if (initiallyOpen) setExpanded(true);
  }
  const lit = useArrival(ref, initiallyOpen, asked);
  const suggestions = r.status === "REJECTED" ? suggestionRooms(suggestionsOf(r)) : [];
  const { first } = requestSlots(r);
  const findHref = (date: string | null) => {
    const q = new URLSearchParams();
    if (date ?? first?.date) q.set("date", (date ?? first?.date)!);
    if (first?.headcount) q.set("headcount", String(first.headcount));
    return `/find-room?${q.toString()}`;
  };
  const panel = `req-panel-${r.id}`;
  return (
    <li ref={ref} className={cn("hairline-b last:shadow-none transition-colors duration-(--dur-base)", lit && "bg-tint-soft/40")} data-request-id={r.id} data-status={r.status}>
      <div className="flex items-center">
        <Button
          variant="ghost" shape="rect" className="h-auto min-w-0 flex-1 shrink rounded-none whitespace-normal font-normal active:not-aria-[haspopup]:scale-100 focus-visible:-outline-offset-2 justify-start gap-3 px-4 py-3 text-left hover:bg-fill-3"
          onClick={() => startTransition(() => setExpanded((x) => !x))}
          aria-expanded={expanded}
          aria-controls={panel}
          data-testid={`my-request-${r.id}`}
        >
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="type-headline text-label-1">{r.room_name}</span>
              <StatusPill status={r.status} />
            </span>
            <SlotLine req={r} fmt={fmt} className="block type-footnote text-label-2" />
            {!expanded ? <RequestReason req={r} compact className="mt-0.5" /> : null}
          </span>
          <ChevronDown className={cn("size-4 shrink-0 text-label-3 transition-transform duration-(--dur-fast)", expanded && "rotate-180")} aria-hidden />
        </Button>
        {openInBookings ? <OpenBooking req={r} fmt={fmt} /> : null}
      </div>
      {expanded ? (
        <div id={panel} className="flex flex-col gap-3 px-4 pb-4">
          <OwnNote reqs={[r]} />
          <RequestReason req={r} />
          <RequestTimeline req={r} fmt={fmt} />
          {suggestions.length ? (
            <div className="flex flex-col gap-1.5" data-testid="request-suggestions">
              <p className="type-footnote font-medium text-label-2">{t("wave1.mine.suggested")}</p>
              <ul className="flex flex-col gap-1">
                {suggestions.map((s) => (
                  <li key={`${s.roomId}-${s.date}-${s.start}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-fill-3 px-3 py-2">
                    <span className="min-w-0">
                      <span className="block type-callout text-label-1">
                        {s.name}
                        {s.date ? <span className="ml-1.5 type-footnote text-label-3 tabular-nums">{fmt.short(s.date)}{s.start ? ` · P${s.start}${s.end && s.end !== s.start ? `–P${s.end}` : ""}` : ""}</span> : null}
                      </span>
                      {s.reason ? <span className="block type-footnote text-label-2">{pickLang(s.reason, locale)}</span> : null}
                    </span>
                    <Button size="sm" variant="outline" render={<Link href={findHref(s.date)} />} nativeButton={false}>
                      <Search aria-hidden />
                      {t("wave1.mine.findAgain")}
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {isOpen(r) ? <WithdrawButton reqs={[r]} label={t("wave1.mine.withdraw")} focusTo={`[data-testid="my-request-${r.id}"]`} /> : null}
        </div>
      ) : null}
    </li>
  );
}
