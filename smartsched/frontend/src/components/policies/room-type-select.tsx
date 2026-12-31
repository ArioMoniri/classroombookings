"use client";
/**
 * The room type of a booking rule or an approval rule (#284): a choice among the types rooms have, with the number of
 * rooms, instead of a free text that could match nothing. A stored type that no room has any more stays selected and
 * says so.
 */
import Link from "next/link";
import { NativeSelect } from "@/components/ui/native-select";
import { roomTypeName, useRoomTypes } from "@/lib/api/room-types";
import { useI18n } from "@/lib/i18n/provider";

export function RoomTypeSelect({ id, value, onChange, testId, label }: { id?: string; value: string; onChange: (tag: string) => void; testId: string; label?: string }) {
  const { t, locale } = useI18n();
  const q = useRoomTypes();
  const types = q.data ?? [];
  const gone = q.isSuccess && value !== "" && !types.some((x) => x.tag === value);
  return (
    <div className="flex flex-col gap-1.5">
      <NativeSelect id={id} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId}>
        <option value="">{t("policies.roomType.pick")}</option>
        {types.map((x) => (
          <option key={x.tag} value={x.tag}>
            {t("policies.roomType.option", { name: roomTypeName(x.tag, types, locale), n: x.rooms })}
          </option>
        ))}
        {value !== "" && !types.some((x) => x.tag === value) ? <option value={value}>{gone ? t("policies.roomType.gone", { name: value }) : value}</option> : null}
      </NativeSelect>
      {gone ? <RoomTypeWarning tag={value} /> : null}
      {q.isSuccess && !types.length ? (
        <p className="type-footnote text-label-2">
          {t("policies.roomType.none")}{" "}
          <Link href="/admin/rooms?tab=features" className="font-medium text-tint-text underline-offset-2 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">
            {t("policies.roomType.noneLink")}
          </Link>
        </p>
      ) : null}
    </div>
  );
}

/** "Hiçbir dersliğin türü … değil": in the form and beside a stored rule that reaches no room. */
export function RoomTypeWarning({ tag }: { tag: string }) {
  const { t } = useI18n();
  return (
    <p className="type-footnote text-status-warning-fg" data-testid="room-type-warning">
      {t("policies.roomType.warning", { name: tag })}
    </p>
  );
}
