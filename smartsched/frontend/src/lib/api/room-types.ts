/** `GET /room-types` (#284): the types that rooms really have, with their label and the number of rooms. */
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { request } from "./client";

export const RoomType = z.object({ tag: z.string(), label_tr: z.string(), label_en: z.string(), rooms: z.number() });
export type RoomType = z.infer<typeof RoomType>;

export const useRoomTypes = (enabled = true) =>
  useQuery({ queryKey: ["crbs", "room-types"], queryFn: () => request("/room-types", { schema: z.array(RoomType), silent: true }), enabled, retry: false, staleTime: 60_000 });

/** The name people read for a type; the code only when no room has it. */
export function roomTypeName(tag: string | null | undefined, types: readonly RoomType[] | undefined, locale: string): string {
  const hit = types?.find((x) => x.tag === tag);
  return hit ? (locale === "tr" ? hit.label_tr : hit.label_en) : (tag ?? "");
}
