"use client";
/**
 * The rooms suggested with a rejection (#312), for one request or a whole submission: one button asks for exactly that
 * room, day and periods. It is a normal request (`POST /approvals/{id}/request-suggestion`): every rule is checked
 * again. A room that was given away meanwhile is said to be taken, with the rooms that are free at that time now.
 */
import { useQueryClient } from "@tanstack/react-query";
import { Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Alert } from "@/components/admin/kit";
import type { DateFormatter } from "@/components/bookings/date-format";
import { focusAfter } from "@/components/bookings/focus-after";
import { BusyLabel } from "@/components/ui/busy-label";
import { Button } from "@/components/ui/button";
import { APPROVAL_KEYS, errorText, pickLang, wave1, wave1Error, type ApprovalRequest } from "@/lib/api/wave1";
import { useI18n } from "@/lib/i18n/provider";
import { alreadyAsked, conflictAlternatives, groupSpan, periodCodes, submissionSuggestions, type DecideAlternative, type RoomSuggestion } from "./approvals-model";

export function SuggestedRooms({ reqs, mine, fmt, focusTo }: { /** the request, or every request of the submission */ reqs: readonly ApprovalRequest[]; /** all requests of the person: a room asked for already says so */ mine: readonly ApprovalRequest[]; fmt: DateFormatter; focusTo: string }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<number | null>(null);
  const [problem, setProblem] = useState<{ text: string; free: DecideAlternative[] } | null>(null);
  const rooms = submissionSuggestions(reqs);
  if (!rooms.length) return null;
  const span = groupSpan(reqs);
  const headcount = reqs[0]?.bookings[0]?.headcount;
  const find = new URLSearchParams({ ...(span ? { date: span.date } : {}), ...(headcount ? { headcount: String(headcount) } : {}) });

  const ask = async (requestId: number, roomId: number, name: string) => {
    if (busy !== null) return;
    setBusy(roomId);
    setProblem(null);
    try {
      const out = await wave1.approvals.requestSuggestion(requestId, roomId);
      await Promise.all(APPROVAL_KEYS.map((k) => qc.invalidateQueries({ queryKey: k })));
      toast.success(t(out.status === "PENDING" ? "approvals.suggested.sent" : "approvals.suggested.booked", { room: name }));
      // the button gives way to the state of the new request: the row keeps the focus
      focusAfter([focusTo]);
    } catch (e) {
      const err = wave1Error(e);
      setProblem({ text: errorText(err, locale), free: err.status === 409 ? conflictAlternatives(err.data) : [] });
      if (err.status === 409) await Promise.all(APPROVAL_KEYS.map((k) => qc.invalidateQueries({ queryKey: k })));
    } finally {
      setBusy(null);
    }
  };
  const button = (requestId: number, roomId: number, name: string, primary: boolean) => (
    <Button size="sm" variant={primary ? "default" : "outline"} className="pointer-coarse:h-11 max-sm:w-full" onClick={() => void ask(requestId, roomId, name)} busy={busy === roomId} disabled={busy !== null && busy !== roomId} aria-label={t("approvals.suggested.askNamed", { room: name })} data-testid={`ask-suggested-${roomId}`}>
      <BusyLabel busy={busy === roomId} label={t("common.loading")}>
        {t("approvals.suggested.ask")}
      </BusyLabel>
    </Button>
  );
  const when = (s: RoomSuggestion) => [s.date ? fmt.weekday(s.date) : null, s.start ? periodCodes(s.start, s.end ?? s.start) : null, s.days.length > 1 ? t("wave1.approvals.moreDates", { n: s.days.length - 1 }) : null].filter(Boolean).join(" · ");
  return (
    <div className="flex flex-col gap-1.5" data-testid="request-suggestions">
      <p className="type-footnote font-medium text-label-2">{t("wave1.mine.suggested")}</p>
      <ul className="flex flex-col gap-1">
        {rooms.map((s) => {
          const state = alreadyAsked(mine, s);
          return (
            <li key={`${s.roomId}-${s.date}-${s.start}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-fill-3 px-3 py-2">
              <span className="min-w-0">
                <span className="block type-callout text-label-1">
                  {s.name}
                  <span className="ml-1.5 type-footnote text-label-2 tabular-nums">{when(s)}</span>
                </span>
                {s.reason ? <span className="block type-footnote text-label-2">{pickLang(s.reason, locale)}</span> : null}
              </span>
              {state ? (
                <span className="type-footnote font-medium text-label-2" data-testid={`suggested-state-${s.roomId}`}>
                  {t(state === "PENDING" ? "approvals.suggested.waiting" : "approvals.suggested.have")}
                </span>
              ) : (
                button(s.requestId, s.roomId, s.name, s.byApprover)
              )}
            </li>
          );
        })}
      </ul>
      {problem ? (
        <Alert tone="warning" testId="suggestion-problem">
          <span className="block">{problem.text}</span>
          {problem.free.length ? (
            <span className="mt-2 flex flex-col gap-1.5">
              <span className="type-footnote text-label-2">{t("approvals.suggested.free")}</span>
              {problem.free.map((a) => (
                <span key={a.roomId} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="type-callout text-label-1">{a.name}</span>
                  {button(rooms[0]!.requestId, a.roomId, a.name, false)}
                </span>
              ))}
            </span>
          ) : null}
        </Alert>
      ) : null}
      <Button size="sm" variant="ghost" className="self-start pointer-coarse:h-11 max-sm:w-full" render={<Link href={`/find-room?${find.toString()}`} />} nativeButton={false}>
        <Search aria-hidden />
        {t("wave1.mine.findAgain")}
      </Button>
    </div>
  );
}
