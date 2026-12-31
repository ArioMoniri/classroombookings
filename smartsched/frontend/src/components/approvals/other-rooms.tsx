"use client";
/**
 * "Başka derslik" of a request (#311): every room that is free for all open periods of the submission, best fit first,
 * with a search field; the first eight are shown, the rest behind one button. A room is suggested with a rejection or
 * given at once, for the whole submission in one decision (or for the one period on screen). A room the requester may
 * not ask for can be given, not suggested.
 */
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Loading } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { errorText, w1Keys, wave1, wave1Error, type FreeRoom } from "@/lib/api/wave1";
import { useI18n } from "@/lib/i18n/provider";
import { roomMatches } from "./approvals-model";

const SHOWN = 8;
export type RoomScope = "one" | "group";

export function OtherRooms({
  requestId,
  periods,
  open,
  busy,
  onApprove,
  onSuggest,
}: {
  requestId: number;
  /** the periods of the request on screen ("P3") */
  periods: string;
  /** open requests of the submission; more than one: the rooms are free for all of them */
  open: number;
  busy: boolean;
  onApprove: (room: FreeRoom, scope: RoomScope) => void;
  onSuggest: (room: FreeRoom, scope: RoomScope) => void;
}) {
  const { t, locale } = useI18n();
  const group = open > 1;
  const [picked, setPicked] = useState<RoomScope>("group");
  const scope: RoomScope = group ? picked : "one";
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);
  const free = useQuery({ queryKey: w1Keys.rooms(requestId, scope === "group"), queryFn: () => wave1.approvals.rooms(requestId, scope === "group"), retry: false });
  const rooms = free.data?.rooms ?? [];
  const found = rooms.filter((x) => roomMatches(x, q));
  const listed = all || q.trim() ? found : found.slice(0, SHOWN);
  return (
    <section aria-labelledby="req-other" className="flex flex-col gap-2" data-testid="approval-other-rooms">
      <h3 id="req-other" className="type-headline text-label-1">
        {t("wave1.approvals.otherRoomTitle")}
      </h3>
      <p className="type-footnote text-label-2">{scope === "group" ? t("approvals.rooms.leadAll", { n: open }) : t("wave1.approvals.otherRoomLead")}</p>
      {group ? (
        <SegmentedControl<RoomScope>
          aria-label={t("approvals.rooms.scope")}
          value={scope}
          onValueChange={(v) => (setPicked(v), setAll(false))}
          options={[
            { value: "group", label: t("approvals.rooms.scopeAll", { n: open }) },
            { value: "one", label: t("approvals.rooms.scopeOne", { period: periods }) },
          ]}
        />
      ) : null}
      {free.isLoading ? (
        <Loading />
      ) : free.isError ? (
        <Alert tone="error">{errorText(wave1Error(free.error), locale)}</Alert>
      ) : rooms.length === 0 ? (
        <p className="type-callout text-label-2">{t("wave1.approvals.otherRoomNone")}</p>
      ) : (
        <>
          <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("approvals.rooms.search")} aria-label={t("approvals.rooms.search")} data-testid="other-room-search" />
          <p role="status" className="type-footnote text-label-2 tabular-nums" data-testid="other-room-count">
            {found.length ? t("approvals.rooms.count", { n: found.length }) : t("approvals.rooms.none", { query: q.trim() })}
          </p>
          {listed.length ? (
            <ul className="flex flex-col overflow-hidden rounded-xl bg-fill-2">
              {listed.map((x) => (
                <li key={x.room_id} className="flex flex-wrap items-center gap-2 px-3 py-2 hairline-b last:shadow-none" data-testid={`other-room-${x.code}`}>
                  <span className="min-w-0 flex-1 max-sm:basis-full">
                    <span className="block type-callout font-medium text-label-1">{x.name}</span>
                    <span className="block type-footnote text-label-2 tabular-nums">
                      {[x.capacity ? t("crbs.grid.seats", { n: x.capacity }) : null, x.fits ? null : t("approvals.rooms.small"), x.requestable ? null : t("approvals.rooms.notForRequester")].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  {x.requestable ? (
                    <Button size="sm" variant="ghost" className="max-sm:flex-1" disabled={busy} onClick={() => onSuggest(x, scope)} data-testid={`suggest-${x.code}`}>
                      {t("wave1.approvals.rejectSuggest")}
                    </Button>
                  ) : null}
                  <Button size="sm" variant="outline" className="max-sm:flex-1" disabled={busy} onClick={() => onApprove(x, scope)} data-testid={`approve-in-${x.code}`}>
                    {t("wave1.approvals.approveIn")}
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          {found.length > listed.length ? (
            <Button variant="ghost" className="self-start max-sm:w-full" onClick={() => setAll(true)} data-testid="other-room-more">
              {t("approvals.rooms.more", { n: found.length - listed.length })}
            </Button>
          ) : null}
        </>
      )}
    </section>
  );
}
