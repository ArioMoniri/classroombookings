"use client";
/**
 * "Tercih edilen derslikler" in the class inspector (roadmap: request-level edits). The request's own list
 * (`PUT /requests/meetings/{id}` `requested_room_ids`, first = most wanted): it steers the next run and never moves the
 * class in this one. Each change is saved at once and can be taken back from the inspector's history.
 */
import { useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { NativeSelect } from "@/components/ui/native-select";
import { BusyGlyph } from "@/components/ui/busy-label";
import { BareButton } from "@/components/shell/bare-button";
import { api } from "@/lib/api/endpoints";
import { serverMessage } from "@/lib/api/error-text";
import { useRooms } from "@/lib/api/hooks";
import { useI18n } from "@/lib/i18n/provider";

export function PreferredRoomsField({ requestId, value, codes, size }: { requestId: number; value: number[]; /** names of `value`, in the same order */ codes: string[]; size: number }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const id = useId();
  const rooms = useRooms();
  const box = useRef<HTMLDivElement>(null);
  const [ids, setIds] = useState(value);
  // a change made elsewhere (an undo in the history, another planner) replaces the list; the field stays mounted, so
  // focus is kept across the refresh after a save
  const [seen, setSeen] = useState(value);
  if (seen.join() !== value.join()) {
    setSeen(value);
    setIds(value);
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = (r: number) => rooms.data?.find((x) => x.id === r)?.display_name ?? codes[value.indexOf(r)] ?? `#${r}`;
  const save = async (next: number[]) => {
    if (busy) return;
    const before = ids;
    setIds(next);
    setBusy(true);
    setError(null);
    try {
      await api.requests.updateMeeting(requestId, { requested_room_ids: next });
      toast.success(t("classes.edit.saved"), { description: t("classes.edit.nextRun"), duration: 3000 });
      void qc.invalidateQueries({ queryKey: ["classes"] });
      void qc.invalidateQueries({ queryKey: ["class-detail"] });
      void qc.invalidateQueries({ queryKey: ["requests"] });
    } catch (e) {
      setIds(before);
      setError(serverMessage(e, locale) ?? t("classes.edit.failed", { reason: "" }));
    } finally {
      setBusy(false);
      // the removed chip's button is gone: focus stays in the field
      box.current?.querySelector("select")?.focus();
    }
  };
  const options = (rooms.data ?? []).filter((r) => r.is_bookable && !ids.includes(r.id));
  return (
    <div ref={box} className="flex flex-col gap-1.5" data-testid="inspector-preferred-rooms" aria-busy={busy || undefined}>
      <label htmlFor={`${id}-add`} className="flex items-center gap-1.5 type-footnote text-label-2">
        {t("classes.insp.preferredRooms")}
        {busy ? <BusyGlyph className="size-3" /> : null}
      </label>
      {ids.length ? (
        <ul className="flex flex-wrap gap-1.5">
          {ids.map((r) => (
            <li key={r} className="inline-flex items-center rounded-full bg-fill-2 pl-2.5 type-footnote font-medium">
              {name(r)}
              <BareButton className="inline-flex size-7 items-center justify-center rounded-full text-label-2 hover:text-label-1 pointer-coarse:size-11" aria-label={t("classes.insp.preferredRemove", { room: name(r) })} onClick={() => void save(ids.filter((x) => x !== r))}>
                <X className="size-3" aria-hidden />
              </BareButton>
            </li>
          ))}
        </ul>
      ) : null}
      <NativeSelect
        id={`${id}-add`}
        size="sm"
        className="w-full max-w-56 pointer-coarse:[--control-h-sm:var(--control-h-md)]"
        value=""
        aria-describedby={error ? `${id}-err` : undefined}
        onChange={(e) => e.target.value && void save([...ids, Number(e.target.value)])}
      >
        <option value="">{t(ids.length ? "classes.insp.preferredAdd" : "classes.insp.preferredNone")}</option>
        {options.map((r) => (
          <option key={r.id} value={r.id}>
            {r.display_name} · {r.capacity}
            {size > r.capacity ? ` · ${t("calendar.move.groupSmall")}` : ""}
          </option>
        ))}
      </NativeSelect>
      {error ? <p id={`${id}-err`} role="alert" className="type-footnote text-status-infeasible-fg">{error}</p> : null}
    </div>
  );
}
