"use client";
/**
 * "Değiştir…" of the studio's selection bar: one place for the bulk edits (students, weeks, preferred building, pin to
 * a room) and for a column copied from Excel. The panel shows what will change before it is applied; every apply is
 * one entry in the studio's undo.
 */
import { useId, useState } from "react";
import { NativeSelect } from "@/components/common/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ClassRow, MeetingPatch } from "@/lib/api/studio-schemas";
import type { RoomNeed } from "@/lib/api/wave1";
import { useI18n } from "@/lib/i18n/provider";
import { AdaptiveContent, AdaptivePopover, AdaptiveTrigger } from "./adaptive-popover";
import { patchFor, pastePlan, type BulkContext, type BulkField } from "./bulk-change";

type Room = { id: number; display_name: string; capacity: number; is_bookable: boolean };
const FIELDS: readonly BulkField[] = ["students", "weeks", "building"];

export function BulkEdit({ rows, rooms, needs, context, open, onOpenChange, pasted, onApply, onPin }: { rows: ClassRow[]; rooms: Room[]; /** room features a class can ask for */ needs?: readonly RoomNeed[]; context: BulkContext; open: boolean; onOpenChange: (v: boolean) => void; /** a column pasted on the list itself */ pasted: string | null; onApply: (items: { row: ClassRow; patch: MeetingPatch }[]) => Promise<boolean>; onPin: (roomId: number) => void }) {
  const { t } = useI18n();
  return (
    <AdaptivePopover open={open} onOpenChange={onOpenChange}>
      <AdaptiveTrigger render={<Button size="sm" variant="outline" data-testid="bulk-change" />}>{t("studio.classes.change.open")}</AdaptiveTrigger>
      <AdaptiveContent title={t("studio.classes.change.title", { n: rows.length })} className="w-80">
        {open ? <BulkForm key={pasted ?? ""} rows={rows} rooms={rooms} needs={needs ?? []} context={context} pasted={pasted} onApply={onApply} onPin={onPin} onDone={() => onOpenChange(false)} /> : null}
      </AdaptiveContent>
    </AdaptivePopover>
  );
}

function BulkForm({ rows, rooms, needs, context, pasted, onApply, onPin, onDone }: { rows: ClassRow[]; rooms: Room[]; needs: readonly RoomNeed[]; context: BulkContext; pasted: string | null; onApply: (items: { row: ClassRow; patch: MeetingPatch }[]) => Promise<boolean>; onPin: (roomId: number) => void; onDone: () => void }) {
  const { t, n } = useI18n();
  const id = useId();
  const [field, setField] = useState<BulkField | "pin" | "need">(() => (pasted !== null ? FIELDS.find((f) => pastePlan(pasted, f, rows, context).items.length) : undefined) ?? "students");
  const [column, setColumn] = useState(pasted !== null);
  const [value, setValue] = useState("");
  const [text, setText] = useState(pasted ?? "");
  const [busy, setBusy] = useState(false);
  const most = Math.max(0, ...rows.map((r) => r.enrolment ?? 0));
  const fit = rooms.filter((r) => r.is_bookable && r.capacity >= most);
  const typed = field === "pin" || field === "need" ? null : field;
  const plan = typed && column ? pastePlan(text, typed, rows, context) : null;
  const patch = typed && !column ? patchFor(typed, value, context) : null;
  // a need joins what the class asks for already
  const items = field === "need" ? (value ? rows.filter((r) => !r.requested_tags.includes(value)).map((row) => ({ row, patch: { requested_tags: [...row.requested_tags, value] } })) : []) : plan ? plan.items : patch ? rows.map((row) => ({ row, patch })) : [];
  const ready = field === "pin" ? value !== "" : items.length > 0;
  const apply = async () => {
    if (field === "pin") {
      onPin(Number(value));
      onDone();
      return;
    }
    setBusy(true);
    const ok = await onApply(items);
    setBusy(false);
    if (ok) onDone();
  };
  return (
    <form
      className="grid gap-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && !busy) void apply();
      }}
      data-testid="bulk-form"
    >
      <label className="grid gap-1">
        <span className="text-xs font-medium">{t("studio.classes.change.field")}</span>
        <NativeSelect
          value={field}
          onChange={(e) => {
            setField(e.target.value as BulkField | "pin" | "need");
            setValue("");
          }}
        >
          {FIELDS.map((f) => (
            <option key={f} value={f}>
              {t(`studio.classes.change.${f}`)}
            </option>
          ))}
          {needs.length ? <option value="need">{t("studio.classes.needs")}</option> : null}
          <option value="pin">{t("studio.classes.change.pin")}</option>
        </NativeSelect>
      </label>
      {field === "pin" ? (
        <label className="grid gap-1">
          <span className="text-xs font-medium">{t("studio.pin.room")}</span>
          <NativeSelect value={value} onChange={(e) => setValue(e.target.value)}>
            <option value="">{t("studio.pin.pickRoom")}</option>
            {fit.map((r) => (
              <option key={r.id} value={r.id}>
                {r.display_name} · {r.capacity}
              </option>
            ))}
          </NativeSelect>
          <span className="type-caption text-label-2">{t("studio.classes.change.pinHint", { n: n(most) })}</span>
        </label>
      ) : field === "need" ? (
        <label className="grid gap-1">
          <span className="text-xs font-medium">{t("studio.classes.needs")}</span>
          <NativeSelect value={value} onChange={(e) => setValue(e.target.value)} data-testid="bulk-need">
            <option value="">—</option>
            {needs.map((x) => (
              <option key={x.tag} value={x.tag}>
                {x.label} · {t("studio.classes.needRooms", { n: n(x.rooms) })}
              </option>
            ))}
          </NativeSelect>
        </label>
      ) : (
        <>
          <label className="flex items-center gap-2 pointer-coarse:min-h-11">
            <input type="checkbox" checked={column} onChange={(e) => setColumn(e.target.checked)} /> {t("studio.classes.change.fromExcel")}
          </label>
          {column ? (
            <div className="grid gap-1">
              <label htmlFor={`${id}-col`} className="text-xs font-medium">
                {t("studio.classes.change.column")}
              </label>
              <Textarea id={`${id}-col`} rows={5} value={text} onChange={(e) => setText(e.target.value)} className="max-h-40 font-mono tabular-nums" aria-describedby={`${id}-plan`} data-testid="bulk-column" />
              <div id={`${id}-plan`} aria-live="polite" className="grid gap-0.5 type-caption text-label-2" data-testid="bulk-plan">
                <p>{t("studio.classes.change.columnHint", { n: rows.length })}</p>
                {plan && plan.lines > 0 && plan.lines !== rows.length ? <p className="text-status-warning-fg">{t("studio.classes.change.mismatch", { lines: plan.lines, n: rows.length })}</p> : null}
                {plan?.bad.length ? <p className="text-status-infeasible-fg">{t("studio.classes.change.bad", { n: plan.bad.length, list: plan.bad.slice(0, 3).join(", ") })}</p> : null}
                {plan?.items.slice(0, 3).map((x) => (
                  <p key={x.row.id} className="tabular-nums">
                    {x.row.course_code} §{x.row.section_label} → {x.text}
                  </p>
                ))}
                {plan && plan.items.length > 3 ? <p>{t("studio.classes.change.andMore", { n: plan.items.length - 3 })}</p> : null}
              </div>
            </div>
          ) : field === "building" ? (
            <label className="grid gap-1">
              <span className="text-xs font-medium">{t("studio.classes.change.building")}</span>
              <NativeSelect value={value} onChange={(e) => setValue(e.target.value)}>
                <option value="">—</option>
                {context.buildings.map((b) => (
                  <option key={b} value={b}>
                    {t("studio.slot.block", { b })}
                  </option>
                ))}
              </NativeSelect>
            </label>
          ) : (
            <label className="grid gap-1">
              <span className="text-xs font-medium">{t(`studio.classes.change.${field}`)}</span>
              <Input value={value} onChange={(e) => setValue(e.target.value)} inputMode={field === "students" ? "numeric" : "text"} placeholder={field === "weeks" ? "1-7, 9" : undefined} aria-invalid={value !== "" && !patch ? true : undefined} />
              {value !== "" && !patch ? <span role="alert" className="type-caption text-status-infeasible-fg">{t(field === "weeks" ? "studio.classes.change.weeksBad" : "studio.classes.change.studentsBad")}</span> : null}
            </label>
          )}
        </>
      )}
      <Button type="submit" size="sm" disabled={!ready} busy={busy} className="pointer-coarse:min-h-11" data-testid="bulk-apply">
        {t("studio.classes.change.apply", { n: field === "pin" ? rows.length : items.length })}
      </Button>
    </form>
  );
}
